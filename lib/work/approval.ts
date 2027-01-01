/*
 * 검수·승인 (명세 4.2 · 7.2 · 9.2)
 *
 * 승인은 '지금 내용'의 지문(contentRev)에 묶인다. 승인 뒤 글·사진·출처·템플릿·캡션·대체텍스트가 바뀌면
 * 지문이 달라져 승인이 자동으로 풀린다 (다시 검수 → 다시 승인, 번호 v+1).
 * 게시용 최종 출력은 승인된 지금 내용만. 초안 미리보기·기존 게시 패키지 ZIP은 그대로 둔다.
 *
 * 자동으로 막는 것(사람이 체크해도 승인 불가):
 *   - 외부 사진을 쓰는데 사진 이용권이 확인 전·사용 불가
 *   - 어쩌다발견 소재인데 사실 확인이 끝나지 않음
 *   - 외부 사진 허가는 있는데 출처 표기가 없음
 *   - AI 생성·재현 이미지인데 그렇다는 표시가 글·캡션 어디에도 없음 (캡션이 있으면 끝에 자동으로 붙는다)
 *   - 완성본 PNG가 없거나 예전 글 기준 (사이트가 그리는 템플릿)
 * 이 모듈은 DOM을 쓰지 않는다 (단위 테스트 가능).
 */
import { hashText, type SlideImageState } from './cardSync'
import { finalCaption } from './zip'
import type { PlanMedia, MediaOrigin } from './plan'
import type { Episode, Panel, Publication, Slide } from './types'

export interface ReviewInput {
  ep: Episode
  panels: Panel[]
  slides: Slide[]
  pub?: Publication
  /** 장마다 완성본 PNG 상태 (cardSyncRows). 사이트가 그리지 않는 템플릿이면 비워 둔다 */
  images?: SlideImageState[]
}

/** 승인 대상 내용 지문 (승인 기록 자체·저장 시각은 빼고) */
export function contentRev({ ep, panels, slides, pub }: Omit<ReviewInput, 'images'>): string {
  const ps = [...panels].sort((a, b) => a.order - b.order)
  const ss = [...slides].sort((a, b) => a.order - b.order)
  return hashText(
    JSON.stringify([
      ep.title,
      ep.contentType ?? 'instatoon',
      ep.cardDesign ?? '',
      ep.cardTypo ?? null,
      ep.photoRights ?? '',
      ep.factStatus ?? '',
      ep.media ?? [],
      ps.map((p) => [p.id, p.scene, p.narration, p.direction, p.dialogue, p.action, p.cast?.map((c) => [c.name, c.dialogue]) ?? [], p.assetId ?? '', p.cardTypo ?? null]),
      ss.map((s) => [s.panelIds, s.assetId ?? '', s.altText]),
      pub ? finalCaption(pub) : '',
    ]),
  )
}

export type ReviewCheckId = 'fact' | 'rights' | 'ai' | 'read' | 'text' | 'identity'

export const REVIEW_CHECKS: { id: ReviewCheckId; label: string }[] = [
  { id: 'fact', label: '원문 링크와 직접 확인한 사실이 일치하고, 확인 안 된 사실을 단정하지 않았어요' },
  { id: 'rights', label: '외부 사진의 사용 허가·범위·증빙을 확인했어요 (출처 표기만으로 허가를 대신하지 않음)' },
  { id: 'ai', label: 'AI 생성·재현 이미지가 실제 사진이나 실화로 오인되지 않게 표시했어요' },
  { id: 'read', label: '글자 가독성(줄바꿈·대비·안전 영역)과 장 순서·크기를 확인했어요' },
  { id: 'text', label: '캡션·출처·해시태그·대체텍스트를 확인했어요' },
  { id: 'identity', label: '템플릿·채널 정체성이 맞고, 중복 소재는 의도한 재발행이에요' },
]

const ORIGIN_LABEL: Record<MediaOrigin, string> = { external: '외부 사진', ai: 'AI 생성', own: '직접 제작', illustration: '재현 일러스트' }
export { ORIGIN_LABEL }

/** 어쩌다발견(동물 뉴스) 소재인지: 수집함·기획 JSON에서 왔거나 동물 템플릿 */
export const isAnimalNews = (ep: Episode) => !!ep.inboxPageId || !!ep.planFormat?.startsWith('ANIMAL') || ep.cardDesign === 'animal' || ep.cardDesign === 'animal_reel'

/**
 * 이 편 이미지의 출처. 편에서 직접 고른 값(media slot 'all') → 기획 media → 기본값
 * 기본값: 수집함·기획 JSON 소재는 외부 사진, 그 밖의 카드뉴스는 AI 그림(Gemini), 인스타툰은 직접 제작
 */
