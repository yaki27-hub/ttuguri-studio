/*
 * 기획 JSON 가져오기 (명세 6.1, schema_version 1)
 *
 * ChatGPT·노션에서 만든 기획을 붙여넣기·파일로 받아 검증하고, 스튜디오 편으로 옮길 수 있는 PlanDraft로 바꾼다.
 * 가져오기만으로 AI 호출·외부 다운로드·게시를 하지 않는다. 원문은 고치지 않고, 오류는 위치(경로)와 이유를 돌려준다.
 * 노션 수집함 페이지도 같은 PlanDraft로 바꿔(inboxToPlan) 한 경로(lib/work/draftCreate.ts)로 편을 만든다.
 */
import type { InboxDoc } from './inboxParse'

export type PlanChannel = 'animal_news' | 'toon'
export type FactStatus = 'unverified' | 'partial' | 'verified'
export type RightsStatus = 'unknown' | 'allowed' | 'illustration' | 'denied'
export type MediaOrigin = 'external' | 'ai' | 'own' | 'illustration'
export type PlanFormat =
  | 'ANIMAL_REEL_PHOTO'
  | 'ANIMAL_MINI_STORY'
  | 'ANIMAL_FACT'
  | 'ANIMAL_EMOTIONAL'
  | 'ANIMAL_ORIGINAL_AI'
  | 'TOON_SINGLE'
  | 'TOON_COMIC'
  | 'TOON_REEL'

export const PLAN_FORMATS: PlanFormat[] = ['ANIMAL_REEL_PHOTO', 'ANIMAL_MINI_STORY', 'ANIMAL_FACT', 'ANIMAL_EMOTIONAL', 'ANIMAL_ORIGINAL_AI', 'TOON_SINGLE', 'TOON_COMIC', 'TOON_REEL']
const CHANNELS: PlanChannel[] = ['animal_news', 'toon']
const FACTS: FactStatus[] = ['unverified', 'partial', 'verified']
const RIGHTS: RightsStatus[] = ['unknown', 'allowed', 'illustration', 'denied']
const ORIGINS: MediaOrigin[] = ['external', 'ai', 'own', 'illustration']
const ROLES = ['cover', 'story', 'fact', 'content', 'twist', 'question', 'ending', 'outro', 'panel'] as const

/** 포맷별 장 수 (명세 5.1·5.2) */
export const FORMAT_CARDS: Record<PlanFormat, [number, number]> = {
  ANIMAL_REEL_PHOTO: [1, 6],
  ANIMAL_MINI_STORY: [3, 5],
  ANIMAL_FACT: [1, 3],
  // 고양이판 9장 공식(7~10장)을 담으려고 10장까지 (2027.1)
  ANIMAL_EMOTIONAL: [5, 10],
  ANIMAL_ORIGINAL_AI: [1, 6],
  TOON_SINGLE: [1, 1],
  TOON_COMIC: [2, 4],
  TOON_REEL: [1, 8],
}

/** 사진 이용권: 기획 JSON 값 ↔ 노션 '사진 이용권' 선택지 (노션 값은 그대로 보존) */
export const RIGHTS_LABEL: Record<RightsStatus, string> = { unknown: '확인 전', allowed: '공식 사용 허용', illustration: '재현 일러스트', denied: '사용 불가' }
export const rightsFromLabel = (s: string): RightsStatus => (Object.entries(RIGHTS_LABEL).find(([, v]) => v === s)?.[0] as RightsStatus) ?? 'unknown'

export const LIMITS = { maxBytes: 512 * 1024, maxDrafts: 30, maxCards: 10, maxText: 2000, maxCaption: 2200, maxTags: 30, maxCandidates: 10, maxMedia: 10, maxClaims: 20 }

export interface PlanMedia {
  slot: string
  origin: MediaOrigin
  sourceUrl: string | null
  credit: string | null
  rights: RightsStatus
  evidence: string | null
  ai: boolean
}

