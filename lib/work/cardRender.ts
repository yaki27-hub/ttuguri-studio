/*
 * 카드뉴스 '어쩌다 발견' 완성본을 사이트 안에서 PNG(1080×1350)로 그린다 — 피그마 없이 게시 슬라이드까지.
 *
 * 배치는 피그마 플러그인 buildEojjeoda(public/figma-plugin/code.js)·미리보기(app/work.css .eoj)와 같은 값이다.
 * 원본 좌표는 864×1080 (피그마 1080×1350 의 0.8배) → k = W/864 로 키운다. 셋 중 하나를 고치면 나머지도 맞출 것.
 */
import { deleteAssetIfUnused, getAsset, newSlide, putAsset, saveSlides } from './repo'
import type { Panel, Slide } from './types'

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
  /** 이 범위는 강조색 */
  accent?: [number, number]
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
      g.fillStyle = hot ? C.accent : b.color
      g.fillText(seg, cx, y)
      cx += measure(g, seg)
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
function pill(g: Ctx, text: string, k: number, at: { x?: number; cx?: number; y: number }) {
  const f: Font = { weight: W8.heavy, size: 26 * k, spacing: -0.5 * k }
  setFont(g, f)
  const w = Math.max(183 * k, measure(g, text) + 40 * k)
  const h = 44 * k
  const x = at.cx !== undefined ? at.cx - w / 2 : at.x!
  g.fillStyle = C.accent
  roundRect(g, x, at.y, w, h, h / 2)
  g.fill()
  g.fillStyle = C.black
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.fillText(text, x + w / 2, baseline(g, at.y, h))
  g.textAlign = 'left'
  return { w, h }
}

/** 그림을 칸에 꽉 차게 (object-fit: cover) */
function cover(g: Ctx, img: ImageBitmap, w: number, h: number) {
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
      cover(g, img, W, heroH)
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
  const old: string[] = []
  let next: Slide[]
  if (slides.length) {
    next = slides.map((s) => {
      const id = s.panelIds.length === 1 ? assetOf.get(s.panelIds[0]) : undefined
      if (!id) return s
      if (s.assetId && s.assetId !== id) old.push(s.assetId)
      return { ...s, assetId: id, isFinalImage: true }
    })
  } else next = panels.map((p, i) => newSlide(episodeId, i + 1, 'content', [p.id], assetOf.get(p.id)))
  await saveSlides(episodeId, next)
  // 지난번에 그린 PNG는 다른 데서 안 쓰면 지운다
  for (const id of old) await deleteAssetIfUnused(id)
  return next.length
}
