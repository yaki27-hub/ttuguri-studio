/*
 * 노션 '동물뉴스 수집함' 페이지 본문 → 카드뉴스 장 구성·캡션
 *
 * 수집함 페이지는 정해진 형식으로 쓰여 있다 (AI 없이 그대로 옮긴다):
 *   - 계정: … / - 형식: … / - 소재 출처: … / - 주의: …      ← 맨 위 메모
 *   ## 슬라이드 문구
 *   ### 1장 표지 (현대어 훅)
 *   - 큰 제목: 고양이 그림자가\n공룡이 됐어요
 *   - 작은 문구: 선비가 수집한 귀여움
 *   - 사진: 일어서 있는 회색 고양이…
 *   ### 2장 발견 …
 *   ## 캡션          ← 문단들 (마지막 줄 해시태그)
 *   ## 디자인 메모    ← 목록
 * 칸 이름이 조금 달라도 읽히게 동의어를 둔다. 모르는 칸은 '확인 필요'에 남겨 버리지 않는다.
 */
import type { PanelDraftItem } from './repo'

/** 노션 블록을 줄로 펴지 않고 종류·글자만 (한 블록 안의 줄바꿈은 \n 그대로) */
export interface InboxBlock {
  kind: 'h1' | 'h2' | 'h3' | 'li' | 'p' | 'other'
  text: string
}

export interface InboxSlide {
  no: number
  /** 제목 줄의 나머지 (예: '표지 (현대어 훅)') */
  label: string
  item: PanelDraftItem
}

export interface InboxDoc {
  /** 맨 위 메모 줄 (계정·형식·소재 출처·주의 등) */
  meta: string[]
  slides: InboxSlide[]
  caption: string
  hashtags: string[]
  designNotes: string[]
}

const emptyItem = (): PanelDraftItem => ({ scene: '', action: '', cast: [], direction: '', dialogue: '', narration: '', productionNotes: '', adaptationNotes: '' })

/** 노션 API 블록 목록 → InboxBlock (1단계만) */
export function toInboxBlocks(results: { type: string; [k: string]: unknown }[]): InboxBlock[] {
  return results.map((b) => {
    const body = b[b.type] as { rich_text?: { plain_text: string }[] } | undefined
    const text = (body?.rich_text ?? []).map((r) => r.plain_text).join('')
    const kind: InboxBlock['kind'] =
      b.type === 'heading_1' ? 'h1' : b.type === 'heading_2' ? 'h2' : b.type === 'heading_3' ? 'h3' : b.type === 'bulleted_list_item' || b.type === 'numbered_list_item' ? 'li' : b.type === 'paragraph' ? 'p' : 'other'
    return { kind, text }
  })
}

const SLIDE_HEAD = /^\s*(\d{1,2})\s*장\s*(.*)$/
/** <br>·<br /> 를 줄바꿈으로 (노션 마크다운으로 복사한 경우) */
const lines = (t: string) => t.replace(/<br\s*\/?>/gi, '\n').replace(/\r/g, '').trim()

type Field = 'scene' | 'narration' | 'small' | 'direction' | 'dialogue' | 'action' | 'productionNotes'
const KEYS: [RegExp, Field][] = [
  [/^(큰\s*제목|제목|헤드라인|후킹\s*제목|정리\s*한\s*줄)$/, 'scene'],
  [/^(본문|부제|내용|문구)$/, 'narration'],
  [/^(작은\s*문구|작은\s*제목|소제목|라벨)$/, 'small'],
  [/^(강조|강조\s*단어|형광펜)$/, 'direction'],
  [/^(해시태그|태그|아래\s*한\s*줄)$/, 'dialogue'],
  [/^(출처|출처\s*표기|사진\s*출처)$/, 'action'],
  [/^(사진|그림|이미지|이미지\s*메모)$/, 'productionNotes'],
]
const fieldOf = (k: string) => KEYS.find(([re]) => re.test(k.trim()))?.[1]

const add = (cur: string, v: string, sep = '\n') => (cur ? `${cur}${sep}${v}` : v)

