/*
 * 어쩌다 발견 카테고리 (해외 지식 큐레이션)
 * "조선에서 왔더니, 세상에 별일이 다 있소." — 조선 선비가 현대 세상을 탐험하며 신기한 사실을 발견한다.
 *
 * 동물·고양이 뉴스가 중심(절반)이고 나머지가 곁들임이다. 비율(weight)과 요일 집중은 운영용 제안값이다. 인사이트(도달·공유·저장·팔로우 전환)를 보고 고친다.
 * 표지 알약 옆에 카테고리 라벨이 붙는다. 배경은 모두 민트로 두고 라벨 색만 다르게.
 * 서버(app/studio/trends/actions.js)와 브라우저가 같이 쓰므로 순수 데이터만 둔다.
 */

export type CardCategory = 'ai' | 'animal' | 'science' | 'world' | 'trivia'

export interface CardCategoryInfo {
  id: CardCategory
  /** 표지 라벨 */
  label: string
  /** 라벨 바탕색 (글자는 아이보리) */
  color: string
  /** 기본 비율 (%) */
  weight: number
  /** 소재 고를 때 AI에게 주는 설명 */
  desc: string
}

export const CARD_CATEGORIES: CardCategoryInfo[] = [
  { id: 'animal', label: '동물·자연', color: '#D9773A', weight: 50, desc: '신기한 생명체: 31살 장수 고양이, 사람 얼굴을 기억하는 까마귀처럼 공감·공유를 부르는 동물·자연 이야기' },
  { id: 'science', label: '과학·우주', color: '#6A55C8', weight: 15, desc: '신기한 과학: 새로 발견한 행성, 노화를 늦추는 연구, 뇌의 비밀처럼 저장하고 싶은 과학 지식' },
  { id: 'world', label: '세상발견', color: '#D04A68', weight: 15, desc: '세상에 이런 일이: 해외의 독특한 직업, 상상을 초월하는 세계기록, 실제로 일어난 기묘한 사건' },
  { id: 'trivia', label: '잡학사전', color: '#A9801F', weight: 10, desc: '어쩌다 알게 된 사실: 잘못 알던 상식, 일상 물건의 탄생 비화, 나라별 독특한 문화·역사' },
  { id: 'ai', label: 'AI·기술', color: '#3567C9', weight: 10, desc: '신기한 기술: AI로 동물과 대화, 사람 대신 출근하는 로봇, 생각만으로 조작하는 컴퓨터처럼 놀라운 신기술' },
]

export const CATEGORY_IDS = CARD_CATEGORIES.map((c) => c.id)
export const categoryOf = (id?: string | null) => CARD_CATEGORIES.find((c) => c.id === id)
export const isCategory = (v: unknown): v is CardCategory => typeof v === 'string' && (CATEGORY_IDS as string[]).includes(v)

/** 요일 집중 (0=일): 월 동물 / 수 동물·과학 / 금 세상발견. 그 날은 해당 카테고리 비중을 키운다 */
export const WEEKDAY_FOCUS: Partial<Record<number, CardCategory[]>> = { 1: ['animal'], 3: ['animal', 'science'], 5: ['world'] }
export const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토']

/** 한국 요일 (0=일) */
export const weekdayKST = (d = new Date()) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d.toLocaleDateString('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' }))

/**
 * 하루 count편을 카테고리별로 나눈다 (가장 큰 나머지 방식).
 * focus 요일이면 그 카테고리 비중을 3배로. 결과: 0이 아닌 것만
 */
export function categoryMix(count: number, weekday = weekdayKST(), useFocus = true): Partial<Record<CardCategory, number>> {
  const focus = useFocus ? WEEKDAY_FOCUS[weekday] ?? [] : []
  const w = CARD_CATEGORIES.map((c) => ({ id: c.id, w: c.weight * (focus.includes(c.id) ? 3 : 1) }))
  const total = w.reduce((a, x) => a + x.w, 0)
  const raw = w.map((x) => ({ id: x.id, v: (count * x.w) / total }))
  const out = raw.map((x) => ({ id: x.id, n: Math.floor(x.v), r: x.v - Math.floor(x.v) }))
  let left = count - out.reduce((a, x) => a + x.n, 0)
  for (const x of [...out].sort((a, b) => b.r - a.r)) {
    if (left <= 0) break
    x.n += 1
    left -= 1
  }
  return Object.fromEntries(out.filter((x) => x.n > 0).map((x) => [x.id, x.n]))
}

export const mixText = (mix: Partial<Record<CardCategory, number>>) =>
  CARD_CATEGORIES.filter((c) => mix[c.id])
    .map((c) => `${c.label} ${mix[c.id]}`)
    .join(' · ')