export interface PlanCard {
  role: string
  headline: string
  body: string
  slot: string | null
  alt: string
  /** 선택: 강조 단어 · 출처 표기 · 해시태그 · 이미지 메모 (스튜디오 장 칸과 같은 뜻) */
  emphasis: string
  credit: string
  tags: string
  imageNote: string
  /** 확인 필요·기타 메모 */
  adaptation?: string
}

export interface PlanDraft {
  channel: PlanChannel
  draftKey: string | null
  source: { url: string | null; publisher: string | null; publishedAt: string | null; collectedAt: string | null; notionPageId: string | null; notionUrl?: string; instagram?: string; photoUrl?: string }
  fact: { status: FactStatus; claims: { claim: string; evidence: string[]; confidence: string; notes: string }[] }
  media: PlanMedia[]
  candidates: string[]
  headline: string
  format: PlanFormat
  cards: PlanCard[]
  caption: string
  hashtags: string[]
  /** seonbi: false → 이 편은 선비 없이 (민트 디자인) */
  noSeonbi?: boolean
  /** host: "all" → 이 편은 모든 장 그림에 진행자가 나온다 */
  hostAll?: boolean
  imagePrompts: string[]
  notes: string
  /** 원문 메모 (편의 원문으로 그대로 보존) */
  memo: string
  title: string
  /** 노션 '사진 이용권' 원래 라벨 (있으면 그대로 보존) */
  rightsLabel?: string
}

export interface PlanIssue {
  /** 몇 번째 기획 (0부터) — 파일 전체 오류는 -1 */
  index: number
  /** 예: cards[2].headline */
  path: string
  message: string
}

export interface PlanParse {
  drafts: { index: number; draft?: PlanDraft; issues: PlanIssue[]; raw: unknown }[]
  /** JSON 자체 오류 (줄·칸 포함) */
  fatal?: PlanIssue
}

/* ───────── URL 정규화 · 중복 키 ───────── */

const TRACKING = /^(utm_|fbclid$|gclid$|igsh$|igshid$|si$|ref$|ref_src$|mc_)/i

/** 같은 원문인지 비교용: 스킴·www·끝 슬래시·추적 파라미터·해시를 뺀다. 인스타는 /p|reel/ID 만 */
export function normalizeUrl(u: string | null | undefined): string {
  if (!u) return ''
  let x: URL
  try {
    x = new URL(u.trim())
  } catch {
    return ''
  }
  if (!/^https?:$/.test(x.protocol)) return ''
  const host = x.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '')
  if (/(^|\.)instagram\.com$/.test(host)) {
    const m = x.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/)
    if (m) return `instagram.com/p/${m[2]}`
  }
  const params = [...x.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b))
  const q = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : ''
  return `${host}${x.pathname.replace(/\/+$/, '')}${q}`
}

export const normPageId = (id: string | null | undefined) => (id ? id.replace(/-/g, '').toLowerCase() : '')

/** 기획 하나의 중복 판단 키 (강한 증거만: draft_key · 노션 페이지 · 원문 URL · 사진 원본 URL) */
export function dedupeKeys(d: Pick<PlanDraft, 'channel' | 'draftKey' | 'source' | 'media'>): string[] {
  const keys = [
    d.draftKey && `draft:${d.channel}:${d.draftKey}`,
    d.source.notionPageId && `notion:${normPageId(d.source.notionPageId)}`,
    normalizeUrl(d.source.url) && `url:${d.channel}:${normalizeUrl(d.source.url)}`,
    normalizeUrl(d.source.instagram) && `url:${d.channel}:${normalizeUrl(d.source.instagram)}`,
  ]
  return [...new Set(keys.filter((x): x is string => !!x))]
}

/* ───────── 검증 ───────── */

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