export function imageOrigin(ep: Episode): MediaOrigin {
  const m = ep.media ?? []
  const own = m.find((x) => x.slot === 'all')
  if (own) return own.origin
  if (m.some((x) => x.origin === 'external')) return 'external'
  if (m.some((x) => x.ai || x.origin === 'ai')) return 'ai'
  if (m.some((x) => x.origin === 'illustration')) return 'illustration'
  if (m.some((x) => x.origin === 'own')) return 'own'
  if (ep.inboxPageId || ep.draftKey) return 'external'
  return ep.contentType === 'cardnews' ? 'ai' : 'own'
}

/** 편 전체 이미지 출처를 직접 정한 media (다른 자리 정보는 보존) */
export function withOrigin(media: PlanMedia[] | undefined, origin: MediaOrigin): PlanMedia[] {
  const rest = (media ?? []).filter((x) => x.slot !== 'all')
  return [...rest, { slot: 'all', origin, sourceUrl: null, credit: null, rights: origin === 'external' ? 'unknown' : 'allowed', evidence: null, ai: origin === 'ai' }]
}

/** AI 그림을 섞어 썼다는 표시를 담는 자리 (편 전체 출처 'all'과 따로 둔다) */
const AI_MIX_SLOT = 'ai-mix'

/** 가져온 사진이 주인데 AI로 만든 그림도 섞어 썼는지 */
export const hasAiMix = (ep: Episode) => (ep.media ?? []).some((m) => m.slot !== 'all' && (m.ai || m.origin === 'ai'))

/** 'AI 그림도 섞어 썼어요' 켜고 끄기 (다른 자리 정보는 보존) */
export function withAiMix(media: PlanMedia[] | undefined, on: boolean): PlanMedia[] {
  const rest = (media ?? []).filter((x) => x.slot !== AI_MIX_SLOT)
  return on ? [...rest, { slot: AI_MIX_SLOT, origin: 'ai', sourceUrl: null, credit: null, rights: 'allowed', evidence: null, ai: true }] : rest
}

export const AI_NOTE = '*본 콘텐츠는 AI 생성 이미지를 활용했습니다.'
const ILLUST_NOTE = '*이미지는 재현 일러스트입니다.'

/**
 * 캡션 맨 끝에 붙일 이미지 표기. 그림이 들어간 편에만 붙는다.
 *   - 가져온 사진: "사진 @계정" (media에 적힌 권리자)
 *   - AI 생성(전부든 섞어 썼든): AI 생성 이미지 문구
 *   - 재현 일러스트: 재현 일러스트 문구
 * 캡션에 이미 같은 내용이 있으면 빼고 돌려준다.
 */
export function imageNote(ep: Episode, panels: Panel[], caption = ''): string[] {
  if (!panels.some((p) => !!p.assetId)) return []
  const origin = imageOrigin(ep)
  const out: string[] = []
  if (origin === 'external') {
    const credits = [...new Set((ep.media ?? []).filter((m) => m.origin === 'external' && m.credit?.trim()).map((m) => m.credit!.trim().replace(/^사진\s*/, '')))].filter((c) => c && !caption.includes(c))
    if (credits.length) out.push(`사진 ${credits.join(', ')}`)
  }
  if ((origin === 'ai' || (origin === 'external' && hasAiMix(ep))) && !/AI\s*(로\s*)?생성/i.test(caption)) out.push(AI_NOTE)
  if (origin === 'illustration' && !/재현\s*일러스트/.test(caption)) out.push(ILLUST_NOTE)
  return out
}

const AI_MARK = /(AI|인공지능|생성\s*이미지|생성형|재현|일러스트|그림으로\s*재구성|이미지는\s*연출)/i

export interface Blocker {
  id: string
  message: string
}

export interface Review {
  rev: string
  approved: boolean
  /** 승인했었지만 그 뒤 내용이 바뀜 */
  staleApproval: boolean
  blockers: Blocker[]
  /** 이 편에 필요한 체크 항목 */
  required: ReviewCheckId[]
  origin: MediaOrigin
  hasImages: boolean
}

