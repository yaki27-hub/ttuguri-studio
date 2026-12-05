/*
 * 카드뉴스 '어쩌다 발견' 완성본을 사이트 안에서 PNG(1080×1350)로 그린다 — 피그마 없이 게시 슬라이드까지.
 *
 * 배치는 피그마 플러그인 buildEojjeoda(public/figma-plugin/code.js)·미리보기(app/work.css .eoj)와 같은 값이다.
 * 원본 좌표는 864×1080 (피그마 1080×1350 의 0.8배) → k = W/864 로 키운다. 셋 중 하나를 고치면 나머지도 맞출 것.
 */
import { deleteAssetIfUnused, getAsset, newSlide, putAsset, saveSlides } from './repo'
import type { CardDesign, Panel, Slide } from './types'
import { MINT } from './cardDesign'

export const RENDER_W = 1080
export const RENDER_H = 1350

const C = { bg: '#1A1A1A', black: '#000000', ink: '#FFFFFF', accent: '#00EEFF', dim: '#7A7A7A' }
const FAMILY = '"Pretendard Variable", Pretendard, "Noto Sans KR", system-ui, sans-serif'
const W8 = { heavy: 800, medium: 500, regular: 400 } as const

type Ctx = CanvasRenderingContext2D

interface Font {
  weight: number
  size: number
  spacing?: number
}

function setFont(g: Ctx, f: Font) {
  g.font = `${f.weight} ${f.size}px ${FAMILY}`
  // 자간: 지원하는 브라우저만 (크롬·사파리 17+). 안 되면 0
  if ('letterSpacing' in g) (g as Ctx & { letterSpacing: string }).letterSpacing = `${f.spacing ?? 0}px`
}

const measure = (g: Ctx, s: string) => g.measureText(s).width

/** 한 줄로 끊은 범위 [start, end) — 원문 글자 위치 (강조색 칠할 때 쓴다) */
type Line = [number, number]

/**
 * 줄바꿈: 띄어쓰기 단위로 끊고(CSS word-break: keep-all 과 같게), 한 단어가 폭보다 길면 글자 단위로 끊는다.
 * 원문의 \n 은 그대로 줄바꿈.
 */
function wrap(g: Ctx, text: string, width: number): Line[] {
  const out: Line[] = []
  let pos = 0
  for (const raw of text.split('\n')) {
    const base = pos
    pos += raw.length + 1
    // 단어(앞 공백 포함) 단위 토큰
    const toks: Line[] = []
    const re = /\s*\S+/g
    let m: RegExpExecArray | null
    while ((m = re.exec(raw))) toks.push([base + m.index, base + m.index + m[0].length])
    if (!toks.length) {
      out.push([base, base])
      continue
    }
    let s = -1
    let e = -1
    const push = () => {
      if (s >= 0) out.push([s, e])
      s = e = -1
    }
    for (const [ts, te] of toks) {
      if (s < 0) {
        // 줄 첫 단어: 앞 공백은 버린다
        let a = ts
        while (a < te && /\s/.test(text[a])) a++
        if (measure(g, text.slice(a, te)) <= width) {
          s = a
          e = te
          continue
        }
        // 너무 긴 단어 → 글자 단위
        let cs = a
        for (let k = a + 1; k <= te; k++) {
          if (measure(g, text.slice(cs, k)) > width && k - 1 > cs) {
            out.push([cs, k - 1])
            cs = k - 1
          }
        }
        s = cs
        e = te
        continue
      }
      if (measure(g, text.slice(s, te)) <= width) e = te
      else {
        push()
        let a = ts
        while (a < te && /\s/.test(text[a])) a++
        if (measure(g, text.slice(a, te)) <= width) {
          s = a
          e = te
        } else {
          let cs = a
          for (let k = a + 1; k <= te; k++) {
            if (measure(g, text.slice(cs, k)) > width && k - 1 > cs) {
              out.push([cs, k - 1])
              cs = k - 1
            }
          }
          s = cs
          e = te
        }
      }
    }
    push()
  }
  return out
}

