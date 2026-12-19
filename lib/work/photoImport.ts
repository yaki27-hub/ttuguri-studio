/*
 * 원본 사진 가져오기: 이 편에 적혀 있는 주소 중 사진을 받을 만한 곳을 고른다.
 * 순서: 수집함·기획의 '원본 사진' → 읽어 온 기사 → 원문 링크 → 인스타그램 게시물(퍼 온 계정일 수 있어 맨 뒤).
 */
import { rightsFromLabel, type PlanMedia } from './plan'
import type { Episode } from './types'

export interface PhotoSource {
  url: string
  /** 어디서 온 주소인지 (화면에 보여 줌) */
  label: string
  /** 미리 알고 있는 권리자·출처 */
  credit?: string
}

export const isInstaUrl = (u: string) => /^https?:\/\/([^/]+\.)?instagram\.com\//i.test(u)
const isIgPost = (u: string) => /^https?:\/\/([^/]+\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels)\//i.test(u)
const ok = (u?: string | null): u is string => !!u && /^https?:\/\//i.test(u) && (!isInstaUrl(u) || isIgPost(u))

export function photoSources(ep: Pick<Episode, 'media' | 'links' | 'articles'>): PhotoSource[] {
  const out: PhotoSource[] = []
  const add = (url: string | null | undefined, label: string, credit?: string | null) => {
    if (ok(url) && !out.some((x) => x.url === url)) out.push({ url, label: isInstaUrl(url) ? '인스타그램 게시물' : label, credit: isInstaUrl(url) ? undefined : credit?.trim() || undefined })
  }
  // 권리자가 분명한 곳이 먼저, 인스타그램 게시물은 맨 뒤 (퍼 온 계정일 수 있어서)
  const later: (() => void)[] = []
  const put = (url: string | null | undefined, label: string, credit?: string | null) => (url && isInstaUrl(url) ? later.push(() => add(url, label, credit)) : add(url, label, credit))
  for (const m of ep.media ?? []) if (m.origin === 'external') put(m.sourceUrl, '원본 사진', m.credit)
  for (const l of ep.links ?? []) if (l.note.startsWith('원본 사진')) put(l.url, '원본 사진')
  for (const a of ep.articles ?? []) if (a.from === 'fetch') put(a.url, `기사 사진 · ${a.site || '기사'}`, a.site)
  for (const l of ep.links ?? []) if (l.note.startsWith('원문')) put(l.url, '원문 사진', l.note.split('·')[1])
  for (const a of ep.articles ?? []) if (a.from === 'instagram') put(a.url, '인스타그램 게시물')
  for (const l of ep.links ?? []) if (isInstaUrl(l.url)) put(l.url, '인스타그램 게시물')
  for (const f of later) f()
  return out
}

/** 가져온 사진을 이 편의 이미지 출처 기록에 남긴다 (검수가 외부 사진으로 보고 이용권·출처 표기를 확인하게) */
export function withExternalMedia(ep: Pick<Episode, 'media' | 'photoRights'>, sourceUrl: string, credit: string): PlanMedia[] {
  const media = ep.media ?? []
  const i = media.findIndex((m) => m.origin === 'external')
  if (i >= 0) return media.map((m, k) => (k === i ? { ...m, sourceUrl: m.sourceUrl || sourceUrl, credit: m.credit?.trim() ? m.credit : credit } : m))
  // 'all'(편 전체 출처)로 AI·직접 제작이라 적어 둔 것이 있으면 외부 사진이 가려지니 뺀다
  return [...media.filter((m) => m.slot !== 'all'), { slot: 'hero', origin: 'external', sourceUrl, credit, rights: rightsFromLabel(ep.photoRights ?? ''), evidence: null, ai: false }]
}