class Check {
  issues: PlanIssue[] = []
  constructor(private index: number) {}
  err(path: string, message: string) {
    this.issues.push({ index: this.index, path, message })
  }
  str(o: Obj, key: string, path: string, opt: { required?: boolean; max?: number; nullable?: boolean } = {}): string | null {
    const v = o[key]
    if (v === undefined || v === null) {
      if (opt.required) this.err(path, '필수 항목이에요.')
      return opt.nullable ? null : ''
    }
    if (typeof v !== 'string') {
      this.err(path, `글자(문자열)여야 해요. 지금은 ${Array.isArray(v) ? '배열' : typeof v}`)
      return opt.nullable ? null : ''
    }
    const max = opt.max ?? LIMITS.maxText
    if (v.length > max) this.err(path, `${max}자 이하여야 해요. 지금 ${v.length}자`)
    if (opt.required && !v.trim()) this.err(path, '비어 있어요.')
    return v
  }
  url(o: Obj, key: string, path: string): string | null {
    const v = this.str(o, key, path, { nullable: true, max: 2048 })
    if (v && !normalizeUrl(v)) this.err(path, 'http(s) 주소가 아니에요.')
    return v || null
  }
  date(o: Obj, key: string, path: string): string | null {
    const v = this.str(o, key, path, { nullable: true, max: 40 })
    if (v && Number.isNaN(Date.parse(v))) this.err(path, '날짜 형식이 아니에요 (예: 2026-12-16).')
    return v || null
  }
  oneOf<T extends string>(o: Obj, key: string, path: string, list: readonly T[], fallback: T, required = false): T {
    const v = o[key]
    if (v === undefined || v === null) {
      if (required) this.err(path, `필수 항목이에요. (${list.join(' / ')})`)
      return fallback
    }
    if (typeof v !== 'string' || !list.includes(v as T)) {
      this.err(path, `허용 값이 아니에요: ${JSON.stringify(v)} → ${list.join(' / ')}`)
      return fallback
    }
    return v as T
  }
  arr(o: Obj, key: string, path: string, max: number): unknown[] {
    const v = o[key]
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) {
      this.err(path, '배열([ ])이어야 해요.')
      return []
    }
    if (v.length > max) this.err(path, `최대 ${max}개예요. 지금 ${v.length}개`)
    return v.slice(0, max)
  }
  strings(o: Obj, key: string, path: string, max: number, maxLen = 300): string[] {
    return this.arr(o, key, path, max).flatMap((x, i) => {
      if (typeof x !== 'string') {
        this.err(`${path}[${i}]`, '글자여야 해요.')
        return []
      }
      if (x.length > maxLen) this.err(`${path}[${i}]`, `${maxLen}자 이하여야 해요.`)
      return [x]
    })
  }
}

