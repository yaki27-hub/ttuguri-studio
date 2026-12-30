/*
 * 카드뉴스 표지 후킹 제목 후보
 *
 * 예전에는 소재 아이디어의 후킹 제목 후보가 원문 메모 글에만 들어 있었다(pickMemo: "후킹 제목 후보:\n1) …").
 * 이제 Episode.titleCandidates 에 구조화해서 두고, 장 구성 화면 표지 영역에서 고르고·고치고·다시 추천받는다.
 * 고르면 표지 제목(1장 scene)만 바뀌고 나머지 장·그림은 그대로다.
 */
import { ParseError } from './prompts'
import { cardSystem, cardStyleOf, limitsOf } from './cards'
import type { CharacterSettings, Episode, Panel, TitleCandidate } from './types'

export const TITLE_MIN = 5
export const TITLE_MAX = 10

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2))
const same = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

/** 원문 메모의 "후킹 제목 후보:" 목록 읽기 */
export function hooksFromMemo(memo: string): string[] {
  const m = memo.match(/후킹 제목 후보:\s*\n((?:\s*\d+\)\s*.+\n?)+)/)
  if (!m) return []
  return m[1]
    .split('\n')
    .map((l) => l.replace(/^\s*\d+\)\s*/, '').trim())
    .filter(Boolean)
}

export function makeCandidates(texts: string[], source: TitleCandidate['source'], at = new Date().toISOString()): TitleCandidate[] {
  return mergeCandidates([], texts.map((text) => ({ id: uid(), text: text.trim(), source, at })))
}

/** 겹치는 글(띄어쓰기만 다른 것 포함)은 앞의 것만 */
export function mergeCandidates(cur: TitleCandidate[], add: TitleCandidate[]): TitleCandidate[] {
  const out = [...cur]
  for (const c of add) if (c.text.trim() && !out.some((x) => same(x.text, c.text))) out.push(c)
  return out
}

/** 이 편의 후보: 저장된 것, 없으면 원문 메모에서 옮긴 것 (예전 편) */
export function candidatesOf(ep: Pick<Episode, 'titleCandidates' | 'originalMemo'>): TitleCandidate[] {
  if (ep.titleCandidates) return ep.titleCandidates
  return makeCandidates(hooksFromMemo(ep.originalMemo), 'memo', '1970-01-01T00:00:00.000Z')
}

/** 다시 추천: 기사 요약·지금 장 글·기존 후보를 보고 5~10개 */
export function titlePrompt(ep: Episode, panels: Panel[], s: CharacterSettings, count = 8) {
  const L = limitsOf(cardStyleOf(ep)).cover
  const cur = candidatesOf(ep).map((c) => c.text)
  const cards = panels.map((p, i) => `${i + 1}장: ${p.scene.replace(/\n/g, ' ')}${p.narration ? ` — ${p.narration.replace(/\s*\n\s*/g, ' ')}` : ''}`).join('\n')
  return `${cardSystem(s, ep.noSeonbi)}

[작업: 표지 후킹 제목 후보 ${count}개]
카드뉴스 「${ep.title}」
${ep.articleSummary?.trim() ? `기사 요약: ${ep.articleSummary.trim()}\n` : ''}원문 메모(수정 금지):
"""${ep.originalMemo.slice(0, 3000)}"""

지금 장 구성:
${cards || '(아직 없음)'}

지금 표지 제목: ${panels[0]?.scene.replace(/\n/g, ' / ') || '(없음)'}
${cur.length ? `이미 있는 후보(겹치지 않게):\n${cur.map((t) => `- ${t}`).join('\n')}\n` : ''}
- 표지 제목 후보 ${count}개. 각각 ${L.headline}자 이내, 스크롤을 멈추게 하는 질문·반전·숫자형을 섞어서.
- 두 줄로 나누면 좋은 곳에 \\n을 넣어도 된다.
- 원문 메모·장 구성에 없는 사실·수치를 지어내지 않는다. 과장·공포 마케팅 금지.
- why: 왜 멈추게 되는지 한 줄.

출력은 아래 형식의 JSON 하나만. 설명 문장, 마크다운, HTML 없이.
{"titles":[{"text":"","why":""}]}`
}

export interface TitleRec {
  text: string
  why: string
}

export function parseTitles(raw: unknown): TitleRec[] {
  const o = raw as { titles?: unknown }
  if (!o || typeof o !== 'object' || !Array.isArray(o.titles)) throw new ParseError(['titles 배열이 필요해요.'])
  const out: TitleRec[] = []
  for (const t of o.titles) {
    const text = typeof t === 'string' ? t : t && typeof t === 'object' ? String((t as { text?: unknown }).text ?? '') : ''
    const why = t && typeof t === 'object' ? String((t as { why?: unknown }).why ?? '') : ''
    const clean = text.replace(/\\n/g, '\n').trim()
    if (clean && !out.some((x) => same(x.text, clean))) out.push({ text: clean, why: why.trim() })
  }
  if (!out.length) throw new ParseError(['제목 후보가 하나도 없어요.'])
  return out.slice(0, TITLE_MAX)
}
