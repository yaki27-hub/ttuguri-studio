/*
 * 카드뉴스 글자 디자인 (타이포그래피)
 *
 * 글자 칸 5개: 제목 · 부제(표지 본문) · 본문 · 출처 · 하단(해시태그·쪽수)
 * 속성: 글꼴 · 크기 · 굵기 · 자간 · 행간 · 글자색 · 강조색 · 정렬 (줄바꿈은 글 속 \n 그대로)
 *
 * 값은 모두 1080×1350 기준 px (행간은 글자 크기에 곱하는 배수).
 * 템플릿 기본값은 이 파일 이전에 cardRender.ts · app/work.css 에 하드코딩돼 있던 숫자를 그대로 옮긴 것이라
 * 아무것도 고치지 않은 편은 PNG·미리보기가 예전과 같다.
 *
 * 값을 정하는 순서: 템플릿 기본값 → 이 편 전체(Episode.cardTypo) → 이 장만(Panel.cardTypo)
 * PNG(cardRender.ts)와 실시간 미리보기(Preview.tsx)가 둘 다 typoFor() 하나만 쓴다.
 */
import type { CardDesign, Episode, Panel } from './types'

export type TypoSlot = 'title' | 'subtitle' | 'body' | 'source' | 'footer'
export type TypoAlign = 'left' | 'center' | 'right'

export interface TextStyle {
  /** CARD_FONTS 의 id */
  font: string
  size: number
  weight: number
  /** 자간 px */
  tracking: number
  /** 행간: 글자 크기에 곱하는 배수 (예: 1.3) */
  leading: number
  color: string
  /** 강조색: 제목의 강조 부분(민트는 형광펜 띠, 어두운 판은 글자색), 하단은 해시태그 색 */
  accent: string
  align: TypoAlign
  /** 위치·폭·줄 수 (동물 템플릿만 · 1080 기준 px). 없으면 템플릿이 자동으로 쌓는다 */
  x?: number
  y?: number
  w?: number
  /** 이 줄 수를 넘으면 최소 크기까지 줄이고, 그래도 넘치면 경고 */
  maxLines?: number
}

export type TypoPatch = Partial<TextStyle>
export type CardTypo = Partial<Record<TypoSlot, TypoPatch>>

export const TYPO_SLOTS: TypoSlot[] = ['title', 'subtitle', 'body', 'source', 'footer']
export const TYPO_SLOT_LABEL: Record<TypoSlot, string> = {
  title: '제목',
  subtitle: '부제 (표지)',
  body: '본문',
  source: '출처',
  footer: '하단 (해시태그·쪽수)',
}

export interface CardFont {
  id: string
  label: string
  /** CSS·캔버스 font-family 값 */
  family: string
  /** Google Fonts css2 의 family 값 (없으면 이미 사이트에 있는 글꼴) */
  google?: string
  weights: number[]
}

const PRETENDARD = '"Pretendard Variable", Pretendard, "Noto Sans KR", system-ui, sans-serif'

export const CARD_FONTS: CardFont[] = [
  { id: 'pretendard', label: 'Pretendard (기본)', family: PRETENDARD, weights: [300, 400, 500, 600, 700, 800, 900] },
  { id: 'noto-sans', label: '본고딕 (Noto Sans KR)', family: '"Noto Sans KR", sans-serif', google: 'Noto+Sans+KR:wght@300;400;500;700;800;900', weights: [300, 400, 500, 700, 800, 900] },
  { id: 'ibm-plex', label: 'IBM Plex Sans KR', family: '"IBM Plex Sans KR", sans-serif', google: 'IBM+Plex+Sans+KR:wght@300;400;500;600;700', weights: [300, 400, 500, 600, 700] },
  { id: 'gowun-dodum', label: '고운돋움', family: '"Gowun Dodum", sans-serif', google: 'Gowun+Dodum', weights: [400] },
  { id: 'nanum-myeongjo', label: '나눔명조', family: '"Nanum Myeongjo", serif', google: 'Nanum+Myeongjo:wght@400;700;800', weights: [400, 700, 800] },
  { id: 'noto-serif', label: '본명조 (Noto Serif KR)', family: '"Noto Serif KR", serif', google: 'Noto+Serif+KR:wght@400;500;700;900', weights: [400, 500, 700, 900] },
  { id: 'black-han-sans', label: '검은고딕 (Black Han Sans)', family: '"Black Han Sans", sans-serif', google: 'Black+Han+Sans', weights: [400] },
  { id: 'do-hyeon', label: '도현', family: '"Do Hyeon", sans-serif', google: 'Do+Hyeon', weights: [400] },
  { id: 'jua', label: '주아', family: '"Jua", sans-serif', google: 'Jua', weights: [400] },
  { id: 'gaegu', label: '개구 (손글씨)', family: '"Gaegu", sans-serif', google: 'Gaegu:wght@400;700', weights: [400, 700] },
]