export function review(input: ReviewInput): Review {
  const { ep, panels, slides, pub, images } = input
  const rev = contentRev(input)
  const origin = imageOrigin(ep)
  const hasImages = panels.some((p) => !!p.assetId)
  const external = hasImages && origin === 'external'
  const animal = isAnimalNews(ep)
  const blockers: Blocker[] = []

  if (external && ['확인 전', '사용 불가', ''].includes(ep.photoRights ?? '')) blockers.push({ id: 'rights', message: `사진 이용권이 ‘${ep.photoRights || '확인 전'}’이에요. 허가·라이선스를 확인하기 전에는 외부 사진을 게시용으로 내보낼 수 없어요. 직접 제작·재현 이미지로 바꾸거나 이용권을 확인하세요.` })
  if (external && ep.photoRights === '재현 일러스트') blockers.push({ id: 'rights', message: '사진 이용권이 ‘재현 일러스트’인데 이미지 출처가 외부 사진이에요. 이미지 출처를 바꾸거나 그림으로 교체하세요.' })
  if (animal && ep.factStatus && ep.factStatus !== 'verified') blockers.push({ id: 'fact', message: `사실 확인이 ‘${ep.factStatus === 'partial' ? '일부 확인' : '확인 전'}’이에요. 원문과 대조한 뒤 ‘확인 완료’로 바꿔야 내보낼 수 있어요.` })
  if (animal && ep.inboxPageId && !ep.factStatus) blockers.push({ id: 'fact', message: '사실 확인 상태가 없어요. 원문과 대조한 뒤 ‘확인 완료’로 표시하세요.' })
  if (external && ep.photoRights === '공식 사용 허용') {
    const credited = panels.some((p) => p.action.trim()) || (ep.media ?? []).some((m) => m.origin === 'external' && m.credit?.trim())
    if (!credited) blockers.push({ id: 'credit', message: '사진 출처(권리자) 표기가 없어요. 사진이 있는 장의 ‘출처’ 칸에 적어 주세요.' })
  }
  const aiLike = origin === 'ai' || origin === 'illustration' || (external && hasAiMix(ep))
  if (animal && hasImages && aiLike) {
    const text = [...panels.flatMap((p) => [p.scene, p.narration, p.action]), pub ? finalCaption(pub, { ep, panels }) : ''].join('\n')
    if (!AI_MARK.test(text)) blockers.push({ id: 'ai-label', message: `${ORIGIN_LABEL[origin === 'external' ? 'ai' : origin]} 이미지라는 표시가 없어요. 출처 칸이나 캡션에 ‘AI 생성 이미지’·‘재현 일러스트’처럼 적어 주세요.` })
  }
  if (images && images.length) {
    const bad = images.map((s, i) => (s === 'missing' || s === 'stale' ? i + 1 : 0)).filter(Boolean)
    if (bad.length) blockers.push({ id: 'png', message: `완성본 PNG가 없거나 예전 글 기준인 장: ${bad.join(', ')}장 — 이미지 단계에서 다시 만들어 주세요.` })
  }
  if (!slides.length || slides.some((s) => !s.assetId)) blockers.push({ id: 'slides', message: '게시 슬라이드 이미지가 비어 있어요.' })
  if (ep.contentType === 'cardnews' && slides.length && slides.length !== panels.length) blockers.push({ id: 'slides', message: `게시 슬라이드(${slides.length}장)와 장 수(${panels.length}장)가 달라요.` })

  const required: ReviewCheckId[] = ['read', 'text', 'identity']
  if (animal || ep.contentType === 'cardnews') required.unshift('fact')
  if (external) required.splice(1, 0, 'rights')
  if (hasImages && aiLike && animal) required.push('ai')

  const approved = !!ep.approval && ep.approval.rev === rev
  return { rev, approved, staleApproval: !!ep.approval && !approved, blockers, required, origin, hasImages }
}

/** 승인 가능한지 (막는 것 없음 + 필요한 체크 모두) */
export function canApprove(r: Review, checks: string[]) {
  return !r.blockers.length && r.required.every((c) => checks.includes(c))
}

/** 승인 기록 (번호는 이전 승인 다음) */
export function approvalFor(r: Review, checks: string[], prev?: Episode['approval'], at = new Date().toISOString()): NonNullable<Episode['approval']> {
  if (!canApprove(r, checks)) throw new Error('검수가 끝나지 않아 승인할 수 없어요.')
  return { rev: r.rev, at, checks: [...checks], no: (prev?.no ?? 0) + (prev?.rev === r.rev ? 0 : 1) }
}

/** 게시용 최종 출력 가드 (UI 우회 방지: 출력 함수가 직접 다시 확인한다) */
export function assertExportable(input: ReviewInput) {
  const r = review(input)
  if (!r.approved) throw new Error(r.staleApproval ? '승인 뒤 내용이 바뀌었어요. 다시 검수·승인해 주세요.' : '아직 승인하지 않은 편이에요.')
  if (r.blockers.length) throw new Error(r.blockers.map((b) => b.message).join(' / '))
  return r
}

/** 파일 이름: 날짜_채널_편ID_카드순번_v승인번호 (명세 9.1) */
export function exportName(ep: Episode, i: number, ext: string, date = new Date()) {
  const d = date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/-/g, '')
  const ch = isAnimalNews(ep) ? 'animal' : ep.contentType === 'cardnews' ? 'card' : 'toon'
  return `${d}_${ch}_${ep.id.replace(/-/g, '').slice(0, 6)}_${String(i + 1).padStart(2, '0')}_v${ep.approval?.no ?? 0}.${ext}`
}
