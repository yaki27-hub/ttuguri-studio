/*
 * 게시용 최종 출력 (명세 9.1): 승인된 지금 내용만 PNG/JPG + caption.txt + metadata.json/csv.
 * 출력 함수가 승인·검수 가드를 직접 다시 확인한다 (버튼을 거치지 않아도 막힘).
 * 권리 증빙 메모·원문 메모 같은 개인 기록은 넣지 않는다. 여러 편이면 편마다 폴더, 실패한 편은 건너뛰고 이유를 돌려준다.
 */
import JSZip from 'jszip'
import { getAsset, getBundle, getSettings, type Bundle } from './repo'
import { canRender } from './cardRender'
import { cardSyncRows, designOfEp, renderCtxOf } from './cardSync'
import { ORIGIN_LABEL, assertExportable, exportName, hasAiMix, imageOrigin, isAnimalNews } from './approval'
import { finalCaption } from './zip'
import { rightsFromLabel } from './plan'
import { toonOf, toonStates } from './toonRender'
import type { CharacterSettings } from './types'

export type ImageFormat = 'png' | 'jpg'

/** 승인 검사에 넣을 입력 (사이트가 그리는 템플릿이면 장마다 PNG 상태까지) */
export function reviewInput(b: Bundle, settings: CharacterSettings) {
  const card = b.episode.contentType === 'cardnews'
  const panels = [...b.panels].sort((a, z) => a.order - z.order)
  // 인스타툰은 사이트 템플릿으로 만든 슬라이드일 때만 낡은 PNG를 검사한다 (직접 고른 이미지는 건너뜀)
  const toonMade = !card && b.slides.some((s) => s.renderKey?.startsWith('t'))
  const images = card && canRender(designOfEp(b.episode, settings))
    ? cardSyncRows(panels, b.slides, renderCtxOf(b.episode, settings)).map((r) => r.image)
    : toonMade
      ? toonStates(panels, b.slides, toonOf(b.episode))
      : undefined
  return { ep: b.episode, panels, slides: [...b.slides].sort((a, z) => a.order - z.order), pub: b.publication, images }
}

