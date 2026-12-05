/*
 * 카드뉴스 소재 추천 결과: 소재 추천 화면과 '매일 자동 카드뉴스'가 같이 쓴다.
 */
import { ParseError } from './prompts'

/** 추천 프롬프트에 번호로 넣은 오늘 AI 소식 */
export interface News {
  i: number
  title: string
  source: string
  url: string
  at?: string
}

/** AI가 고른 소재 하나 */
export interface TopicPick {
  title: string
  hook: string
  angle: string
  format: string
  sources: number[]
  check: string
  why: string
}

export function parsePicks(raw: unknown, max = 5): TopicPick[] {
  const o = raw as { topics?: unknown }
  if (!o || !Array.isArray(o.topics)) throw new ParseError(['topics 배열이 없어요.'])
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const out = o.topics
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
    .map((t) => ({
      title: s(t.title),
      hook: s(t.hook),
      angle: s(t.angle),
      format: s(t.format),
      sources: Array.isArray(t.sources) ? t.sources.map(Number).filter((n) => Number.isFinite(n)) : [],
      check: s(t.check),
      why: s(t.why),
    }))
    .filter((t) => t.title)
  if (!out.length) throw new ParseError(['추천이 하나도 없어요.'])
  return out.slice(0, max)
}

/** 소재가 근거로 든 소식 */
export const pickSources = (t: TopicPick, news: News[]) => t.sources.map((n) => news.find((x) => x.i === n)).filter((x): x is News => !!x)

/** 소재 → 작업 메모 (소재 아이디어 칸에 들어가는 글) */
export function pickMemo(t: TopicPick, news: News[], { askFacts = true } = {}) {
  const src = pickSources(t, news)
  return [
    `[카드뉴스 소재] ${t.title}`,
    t.angle,
    t.format && `형식: ${t.format}`,
    src.length ? `근거 소식:\n${src.map((n) => `- ${n.title} (${n.source}) ${n.url}`).join('\n')}` : '',
    t.check && `만들기 전에 확인할 것: ${t.check}`,
    ...(askFacts ? ['', '기사에서 확인한 내용을 여기에 덧붙여 주세요. 장 구성은 이 메모 범위 안에서만 써요.'] : []),
  ]
    .filter((x): x is string => typeof x === 'string')
    .join('\n')
}