/** 페이지 본문 블록 → 장 구성·캡션 */
export function parseInbox(blocks: InboxBlock[]): InboxDoc {
  const doc: InboxDoc = { meta: [], slides: [], caption: '', hashtags: [], designNotes: [] }
  let section: 'top' | 'slides' | 'caption' | 'design' | 'other' = 'top'
  let slide: InboxSlide | undefined
  const captionParts: string[] = []
  const smallOf = new Map<InboxSlide, string>()

  for (const b of blocks) {
    const text = lines(b.text)
    if (b.kind === 'h1' || b.kind === 'h2' || b.kind === 'h3') {
      const m = text.match(SLIDE_HEAD)
      if (m) {
        slide = { no: Number(m[1]), label: m[2].trim(), item: emptyItem() }
        doc.slides.push(slide)
        section = 'slides'
        continue
      }
      slide = undefined
      section = /캡션/.test(text) ? 'caption' : /디자인/.test(text) ? 'design' : /슬라이드|장\s*구성|카드\s*구성/.test(text) ? 'slides' : 'other'
      continue
    }
    if (!text) continue
    if (section === 'top') {
      if (b.kind === 'li' || b.kind === 'p') doc.meta.push(text)
      continue
    }
    if (section === 'caption') {
      captionParts.push(text)
      continue
    }
    if (section === 'design') {
      doc.designNotes.push(text)
      continue
    }
    if (section === 'slides' && slide) {
      const kv = text.match(/^([^:：\n]{1,12})\s*[:：]\s*([\s\S]*)$/)
      const f = kv ? fieldOf(kv[1]) : undefined
      if (kv && f) {
        const v = kv[2].trim()
        if (f === 'small') smallOf.set(slide, add(smallOf.get(slide) ?? '', v))
        else slide.item[f] = add(slide.item[f], v)
      } else {
        // 모르는 칸은 버리지 않고 '확인 필요'에
        slide.item.adaptationNotes = add(slide.item.adaptationNotes, text)
      }
    }
  }

  // '작은 문구': 표지는 부제가 비어 있으면 부제로, 본문 장은 아래 한 줄(태그)이 비어 있으면 거기로
  for (const s of doc.slides) {
    const small = smallOf.get(s)
    if (!small) continue
    if (!s.item.narration && s.no === 1) s.item.narration = small
    else if (!s.item.dialogue && s.no !== 1) s.item.dialogue = small
    else s.item.adaptationNotes = add(s.item.adaptationNotes, `작은 문구: ${small}`)
  }
  doc.slides.sort((a, b) => a.no - b.no)

  // 캡션: 해시태그만 있는 줄은 해시태그로 빼고 나머지는 문단 그대로
  const tagLine = (t: string) => /^(\s*#[^\s#]+)+\s*$/.test(t)
  const tags: string[] = []
  const body: string[] = []
  for (const part of captionParts)
    if (tagLine(part)) tags.push(...part.trim().split(/\s+/).map((x) => x.replace(/^#/, '')))
    else body.push(part)
  doc.caption = body.join('\n\n').trim()
  doc.hashtags = [...new Set(tags)].filter(Boolean)
  return doc
}

/** 페이지 속성으로 원문 메모 만들기 (작업실 '원문 메모'에 그대로 보관된다) */
export function inboxMemo(p: { title: string; animal?: string; source?: string; link?: string; instagram?: string; memo?: string; rights?: string; notionUrl?: string }, doc?: InboxDoc) {
  return [
    `[수집함 소재] ${p.title}`,
    p.animal && `동물: ${p.animal}`,
    p.source && `출처: ${p.source}`,
    p.link && `링크: ${p.link}`,
    p.instagram && `인스타그램: ${p.instagram}`,
    p.rights && `사진 이용권: ${p.rights}`,
    p.memo && `메모: ${p.memo}`,
    ...(doc?.meta.length ? ['', ...doc.meta.map((m) => `- ${m}`)] : []),
    p.notionUrl && `\n노션: ${p.notionUrl}`,
  ]
    .filter((x): x is string => typeof x === 'string' && x !== '')
    .join('\n')
}