async function toJpg(blob: Blob): Promise<Blob> {
  const img = await createImageBitmap(blob)
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d')!
  // 투명 부분은 흰 배경 대신 원본 첫 픽셀이 아니라 흰색으로 (JPG는 투명이 없다)
  g.fillStyle = '#FFFFFF'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0)
  img.close()
  return new Promise((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('JPG로 바꾸지 못했어요.'))), 'image/jpeg', 0.92))
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 한 편을 zip 폴더에 넣는다. 돌려주는 값: 메타데이터 행들 */
export async function addEpisode(zip: JSZip, b: Bundle, settings: CharacterSettings, fmt: ImageFormat, folder = '') {
  const input = reviewInput(b, settings)
  const r = assertExportable(input)
  const ep = b.episode
  const now = new Date()
  const origin = imageOrigin(ep)
  const rows: Record<string, unknown>[] = []
  for (const [i, s] of input.slides.entries()) {
    const a = s.assetId ? await getAsset(s.assetId) : undefined
    if (!a) throw new Error(`${i + 1}번 슬라이드 이미지가 없어요.`)
    const blob = fmt === 'jpg' ? await toJpg(a.blob) : a.mimeType === 'image/png' ? a.blob : await toPngBlob(a.blob)
    const name = exportName(ep, i, fmt, now)
    zip.file(folder + name, blob)
    const p = input.panels.find((x) => s.panelIds.includes(x.id))
    rows.push({
      file: name,
      order: i + 1,
      episode_id: ep.id,
      title: ep.title,
      card_title: p?.scene.replace(/\n/g, ' ') ?? '',
      alt: s.altText,
      source: p?.action ?? '',
      image_origin: ORIGIN_LABEL[origin],
      ai_generated: origin === 'ai',
      photo_rights: ep.photoRights ?? '',
      width: a.width,
      height: a.height,
      approval_no: ep.approval?.no,
      approval_rev: r.rev,
      approved_at: ep.approval?.at,
    })
  }
  const caption = b.publication ? finalCaption(b.publication, { ep, panels: input.panels }) : ''
  zip.file(folder + 'caption.txt', caption + '\n')
  const meta = {
    episode_id: ep.id,
    title: ep.title,
    channel: isAnimalNews(ep) ? 'animal_news' : ep.contentType === 'cardnews' ? 'cardnews' : 'toon',
    template: designOfEp(ep, settings),
    format: ep.planFormat ?? null,
    approval: { no: ep.approval?.no, rev: r.rev, at: ep.approval?.at, checks: ep.approval?.checks },
    fact_status: ep.factStatus ?? null,
    photo_rights: ep.photoRights ?? null,
    image_origin: origin,
    ai_generated: origin === 'ai' || (origin === 'external' && hasAiMix(ep)),
    // 원문 링크·출처만 (권리 증빙 메모·원문 메모는 넣지 않는다)
    sources: ep.links.filter((l) => !/노션/.test(l.note)).map((l) => ({ url: l.url, note: l.note })),
    media: (ep.media ?? []).filter((m) => m.slot !== 'all').map((m) => ({ slot: m.slot, origin: m.origin, credit: m.credit, source_url: m.sourceUrl, rights: ep.photoRights ? rightsFromLabel(ep.photoRights) : m.rights, ai: m.ai })),
    hashtags: b.publication?.includeHashtags ? b.publication.hashtags : [],
    caption,
    exported_at: now.toISOString(),
    slides: rows,
  }
  zip.file(folder + 'metadata.json', JSON.stringify(meta, null, 2))
  return rows
}

async function toPngBlob(blob: Blob): Promise<Blob> {
  const img = await createImageBitmap(blob)
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d')!.drawImage(img, 0, 0)
  img.close()
  return new Promise((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('PNG로 바꾸지 못했어요.'))), 'image/png'))
}

export interface FinalResult {
  blob?: Blob
  done: string[]
  failed: { id: string; title: string; reason: string }[]
}

/** 여러 편 (편마다 폴더) — 실패한 편은 건너뛰고, 성공한 편은 보존 */
export async function buildFinalZip(ids: string[], fmt: ImageFormat): Promise<FinalResult> {
  const settings = await getSettings()
  const zip = new JSZip()
  const all: Record<string, unknown>[] = []
  const done: string[] = []
  const failed: FinalResult['failed'] = []
  const single = ids.length === 1
  for (const id of ids) {
    const b = await getBundle(id)
    if (!b) {
      failed.push({ id, title: id, reason: '편을 찾을 수 없어요.' })
      continue
    }
    const sub = new JSZip()
    try {
      const rows = await addEpisode(sub, b, settings, fmt)
      const folder = single ? '' : `${b.episode.title.replace(/[\\/:*?"<>|\n]/g, ' ').slice(0, 40).trim() || id.slice(0, 6)}_${id.slice(0, 6)}/`
      for (const [name, f] of Object.entries(sub.files)) if (!f.dir) zip.file(folder + name, await f.async('blob'))
      all.push(...rows.map((r) => ({ ...r, file: folder + r.file })))
      done.push(id)
    } catch (e) {
      failed.push({ id, title: b.episode.title, reason: (e as Error).message })
    }
  }
  if (!done.length) return { done, failed }
  const cols = ['file', 'order', 'episode_id', 'title', 'card_title', 'alt', 'source', 'image_origin', 'ai_generated', 'photo_rights', 'width', 'height', 'approval_no', 'approval_rev', 'approved_at']
  zip.file('metadata.csv', '﻿' + [cols.join(','), ...all.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n')
  return { blob: await zip.generateAsync({ type: 'blob' }), done, failed }
}
