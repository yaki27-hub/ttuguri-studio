/*
 * 인스타툰 템플릿: 컷 그림 + 대사 자막을 사이트에서 바로 게시용 PNG로 (피그마 없이)
 * - single (툰 1컷): 컷 한 장 = 게시 한 장. 그림 아래 흰 띠에 대사.
 * - cuts (컷자막형): 컷 한 장 = 게시 한 장. 그림 위 아래쪽에 자막 상자. 릴스 프레임으로도 쓴다.
 * - comic (툰 2~4컷): 컷 2~4개를 게시 한 장에. 2·3컷은 세로로, 4컷은 2×2.
 * 그림은 다시 만들지 않는다. 대사·제목·글자 크기가 바뀌면 지문(renderKey)이 달라져 '다시 필요'가 된다.
 */
import { deleteAssetIfUnused, getAsset, putAsset, saveSlides } from './repo'
import { hashText } from './cardSync'
import type { Episode, Panel, Slide } from './types'

export type ToonLayout = 'single' | 'cuts' | 'comic'
export const TOON_LAYOUT_LABEL: Record<ToonLayout, string> = {
  single: '툰 1컷 — 그림 + 아래 대사 띠',
  cuts: '컷자막형 — 컷마다 한 장, 그림 위 자막',
  comic: '툰 2~4컷 — 한 장에 모으기 (4컷은 2×2)',
}
export const TOON_LAYOUTS = Object.keys(TOON_LAYOUT_LABEL) as ToonLayout[]

export interface ToonTemplate {
  layout: ToonLayout
  /** 맨 위 제목 줄 (없으면 안 넣음) */
  header?: string
  /** 대사 글자 크기 (px, 1080 기준) */
  size?: number
  /** 화자 이름을 붙일지 (여러 명이 말할 때 기본 on) */
  names?: boolean
}

export const TOON_W = 1080
export const TOON_H = 1350
export const TOON_V = 1
const FAMILY = '"Pretendard Variable", Pretendard, "Noto Sans KR", system-ui, sans-serif'
const T = { bg: '#FFFFFF', ink: '#1E1E1E', dim: '#6B6B6B', line: '#E6E2DA', box: 'rgba(255,255,255,0.94)' }
const DEFAULT_SIZE: Record<ToonLayout, number> = { single: 46, cuts: 44, comic: 32 }
export const toonSize = (t: ToonTemplate) => t.size ?? DEFAULT_SIZE[t.layout]

/** 편에 고른 레이아웃이 없으면 형식에서 짐작한다 (single → 1컷, four → 2~4컷, captions → 컷자막형) */
export function toonOf(ep: Pick<Episode, 'toonTemplate' | 'format'>): ToonTemplate {
  if (ep.toonTemplate) return ep.toonTemplate
  return { layout: ep.format === 'four' ? 'comic' : ep.format === 'captions' ? 'cuts' : 'single' }
}

/** 컷 하나의 자막 줄. 여러 명이 말하면 이름을 붙인다 */
export function toonLines(p: Pick<Panel, 'cast' | 'dialogue' | 'narration'>, names?: boolean): string[] {
  const said = (p.cast ?? []).filter((c) => c.dialogue.trim())
  const multi = names ?? new Set(said.map((c) => c.name.trim())).size > 1
  const out: string[] = []
  if (p.narration?.trim()) out.push(p.narration.trim())
  for (const c of said) out.push(multi && c.name.trim() ? `${c.name.trim()}: ${c.dialogue.trim()}` : c.dialogue.trim())
  if (p.dialogue?.trim()) out.push(p.dialogue.trim())
  return out
}

/** 게시 한 장에 들어가는 컷 묶음 */
export function toonGroups(panels: Panel[], layout: ToonLayout): Panel[][] {
  if (layout !== 'comic') return panels.map((p) => [p])
  const out: Panel[][] = []
  for (let i = 0; i < panels.length; i += 4) out.push(panels.slice(i, i + 4))
  return out
}

