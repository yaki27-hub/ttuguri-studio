/*
 * 인스타툰 완성본을 사이트 안에서 PNG로 그린다 — 피그마 없이 그림 위에 제목·대사·자막을 올린다.
 *
 * 배치는 피그마 플러그인 buildToonFeed(public/figma-plugin/code.js)를 따른다:
 *   왼쪽 위 워터마크 · 오른쪽 위 컷 번호 · 첫 컷 위쪽에 첫 화면 문구(제목) · 그 아래로 흰 말풍선.
 * 다른 점: 자동 완성본이라 손으로 옮길 수 없으니, 말풍선은 인물 위치(왼쪽·가운데·오른쪽)에 맞춰 놓고
 * 자막·내레이션은 아래쪽 반투명 상자로 내린다. 글꼴은 Pretendard 하나만 쓴다(웹에서 늘 불러올 수 있는 글꼴).
 */
import { figmaStyle } from './artGuide'
import type { RenderedCard } from './cardRender'
import { getAsset } from './repo'
import type { CharacterSettings, Episode, ImageMemo, Panel } from './types'

const FAMILY = '"Pretendard Variable", Pretendard, "Noto Sans KR", system-ui, sans-serif'
const INK = '#1F1F24'
const PAD = 88
const MARK = { size: 44, color: '#6B5E4F', x: 80, y: 60, right: 1014 }
const TITLE = { size: 120, min: 68, color: '#1F1A14', highlight: '#FF383C', line: 1.2, y: 150, stroke: 12 }
const BUBBLE = { size: 44, min: 34, line: 1.36, padX: 34, padY: 22, radius: 40, gap: 18, stroke: 3 }
const CAPTION = { size: 38, min: 30, line: 1.48, padX: 28, padY: 18, radius: 18, bottom: 64 }

type Ctx = CanvasRenderingContext2D

const font = (g: Ctx, weight: number, size: number) => {
  g.font = `${weight} ${size}px ${FAMILY}`
}

/** 띄어쓰기 단위 줄바꿈 (한 단어가 폭보다 길면 글자 단위). 원문의 줄바꿈은 그대로 */
function wrap(g: Ctx, text: string, width: number): string[] {
  const out: string[] = []
  for (const raw of text.split('\n')) {
    let line = ''
    for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (g.measureText(next).width <= width) {
        line = next
        continue
      }
      if (line) out.push(line)
      line = ''
      let rest = word
      while (g.measureText(rest).width > width && rest.length > 1) {
        let k = rest.length - 1
        while (k > 1 && g.measureText(rest.slice(0, k)).width > width) k--
        out.push(rest.slice(0, k))
        rest = rest.slice(k)
      }
      line = rest
    }
    out.push(line)
  }
  return out.filter((l, i, a) => l || (i > 0 && i < a.length - 1))
}

function baseline(g: Ctx, top: number, lineH: number) {
  const m = g.measureText('가Ag')
  const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent
  const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent
  return top + (lineH + asc - desc) / 2
}

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h / 2, w / 2)
  g.beginPath()
  g.moveTo(x + rr, y)
  g.arcTo(x + w, y, x + w, y + h, rr)
  g.arcTo(x + w, y + h, x, y + h, rr)
  g.arcTo(x, y + h, x, y, rr)
  g.arcTo(x, y, x + w, y, rr)
  g.closePath()
}

/** "[히터]랑 싸워야" → 글자 "히터랑 싸워야" + 강조 글자 위치 */
function markup(s: string) {
  const hot = new Set<number>()
  let text = ''
  let last = 0
  for (const m of s.matchAll(/\[([^[\]\n]+)\]/g)) {
    text += s.slice(last, m.index)
    for (let k = 0; k < m[1].length; k++) hot.add(text.length + k)
    text += m[1]
    last = m.index! + m[0].length
  }
  return { text: text + s.slice(last), hot }
}