export const fontOf = (id: string) => CARD_FONTS.find((f) => f.id === id) ?? CARD_FONTS[0]

/** 굵기가 그 글꼴에 없으면 가장 가까운 굵기로 (캔버스와 브라우저가 같은 굵기를 쓰게) */
export function weightFor(font: string, w: number) {
  const ws = fontOf(font).weights
  return ws.reduce((best, x) => (Math.abs(x - w) < Math.abs(best - w) ? x : best), ws[0])
}

/* ───────── 템플릿 기본값 (예전 하드코딩 값) ───────── */

const CREAM_DEEP = '#4A3428'
const CREAM_DIM = '#8A6F60'
const CREAM_MARK = 'rgba(201,112,79,0.35)'
const MINT_DEEP = '#244B43'
const MINT_DIM = '#4F7A70'
/** 민트 제목 강조 형광펜 (cardRender MINT_MARK 와 같은 값) */
const MINT_MARK = 'rgba(131,184,168,0.6)'

/** 어두운 판 원본 좌표는 864 기준 → 1080 기준으로 1.25배 */
const K = 1080 / 864

/** 동물 템플릿 색 (명세 5.3 tokens) */
export const ANIMAL = { bg: '#222B29', fg: '#FFFFFF', accent: '#9DD5B6', dim: '#D2DED9', body: '#E8EFEC' } as const

export type TypoKey = 'mint' | 'cream' | 'eojjeoda' | 'animal' | 'animal_reel'

