/*
 * 카드뉴스 '어쩌다 발견' 완성본을 사이트 안에서 PNG(1080×1350)로 그린다 — 피그마 없이 게시 슬라이드까지.
 *
 * 배치는 피그마 플러그인 buildEojjeoda(public/figma-plugin/code.js)·미리보기(app/work.css .eoj)와 같은 값이다.
 * 원본 좌표는 864×1080 (피그마 1080×1350 의 0.8배) → k = W/864 로 키운다. 셋 중 하나를 고치면 나머지도 맞출 것.
 */
import { deleteAssetIfUnused, getAsset, newSlide, putAsset, saveSlides } from './repo'
import type { CardDesign, Panel, Slide } from './types'
import { mintLike, mintPalette } from './cardDesign'
import { ANIMAL, animalTitle, eojBodySteps, eojCoverTitleLeading, eojCoverTitleSize, fontOf, loadTypoFonts, typoAll, type ResolvedStyle, type TypoAlign } from './cardTypo'
import { nextAlt, renderKeyOf, type RenderCtx } from './cardSync'

export const RENDER_W = 1080
export const RENDER_H = 1350

/** 템플릿별 출력 크기 (동물 사진 릴스만 9:16) */
export const canvasSize = (d: CardDesign) => (d === 'animal_reel' ? { w: 1080, h: 1920 } : { w: RENDER_W, h: RENDER_H })

const C = { bg: '#1A1A1A', black: '#000000', ink: '#FFFFFF', accent: '#00EEFF', dim: '#7A7A7A' }
const FAMILY = '"Pretendard Variable", Pretendard, "Noto Sans KR", system-ui, sans-serif'
const W8 = { heavy: 800, medium: 500, regular: 400 } as const

type Ctx = CanvasRenderingContext2D

interface Font {
  weight: number
  size: number
  spacing?: number
  /** CSS font-family (없으면 Pretendard) */
  family?: string
}

function setFont(g: Ctx, f: Font) {
  g.font = `${f.weight} ${f.size}px ${f.family ?? FAMILY}`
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
  /** 줄 정렬 (기본 왼쪽) */
  align?: TypoAlign
}

/** 글자 디자인 → 그리기 값 (size·line 을 따로 줄 때는 덮어쓴다) */
function fontFrom(s: ResolvedStyle, size = s.size): Font {
  return { weight: s.weight, size, spacing: s.tracking, family: fontOf(s.font).family }
}

/** 줄 수·높이만 잰다 */
function layout(g: Ctx, b: Block) {
  setFont(g, b.font)
  const lines = wrap(g, b.text, b.width)
  return { lines, height: lines.length * b.lineH }
}