/** 줄 상자 안에서 글자를 세로 가운데 놓는 기준선 (피그마 PIXELS 줄높이와 같게) */
function baseline(g: Ctx, top: number, lineH: number) {
  const m = g.measureText('가Ag')
  const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent
  const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent
  return top + (lineH + asc - desc) / 2
}

interface Block {
  text: string
  font: Font
  lineH: number
  color: string
  /** 이 범위는 강조 */
  accent?: [number, number]
  /** 강조 글자색 (없으면 청록) */
  hot?: string
  /** 강조를 형광펜(글자 뒤 띠)으로 칠할 색 — 있으면 글자색은 그대로 */
  mark?: string
  width: number
}

/** 줄 수·높이만 잰다 */
function layout(g: Ctx, b: Block) {
  setFont(g, b.font)
  const lines = wrap(g, b.text, b.width)
  return { lines, height: lines.length * b.lineH }
}

/** 그린다 (left, top 기준). 돌려주는 값: 높이 */
function draw(g: Ctx, b: Block, x: number, top: number, align: 'left' | 'right' = 'left') {
  const { lines, height } = layout(g, b)
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  lines.forEach(([s, e], i) => {
    const y = baseline(g, top + i * b.lineH, b.lineH)
    let cx = align === 'right' ? x - measure(g, b.text.slice(s, e)) : x
    // 강조 경계에서 조각내 색을 바꿔 그린다
    const cuts = [s, e]
    if (b.accent) for (const c of b.accent) if (c > s && c < e) cuts.push(c)
    cuts.sort((p, q) => p - q)
    for (let k = 0; k < cuts.length - 1; k++) {
      const seg = b.text.slice(cuts[k], cuts[k + 1])
      if (!seg) continue
      const hot = b.accent && cuts[k] >= b.accent[0] && cuts[k] < b.accent[1]
      const sw = measure(g, seg)
      if (hot && b.mark) {
        const lt = top + i * b.lineH
        g.fillStyle = b.mark
        g.fillRect(cx - 4, lt + b.lineH * 0.48, sw + 8, b.lineH * 0.4)
      }
      g.fillStyle = hot && !b.mark ? b.hot ?? C.accent : b.color
      g.fillText(seg, cx, y)
      cx += sw
    }
  })
  return height
}

/** 제목 강조 범위: 강조 단어가 있으면 그 부분, 없고 lineFallback 이면 둘째 줄부터 (플러그인 ejAccent 와 같은 규칙) */
function accentRange(t: string, hl: string, lineFallback: boolean): [number, number] | undefined {
  const w = hl.trim()
  const k = w ? t.indexOf(w) : -1
  if (k >= 0) return [k, k + w.length]
  const nl = t.indexOf('\n')
  if (lineFallback && nl > 0) return [nl + 1, t.length]
  return undefined
}

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

/** 청록 알약 (183×44, 글이 길면 늘어남). 돌려주는 값: 폭 */
function pill(g: Ctx, text: string, k: number, at: { x?: number; cx?: number; y: number }, color = { bg: C.accent, ink: C.black, minW: 183 }) {
  const f: Font = { weight: W8.heavy, size: 26 * k, spacing: -0.5 * k }
  setFont(g, f)
  const w = Math.max(color.minW * k, measure(g, text) + 40 * k)
  const h = 44 * k
  const x = at.cx !== undefined ? at.cx - w / 2 : at.x!
  g.fillStyle = color.bg
  roundRect(g, x, at.y, w, h, h / 2)
  g.fill()
  g.fillStyle = color.ink
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.fillText(text, x + w / 2, baseline(g, at.y, h))
  g.textAlign = 'left'
  return { w, h }
}

/** 그림을 칸에 꽉 차게 (object-fit: cover) */
function coverFit(g: Ctx, img: ImageBitmap, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height)
  const dw = img.width * s
  const dh = img.height * s
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

/** 사이트 본문 → 문단 (빈 줄로 나눔) */
const paras = (t: string) =>
  t
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean)