/** 제목: 가운데, 굵게, 흰 테두리. [단어]는 강조색. 두 줄을 넘으면 글자를 줄인다. 돌려주는 값: 높이 */
function drawTitle(g: Ctx, raw: string, W: number, top: number) {
  const { text, hot } = markup(raw.trim())
  const width = W - PAD * 2
  let size = TITLE.size
  let lines: string[] = []
  for (; size >= TITLE.min; size -= 6) {
    font(g, 800, size)
    lines = wrap(g, text, width)
    if (lines.length <= 2) break
  }
  size = Math.max(size, TITLE.min)
  font(g, 800, size)
  const lineH = size * TITLE.line
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.lineJoin = 'round'
  let pos = 0
  lines.forEach((line, i) => {
    // 이 줄이 원문 어디에서 시작하는지 (강조 글자 위치를 맞추려고)
    const at = text.indexOf(line, pos)
    pos = at + line.length
    const y = baseline(g, top + i * lineH, lineH)
    let x = (W - g.measureText(line).width) / 2
    g.strokeStyle = '#FFFFFF'
    g.lineWidth = TITLE.stroke
    g.strokeText(line, x, y)
    for (let k = 0; k < line.length; k++) {
      g.fillStyle = hot.has(at + k) ? TITLE.highlight : TITLE.color
      g.fillText(line[k], x, y)
      x += g.measureText(line.slice(0, k + 1)).width - g.measureText(line.slice(0, k)).width
    }
  })
  return lines.length * lineH
}

interface Line {
  text: string
  align: 'left' | 'center' | 'right'
}

/** 한 컷에 올릴 글: 말풍선(인물 대사·기타 대사)과 아래 자막 */
export function toonTexts(ep: Pick<Episode, 'format' | 'hookText'>, p: Panel, i: number) {
  const spoken = (p.cast ?? []).filter((c) => c.dialogue.trim())
  const bubbles: Line[] = spoken.map((c) => ({
    // 말하는 사람이 둘 이상이면 누가 한 말인지 이름을 붙인다 (말풍선 꼬리가 없으므로)
    text: spoken.length > 1 ? `${c.name || '인물'}: ${c.dialogue.trim()}` : c.dialogue.trim(),
    align: c.position === 'left' ? 'left' : c.position === 'right' ? 'right' : 'center',
  }))
  if (p.dialogue.trim()) bubbles.push({ text: p.dialogue.trim(), align: 'center' })
  const plainHook = (ep.hookText ?? '').replace(/\[([^[\]\n]+)\]/g, '$1').trim()
  // 한컷에서 자막이 비어 있으면 첫 화면 문구를 그림 안 자막으로 쓴다 (피그마 내보내기와 같은 규칙)
  const caption = p.narration.trim() || (ep.format === 'single' && i === 0 ? plainHook : '')
  const title = i === 0 && ep.format !== 'single' ? (ep.hookText ?? '').trim() : ''
  return { title, bubbles, caption }
}

/** 말풍선 묶음을 위에서 아래로. 돌려주는 값: 끝난 y */
function drawBubbles(g: Ctx, list: Line[], W: number, top: number, size: number) {
  const lineH = size * BUBBLE.line
  let y = top
  for (const b of list) {
    font(g, 600, size)
    const lines = wrap(g, b.text, W - PAD * 2 - BUBBLE.padX * 2)
    const tw = Math.max(...lines.map((l) => g.measureText(l).width))
    const w = tw + BUBBLE.padX * 2
    const h = lines.length * lineH + BUBBLE.padY * 2
    const x = b.align === 'left' ? PAD : b.align === 'right' ? W - PAD - w : (W - w) / 2
    g.fillStyle = '#FFFFFF'
    roundRect(g, x, y, w, h, BUBBLE.radius)
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = BUBBLE.stroke
    g.stroke()
    g.fillStyle = INK
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    lines.forEach((l, k) => g.fillText(l, x + w / 2, baseline(g, y + BUBBLE.padY + k * lineH, lineH)))
    y += h + BUBBLE.gap
  }
  return y
}

/** 말풍선 묶음의 높이만 잰다 */
function bubblesHeight(g: Ctx, list: Line[], W: number, size: number) {
  font(g, 600, size)
  return list.reduce((sum, b) => sum + wrap(g, b.text, W - PAD * 2 - BUBBLE.padX * 2).length * size * BUBBLE.line + BUBBLE.padY * 2 + BUBBLE.gap, 0)
}