/** 그린다 (left, top 기준, 정렬은 b.width 안에서). 돌려주는 값: 높이 */
function draw(g: Ctx, b: Block, x: number, top: number, align: 'left' | 'right' = 'left') {
  const { lines, height } = layout(g, b)
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  lines.forEach(([s, e], i) => {
    const y = baseline(g, top + i * b.lineH, b.lineH)
    const lw = measure(g, b.text.slice(s, e))
    let cx = align === 'right' ? x - lw : b.align === 'center' ? x + (b.width - lw) / 2 : b.align === 'right' ? x + b.width - lw : x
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

/** 쓸 글꼴(필요한 글자 조각까지) 받아 두기 — 한글 웹폰트는 글자 범위별로 나눠 받아서 미리 불러야 캔버스에 나온다 */
async function loadFonts(text: string, styles: ResolvedStyle[]) {
  if (typeof document === 'undefined' || !document.fonts) return
  const sample = text || '가'
  // 알약·쪽수 등 템플릿 고정 글자는 Pretendard
  await Promise.all([W8.heavy, W8.medium, W8.regular].map((w) => document.fonts.load(`${w} 32px ${FAMILY}`, sample).catch(() => [])))
  await loadTypoFonts(styles, sample)
}

export interface RenderedCard {
  panelId: string
  blob: Blob
  /** 본문이 가장 작은 글자로도 넘친 장 */
  overflow: boolean
  /** 그릴 때의 입력 지문 (lib/work/cardSync renderKeyOf) */
  renderKey: string
  /** 검수에 보여 줄 문제 (줄 수 초과·사진 없음 등) — 동물 템플릿 */
  notes?: string[]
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
async function renderOne(p: Panel, i: number, n: number, ctx: RenderCtx): Promise<RenderedCard> {
  const series = ctx.series
  const T = typoAll(ctx.design, ctx.ep, p)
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
      const S = T.subtitle
      const b: Block = { text: body, font: fontFrom(S), lineH: S.size * S.leading, color: S.color, width: CW, align: S.align }
      const h = layout(g, b).height
      draw(g, b, CX, y - h)
      y = y - h - 34 * k
    }
    if (head) {
      const S = T.title
      const size = eojCoverTitleSize(S, head)
      const t: Block = { text: head, font: fontFrom(S, size), lineH: size * eojCoverTitleLeading(S), color: S.color, hot: S.accent, width: CW, accent: accentRange(head, p.direction, false), align: S.align }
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
      const S = T.title
      const t: Block = { text: head, font: fontFrom(S), lineH: S.size * S.leading, color: S.color, hot: S.accent, width: IW, accent: accentRange(head, p.direction, true), align: S.align }
      y += draw(g, t, X, y) + 50 * k
    }
    y = Math.max(y, 405 * k)

    // 아래: 해시태그(없으면 출처) · 쪽수
    const footY = H - 130 * k
    const footText = tag || (src ? `출처 · ${src}` : '')
    const FT = T.footer
    if (footText) {
      const f: Font = fontFrom(FT)
      setFont(g, f)
      const maxW = IW - 90 * k
      const w = measure(g, footText)
      if (w > maxW) f.size = Math.max(18 * k, Math.floor((f.size * maxW) / w))
      setFont(g, f)
      g.fillStyle = tag ? FT.accent : FT.color
      g.textAlign = 'left'
      g.fillText(footText, X, baseline(g, footY, f.size * 1.2))
    }
    setFont(g, { ...fontFrom(FT), size: FT.size * (24 / 26), spacing: 0 })
    g.fillStyle = FT.color
    g.textAlign = 'right'
    g.fillText(`${i + 1}/${n}`, X + IW, baseline(g, footY + 2 * k, 24 * k * 1.2))
    g.textAlign = 'left'

    let bottom = footY - 30 * k
    if (tag && src) {
      const S = T.source
      const s: Block = { text: `출처 · ${src}`, font: fontFrom(S), lineH: S.size * S.leading, color: S.color, width: IW, align: S.align }
      const h = layout(g, s).height
      const sy = footY - 14 * k - h
      draw(g, s, X, sy)
      bottom = sy - 24 * k
    }

    if (body) {
      // 넘치면 32 → 28 → 25 로 줄인다 (플러그인과 같은 단계)
      const ps = paras(body)
      const S = T.body
      const steps = eojBodySteps(S)
      for (const [si, st] of steps.entries()) {
        const blocks = ps.map((t): Block => ({ text: t, font: fontFrom(S, st.size), lineH: st.line, color: S.color, width: IW, align: S.align }))
        const total = blocks.reduce((sum, b, j) => sum + layout(g, b).height + (j ? st.gap : 0), 0)
        const last = si === steps.length - 1
        if (y + total <= bottom || last) {
          if (y + total > bottom) overflow = true
          let by = y
          for (const b of blocks) by += draw(g, b, X, by) + st.gap
          break
        }
      }
    }
  }

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelId: p.id, blob, overflow, renderKey: renderKeyOf(p, i, n, ctx) }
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
  /** 글 묶음이 이 위로 올라가면 '넘침' 경고 (글자 크기는 고정) */
  stackTop: 640,
  dim: '#4F7A70',
}

/**
 * 글자 크기 — 모든 장 고정 (피그마 '1장 · 표지'에서 맞춘 값). 미리보기 .mint · 플러그인 MS 와 같은 값.
 * 제목 80 ExtraBold 줄높이 104(1.3) · 본문 48 Regular 줄높이 52 · 쪽수 36 · 알약 26
 */
export const MINT_TYPE = { title: 80, titleLine: 104, body: 48, bodyLine: 52, page: 36, gapPill: 16, gapBody: 32 }

async function renderMint(p: Panel, i: number, n: number, ctx: RenderCtx): Promise<RenderedCard> {
  const series = ctx.series
  const label = ctx.label
  const TY = typoAll(ctx.design, ctx.ep, p)
  const L = MINT_LAYOUT
  const PAL = mintPalette(ctx.design)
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

  g.fillStyle = PAL.bg
  g.fillRect(0, 0, W, H)
  const img = await heroOf(p)
  if (img) {
    coverFit(g, img, W, H)
    img.close()
  }
  // 아래 글 자리: 민트로 서서히 덮는다 (그림 아래가 비어 있지 않아도 읽히게)
  const grad = g.createLinearGradient(0, L.fadeTop, 0, L.fadeFull)
  grad.addColorStop(0, `rgba(${PAL.rgb},0)`)
  grad.addColorStop(1, `rgba(${PAL.rgb},${L.fadeAlpha})`)
  g.fillStyle = grad
  g.fillRect(0, L.fadeTop, W, L.fadeFull - L.fadeTop)
  g.fillStyle = `rgba(${PAL.rgb},${L.fadeAlpha})`
  g.fillRect(0, L.fadeFull, W, H - L.fadeFull)

  // 맨 아래 줄: 해시태그(없으면 출처) · 쪽수
  const footText = cover ? '' : tag || (src ? `출처 · ${src}` : '')
  const FT = TY.footer
  // 쪽수는 하단 글자 크기에 맞춰 같은 비율로 (기본 26 → 36)
  const pageFont: Font = { ...fontFrom(FT, FT.size * (MINT_TYPE.page / 26)), spacing: 0 }
  const pageW = (() => {
    setFont(g, pageFont)
    return measure(g, `${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`)
  })()
  g.fillStyle = FT.color
  g.textAlign = 'right'
  g.fillText(`${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`, L.X + L.IW, baseline(g, L.footY, 30))
  g.textAlign = 'left'
  if (footText) {
    const f: Font = { ...fontFrom(FT), spacing: FT.tracking }
    setFont(g, f)
    const maxW = L.IW - pageW - 32
    const w = measure(g, footText)
    if (w > maxW) f.size = Math.max(18, Math.floor((f.size * maxW) / w))
    setFont(g, f)
    g.fillStyle = tag ? FT.accent : FT.color
    g.fillText(footText, L.X, baseline(g, L.footY, 30))
  }

  let bottom = L.stackBottom
  if (!cover && tag && src) {
    const S = TY.source
    const sb: Block = { text: `출처 · ${src}`, font: fontFrom(S), lineH: S.size * S.leading, color: S.color, width: L.IW, align: S.align }
    const h = layout(g, sb).height
    draw(g, sb, L.X, bottom - h)
    bottom -= h + 14
  }

  const T = MINT_TYPE
  const TT = TY.title
  const title: Block | undefined = head
    ? { text: head, font: fontFrom(TT), lineH: TT.size * TT.leading, color: TT.color, width: L.IW, accent: accentRange(head, p.direction, false), mark: TT.accent, align: TT.align }
    : undefined
  const titleH = title ? layout(g, title).height : 0

  // 본문(표지는 부제): 크기 고정. 글 묶음이 너무 높이 올라가면 넘침으로 알린다
  const BT = cover ? TY.subtitle : TY.body
  const bodyB: Block | undefined = body
    ? { text: body.replace(/\n\s*\n/g, '\n'), font: fontFrom(BT), lineH: BT.size * BT.leading, color: BT.color, width: L.IW, align: BT.align }
    : undefined
  const bodyH = bodyB ? layout(g, bodyB).height : 0
  if (bottom - bodyH - (bodyB && title ? T.gapBody : 0) - titleH - T.gapPill - 44 < L.stackTop) overflow = true
  let y = bottom
  if (bodyB) {
    y -= bodyH
    draw(g, bodyB, L.X, y)
    y -= T.gapBody
  }
  if (title) {
    y -= titleH
    draw(g, title, L.X, y)
    y -= T.gapPill
  }
  const sp = pill(g, series, 1, { x: L.X, y: y - 44 }, { bg: PAL.pill, ink: PAL.pillInk, minW: 0 })
  // 표지: 연재 알약 옆에 카테고리 라벨 (색만 카테고리별)
  if (cover && label) pill(g, label.text, 1, { x: L.X + sp.w + 12, y: y - 44 }, { bg: label.color, ink: PAL.pillInk, minW: 0 })

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelId: p.id, blob, overflow, renderKey: renderKeyOf(p, i, n, ctx) }
}