const DEFAULTS: Record<TypoKey, Record<TypoSlot, TextStyle>> = {
  mint: {
    title: { font: 'pretendard', size: 80, weight: 800, tracking: -1.5, leading: 104 / 80, color: MINT_DEEP, accent: MINT_MARK, align: 'left' },
    subtitle: { font: 'pretendard', size: 48, weight: 400, tracking: -0.5, leading: 52 / 48, color: MINT_DEEP, accent: MINT_DEEP, align: 'left' },
    body: { font: 'pretendard', size: 48, weight: 400, tracking: -0.5, leading: 52 / 48, color: MINT_DEEP, accent: MINT_DEEP, align: 'left' },
    source: { font: 'pretendard', size: 21, weight: 500, tracking: 0, leading: 28 / 21, color: MINT_DIM, accent: MINT_DIM, align: 'left' },
    footer: { font: 'pretendard', size: 26, weight: 500, tracking: 0, leading: 30 / 26, color: MINT_DIM, accent: MINT_DEEP, align: 'left' },
  },
  // 크림 고양이: 크기·줄높이는 민트와 같고 색만 다르다 (갈색 글자 · 테라코타 형광펜)
  cream: {
    title: { font: 'pretendard', size: 80, weight: 800, tracking: -1.5, leading: 104 / 80, color: CREAM_DEEP, accent: CREAM_MARK, align: 'left' },
    subtitle: { font: 'pretendard', size: 48, weight: 400, tracking: -0.5, leading: 52 / 48, color: CREAM_DEEP, accent: CREAM_DEEP, align: 'left' },
    body: { font: 'pretendard', size: 48, weight: 400, tracking: -0.5, leading: 52 / 48, color: CREAM_DEEP, accent: CREAM_DEEP, align: 'left' },
    source: { font: 'pretendard', size: 21, weight: 500, tracking: 0, leading: 28 / 21, color: CREAM_DIM, accent: CREAM_DIM, align: 'left' },
    footer: { font: 'pretendard', size: 26, weight: 500, tracking: 0, leading: 30 / 26, color: CREAM_DIM, accent: CREAM_DEEP, align: 'left' },
  },
  eojjeoda: {
    title: { font: 'pretendard', size: 77 * K, weight: 800, tracking: -2 * K, leading: 104 / 77, color: '#FFFFFF', accent: '#00EEFF', align: 'left' },
    subtitle: { font: 'pretendard', size: 34 * K, weight: 400, tracking: -0.5 * K, leading: 54 / 34, color: '#FFFFFF', accent: '#00EEFF', align: 'left' },
    body: { font: 'pretendard', size: 32 * K, weight: 400, tracking: -0.5 * K, leading: 50 / 32, color: '#FFFFFF', accent: '#00EEFF', align: 'left' },
    source: { font: 'pretendard', size: 22 * K, weight: 500, tracking: 0, leading: 1.2, color: '#7A7A7A', accent: '#7A7A7A', align: 'left' },
    footer: { font: 'pretendard', size: 26 * K, weight: 500, tracking: 0, leading: 1.2, color: '#7A7A7A', accent: '#00EEFF', align: 'left' },
  },
  // 동물 미니 카드뉴스 4:5 (1080×1350). 표지 제목은 크기를 안 바꾸면 74·2줄 (animalTitle)
  animal: {
    title: { font: 'pretendard', size: 60, weight: 800, tracking: -1, leading: 1.2, color: ANIMAL.fg, accent: ANIMAL.accent, align: 'left', maxLines: 3 },
    subtitle: { font: 'pretendard', size: 36, weight: 500, tracking: -0.5, leading: 1.35, color: ANIMAL.dim, accent: ANIMAL.accent, align: 'left', maxLines: 2 },
    body: { font: 'pretendard', size: 38, weight: 400, tracking: -0.5, leading: 1.45, color: ANIMAL.body, accent: ANIMAL.accent, align: 'left', maxLines: 8 },
    source: { font: 'pretendard', size: 26, weight: 500, tracking: 0, leading: 1.3, color: ANIMAL.dim, accent: ANIMAL.accent, align: 'left', maxLines: 2 },
    footer: { font: 'pretendard', size: 26, weight: 600, tracking: 0, leading: 1.2, color: ANIMAL.accent, accent: ANIMAL.accent, align: 'left' },
  },
  // 동물 사진 릴스 9:16 (1080×1920). 아래 420px·오른쪽 140px은 인스타 화면 요소 자리라 비운다
  animal_reel: {
    title: { font: 'pretendard', size: 84, weight: 800, tracking: -1.5, leading: 1.18, color: ANIMAL.fg, accent: ANIMAL.accent, align: 'left', maxLines: 3 },
    subtitle: { font: 'pretendard', size: 42, weight: 500, tracking: -0.5, leading: 1.35, color: ANIMAL.body, accent: ANIMAL.accent, align: 'left', maxLines: 3 },
    body: { font: 'pretendard', size: 42, weight: 500, tracking: -0.5, leading: 1.35, color: ANIMAL.body, accent: ANIMAL.accent, align: 'left', maxLines: 4 },
    source: { font: 'pretendard', size: 28, weight: 500, tracking: 0, leading: 1.3, color: ANIMAL.dim, accent: ANIMAL.accent, align: 'left', maxLines: 2 },
    footer: { font: 'pretendard', size: 28, weight: 600, tracking: 0, leading: 1.2, color: ANIMAL.accent, accent: ANIMAL.accent, align: 'left' },
  },
}

/** 동물 미니 카드뉴스 표지 제목: 크기·줄 수를 안 바꿨으면 74px · 2줄 (명세 5.3 headline) */
export function animalTitle(s: ResolvedStyle, cover: boolean): { size: number; maxLines: number } {
  return {
    size: cover && !s.changed.includes('size') ? 74 : s.size,
    maxLines: cover && !s.changed.includes('maxLines') ? 2 : s.maxLines ?? 3,
  }
}

/** PNG·미리보기를 사이트에서 그리는 템플릿 (나머지는 피그마 플러그인이 그린다 — 글자 기본값은 어두운 판) */
export const typoDesign = (d: CardDesign): TypoKey => (d === 'mint' || d === 'cream' || d === 'animal' || d === 'animal_reel' ? d : 'eojjeoda')

export function typoDefaults(d: CardDesign, slot: TypoSlot): TextStyle {
  return DEFAULTS[typoDesign(d)][slot]
}

/** 값이 있는 칸만 남긴다 (빈 문자열·NaN 은 '기본값 사용') */
function clean(p?: TypoPatch): TypoPatch {
  const out: TypoPatch = {}
  if (!p) return out
  for (const [k, v] of Object.entries(p) as [keyof TextStyle, unknown][]) {
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'number' && !Number.isFinite(v)) continue
    ;(out as Record<string, unknown>)[k] = v
  }
  return out
}

export interface ResolvedStyle extends TextStyle {
  /** 템플릿 기본값에서 바꾼 속성 (크기를 바꾸면 템플릿의 자동 줄이기를 쓰지 않는다) */
  changed: (keyof TextStyle)[]
}