/** 한 기획 객체 검증 → PlanDraft (오류가 있어도 읽을 수 있는 만큼 채워 돌려준다) */
export function validatePlan(raw: unknown, index = 0): { draft?: PlanDraft; issues: PlanIssue[] } {
  const c = new Check(index)
  if (!isObj(raw)) {
    c.err('', '기획은 { } 객체여야 해요.')
    return { issues: c.issues }
  }
  const sv = raw.schema_version
  if (sv === undefined) c.err('schema_version', '필수 항목이에요. (1)')
  else if (sv !== 1) c.err('schema_version', `지원하는 버전은 1이에요. 지금 ${JSON.stringify(sv)}`)
  const channel = c.oneOf(raw, 'channel', 'channel', CHANNELS, 'animal_news', true)
  const draftKey = c.str(raw, 'draft_key', 'draft_key', { nullable: true, max: 120 })
  if (draftKey && !/^[\w.:-]{1,120}$/.test(draftKey)) c.err('draft_key', '영문·숫자·-_.: 만 쓸 수 있어요.')

  const so = isObj(raw.source) ? raw.source : {}
  if (raw.source !== undefined && raw.source !== null && !isObj(raw.source)) c.err('source', '{ } 객체여야 해요.')
  const source = {
    url: c.url(so, 'url', 'source.url'),
    publisher: c.str(so, 'publisher', 'source.publisher', { nullable: true, max: 200 }),
    publishedAt: c.date(so, 'published_at', 'source.published_at'),
    collectedAt: c.date(so, 'collected_at', 'source.collected_at'),
    notionPageId: c.str(so, 'notion_page_id', 'source.notion_page_id', { nullable: true, max: 40 }),
  }
  if (source.notionPageId && !/^[0-9a-f]{32}$/i.test(normPageId(source.notionPageId))) c.err('source.notion_page_id', '노션 페이지 ID(32자리 16진수)가 아니에요.')
  if (channel === 'animal_news' && !source.url && !source.notionPageId) c.err('source.url', '어쩌다발견 기획은 원문 주소나 노션 페이지 ID가 있어야 해요.')

  const fo = isObj(raw.factcheck) ? raw.factcheck : {}
  const fact = {
    status: c.oneOf(fo, 'status', 'factcheck.status', FACTS, 'unverified'),
    claims: c.arr(fo, 'claims', 'factcheck.claims', LIMITS.maxClaims).flatMap((x, i) => {
      const p = `factcheck.claims[${i}]`
      if (!isObj(x)) {
        c.err(p, '{ } 객체여야 해요.')
        return []
      }
      return [{ claim: c.str(x, 'claim', `${p}.claim`, { required: true, max: 500 }) ?? '', evidence: c.strings(x, 'evidence_urls', `${p}.evidence_urls`, 10, 2048), confidence: c.str(x, 'confidence', `${p}.confidence`, { max: 40 }) ?? '', notes: c.str(x, 'notes', `${p}.notes`, { max: 500 }) ?? '' }]
    }),
  }

  const media = c.arr(raw, 'media', 'media', LIMITS.maxMedia).flatMap((x, i): PlanMedia[] => {
    const p = `media[${i}]`
    if (!isObj(x)) {
      c.err(p, '{ } 객체여야 해요.')
      return []
    }
    const origin = c.oneOf(x, 'origin', `${p}.origin`, ORIGINS, 'external')
    const ai = x.is_ai_generated === undefined ? origin === 'ai' : x.is_ai_generated === true
    if (x.is_ai_generated !== undefined && typeof x.is_ai_generated !== 'boolean') c.err(`${p}.is_ai_generated`, 'true / false 여야 해요.')
    if (origin === 'ai' && !ai) c.err(`${p}.is_ai_generated`, 'origin 이 ai 이면 true 여야 해요.')
    if (origin === 'external' && ai) c.err(`${p}.origin`, 'AI 생성 이미지를 실제 사진(external)으로 둘 수 없어요.')
    return [
      {
        slot: c.str(x, 'asset_slot', `${p}.asset_slot`, { max: 40 }) || `slot${i + 1}`,
        origin,
        sourceUrl: c.url(x, 'source_url', `${p}.source_url`),
        credit: c.str(x, 'credit', `${p}.credit`, { nullable: true, max: 200 }),
        rights: c.oneOf(x, 'rights_status', `${p}.rights_status`, RIGHTS, origin === 'external' ? 'unknown' : 'allowed'),
        evidence: c.str(x, 'rights_evidence', `${p}.rights_evidence`, { nullable: true, max: 1000 }),
        ai,
      },
    ]
  })

  const candidates = c.strings(raw, 'headline_candidates', 'headline_candidates', LIMITS.maxCandidates, 120)
  const format = c.oneOf(raw, 'format', 'format', PLAN_FORMATS, channel === 'toon' ? 'TOON_COMIC' : 'ANIMAL_MINI_STORY', true)
  if (channel === 'toon' && format.startsWith('ANIMAL')) c.err('format', '뚜구리툰 채널에는 TOON_ 포맷을 써요.')
  if (channel === 'animal_news' && format.startsWith('TOON')) c.err('format', '어쩌다발견 채널에는 ANIMAL_ 포맷을 써요.')

  const cardsRaw = raw.cards
  if (!Array.isArray(cardsRaw)) c.err('cards', '필수 항목이에요. 장 목록 [ ] 이 필요해요.')
  const cards = c.arr(raw, 'cards', 'cards', LIMITS.maxCards).flatMap((x, i): PlanCard[] => {
    const p = `cards[${i}]`
    if (!isObj(x)) {
      c.err(p, '{ } 객체여야 해요.')
      return []
    }
    const role = c.oneOf(x, 'role', `${p}.role`, ROLES, i === 0 ? 'cover' : 'story')
    const card: PlanCard = {
      role,
      headline: c.str(x, 'headline', `${p}.headline`, { max: 120 }) ?? '',
      body: c.str(x, 'body', `${p}.body`, { max: 600 }) ?? '',
      slot: c.str(x, 'asset_slot', `${p}.asset_slot`, { nullable: true, max: 40 }),
      alt: c.str(x, 'alt', `${p}.alt`, { max: 500 }) ?? '',
      emphasis: c.str(x, 'emphasis', `${p}.emphasis`, { max: 60 }) ?? '',
      credit: c.str(x, 'credit', `${p}.credit`, { max: 200 }) ?? '',
      tags: c.str(x, 'tags', `${p}.tags`, { max: 200 }) ?? '',
      imageNote: c.str(x, 'image_note', `${p}.image_note`, { max: 500 }) ?? '',
    }
    if (!card.headline.trim() && !card.body.trim()) c.err(p, '제목(headline)이나 본문(body) 중 하나는 있어야 해요.')
    if (card.slot && media.length && !media.some((m) => m.slot === card.slot)) c.err(`${p}.asset_slot`, `media 에 없는 자리예요: ${card.slot}`)
    return [card]
  })
  if (Array.isArray(cardsRaw)) {
    const [lo, hi] = FORMAT_CARDS[format]
    if (cards.length < lo || cards.length > hi) c.err('cards', `${format}은(는) ${lo === hi ? `${lo}장` : `${lo}~${hi}장`}이에요. 지금 ${cards.length}장`)
  }

  const headline = c.str(raw, 'selected_headline', 'selected_headline', { max: 120 }) || cards[0]?.headline || candidates[0] || ''
  const caption = c.str(raw, 'caption', 'caption', { max: LIMITS.maxCaption }) ?? ''
  const hashtags = c.strings(raw, 'hashtags', 'hashtags', LIMITS.maxTags, 60).map((t) => t.replace(/^#/, '').trim()).filter(Boolean)
  const imagePrompts = c.strings(raw, 'image_prompts', 'image_prompts', LIMITS.maxCards, 2000)
  const notes = c.str(raw, 'notes', 'notes', { max: LIMITS.maxText }) ?? ''
  if (raw.seonbi !== undefined && typeof raw.seonbi !== 'boolean') c.err('seonbi', 'true / false 여야 해요.')
  if (raw.host !== undefined && raw.host !== 'all' && raw.host !== 'last') c.err('host', '"all"(모든 장에 진행자) 또는 "last"(끝 두 장에만) 여야 해요.')
  const approval = raw.approval_status
  if (approval !== undefined && approval !== 'draft') c.err('approval_status', '가져오기는 항상 draft(초안)로 시작해요. 승인은 스튜디오 검수에서 해요.')

  const draft: PlanDraft = {
    channel,
    draftKey: draftKey || null,
    source,
    fact,
    media,
    candidates: candidates.length ? candidates : headline ? [headline] : [],
    headline,
    format,
    cards,
    caption,
    hashtags,
    ...(raw.seonbi === false && raw.host !== 'all' ? { noSeonbi: true } : {}),
    ...(raw.host === 'all' ? { hostAll: true } : {}),
    imagePrompts,
    notes,
    memo: '',
    title: (headline || source.publisher || '기획 가져오기').replace(/\s*\n\s*/g, ' ').slice(0, 60),
  }
  draft.memo = planMemo(draft)
  return { draft, issues: c.issues }
}

/** JSON 오류 위치 (줄·칸) */
function jsonError(text: string, e: Error): PlanIssue {
  const m = e.message.match(/position (\d+)/) ?? e.message.match(/at (\d+)/)
  if (m) {
    const pos = Number(m[1])
    const before = text.slice(0, pos)
    const line = before.split('\n').length
    const col = pos - before.lastIndexOf('\n')
    return { index: -1, path: `${line}번째 줄 ${col}번째 칸`, message: `JSON 문법 오류: ${e.message}` }
  }
  return { index: -1, path: '', message: `JSON 문법 오류: ${e.message}` }
}

/** 붙여넣은 글 → 기획 목록. 객체 하나, 배열, { drafts: [...] } 를 받는다 */
export function parsePlanText(text: string): PlanParse {
  if (new TextEncoder().encode(text).length > LIMITS.maxBytes) return { drafts: [], fatal: { index: -1, path: '', message: `파일이 너무 커요 (최대 ${LIMITS.maxBytes / 1024}KB).` } }
  const t = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
  if (!t) return { drafts: [], fatal: { index: -1, path: '', message: '비어 있어요.' } }
  let data: unknown
  try {
    data = JSON.parse(t)
  } catch (e) {
    return { drafts: [], fatal: jsonError(t, e as Error) }
  }
  const list = Array.isArray(data) ? data : isObj(data) && Array.isArray(data.drafts) ? data.drafts : [data]
  if (list.length > LIMITS.maxDrafts) return { drafts: [], fatal: { index: -1, path: '', message: `한 번에 ${LIMITS.maxDrafts}개까지 가져올 수 있어요. 지금 ${list.length}개` } }
  const drafts = list.map((raw, index) => ({ index, raw, ...validatePlan(raw, index) }))
  // 같은 붙여넣기 안에서의 중복
  const seen = new Map<string, number>()
  for (const d of drafts) {
    if (!d.draft) continue
    for (const k of dedupeKeys(d.draft)) {
      const first = seen.get(k)
      if (first !== undefined) d.issues.push({ index: d.index, path: k.startsWith('draft') ? 'draft_key' : 'source', message: `${first + 1}번째 기획과 같은 소재예요 (${k.split(':')[0]}).` })
      else seen.set(k, d.index)
    }
  }
  return { drafts }
}

/** 편의 원문 메모: 기획의 출처·사실 확인·사진 권리를 사람이 읽을 수 있게 그대로 남긴다 */
export function planMemo(d: PlanDraft) {
  const fact = { unverified: '확인 전', partial: '일부 확인', verified: '확인 완료' }[d.fact.status]
  return [
    `[기획 가져오기] ${d.title}`,
    d.draftKey && `기획 키: ${d.draftKey}`,
    d.source.url && `원문: ${d.source.url}`,
    d.source.publisher && `출처: ${d.source.publisher}`,
    d.source.publishedAt && `원문 날짜: ${d.source.publishedAt}`,
    d.source.collectedAt && `수집일: ${d.source.collectedAt}`,
    `사실 확인: ${fact}`,
    ...d.fact.claims.map((c) => `- 주장: ${c.claim} (${c.confidence || '확신도 없음'})${c.evidence.length ? ` 근거 ${c.evidence.join(' ')}` : ''}${c.notes ? ` — ${c.notes}` : ''}`),
    ...d.media.map((m) => `- 이미지 ${m.slot}: ${m.ai ? 'AI 생성' : { external: '외부 사진', ai: 'AI 생성', own: '직접 제작', illustration: '재현 일러스트' }[m.origin]} · 권리 ${RIGHTS_LABEL[m.rights]}${m.credit ? ` · ${m.credit}` : ''}${m.sourceUrl ? ` · ${m.sourceUrl}` : ''}${m.evidence ? ` · 증빙: ${m.evidence}` : ''}`),
    d.notes && `메모: ${d.notes}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** 이 기획의 대표 사진 권리 (외부 사진 중 가장 나쁜 값. 외부 사진이 없으면 직접 제작·AI라 허용) */
export function planRights(d: Pick<PlanDraft, 'media'>): RightsStatus {
  const ext = d.media.filter((m) => m.origin === 'external')
  if (!ext.length) return d.media.some((m) => m.origin === 'illustration') ? 'illustration' : d.media.length ? 'allowed' : 'unknown'
  for (const r of ['denied', 'unknown', 'illustration', 'allowed'] as RightsStatus[]) if (ext.some((m) => m.rights === r)) return r
  return 'unknown'
}

/* ───────── 노션 수집함 페이지 → PlanDraft ───────── */

export interface InboxItemLike {
  id: string
  url: string
  title: string
  rights: string
  source: string
  link: string
  instagram: string
  photo: string
  fact: boolean
  memo?: string
  animal?: string
}

export function inboxToPlan(item: InboxItemLike, doc: InboxDoc, memo: string): PlanDraft {
  const rights = rightsFromLabel(item.rights || '확인 전')
  const cards: PlanCard[] = doc.slides.map((s, i) => ({
    role: i === 0 ? 'cover' : 'story',
    headline: s.item.scene,
    body: s.item.narration,
    slot: null,
    alt: '',
    emphasis: s.item.direction,
    credit: s.item.action,
    tags: s.item.dialogue,
    imageNote: s.item.productionNotes,
    adaptation: s.item.adaptationNotes,
  }))
  const hook = cards[0]?.headline.trim() ?? ''
  return {
    channel: 'animal_news',
    draftKey: null,
    source: { url: item.link || null, publisher: item.source || null, publishedAt: null, collectedAt: null, notionPageId: item.id, notionUrl: item.url, instagram: item.instagram || undefined, photoUrl: item.photo || undefined },
    fact: { status: item.fact ? 'verified' : 'unverified', claims: [] },
    media: item.photo ? [{ slot: 'hero', origin: rights === 'illustration' ? 'illustration' : 'external', sourceUrl: item.photo, credit: item.source || null, rights, evidence: null, ai: false }] : [],
    candidates: hook ? [hook] : [],
    headline: hook,
    format: cards.length && cards.length <= 5 ? 'ANIMAL_MINI_STORY' : cards.length ? 'ANIMAL_EMOTIONAL' : 'ANIMAL_MINI_STORY',
    cards,
    caption: doc.caption,
    hashtags: doc.hashtags,
    imagePrompts: [],
    notes: doc.designNotes.length ? `디자인 메모 (수집함)\n${doc.designNotes.map((d) => `- ${d}`).join('\n')}` : '',
    memo,
    title: item.title.slice(0, 60),
    rightsLabel: item.rights || '확인 전',
  }
}

/** 샘플 (붙여넣기 칸 안내용 · 실제 뉴스 아님) */
export const PLAN_SAMPLE = {
  schema_version: 1,
  channel: 'animal_news',
  draft_key: 'example-candidate-001',
  source: { url: 'https://example.com/animal-story', publisher: '예시 출처', published_at: null, collected_at: null, notion_page_id: null },
  factcheck: { status: 'unverified', claims: [{ claim: '사진 속 동물의 실제 행동', evidence_urls: [], confidence: 'unconfirmed', notes: '예시; 확인 전' }] },
  media: [{ asset_slot: 'hero', origin: 'external', source_url: null, credit: null, rights_status: 'unknown', rights_evidence: null, is_ai_generated: false }],
  headline_candidates: ['제목 A', '제목 B', '제목 C'],
  selected_headline: '제목 A',
  format: 'ANIMAL_MINI_STORY',
  cards: [
    { role: 'cover', headline: '제목 A', body: '', asset_slot: 'hero', alt: '' },
    { role: 'story', headline: '', body: '사연을 사실 기반으로 작성', asset_slot: null, alt: '' },
    { role: 'ending', headline: '', body: '마무리 질문', asset_slot: null, alt: '' },
  ],
  caption: '사용자가 확인할 초안',
  hashtags: [],
  image_prompts: [],
  notes: '',
  approval_status: 'draft',
}