/** PNG로 바로 만들 수 있는 디자인 */
export const canRender = (d: CardDesign) => mintLike(d) || d === 'eojjeoda' || d === 'animal' || d === 'animal_reel'

/* ───────── 동물 템플릿 (명세 5.1 · 5.3) ─────────
 * 이미지와 글자는 독립 레이어: 사진(장 그림)은 그대로 두고 글 레이어만 그 위·아래에 그린다.
 * 글 레이어 위치(x·y)·폭(w)·줄 수(maxLines)는 글자 디자인에서 바꿀 수 있고, 없으면 템플릿이 자동으로 쌓는다.
 * 줄 수를 넘으면 크기를 0.92배씩 줄이되 최소 크기(제목 44·본문 28·출처 22) 아래로는 줄이지 않고 경고한다 (자르지 않음).
 */
const ANIMAL_MIN: Record<'title' | 'subtitle' | 'body' | 'source', number> = { title: 44, subtitle: 28, body: 28, source: 22 }

interface Fitted {
  block: Block
  height: number
  lines: number
  /** 최소 크기로도 줄 수를 넘음 */
  over: boolean
}

/** 줄 수에 맞게 (크기를 직접 바꾼 칸은 줄이지 않는다) */
function fitBlock(g: Ctx, text: string, S: ResolvedStyle, width: number, maxLines: number | undefined, min: number, size = S.size, accent?: [number, number]): Fitted {
  let sz = size
  const make = (z: number): Block => ({ text, font: fontFrom(S, z), lineH: z * S.leading, color: S.color, hot: S.accent, width, accent, align: S.align })
  let b = make(sz)
  let l = layout(g, b)
  const shrink = !S.changed.includes('size')
  while (maxLines && l.lines.length > maxLines && shrink && sz > min) {
    sz = Math.max(min, Math.round(sz * 0.92))
    b = make(sz)
    l = layout(g, b)
  }
  return { block: b, height: l.height, lines: l.lines.length, over: !!maxLines && l.lines.length > maxLines }
}