/** 이 장 이 칸의 최종 글자 디자인 */
export function typoFor(design: CardDesign, slot: TypoSlot, ep?: Pick<Episode, 'cardTypo'>, panel?: Pick<Panel, 'cardTypo'>): ResolvedStyle {
  const base = typoDefaults(design, slot)
  const patch = { ...clean(ep?.cardTypo?.[slot]), ...clean(panel?.cardTypo?.[slot]) }
  const s = { ...base, ...patch }
  s.weight = weightFor(s.font, s.weight)
  const changed = (Object.keys(patch) as (keyof TextStyle)[]).filter((k) => patch[k] !== base[k])
  return { ...s, changed }
}

/** 장 하나에 쓰는 다섯 칸 전부 */
export function typoAll(design: CardDesign, ep?: Pick<Episode, 'cardTypo'>, panel?: Pick<Panel, 'cardTypo'>) {
  return Object.fromEntries(TYPO_SLOTS.map((s) => [s, typoFor(design, s, ep, panel)])) as Record<TypoSlot, ResolvedStyle>
}

/** 캔버스·CSS font 값 */
export const cssFont = (s: Pick<TextStyle, 'font' | 'size' | 'weight'>, size = s.size) => `${s.weight} ${size}px ${fontOf(s.font).family}`

/**
 * 미리보기용 인라인 스타일. 카드 폭 기준 단위 변수(1080 기준 1px)를 곱해서 PNG와 같은 비율로 그린다.
 * unit: '--m' (민트) | '--p' (어두운 판, 1080 기준으로 맞춘 변수)
 */
export interface TypoCss {
  fontFamily: string
  fontSize: string
  fontWeight: number
  letterSpacing: string
  lineHeight: string
  color: string
  textAlign: TypoAlign
}

export function cssVars(s: TextStyle, unit: string, size = s.size): TypoCss {
  return {
    fontFamily: fontOf(s.font).family,
    fontSize: `calc(${size} * var(${unit}))`,
    fontWeight: s.weight,
    letterSpacing: `calc(${s.tracking} * var(${unit}))`,
    lineHeight: `calc(${size * s.leading} * var(${unit}))`,
    color: s.color,
    textAlign: s.align,
  }
}

/** 웹폰트 받기: 사이트에 없는 글꼴만 Google Fonts 에서 (한 번만), 쓸 글자 조각까지 미리 */
const asked = new Set<string>()
export async function loadTypoFonts(styles: TextStyle[], sample: string) {
  if (typeof document === 'undefined' || !document.fonts) return
  const need = [...new Set(styles.map((s) => s.font))].map(fontOf).filter((f) => f.google && !asked.has(f.id))
  if (need.length) {
    need.forEach((f) => asked.add(f.id))
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?${need.map((f) => `family=${f.google}`).join('&')}&display=swap`
    document.head.appendChild(link)
    await new Promise((r) => {
      link.onload = r
      link.onerror = r
      setTimeout(r, 4000)
    })
  }
  const text = sample || '가'
  await Promise.race([
    Promise.all(styles.map((s) => document.fonts.load(cssFont(s, 32), text).catch(() => []))),
    new Promise((r) => setTimeout(r, 5000)),
  ])
}

/** 어두운 판 표지 제목: 크기를 안 바꿨으면 가장 긴 줄 길이로 자동 (예전 규칙 77/64/54) */
export function eojCoverTitleSize(s: ResolvedStyle, title: string) {
  if (s.changed.includes('size')) return s.size
  const longest = Math.max(...title.split('\n').map((l) => l.length))
  return (longest <= 14 ? 77 : longest <= 18 ? 64 : 54) * K
}

/** 어두운 판 표지 제목 행간: 예전 규칙은 크기×100/77 */
export function eojCoverTitleLeading(s: ResolvedStyle) {
  return s.changed.includes('leading') ? s.leading : 100 / 77
}

/** 어두운 판 본문: 크기를 안 바꿨으면 넘칠 때 32 → 28 → 25 로 줄인다 (크기·행간·문단 간격) */
export function eojBodySteps(s: ResolvedStyle): { size: number; line: number; gap: number }[] {
  if (s.changed.includes('size') || s.changed.includes('leading'))
    return [{ size: s.size, line: s.size * s.leading, gap: s.size * s.leading }]
  return [
    [32, 50, 50],
    [28, 44, 36],
    [25, 39, 28],
  ].map(([size, line, gap]) => ({ size: size * K, line: line * K, gap: gap * K }))
}
