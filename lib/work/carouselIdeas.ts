/*
 * 캐러셀 만들기: '내 자료'·'새 아이디어'에서 아이디어 카드를 받는 프롬프트.
 * (오늘 해외 소식은 trends/actions cardRecommendPrompt 를 그대로 쓴다)
 * 결과 형식은 소재 추천과 같다 → parsePicks · pickSources · pickMemo 를 같이 쓴다.
 */
import { CARD_CATEGORIES, categoryOf, type CardCategory } from './cardCategory'
import type { News } from './cardTopics'
import type { Reference } from './types'

export type IdeaSource = 'news' | 'mine' | 'fresh'
export const IDEA_SOURCES: { id: IdeaSource; label: string; desc: string }[] = [
  { id: 'news', label: '오늘 해외 소식', desc: '카테고리별 해외 수집처의 오늘 소식에서 골라요' },
  { id: 'mine', label: '내 자료', desc: '저장한 레퍼런스·메모·기사 링크에서 골라요' },
  { id: 'fresh', label: '새 아이디어', desc: '자료 없이 AI가 소재를 떠올려요 (사실 확인 필수)' },
]

/** 장 수 (미르의 '글 길이' 자리) */
export const IDEA_LENGTHS = [5, 6, 8, 10]

/** 내 자료 한 묶음: 번호로 인용하게 News 모양으로 만든다 */
export function materialFromRefs(refs: Reference[], start = 1): News[] {
  return refs.map((r, k) => ({
    i: start + k,
    title: [r.take, r.note, r.caption].map((x) => x?.trim()).find(Boolean)?.split('\n')[0].slice(0, 120) || `@${r.account} 게시물`,
    source: `@${r.account}`,
    url: r.url,
  }))
}

const SHAPE = `{"topics":[{"category":"ai|animal|science|world|trivia","title":"작업 제목","hooks":["후킹 제목 1","후킹 제목 2","후킹 제목 3"],"angle":"무엇을 어떤 흐름으로 알려 줄지 한 문장","sources":[1],"viral":{"score":4,"why":"이유 한 줄"},"check":"확인할 것","why":"왜 이 소재인지"}]}`

const RULES = `- hooks: 표지 후킹 제목 후보 3개(각 22자 안팎, 질문·반전형). 첫 번째가 가장 좋은 것.
- angle은 한 문장으로 짧게.
- viral: 저장·공유될 가능성 1~5와 이유 한 줄.
- check: 만들기 전에 확인해야 할 것(수치·원 연구·오래된 소식의 재탕인지 등).`

const catLine = (only?: CardCategory) =>
  only ? `카테고리는 ${categoryOf(only)!.label}(${only})만.` : `카테고리:\n${CARD_CATEGORIES.map((c) => `- ${c.id} · ${c.label}: ${c.desc}`).join('\n')}`

/** 내 자료에서 아이디어 count개 */
export function mineIdeasPrompt(o: { system: string; material: News[]; notes: { title: string; text: string }[]; recent: string[]; count: number; only?: CardCategory }) {
  return `${o.system.slice(0, 3000)}

[작업: 내 자료에서 카드뉴스 아이디어]
${catLine(o.only)}

[자료 — 번호로 인용할 것]
${o.material.map((x) => `${x.i}. ${x.title} (${x.source})`).join('\n') || '(없음)'}
${o.notes.map((n) => `\n## ${n.title}\n${n.text.slice(0, 2500)}`).join('\n')}

[최근에 만든 카드뉴스 — 겹치지 않게]
${o.recent.slice(0, 30).map((t) => `- ${t.slice(0, 80)}`).join('\n') || '(없음)'}

위 자료에서 카드뉴스 아이디어 ${o.count}개를 뽑아라. 같은 자료라도 각도가 다르면 여러 개를 낼 수 있다.
- sources에는 근거가 된 자료 번호만(메모·기사 본문은 번호 없이 써도 된다). 자료에 없는 사실·수치를 지어내지 말 것.
- 해외 게시물을 그대로 옮기는 게 아니라 "어쩌다 발견"의 시선(조선 선비가 현대의 신기한 것을 발견)으로 다시 엮는다.
${RULES}

출력은 아래 형식의 JSON 하나만.
${SHAPE}`
}

/** 자료 없이 새 아이디어 count개 */
export function freshIdeasPrompt(o: { system: string; recent: string[]; keywords: string[]; count: number; only?: CardCategory; hint?: string }) {
  return `${o.system.slice(0, 3000)}

[작업: 새 카드뉴스 아이디어]
채널: "조선에서 왔더니, 세상에 별일이 다 있소." 조선의 선비가 현대 세상을 탐험하며 신기한 사실을 발견하는 해외 지식 큐레이션 채널.
${catLine(o.only)}
${o.hint?.trim() ? `\n[이런 방향으로]\n${o.hint.trim().slice(0, 500)}\n` : ''}${o.keywords.length ? `\n[관심 키워드]\n${o.keywords.slice(0, 40).join(', ')}\n` : ''}
[최근에 만든 카드뉴스 — 겹치지 않게]
${o.recent.slice(0, 30).map((t) => `- ${t.slice(0, 80)}`).join('\n') || '(없음)'}

"와, 진짜?" 하고 저장·공유하고 싶어지는 카드뉴스 아이디어 ${o.count}개를 떠올려라.
- 널리 알려진 사실·연구에 기반한 것만. 기억이 확실하지 않은 수치·날짜는 쓰지 말고 check에 "확인 필요"로 적는다.
- sources는 빈 배열 [].
${RULES}

출력은 아래 형식의 JSON 하나만.
${SHAPE}`
}