async function renderAnimal(p: Panel, i: number, n: number, ctx: RenderCtx): Promise<RenderedCard> {
  const reel = ctx.design === 'animal_reel'
  const { w: W, h: H } = canvasSize(ctx.design)
  const T = typoAll(ctx.design, ctx.ep, p)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const cover = i === 0
  const head = p.scene.trim()
  const body = p.narration.trim().replace(/\n\s*\n/g, '\n')
  const src = p.action.trim()
  const notes: string[] = []
  let overflow = false

  g.fillStyle = ANIMAL.bg
  g.fillRect(0, 0, W, H)
  const img = await heroOf(p)
  // 사진 자리: 릴스는 화면 전체, 4:5 는 표지 위 880 · 본문 장 위 760 (사진이 없으면 글만 — AI 사진으로 채우지 않는다)
  const photoH = reel ? H : img ? (cover ? 880 : 760) : 0
  if (img) {
    g.save()
    g.beginPath()
    g.rect(0, 0, W, photoH)
    g.clip()
    coverFit(g, img, W, photoH)
    g.restore()
    img.close()
    const fadeTop = reel ? H * 0.42 : photoH - 240
    const fadeEnd = reel ? H * 0.62 : photoH
    const grad = g.createLinearGradient(0, fadeTop, 0, fadeEnd)
    grad.addColorStop(0, 'rgba(34,43,41,0)')
    grad.addColorStop(1, reel ? 'rgba(34,43,41,0.9)' : 'rgba(34,43,41,1)')
    g.fillStyle = grad
    g.fillRect(0, fadeTop, W, fadeEnd - fadeTop)
    if (reel) {
      g.fillStyle = 'rgba(34,43,41,0.9)'
      g.fillRect(0, fadeEnd, W, H - fadeEnd)
    }
  } else {
    notes.push(cover || reel ? '사진 없음 — 권리를 확인한 사진을 장에 첨부하세요' : '사진 없음 (글만 있는 장)')
    // 글만 있는 장: 위에 짧은 포인트 선
    g.fillStyle = ANIMAL.accent
    g.fillRect(72, reel ? 300 : 150, 72, 6)
  }

  const X = 72
  const IW = reel ? 840 : 936
  // 글 레이어
  const tt = reel ? { size: T.title.size, maxLines: T.title.maxLines } : animalTitle(T.title, cover)
  const titleS = T.title
  const bodyS = cover ? T.subtitle : T.body
  const L = {
    title: head ? fitBlock(g, head, titleS, titleS.w ?? IW, tt.maxLines, ANIMAL_MIN.title, tt.size, accentRange(head, p.direction, false)) : undefined,
    body: body ? fitBlock(g, body, bodyS, bodyS.w ?? IW, bodyS.maxLines, cover ? ANIMAL_MIN.subtitle : ANIMAL_MIN.body) : undefined,
    source: src ? fitBlock(g, `${img && (cover || reel) ? '사진·출처' : '출처'} · ${src}`, T.source, T.source.w ?? IW, T.source.maxLines, ANIMAL_MIN.source) : undefined,
  }
  if (L.title?.over) notes.push(`제목이 ${tt.maxLines}줄을 넘어요 — 글을 줄이거나 줄 수를 늘리세요`)
  if (L.body?.over) notes.push(`${cover ? '부제' : '본문'}이 ${bodyS.maxLines}줄을 넘어요`)
  if (L.source?.over) notes.push('출처가 길어요')

  // 아래 한계 (출처·쪽수 위) — 릴스는 인스타 아래 UI(420px) 위
  const footTop = reel ? H - 420 : H - 90
  const srcH = L.source?.height ?? 0
  const srcTop = T.source.y ?? footTop - srcH - (reel ? 16 : 10)
  const limit = (T.source.y === undefined ? srcTop : footTop) - 24
  const gap = reel ? 24 : 22

  // 자동 위치: 4:5 는 사진 아래에서 아래로 쌓기, 릴스는 아래(limit)에 붙여 위로 쌓기
  const titleH = L.title?.height ?? 0
  const bodyH = L.body?.height ?? 0
  const stackH = titleH + (L.title && L.body ? gap : 0) + bodyH
  const autoTop = reel ? limit - stackH : img ? photoH + (cover ? 25 : 40) : cover ? 380 : 200
  const titleTop = titleS.y ?? autoTop
  const bodyTop = bodyS.y ?? (L.title ? titleTop + titleH + gap : autoTop)

  if (L.title) draw(g, L.title.block, titleS.x ?? X, titleTop)
  if (L.body) draw(g, L.body.block, bodyS.x ?? X, bodyTop)
  if (L.source) draw(g, L.source.block, T.source.x ?? X, srcTop)

  const bottom = Math.max(L.title ? titleTop + titleH : 0, L.body ? bodyTop + bodyH : 0)
  if (bottom > limit + 1) {
    overflow = true
    notes.push(reel ? '글이 아래 인스타 화면 요소 자리까지 내려가요' : '글이 출처·쪽수 자리까지 내려가요')
  }
  const top = Math.min(L.title ? titleTop : H, L.body ? bodyTop : H)
  if (reel && top < 220) {
    overflow = true
    notes.push('글이 위쪽 화면 요소 자리(220px)까지 올라가요')
  }
  if (!reel && img && top < photoH - 40 && (titleS.y === undefined && bodyS.y === undefined)) {
    overflow = true
    notes.push('글이 사진을 가려요')
  }
  if (L.title?.over || L.body?.over) overflow = true

  // 쪽수 (4:5 만 · 릴스는 한 장씩 영상으로 이어 붙여서 넣지 않는다)
  if (!reel && n > 1) {
    const FT = T.footer
    setFont(g, { ...fontFrom(FT), spacing: 0 })
    g.fillStyle = FT.color
    g.textAlign = 'right'
    g.fillText(`${i + 1}/${n}`, X + 936, baseline(g, H - 78, FT.size * 1.2))
    g.textAlign = 'left'
  }

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelId: p.id, blob, overflow, renderKey: renderKeyOf(p, i, n, ctx), notes }
}