export function toonKey(group: Panel[], t: ToonTemplate, page: number, pages: number) {
  return 't' + hashText(JSON.stringify([TOON_V, t.layout, t.header ?? '', toonSize(t), t.names ?? null, page, pages, group.map((p) => [p.id, p.assetId ?? '', toonLines(p, t.names)])]))
}

export type ToonState = 'fresh' | 'stale' | 'missing'
/** 게시 슬라이드가 지금 컷·대사·템플릿과 맞는지 (슬라이드 순서 = 묶음 순서) */
export function toonStates(panels: Panel[], slides: Slide[], t: ToonTemplate): ToonState[] {
  const groups = toonGroups(panels, t.layout)
  const ss = [...slides].sort((a, b) => a.order - b.order)
  return groups.map((g, i) => {
    const s = ss[i]
    if (!s?.assetId) return 'missing'
    return s.renderKey === toonKey(g, t, i + 1, groups.length) ? 'fresh' : 'stale'
  })
}

/* ───────── 그리기 ───────── */

type Ctx = CanvasRenderingContext2D

function wrap(g: Ctx, text: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const next = line + word
      if (g.measureText(next).width <= width || !line.trim()) {
        // 한 단어가 너무 길면 글자 단위로 자른다
        if (g.measureText(next).width > width && !line.trim()) {
          for (const ch of word) {
            if (g.measureText(line + ch).width > width && line) {
              out.push(line)
              line = ch
            } else line += ch
          }
        } else line = next
      } else {
        out.push(line.trimEnd())
        line = word.trimStart()
      }
    }
    out.push(line.trimEnd())
  }
  return out.filter((l, i, a) => l || (i > 0 && i < a.length - 1))
}

function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

async function bitmapOf(p: Panel) {
  if (!p.assetId) return undefined
  const a = await getAsset(p.assetId)
  return a ? createImageBitmap(a.blob) : undefined
}