/** 쓸 글꼴(필요한 글자 조각까지) 받아 두기 — Pretendard 는 글자 범위별로 나눠 받는 웹폰트라 미리 불러야 캔버스에 나온다 */
async function loadFonts(text: string) {
  if (typeof document === 'undefined' || !document.fonts) return
  const sample = text || '가'
  await Promise.all([W8.heavy, W8.medium, W8.regular].map((w) => document.fonts.load(`${w} 32px ${FAMILY}`, sample).catch(() => [])))
}

export interface RenderedCard {
  panelId: string
  blob: Blob
  /** 본문이 가장 작은 글자로도 넘친 장 */
  overflow: boolean
}

async function heroOf(p: Panel) {
  if (!p.assetId) return undefined
  const a = await getAsset(p.assetId)
  if (!a) return undefined
  try {
    return await createImageBitmap(a.blob)
  } catch {
    return undefined
  }
}

/** 한 장 그리기 */
async function renderOne(p: Panel, i: number, n: number, series: string): Promise<RenderedCard> {
  const W = RENDER_W
  const H = RENDER_H
  const k = W / 864
  const X = 64 * k
  const IW = 736 * k
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const head = p.scene.trim()
  const body = p.narration.trim()
  const tag = p.dialogue.trim()
  const src = p.action.trim()
  let overflow = false

  if (i === 0) {
    // 표지: 위 그림 + 아래로 검게 + 알약 · 제목 · 부제를 아래에 붙여 쌓기
    g.fillStyle = C.black
    g.fillRect(0, 0, W, H)
    const heroH = Math.min(H, 848 * k)
    const img = await heroOf(p)
    if (img) {
      g.save()
      g.beginPath()
      g.rect(0, 0, W, heroH)
      g.clip()
      coverFit(g, img, W, heroH)
      g.restore()
      img.close()
    }
    const fy = heroH - 512 * k
    const grad = g.createLinearGradient(0, fy, 0, fy + 514 * k)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(0.45, 'rgba(0,0,0,0.15)')
    grad.addColorStop(1, 'rgba(0,0,0,1)')
    g.fillStyle = grad
    g.fillRect(0, fy, W, 514 * k)
    // 그림 아래 끝과 검은 바탕 사이 틈 없이
    g.fillStyle = C.black
    g.fillRect(0, fy + 514 * k - 1, W, H)

    const CX = 58 * k
    const CW = 760 * k
    let y = H - 108 * k
    if (body) {
      const b: Block = { text: body, font: { weight: W8.regular, size: 34 * k, spacing: -0.5 * k }, lineH: 54 * k, color: C.ink, width: CW }
      const h = layout(g, b).height
      draw(g, b, CX, y - h)
      y = y - h - 34 * k
    }
    if (head) {
      const longest = Math.max(...head.split('\n').map((l) => l.length))
      const size = longest <= 14 ? 77 : longest <= 18 ? 64 : 54
      const t: Block = { text: head, font: { weight: W8.heavy, size: size * k, spacing: -2 * k }, lineH: ((size * 100) / 77) * k, color: C.ink, width: CW, accent: accentRange(head, p.direction, false) }
      const h = layout(g, t).height
      draw(g, t, CX, y - h)
      y = y - h - 8 * k
    }
    pill(g, series, k, { x: CX, y: y - 44 * k })
  } else {
    // 본문 · 마무리
    g.fillStyle = C.bg
    g.fillRect(0, 0, W, H)
    g.fillStyle = C.accent
    g.fillRect(X, 86 * k, IW, 2 * k)
    g.fillRect(X, H - 77 * k, IW, 2 * k)
    pill(g, series, k, { cx: W / 2, y: 64 * k })

    let y = 147 * k
    if (head) {
      const t: Block = { text: head, font: { weight: W8.heavy, size: 77 * k, spacing: -2 * k }, lineH: 104 * k, color: C.ink, width: IW, accent: accentRange(head, p.direction, true) }
      y += draw(g, t, X, y) + 50 * k
    }
    y = Math.max(y, 405 * k)

    // 아래: 해시태그(없으면 출처) · 쪽수
    const footY = H - 130 * k
    const footText = tag || (src ? `출처 · ${src}` : '')
    if (footText) {
      const f: Font = { weight: W8.medium, size: 26 * k }
      setFont(g, f)
      const maxW = IW - 90 * k
      const w = measure(g, footText)
      if (w > maxW) f.size = Math.max(18 * k, Math.floor((f.size * maxW) / w))
      setFont(g, f)
      g.fillStyle = tag ? C.accent : C.dim
      g.textAlign = 'left'
      g.fillText(footText, X, baseline(g, footY, f.size * 1.2))
    }
    setFont(g, { weight: W8.medium, size: 24 * k })
    g.fillStyle = C.dim
    g.textAlign = 'right'
    g.fillText(`${i + 1}/${n}`, X + IW, baseline(g, footY + 2 * k, 24 * k * 1.2))
    g.textAlign = 'left'

    let bottom = footY - 30 * k
    if (tag && src) {
      const s: Block = { text: `출처 · ${src}`, font: { weight: W8.medium, size: 22 * k }, lineH: 22 * k * 1.2, color: C.dim, width: IW }
      const h = layout(g, s).height
      const sy = footY - 14 * k - h
      draw(g, s, X, sy)
      bottom = sy - 24 * k
    }

    if (body) {
      // 넘치면 32 → 28 → 25 로 줄인다 (플러그인과 같은 단계)
      const ps = paras(body)
      for (const [size, line, gap] of [
        [32, 50, 50],
        [28, 44, 36],
        [25, 39, 28],
      ]) {
        const blocks = ps.map((t): Block => ({ text: t, font: { weight: W8.regular, size: size * k, spacing: -0.5 * k }, lineH: line * k, color: C.ink, width: IW }))
        const total = blocks.reduce((sum, b, j) => sum + layout(g, b).height + (j ? gap * k : 0), 0)
        if (y + total <= bottom || size === 25) {
          if (y + total > bottom) overflow = true
          let by = y
          for (const b of blocks) by += draw(g, b, X, by) + gap * k
          break
        }
      }
    }
  }

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelId: p.id, blob, overflow }
}