/** 디자인에 맞게 장들을 PNG로. all: 그 편의 전체 장 (쪽수·표지 판단용), panels: 그릴 장 */
/** 표지 카테고리 라벨 (어쩌다 발견 민트) */
export interface CoverLabel {
  text: string
  color: string
}

/** 디자인에 맞게 장들을 PNG로. ctx: 템플릿·연재 이름·라벨·이 편 글자 디자인, all: 그 편의 전체 장 (쪽수·표지 판단용), panels: 그릴 장 */
export async function renderCards(ctx: RenderCtx, panels: Panel[], all: Panel[] = panels): Promise<RenderedCard[]> {
  const text = panels.map((p) => [p.scene, p.narration, p.direction, p.dialogue, p.action].join(' ')).join(' ') + ctx.series + (ctx.label?.text ?? '') + '출처 · 0123456789/'
  await loadFonts(text, panels.flatMap((p) => Object.values(typoAll(ctx.design, ctx.ep, p))))
  const out: RenderedCard[] = []
  const mint = mintLike(ctx.design)
  const animal = ctx.design === 'animal' || ctx.design === 'animal_reel'
  for (const p of panels) {
    const i = all.findIndex((x) => x.id === p.id)
    out.push(animal ? await renderAnimal(p, i, all.length, ctx) : mint ? await renderMint(p, i, all.length, ctx) : await renderOne(p, i, all.length, ctx))
  }
  return out
}

