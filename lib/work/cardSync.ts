/*
 * 카드뉴스 장 글 ↔ 완성본 PNG ↔ 게시 슬라이드 ↔ 대체텍스트 맞추기
 *
 * 장 글(Panel)이 원본이다. PNG와 대체텍스트는 거기서 만든 결과물이라, 만들 때의 입력을 지문으로 남겨 두고
 * 지금 입력과 비교해 '최신인지'를 판단한다.
 *   Slide.renderKey : PNG를 만들 때의 지문 (장 글·그림·글자 디자인·템플릿·연재 이름·라벨·쪽 번호)
 *   Slide.altKey    : 대체텍스트를 쓸 때의 장 글 지문
 *   Slide.altAuto   : 자동으로 쓴 대체텍스트면 글이 바뀔 때 새로 쓰고, 직접 고친 것이면 경고만 한다
 */
import { brandOf, designOf } from './cardDesign'
import { categoryOf } from './cardCategory'
import { CARD_ROLE_LABEL, cardRole, cardSettings } from './cards'
import { typoAll } from './cardTypo'
import type { CardDesign, CharacterSettings, Episode, Panel, Slide } from './types'

/** 지문 (FNV-1a 32비트) — 같은 입력이면 같은 값 */
export function hashText(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export interface RenderCtx {
  design: CardDesign
  series: string
  label?: { text: string; color: string }
  ep?: Pick<Episode, 'cardTypo'>
}

/** 이 편이 쓰는 템플릿: 편에서 고른 것(동물 템플릿) → 없으면 설정의 카드뉴스 디자인 */
export const designOfEp = (ep: Pick<Episode, 'cardDesign'>, s: CharacterSettings): CardDesign => ep.cardDesign ?? designOf(cardSettings(s))

/** 이 편을 PNG로 그릴 때 쓰는 공통 값 (렌더·상태 판단이 같은 값을 쓰게 한곳에서) */
export function renderCtxOf(ep: Episode, s: CharacterSettings): RenderCtx {
  const cn = cardSettings(s)
  const cat = categoryOf(ep.cardCategory)
  return { design: designOfEp(ep, s), series: brandOf(cn).series || '어쩌다 발견', label: cat && { text: cat.label, color: cat.color }, ep }
}

/** 렌더 지문 버전: 그리는 방식(배치 계산)을 바꾸면 올려서 예전 PNG를 '다시 필요'로 만든다 */
const RENDER_V = 1

export function renderKeyOf(p: Panel, i: number, n: number, c: RenderCtx) {
  return hashText(
    JSON.stringify([
      RENDER_V,
      c.design,
      c.series,
      i === 0 ? c.label ?? null : null,
      p.scene,
      p.narration,
      p.direction,
      p.dialogue,
      p.action,
      p.assetId ?? '',
      i,
      n,
      typoAll(c.design, c.ep, p),
    ]),
  )
}

const flat = (t: string) => t.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()

/** 대체텍스트 지문: 화면에 읽히는 글(제목·본문·출처)만 */
export const altKeyOf = (p: Pick<Panel, 'scene' | 'narration' | 'action'>) => hashText(JSON.stringify([flat(p.scene), flat(p.narration), flat(p.action)]))

/** 장 글을 그대로 읽어 주는 대체텍스트 (AI 없이). 게시 문구 지시의 '그 장 글을 그대로 읽어 주는 문장'과 같은 결 */
export function altFromPanel(p: Pick<Panel, 'scene' | 'narration' | 'action'>, i: number, n: number) {
  const role = CARD_ROLE_LABEL[cardRole(i, n)]
  const parts = [flat(p.scene), flat(p.narration)].filter(Boolean)
  const src = flat(p.action)
  const body = parts.map((x) => (/[.!?…。]$/.test(x) ? x : `${x}.`)).join(' ')
  return `${i + 1}장 ${role}. ${body}${src && i > 0 ? ` 출처: ${src}.` : ''}`.trim()
}

const norm = (t: string) => t.replace(/[\s"'“”‘’「」.,!?…·]/g, '')

export type AltState = 'ok' | 'stale' | 'empty'

/** 대체텍스트가 지금 장 글 기준인지. 예전 데이터(지문 없음)는 제목이 들어 있는지로 판단 */
export function altState(s: Pick<Slide, 'altText' | 'altKey'>, p: Pick<Panel, 'scene' | 'narration' | 'action'>): AltState {
  if (!s.altText.trim()) return 'empty'
  if (s.altKey) return s.altKey === altKeyOf(p) ? 'ok' : 'stale'
  const title = norm(p.scene)
  if (!title) return 'ok'
  return norm(s.altText).includes(title) ? 'ok' : 'stale'
}

/** PNG를 새로 붙일 때의 대체텍스트: 자동으로 쓴 것(또는 비었거나 예전 데이터)은 지금 글로 새로, 직접 고친 것은 그대로 */
export function nextAlt(s: Pick<Slide, 'altText' | 'altKey' | 'altAuto'>, p: Panel, i: number, n: number): Pick<Slide, 'altText' | 'altKey' | 'altAuto'> {
  const st = altState(s, p)
  const key = altKeyOf(p)
  if (st === 'ok') return { altText: s.altText, altKey: key, altAuto: s.altAuto }
  if (st === 'stale' && s.altAuto === false) return { altText: s.altText, altKey: s.altKey, altAuto: false }
  return { altText: altFromPanel(p, i, n), altKey: key, altAuto: true }
}

/**
 * 게시 슬라이드 한 장의 상태
 *   fresh   : PNG가 지금 장 글·디자인 기준
 *   stale   : 글이나 디자인이 바뀌어 PNG를 다시 만들어야 함
 *   missing : PNG가 없음 (그림이 있으면 미리보기는 실시간 합성으로 보여 준다)
 *   final   : 피그마 완성본·직접 올린 이미지 (사이트가 그린 게 아니라 판단하지 않음)
 *   unknown : 지문이 없는 예전 PNG
 */
export type SlideImageState = 'fresh' | 'stale' | 'missing' | 'final' | 'unknown'

export function slideImageState(s: Pick<Slide, 'assetId' | 'renderKey'>, p: Panel | undefined, i: number, n: number, c: RenderCtx): SlideImageState {
  if (!s.assetId) return 'missing'
  if (!p) return 'unknown'
  if (p.assetIsFinal && p.assetId === s.assetId) return 'final'
  if (!s.renderKey) return 'unknown'
  return s.renderKey === renderKeyOf(p, i, n, c) ? 'fresh' : 'stale'
}

export interface CardSyncRow {
  slide?: Slide
  panel: Panel
  index: number
  image: SlideImageState
  alt: AltState
}

/** 장마다 (카드뉴스는 장 1개 = 슬라이드 1장) 지금 상태 */
export function cardSyncRows(panels: Panel[], slides: Slide[], c: RenderCtx): CardSyncRow[] {
  const n = panels.length
  return panels.map((p, i) => {
    const slide = slides.find((s) => s.panelIds.length === 1 && s.panelIds[0] === p.id)
    return {
      slide,
      panel: p,
      index: i,
      image: slide ? slideImageState(slide, p, i, n, c) : 'missing',
      alt: slide ? altState(slide, p) : 'empty',
    }
  })
}

export const SLIDE_STATE_LABEL: Record<SlideImageState, string> = {
  fresh: '최신',
  stale: '글·디자인이 바뀜 — PNG 다시 필요',
  missing: 'PNG 아직 없음',
  final: '완성본 이미지',
  unknown: '',
}