/**
 * '어쩌다 발견 민트' 한 장 (1080×1350 좌표 그대로). 미리보기 app/work.css .mint · 플러그인 buildMint 와 같은 값.
 *   그림 꽉 채움 → 아래 민트 덧칠(760~1000 사이 서서히) → 아래에서 위로: 해시태그·쪽수(1262) · 본문 · 제목(강조는 세이지 형광펜) · 연재 알약
 */
/** 제목 강조 형광펜 (세이지 #83B8A8 반투명 — 민트 위에서 보이게) */
export const MINT_MARK = 'rgba(131,184,168,0.6)'

export const MINT_LAYOUT = {
  X: 72,
  IW: 936,
  fadeTop: 760,
  fadeFull: 1000,
  fadeAlpha: 0.92,
  footY: 1262,
  stackBottom: 1226,
  /** 글 묶음이 이 위로 올라가면 본문 글자를 줄인다 */
  stackTop: 700,
  dim: '#4F7A70',
}

/** 제목 크기: 가장 긴 줄 글자 수로 (표지는 더 크게) */
export const mintTitleSize = (head: string, cover: boolean) => {
  const longest = Math.max(0, ...head.split('\n').map((l) => l.length))
  return cover ? (longest <= 13 ? 80 : longest <= 17 ? 68 : 58) : longest <= 13 ? 64 : longest <= 17 ? 56 : 50
}

/** 본문 단계 [글자, 줄높이] — 넘치면 다음 단계로 */
export const MINT_BODY: [number, number][] = [
  [32, 50],
  [29, 45],
  [26, 40],
]