/** 그림을 칸에 꽉 차게 (가운데 기준으로 자름). 그림이 없으면 옅은 칸 + 안내 */
function drawCut(g: Ctx, img: ImageBitmap | undefined, x: number, y: number, w: number, h: number, label: string) {
  g.save()
  rr(g, x, y, w, h, 18)
  g.clip()
  if (img) {
    const k = Math.max(w / img.width, h / img.height)
    const iw = img.width * k
    const ih = img.height * k
    g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
  } else {
    g.fillStyle = '#F1EEE8'
    g.fillRect(x, y, w, h)
    g.fillStyle = T.dim
    g.font = `500 28px ${FAMILY}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`${label} 그림 없음`, x + w / 2, y + h / 2)
  }
  g.restore()
  g.strokeStyle = T.line
  g.lineWidth = 2
  rr(g, x, y, w, h, 18)
  g.stroke()
}

interface TextFit {
  lines: string[]
  size: number
  lineH: number
}

/** 칸 폭에 맞춰 줄바꿈하고, maxLines를 넘으면 0.92배씩 줄인다 (최소 min) */
function fitText(g: Ctx, lines: string[], width: number, size: number, maxLines: number, min: number): TextFit & { over: boolean } {
  let s = size
  for (;;) {
    g.font = `600 ${s}px ${FAMILY}`
    const out = lines.flatMap((l) => wrap(g, l, width))
    if (out.length <= maxLines || s <= min) return { lines: out, size: s, lineH: Math.round(s * 1.35), over: out.length > maxLines }
    s = Math.max(min, Math.floor(s * 0.92))
  }
}

function drawLines(g: Ctx, f: TextFit, cx: number, top: number) {
  g.font = `600 ${f.size}px ${FAMILY}`
  g.fillStyle = T.ink
  g.textAlign = 'center'
  g.textBaseline = 'top'
  f.lines.forEach((l, i) => g.fillText(l, cx, top + i * f.lineH))
}

function header(g: Ctx, text: string | undefined) {
  if (!text?.trim()) return 0
  g.font = `800 44px ${FAMILY}`
  g.fillStyle = T.ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const t = wrap(g, text.trim(), TOON_W - 120)[0] ?? ''
  g.fillText(t, TOON_W / 2, 70)
  return 130
}

export interface RenderedToon {
  panelIds: string[]
  blob: Blob
  renderKey: string
  notes: string[]
}

async function fonts() {
  try {
    await Promise.all([document.fonts.load(`600 40px ${FAMILY}`), document.fonts.load(`800 44px ${FAMILY}`)])
  } catch {
    /* 글꼴을 못 받아도 시스템 글꼴로 그린다 */
  }
  return document.fonts.check(`600 40px Pretendard`)
}

async function renderGroup(group: Panel[], all: Panel[], t: ToonTemplate, page: number, pages: number): Promise<RenderedToon> {
  const c = document.createElement('canvas')
  c.width = TOON_W
  c.height = TOON_H
  const g = c.getContext('2d')!
  g.fillStyle = T.bg
  g.fillRect(0, 0, TOON_W, TOON_H)
  const notes: string[] = []
  const size = toonSize(t)
  const cutNo = (p: Panel) => `컷 ${all.indexOf(p) + 1}`
  const imgs = await Promise.all(group.map(bitmapOf))
  const M = 48

  if (t.layout === 'cuts') {
    // 그림 전체 + 아래쪽 자막 상자
    const p = group[0]
    drawCut(g, imgs[0], 0, 0, TOON_W, TOON_H, cutNo(p))
    const lines = toonLines(p, t.names)
    if (lines.length) {
      const f = fitText(g, lines, TOON_W - 2 * M - 80, size, 3, 30)
      if (f.over) notes.push(`${cutNo(p)}: 자막이 3줄을 넘어요`)
      const h = f.lines.length * f.lineH + 56
      const y = TOON_H - h - 90
      g.save()
      g.shadowColor = 'rgba(0,0,0,0.22)'
      g.shadowBlur = 24
      g.shadowOffsetY = 4
      g.fillStyle = T.box
      rr(g, M, y, TOON_W - 2 * M, h, 26)
      g.fill()
      g.restore()
      drawLines(g, f, TOON_W / 2, y + 28)
    }
  } else if (t.layout === 'single') {
    const top = header(g, t.header)
    const p = group[0]
    const lines = toonLines(p, t.names)
    const f = lines.length ? fitText(g, lines, TOON_W - 2 * M - 40, size, 4, 30) : undefined
    if (f?.over) notes.push(`${cutNo(p)}: 대사가 4줄을 넘어요`)
    const band = f ? f.lines.length * f.lineH + 80 : 0
    drawCut(g, imgs[0], M, top + (top ? 0 : M), TOON_W - 2 * M, TOON_H - band - (top || M) - M, cutNo(p))
    if (f) drawLines(g, f, TOON_W / 2, TOON_H - band - M + 40)
  } else {
    // comic: 2·3컷은 세로 줄, 4컷은 2×2. 칸마다 그림 + 아래 대사
    const top = header(g, t.header) || M
    const n = group.length
    const cols = n === 4 ? 2 : 1
    const rows = Math.ceil(n / cols)
    const gap = 24
    const cellW = (TOON_W - 2 * M - (cols - 1) * gap) / cols
    const cellH = (TOON_H - top - M - (rows - 1) * gap) / rows
    const maxLines = cols === 2 ? 3 : 2
    group.forEach((p, k) => {
      const cx = M + (k % cols) * (cellW + gap)
      const cy = top + Math.floor(k / cols) * (cellH + gap)
      const lines = toonLines(p, t.names)
      const f = lines.length ? fitText(g, lines, cellW - 24, size, maxLines, 22) : undefined
      if (f?.over) notes.push(`${cutNo(p)}: 대사가 ${maxLines}줄을 넘어요`)
      const band = f ? f.lines.length * f.lineH + 20 : 0
      drawCut(g, imgs[k], cx, cy, cellW, cellH - band, cutNo(p))
      if (f) drawLines(g, f, cx + cellW / 2, cy + cellH - band + 12)
    })
    if (pages > 1) {
      g.font = `600 26px ${FAMILY}`
      g.fillStyle = T.dim
      g.textAlign = 'right'
      g.textBaseline = 'bottom'
      g.fillText(`${page}/${pages}`, TOON_W - M, TOON_H - 12)
    }
  }
  for (const im of imgs) im?.close()
  for (const p of group) if (!p.assetId) notes.push(`${cutNo(p)}: 그림 없음`)
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG를 만들지 못했어요.'))), 'image/png'))
  return { panelIds: group.map((p) => p.id), blob, renderKey: toonKey(group, t, page, pages), notes }
}

/** only: 이 묶음 번호(0부터)만 다시 그린다 */
export async function renderToon(panels: Panel[], t: ToonTemplate, only?: number[]): Promise<{ out: (RenderedToon & { index: number })[]; fontOk: boolean }> {
  const fontOk = await fonts()
  const groups = toonGroups(panels, t.layout)
  const out: (RenderedToon & { index: number })[] = []
  for (let i = 0; i < groups.length; i++) {
    if (only && !only.includes(i)) continue
    out.push({ ...(await renderGroup(groups[i], panels, t, i + 1, groups.length)), index: i })
  }
  return { out, fontOk }
}

const newSlide = (episodeId: string, order: number, panelIds: string[]): Slide => {
  const now = new Date().toISOString()
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now, episodeId, order, kind: order === 1 ? 'cover' : 'content', panelIds, altText: '', isFinalImage: true }
}

const toonAlt = (group: Panel[], all: Panel[]) =>
  group
    .map((p) => {
      const said = toonLines(p, true).join(' ')
      return `컷 ${all.indexOf(p) + 1}. ${p.scene.trim()}${said ? ` 대사: ${said}` : ''}`
    })
    .join(' ')
    .slice(0, 1000)

/**
 * 그린 PNG를 게시 슬라이드에 붙인다. 슬라이드 수·순서를 지금 묶음에 맞추고,
 * 직접 고친 대체텍스트는 그대로, 비어 있거나 자동으로 쓴 것은 지금 컷 기준으로 쓴다.
 */
export async function applyToon(episodeId: string, panels: Panel[], slides: Slide[], t: ToonTemplate, rendered: (RenderedToon & { index: number })[]) {
  const groups = toonGroups(panels, t.layout)
  const ss = [...slides].sort((a, b) => a.order - b.order)
  const byIndex = new Map(rendered.map((r) => [r.index, r]))
  const next: Slide[] = []
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]
    const prev = ss[i] ?? newSlide(episodeId, i + 1, g.map((p) => p.id))
    const r = byIndex.get(i)
    const auto = prev.altAuto !== false
    const base: Slide = { ...prev, order: i + 1, kind: i === 0 ? 'cover' : 'content', panelIds: g.map((p) => p.id), ...(auto ? { altText: toonAlt(g, panels), altAuto: true } : {}) }
    if (!r) {
      next.push(base)
      continue
    }
    const a = await putAsset(new File([r.blob], `toon-${i + 1}.png`, { type: 'image/png' }), 'slide')
    next.push({ ...base, assetId: a.id, isFinalImage: true, renderKey: r.renderKey })
  }
  const kept = new Set(next.map((s) => s.assetId).filter(Boolean))
  const old = slides.map((s) => s.assetId).filter((x): x is string => !!x && !kept.has(x))
  await saveSlides(episodeId, next)
  for (const id of old) await deleteAssetIfUnused(id)
  return next.length
}
