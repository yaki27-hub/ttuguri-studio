/*
 * 카드뉴스 소재 추천 결과: 소재 추천 화면과 '매일 자동 카드뉴스'가 같이 쓴다.
 */
import { ParseError } from './prompts'
import { categoryOf, isCategory, type CardCategory } from './cardCategory'

/** 추천 프롬프트에 번호로 넣은 오늘 소식 */
export interface News {
  i: number
  title: string
  source: string
  url: string
  at?: string
  /** 어느 카테고리 소식 목록에서 왔는지 */
  category?: CardCategory
}

/** AI가 고른 소재 하나 */
export interface TopicPick {
  category?: CardCategory
  title: string
  /** 표지 후킹 제목 (hooks 의 첫 번째) */
  hook: string
  /** 후킹 제목 후보 (보통 3개) */
  hooks: string[]
  /** 저장·공유될 가능성 1~5 */
  viral?: { score: number; why: string }
  angle: string
  /** 예전 추천 형식 (새 소식 정리 등). 새 추천은 category 를 쓴다 */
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
    .map((t) => {
      const hooks = (Array.isArray(t.hooks) ? t.hooks.map(s) : []).filter(Boolean).slice(0, 3)
      const v = t.viral as { score?: unknown; why?: unknown } | undefined
      const score = Math.round(Number(v?.score))
      return {
      category: isCategory(t.category) ? t.category : undefined,
      title: s(t.title),
      hook: hooks[0] || s(t.hook),
      hooks: hooks.length ? hooks : s(t.hook) ? [s(t.hook)] : [],
      viral: score >= 1 && score <= 5 ? { score, why: s(v?.why) } : undefined,
      angle: s(t.angle),
      format: s(t.format),
      sources: Array.isArray(t.sources) ? t.sources.map(Number).filter((n) => Number.isFinite(n)) : [],
      check: s(t.check),
      why: s(t.why),
      }
    })
    .filter((t) => t.title)
  if (!out.length) throw new ParseError(['추천이 하나도 없어요.'])
  return out.slice(0, max)
}

/** 소재가 근거로 든 소식 */
export const pickSources = (t: TopicPick, news: News[]) => t.sources.map((n) => news.find((x) => x.i === n)).filter((x): x is News => !!x)

/** 소재의 카테고리: AI가 적은 것, 없으면 첫 근거 소식이 나온 카테고리 */
export const pickCategory = (t: TopicPick, news: News[]): CardCategory | undefined => t.category ?? pickSources(t, news)[0]?.category

/** 소재 → 작업 메모 (소재 아이디어 칸에 들어가는 글) */
export function pickMemo(t: TopicPick, news: News[], { askFacts = true } = {}) {
  const src = pickSources(t, news)
  return [
    `[카드뉴스 소재] ${t.title}`,
    categoryOf(pickCategory(t, news)) && `카테고리: ${categoryOf(pickCategory(t, news))!.label}`,
    t.angle,
    t.format && `형식: ${t.format}`,
    t.hooks.length > 1 && `후킹 제목 후보:\n${t.hooks.map((h, i) => `${i + 1}) ${h}`).join('\n')}`,
    t.viral && `바이럴 가능성 ${'★'.repeat(t.viral.score)}${'☆'.repeat(5 - t.viral.score)}${t.viral.why ? ` — ${t.viral.why}` : ''}`,
    src.length ? `근거 소식:\n${src.map((n) => `- ${n.title} (${n.source}) ${n.url}`).join('\n')}` : '',
    t.check && `만들기 전에 확인할 것: ${t.check}`,
    ...(askFacts ? ['', '기사에서 확인한 내용을 여기에 덧붙여 주세요. 장 구성은 이 메모 범위 안에서만 써요.'] : []),
  ]
    .filter((x): x is string => typeof x === 'string')
    .join('\n')
}