async function renderMint(p: Panel, i: number, n: number, series: string, label?: CoverLabel): Promise<RenderedCard> {
  const L = MINT_LAYOUT
  const W = RENDER_W
  const H = RENDER_H
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const cover = i === 0
  const head = p.scene.trim()
  const body = p.narration.trim()
  const tag = p.dialogue.trim()
  const src = p.action.trim()
  let overflow = false

  g.fillStyle = MINT.bg
  g.fillRect(0, 0, W, H)
  const img = await heroOf(p)
  if (img) {
    coverFit(g, img, W, H)
    img.close()
  }
  // 아래 글 자리: 민트로 서서히 덮는다 (그림 아래가 비어 있지 않아도 읽히게)
  const grad = g.createLinearGradient(0, L.fadeTop, 0, L.fadeFull)
  grad.addColorStop(0, 'rgba(217,238,230,0)')
  grad.addColorStop(1, `rgba(217,238,230,${L.fadeAlpha})`)
  g.fillStyle = grad
  g.fillRect(0, L.fadeTop, W, L.fadeFull - L.fadeTop)
  g.fillStyle = `rgba(217,238,230,${L.fadeAlpha})`
  g.fillRect(0, L.fadeFull, W, H - L.fadeFull)

  // 맨 아래 줄: 해시태그(없으면 출처) · 쪽수
  const footText = cover ? '' : tag || (src ? `출처 · ${src}` : '')
  const pageW = (() => {
    setFont(g, { weight: W8.medium, size: 24 })
    return measure(g, `${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`)
  })()
  g.fillStyle = L.dim
  g.textAlign = 'right'
  g.fillText(`${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`, L.X + L.IW, baseline(g, L.footY, 30))
  g.textAlign = 'left'
  if (footText) {
    const f: Font = { weight: W8.medium, size: 26 }
    setFont(g, f)
    const maxW = L.IW - pageW - 32
    const w = measure(g, footText)
    if (w > maxW) f.size = Math.max(18, Math.floor((f.size * maxW) / w))
    setFont(g, f)
    g.fillStyle = tag ? MINT.deep : L.dim
    g.fillText(footText, L.X, baseline(g, L.footY, 30))
  }

  let bottom = L.stackBottom
  if (!cover && tag && src) {
    const sb: Block = { text: `출처 · ${src}`, font: { weight: W8.medium, size: 21 }, lineH: 28, color: L.dim, width: L.IW }
    const h = layout(g, sb).height
    draw(g, sb, L.X, bottom - h)
    bottom -= h + 14
  }

  const size = mintTitleSize(head, cover)
  const title: Block | undefined = head
    ? { text: head, font: { weight: W8.heavy, size, spacing: -1.5 }, lineH: Math.round(size * 1.24), color: MINT.deep, width: L.IW, accent: accentRange(head, p.direction, false), mark: MINT_MARK }
    : undefined
  const titleH = title ? layout(g, title).height : 0

  // 본문: 넘치면 줄인다
  let bodyB: Block | undefined
  let bodyH = 0
  if (body) {
    const steps = cover ? ([[34, 52], [31, 47], [28, 42]] as [number, number][]) : MINT_BODY
    for (const [bs, bl] of steps) {
      bodyB = { text: body.replace(/\n\s*\n/g, '\n'), font: { weight: W8.regular, size: bs, spacing: -0.5 }, lineH: bl, color: MINT.deep, width: L.IW }
      bodyH = layout(g, bodyB).height
      const top = bottom - bodyH - (title ? 22 + titleH : 0) - 18 - 44
      if (top >= L.stackTop) break
      if (bs === steps[steps.length - 1][0]) overflow = true
    }
  }
  let y = bottom
  if (bodyB) {
    y -= bodyH
    draw(g, bodyB, L.X, y)
    y -= 22
  }
  if (title) {
    y -= titleH
    draw(g, title, L.X, y)
    y -= 18
  }
  const sp = pill(g, series, 1, { x: L.X, y: y - 44 }, { bg: MINT.deep, ink: MINT.ivory, minW: 0 })
  // 표지: 연재 알약 옆에 카테고리 라벨 (색만 카테고리별)
  if (cover && label) pill(g, label.text, 1, { x: L.X + sp.w + 12, y: y - 44 }, { bg: label.color, ink: MINT.ivory, minW: 0 })

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelId: p.id, blob, overflow }
}