/**
 * 그린 PNG를 게시 슬라이드에 붙인다. 장 그림(표지 그림)은 그대로 두니 글을 고치면 다시 만들면 된다.
 * 피그마 완성본(assetIsFinal)이 붙은 장은 그리지 않고 그 완성본을 쓴다.
 */
export async function applyRendered(episodeId: string, panels: Panel[], slides: Slide[], rendered: RenderedCard[]) {
  const assetOf = new Map<string, string>()
  const keyOf = new Map<string, string>()
  for (const r of rendered) {
    const a = await putAsset(new File([r.blob], `card-${panels.findIndex((p) => p.id === r.panelId) + 1}.png`, { type: 'image/png' }), 'slide')
    assetOf.set(r.panelId, a.id)
    keyOf.set(r.panelId, r.renderKey)
  }
  for (const p of panels) if (p.assetIsFinal && p.assetId && !assetOf.has(p.id)) assetOf.set(p.id, p.assetId)
  // 슬라이드를 지금 장 순서·장 수에 맞춘다: 장마다 한 장 (대체텍스트는 그 장의 기존 슬라이드에서 이어받음).
  // 지운 장의 슬라이드(장 연결이 비어 버린 것 포함)는 뺀다. 카드뉴스는 장마다 한 장이 전부다
  const live = new Set(panels.map((p) => p.id))
  const byPanel = new Map<string, Slide>()
  for (const s of slides) if (s.panelIds.length === 1 && live.has(s.panelIds[0]) && !byPanel.has(s.panelIds[0])) byPanel.set(s.panelIds[0], s)
  // 대체텍스트: 예전 슬라이드에서 이어받되, 장 글이 바뀌었으면 자동으로 쓴 것은 지금 글로 새로 쓴다 (직접 고친 것은 그대로 두고 경고)
  const next: Slide[] = panels.map((p, i) => {
    const s = byPanel.get(p.id) ?? newSlide(episodeId, i + 1, 'content', [p.id])
    const id = assetOf.get(p.id)
    const alt = nextAlt(s, p, i, panels.length)
    const base = { ...s, ...alt, order: i + 1 }
    if (!id) return base
    // 피그마 완성본(장에 붙은 글자 포함 이미지)은 사이트가 그린 게 아니라 지문을 남기지 않는다
    return { ...base, assetId: id, isFinalImage: true, renderKey: keyOf.get(p.id) }
  })
  const kept = new Set(next.map((s) => s.assetId).filter(Boolean))
  const old = slides.map((s) => s.assetId).filter((x): x is string => !!x && !kept.has(x))
  await saveSlides(episodeId, next)
  // 지난번에 그린 PNG는 다른 데서 안 쓰면 지운다
  for (const id of old) await deleteAssetIfUnused(id)
  return next.length
}