/** 아래 자막 상자. 돌려주는 값: 줄 수 */
function drawCaption(g: Ctx, text: string, W: number, H: number) {
  let size = CAPTION.size
  let lines: string[] = []
  for (; size >= CAPTION.min; size -= 4) {
    font(g, 500, size)
    lines = wrap(g, text, W - PAD * 2 - CAPTION.padX * 2)
    if (lines.length <= 3) break
  }
  size = Math.max(size, CAPTION.min)
  font(g, 500, size)
  const lineH = size * CAPTION.line
  const w = Math.max(...lines.map((l) => g.measureText(l).width)) + CAPTION.padX * 2
  const h = lines.length * lineH + CAPTION.padY * 2
  const x = (W - w) / 2
  const y = H - CAPTION.bottom - h
  g.fillStyle = 'rgba(255,255,255,0.86)'
  roundRect(g, x, y, w, h, CAPTION.radius)
  g.fill()
  g.fillStyle = INK
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  lines.forEach((l, k) => g.fillText(l, W / 2, baseline(g, y + CAPTION.padY + k * lineH, lineH)))
  return lines.length
}

async function loadFonts(text: string) {
  if (typeof document === 'undefined' || !document.fonts) return
  await Promise.all([800, 700, 600, 500].map((w) => document.fonts.load(`${w} 32px ${FAMILY}`, text || '가').catch(() => [])))
}

export interface ToonRenderInput {
  ep: Pick<Episode, 'format' | 'hookText'>
  /** 그릴 컷 */
  panels: Panel[]
  /** 그 편의 전체 컷 (컷 번호용) */
  all: Panel[]
  settings: CharacterSettings
  memo: Pick<ImageMemo, 'ratio'>
}

/** 컷마다 그림 + 글자를 올린 PNG. overflow: 글이 그림의 절반 가까이를 덮은 컷 */
export async function renderToon({ ep, panels, all, settings, memo }: ToonRenderInput): Promise<RenderedCard[]> {
  const st = figmaStyle(settings)
  const W = 1080
  const H = memo.ratio === '1:1' ? 1080 : 1350
  const n = all.length
  await loadFonts(panels.map((p) => [p.narration, p.dialogue, ...(p.cast ?? []).map((c) => `${c.name}${c.dialogue}`)].join('')).join('') + (ep.hookText ?? '') + st.watermark + '0123456789/:')
  const out: RenderedCard[] = []
  for (const p of panels) {
    const i = all.findIndex((x) => x.id === p.id)
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')!
    g.fillStyle = '#FFFFFF'
    g.fillRect(0, 0, W, H)
    const a = p.assetId ? await getAsset(p.assetId) : undefined
    if (a) {
      try {
        const img = await createImageBitmap(a.blob)
        const s = Math.max(W / img.width, H / img.height)
        g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s)
        img.close()
      } catch {
        /* 읽을 수 없는 그림은 흰 바탕으로 */
      }
    }

    // 왼쪽 위 워터마크 · 오른쪽 위 컷 번호
    font(g, 700, MARK.size)
    g.fillStyle = MARK.color
    g.textBaseline = 'alphabetic'
    if (st.watermark) {
      g.textAlign = 'left'
      g.fillText(st.watermark, MARK.x, baseline(g, MARK.y, MARK.size * 1.2))
    }
    if (st.cutNumbers && n > 1) {
      g.textAlign = 'right'
      g.fillText(`${i + 1}/${n}`, MARK.right, baseline(g, MARK.y, MARK.size * 1.2))
    }

    const t = toonTexts(ep, p, i)
    let y = TITLE.y
    if (t.title) y += drawTitle(g, t.title, W, y) + 28
    let overflow = false
    if (t.bubbles.length) {
      // 말풍선이 그림 절반을 넘겨 덮으면 글자를 줄여 본다
      const room = H * 0.5 - y
      let size = BUBBLE.size
      while (size > BUBBLE.min && bubblesHeight(g, t.bubbles, W, size) > room) size -= 2
      overflow = drawBubbles(g, t.bubbles, W, y, size) > H * 0.5 + BUBBLE.gap
    }
    if (t.caption && drawCaption(g, t.caption, W, H) > 3) overflow = true

    const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
    out.push({ panelId: p.id, blob, overflow })
  }
  return out
}