/** PNG로 바로 만들 수 있는 디자인 */
export const canRender = (d: CardDesign) => d === 'mint' || d === 'eojjeoda'

/** 디자인에 맞게 장들을 PNG로. all: 그 편의 전체 장 (쪽수·표지 판단용), panels: 그릴 장 */
/** 표지 카테고리 라벨 (어쩌다 발견 민트) */
export interface CoverLabel {
  text: string
  color: string
}

export async function renderCards(design: CardDesign, panels: Panel[], series: string, all: Panel[] = panels, label?: CoverLabel): Promise<RenderedCard[]> {
  if (design !== 'mint') return renderEojjeoda(panels, series, all)
  const text = panels.map((p) => [p.scene, p.narration, p.direction, p.dialogue, p.action].join(' ')).join(' ') + series + (label?.text ?? '') + '출처 · 0123456789/'
  await loadFonts(text)
  const out: RenderedCard[] = []
  for (const p of panels) out.push(await renderMint(p, all.findIndex((x) => x.id === p.id), all.length, series || '어쩌다 발견', label))
  return out
}

/** 장들을 PNG로. all: 그 편의 전체 장 (쪽수·표지 판단용), panels: 그릴 장 */
export async function renderEojjeoda(panels: Panel[], series: string, all: Panel[] = panels): Promise<RenderedCard[]> {
  const text = panels.map((p) => [p.scene, p.narration, p.direction, p.dialogue, p.action].join(' ')).join(' ') + series + '출처 · 0123456789/'
  await loadFonts(text)
  const out: RenderedCard[] = []
  for (const p of panels) out.push(await renderOne(p, all.findIndex((x) => x.id === p.id), all.length, series || '어쩌다 발견'))
  return out
}

/**
 * 그린 PNG를 게시 슬라이드에 붙인다. 장 그림(표지 그림)은 그대로 두니 글을 고치면 다시 만들면 된다.
 * 피그마 완성본(assetIsFinal)이 붙은 장은 그리지 않고 그 완성본을 쓴다.
 */
export async function applyRendered(episodeId: string, panels: Panel[], slides: Slide[], rendered: RenderedCard[]) {
  const assetOf = new Map<string, string>()
  for (const r of rendered) {
    const a = await putAsset(new File([r.blob], `card-${panels.findIndex((p) => p.id === r.panelId) + 1}.png`, { type: 'image/png' }), 'slide')
    assetOf.set(r.panelId, a.id)
  }
  for (const p of panels) if (p.assetIsFinal && p.assetId && !assetOf.has(p.id)) assetOf.set(p.id, p.assetId)
  // 슬라이드를 지금 장 순서·장 수에 맞춘다: 장마다 한 장 (대체텍스트는 그 장의 기존 슬라이드에서 이어받음).
  // 지운 장의 슬라이드는 빼고, 장과 연결 안 된 슬라이드(직접 넣은 이미지)는 뒤에 그대로 둔다
  const live = new Set(panels.map((p) => p.id))
  const byPanel = new Map<string, Slide>()
  for (const s of slides) if (s.panelIds.length === 1 && live.has(s.panelIds[0]) && !byPanel.has(s.panelIds[0])) byPanel.set(s.panelIds[0], s)
  const next: Slide[] = panels.map((p, i) => {
    const s = byPanel.get(p.id)
    const id = assetOf.get(p.id)
    if (!s) return newSlide(episodeId, i + 1, 'content', [p.id], id)
    return id ? { ...s, order: i + 1, assetId: id, isFinalImage: true } : { ...s, order: i + 1 }
  })
  for (const s of slides) if (!s.panelIds.length) next.push(s)
  const kept = new Set(next.map((s) => s.assetId).filter(Boolean))
  const old = slides.map((s) => s.assetId).filter((x): x is string => !!x && !kept.has(x))
  await saveSlides(episodeId, next)
  // 지난번에 그린 PNG는 다른 데서 안 쓰면 지운다
  for (const id of old) await deleteAssetIfUnused(id)
  return next.length
}
