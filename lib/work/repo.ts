import { CREAM_INTRO, CREAM_STYLE, MINT_STYLE, MINT_STYLE_SEONBI, MINT_STYLE_V3, SETTING_DESIGNS, SEODANG_BRAND, SEODANG_STYLE, designOf } from './cardDesign'
import { ConflictError, broadcast, db, nowISO, uid, EPISODE_STORES } from './db'
import type {
  Activity,
  Asset,
  CardNewsSettings,
  CharacterSettings,
  Episode,
  Format,
  GenerationDraft,
  ImageMemo,
  Metric,
  Panel,
  PanelSnapshot,
  PanelVersion,
  Publication,
  Slide,
  Status,
  StoryVersion,
} from './types'

const SETTINGS_ID = 'character'

export function autoTitle(memo: string) {
  const line = memo.trim().split('\n')[0]
  return line.length > 28 ? line.slice(0, 28) + '…' : line
}

function base() {
  const t = nowISO()
  return { id: uid(), createdAt: t, updatedAt: t }
}

/* ───────── Episodes ───────── */

export async function createEpisode(memo: string, extra: Partial<Episode> = {}): Promise<Episode> {
  const text = memo.trim()
  if (!text) throw new Error('메모를 입력해 주세요.')
  const ep: Episode = {
    ...base(),
    title: autoTitle(text),
    titleIsAuto: true,
    originalMemo: memo,
    notes: '',
    situation: '',
    facts: [],
    emotions: [],
    humorPoint: '',
    unknowns: [],
    tags: [],
    format: 'four',
    stage: 'source',
    status: 'idea',
    storyRevision: 0,
    panelsRevision: 0,
    needsReview: false,
    revision: 1,
    links: [],
    sourceAssetIds: [],
    looseAssetIds: [],
    ...extra,
  }
  const d = await db()
  await d.put('episodes', ep)
  await logActivity(ep.id, '소재 저장', undefined, ep.revision)
  broadcast('episodes', ep.id)
  return ep
}

export async function listEpisodes() {
  const d = await db()
  const all = await d.getAll('episodes')
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getEpisode(id: string) {
  return (await db()).get('episodes', id)
}

export async function findByNotion(pageId: string) {
  return (await listEpisodes()).find((e) => e.notionPageId === pageId)
}

type EpisodeEditable = Omit<Episode, 'id' | 'createdAt' | 'originalMemo' | 'revision'>

/** baseRevision이 DB와 다르면 덮어쓰지 않는다. */
export async function patchEpisode(id: string, patch: Partial<EpisodeEditable>, baseRevision?: number) {
  const d = await db()
  const tx = d.transaction('episodes', 'readwrite')
  const cur = await tx.store.get(id)
  if (!cur) throw new Error('에피소드를 찾을 수 없습니다.')
  if (baseRevision !== undefined && cur.revision !== baseRevision) {
    tx.abort()
    throw new ConflictError()
  }
  const next: Episode = { ...cur, ...patch, id, originalMemo: cur.originalMemo, revision: cur.revision + 1, updatedAt: nowISO() }
  await tx.store.put(next)
  await tx.done
  broadcast('episode', id)
  return next
}

export async function setStatus(ep: Episode, status: Status, operation: string, extra: Partial<Episode> = {}) {
  const next = await patchEpisode(ep.id, { status, ...extra })
  await logActivity(ep.id, operation, { status: ep.status }, next.revision)
  return next
}

export async function toggleHold(ep: Episode) {
  if (ep.status === 'on_hold') {
    return setStatus(ep, ep.previousStatus ?? 'idea', '보류 해제', { previousStatus: undefined })
  }
  return setStatus(ep, 'on_hold', '보류', { previousStatus: ep.status })
}

export async function deleteEpisode(id: string) {
  const d = await db()
  const tx = d.transaction(['episodes', ...EPISODE_STORES], 'readwrite')
  await tx.objectStore('episodes').delete(id)
  for (const s of EPISODE_STORES) {
    const store = tx.objectStore(s)
    const keys = await store.index('episodeId').getAllKeys(id)
    for (const k of keys) await store.delete(k)
  }
  await tx.done
  await cleanupOrphanAssets()
  broadcast('episodes', id)
}

/* ───────── Activities ───────── */

export async function logActivity(episodeId: string, operation: string, previousSnapshot?: unknown, resultingRevision?: number) {
  const a: Activity = { ...base(), episodeId, operation, timestamp: nowISO(), previousSnapshot, resultingRevision }
  await (await db()).put('activities', a)
}

/* ───────── Bundle ───────── */

export interface Bundle {
  episode: Episode
  stories: StoryVersion[]
  panels: Panel[]
  slides: Slide[]
  publication?: Publication
  drafts: GenerationDraft[]
  activities: Activity[]
  metrics: Metric[]
  panelVersions: PanelVersion[]
}

export async function getBundle(id: string): Promise<Bundle | null> {
  const d = await db()
  const episode = await d.get('episodes', id)
  if (!episode) return null
  const by = <S extends (typeof EPISODE_STORES)[number]>(s: S) => d.getAllFromIndex(s, 'episodeId', id as never)
  const [stories, panels, slides, pubs, drafts, activities, metrics, panelVersions] = await Promise.all([
    by('storyVersions'),
    by('panels'),
    by('slides'),
    by('publications'),
    by('drafts'),
    by('activities'),
    by('metrics'),
    by('panelVersions'),
  ])
  return {
    episode,
    stories: stories.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    panels: panels.map(normPanel).sort((a, b) => a.order - b.order),
    slides: slides.sort((a, b) => a.order - b.order),
    publication: pubs[0],
    drafts: drafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    activities: activities.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    metrics: metrics.sort((a, b) => a.observedAt.localeCompare(b.observedAt)),
    panelVersions: panelVersions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }
}

/* ───────── Story ───────── */

export type StoryFields = Pick<StoryVersion, 'summary' | 'opening' | 'development' | 'humor' | 'ending' | 'format' | 'reason'>

export function emptyStory(format: Format): StoryFields {
  return { summary: '', opening: '', development: '', humor: '', ending: '', format, reason: '' }
}

/** 이야기를 저장하고 하위 콘티가 있으면 재확인 표시 */
async function afterStoryChange(episodeId: string) {
  const d = await db()
  const ep = await d.get('episodes', episodeId)
  if (!ep) throw new Error('에피소드 없음')
  const panelCount = await d.countFromIndex('panels', 'episodeId', episodeId)
  const patch: Partial<Episode> = { storyRevision: ep.storyRevision + 1 }
  if (panelCount > 0) {
    patch.needsReview = true
    patch.reviewReason = '이야기 수정 후 콘티 확인 필요'
  }
  return patchEpisode(episodeId, patch)
}

export async function saveStoryEdit(story: StoryVersion) {
  const d = await db()
  const next = { ...story, updatedAt: nowISO() }
  await d.put('storyVersions', next)
  const episode = await afterStoryChange(story.episodeId)
  return { story: next, episode }
}

export async function addStoryVersion(
  episodeId: string,
  fields: StoryFields,
  source: StoryVersion['source'],
  baseRevision: number,
  settingRevision: number,
) {
  const sv: StoryVersion = { ...base(), episodeId, ...fields, baseRevision, settingRevision, source, appliedAt: nowISO() }
  await (await db()).put('storyVersions', sv)
  const episode = await afterStoryChange(episodeId)
  await logActivity(episodeId, source === 'manual' ? '이야기 직접 작성' : '이야기 초안 적용', undefined, episode.revision)
  return { story: sv, episode }
}

/* ───────── Panels ───────── */

/** 예전에 저장된 컷에는 cast·direction이 없다 */
export function normPanel(p: Panel): Panel {
  return { ...p, cast: p.cast ?? [], direction: p.direction ?? '' }
}

export function snapshotOf(p: Panel): PanelSnapshot {
  return {
    scene: p.scene,
    action: p.action,
    cast: p.cast ?? [],
    direction: p.direction ?? '',
    ...(p.shot ? { shot: p.shot } : {}),
    dialogue: p.dialogue,
    narration: p.narration,
    productionNotes: p.productionNotes,
    adaptationNotes: p.adaptationNotes,
  }
}

export function newPanel(episodeId: string, order: number, s: Partial<PanelSnapshot> = {}): Panel {
  return {
    ...base(),
    episodeId,
    order,
    scene: '',
    action: '',
    cast: [],
    direction: '',
    dialogue: '',
    narration: '',
    productionNotes: '',
    adaptationNotes: '',
    ...s,
    locked: false,
    revision: 1,
    assetIsFinal: false,
  }
}

async function bumpPanels(episodeId: string, reason?: string) {
  const ep = await getEpisode(episodeId)
  if (!ep) throw new Error('에피소드 없음')
  const patch: Partial<Episode> = { panelsRevision: ep.panelsRevision + 1 }
  if (ep.confirmedPanelRevision !== undefined) {
    patch.needsReview = true
    patch.reviewReason = reason ?? '확정 이후 콘티가 수정됨 — 재확인 필요'
  }
  return patchEpisode(episodeId, patch)
}

/**
 * 컷 내용 저장. 이전 내용은 PanelVersion으로 추가 기록(덮어쓰지 않음).
 * 연속된 직접 편집은 60초 안에서 하나의 이력으로 묶는다.
 */
export async function savePanel(panel: Panel, operation: string, opts: { force?: boolean } = {}) {
  const d = await db()
  const tx = d.transaction(['panels', 'panelVersions'], 'readwrite')
  const cur = await tx.objectStore('panels').get(panel.id)
  if (!cur) {
    tx.abort()
    throw new Error('컷을 찾을 수 없습니다.')
  }
  if (cur.revision !== panel.revision) {
    tx.abort()
    throw new ConflictError()
  }
  if (cur.locked && !opts.force) {
    tx.abort()
    throw new Error('잠긴 컷은 수정할 수 없습니다. 먼저 잠금을 해제해 주세요.')
  }
  const changed = JSON.stringify(snapshotOf(cur)) !== JSON.stringify(snapshotOf(panel))
  if (changed) {
    const versions = await tx.objectStore('panelVersions').index('episodeId').getAll(panel.episodeId)
    const last = versions.filter((v) => v.panelId === panel.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    const merge = operation === '직접 편집' && last?.operation === '직접 편집' && Date.now() - Date.parse(last.createdAt) < 60_000
    if (!merge) {
      const v: PanelVersion = { ...base(), panelId: cur.id, episodeId: cur.episodeId, snapshot: snapshotOf(cur), operation, revision: cur.revision }
      await tx.objectStore('panelVersions').put(v)
    }
  }
  const next: Panel = { ...cur, ...panel, revision: cur.revision + 1, updatedAt: nowISO() }
  await tx.objectStore('panels').put(next)
  await tx.done
  const episode = changed ? await bumpPanels(panel.episodeId) : undefined
  return { panel: next, episode }
}

/** 잠금/이미지 연결 같은 비내용 필드 */
export async function patchPanelMeta(id: string, patch: Partial<Pick<Panel, 'locked' | 'assetId' | 'assetIsFinal' | 'order' | 'cardTypo'>>) {
  const d = await db()
  const cur = await d.get('panels', id)
  if (!cur) throw new Error('컷을 찾을 수 없습니다.')
  const next = { ...cur, ...patch, revision: cur.revision + 1, updatedAt: nowISO() }
  await d.put('panels', next)
  return next
}

export async function reorderPanels(episodeId: string, orderedIds: string[]) {
  const d = await db()
  const tx = d.transaction('panels', 'readwrite')
  const out: Panel[] = []
  for (const [i, id] of orderedIds.entries()) {
    const p = await tx.store.get(id)
    if (!p) continue
    const next = { ...p, order: i + 1, revision: p.revision + 1, updatedAt: nowISO() }
    await tx.store.put(next)
    out.push(next)
  }
  await tx.done
  const episode = await bumpPanels(episodeId, '컷 순서 변경 — 재확인 필요')
  return { panels: out, episode }
}

export async function addPanel(episodeId: string, order: number) {
  const p = newPanel(episodeId, order)
  await (await db()).put('panels', p)
  const episode = await bumpPanels(episodeId)
  return { panel: p, episode }
}

export async function removePanel(panel: Panel) {
  const d = await db()
  await d.delete('panels', panel.id)
  // 연결된 슬라이드에서는 컷 ID를 빼고, 그 컷 하나뿐이던 슬라이드는 지운다 (슬라이드 이미지는 '연결 안 된 이미지'로 보관)
  const slides = await d.getAllFromIndex('slides', 'episodeId', panel.episodeId)
  const loose = panel.assetId ? [panel.assetId] : []
  for (const s of slides) {
    if (!s.panelIds.includes(panel.id)) continue
    const ids = s.panelIds.filter((x) => x !== panel.id)
    if (ids.length) await d.put('slides', { ...s, panelIds: ids })
    else {
      await d.delete('slides', s.id)
      if (s.assetId && !loose.includes(s.assetId)) loose.push(s.assetId)
    }
  }
  await logActivity(panel.episodeId, '컷 삭제', snapshotOf(panel))
  if (loose.length) await keepLoose(panel.episodeId, loose)
  return bumpPanels(panel.episodeId)
}

/** 초안을 적용할 때 기존 컷의 고정 대사(📌)를 그대로 남긴다 */
export function keepFixed(cur: Panel, snap: PanelSnapshot): PanelSnapshot {
  const fixed = (cur.cast ?? []).filter((c) => c.fixed && c.dialogue.trim())
  if (!fixed.length) return snap
  const cast = [...(snap.cast ?? [])]
  for (const f of fixed) {
    const same = cast.findIndex((c) => c.dialogue.trim() === f.dialogue.trim())
    const byName = cast.findIndex((c) => c.name.trim() && c.name.trim() === f.name.trim())
    const i = same >= 0 ? same : byName
    if (i >= 0) cast[i] = { ...cast[i], dialogue: f.dialogue, fixed: true }
    else cast.push(f)
  }
  return { ...snap, cast }
}

export interface PanelDraftItem extends PanelSnapshot {
  id?: string
}

/**
 * 콘티 변경안 적용.
 * mode=replace: 새 컷 묶음으로 교체(잠긴 컷은 유지). 기존 컷은 지우지 않고 이미지 연결도 유지하려면 같은 id를 사용.
 * mode=patch: 지정 id의 컷만 수정. 잠긴 컷은 건너뜀.
 */
export async function applyPanelDraft(
  episodeId: string,
  items: PanelDraftItem[],
  mode: 'replace' | 'patch',
  operation: string,
  storyRevision: number,
) {
  const d = await db()
  const existing = (await d.getAllFromIndex('panels', 'episodeId', episodeId)).sort((a, b) => a.order - b.order)
  const skipped: string[] = []
  const removedPanels: Panel[] = []
  const slideLoose: string[] = []
  const tx = d.transaction(['panels', 'panelVersions', 'slides'], 'readwrite')
  const pstore = tx.objectStore('panels')
  const vstore = tx.objectStore('panelVersions')
  const t = nowISO()
  const writeVersion = async (p: Panel) => {
    const v: PanelVersion = { id: uid(), createdAt: t, updatedAt: t, panelId: p.id, episodeId, snapshot: snapshotOf(p), operation, revision: p.revision }
    await vstore.put(v)
  }
  if (mode === 'patch') {
    for (const it of items) {
      const cur = await pstore.get(it.id ?? '')
      if (!cur) continue
      if (cur.locked) {
        skipped.push(cur.id)
        continue
      }
      await writeVersion(cur)
      const { id: _id, ...snap } = it
      await pstore.put({ ...cur, ...keepFixed(cur, snap), revision: cur.revision + 1, updatedAt: t })
    }
  } else {
    // 교체: 순서대로 기존 컷 슬롯에 대응. 잠긴 컷은 그대로 두고 그 자리를 건너뜀.
    const keep = new Set<string>()
    let order = 1
    const queue = [...items]
    for (const cur of existing) {
      if (cur.locked) {
        keep.add(cur.id)
        skipped.push(cur.id)
        await pstore.put({ ...cur, order: order++ })
        queue.shift()
        continue
      }
      const it = queue.shift()
      if (!it) continue
      keep.add(cur.id)
      await writeVersion(cur)
      const { id: _id, ...snap } = it
      await pstore.put({ ...cur, ...keepFixed(cur, snap), order: order++, revision: cur.revision + 1, updatedAt: t })
    }
    for (const it of queue) {
      const { id: _id, ...snap } = it
      const p = newPanel(episodeId, order++, snap)
      keep.add(p.id)
      await pstore.put(p)
    }
    for (const cur of existing) {
      if (!keep.has(cur.id)) {
        await writeVersion(cur)
        removedPanels.push(cur)
        await pstore.delete(cur.id)
      }
    }
    // 삭제된 컷은 슬라이드 연결에서 빠지고, 그 컷만 있던 슬라이드는 지운다. 파일은 '연결 안 된 이미지'로 남겨둔다.
    const slides = await tx.objectStore('slides').index('episodeId').getAll(episodeId)
    for (const s of slides) {
      const ids = s.panelIds.filter((x) => keep.has(x))
      if (ids.length === s.panelIds.length) continue
      if (ids.length) await tx.objectStore('slides').put({ ...s, panelIds: ids })
      else {
        await tx.objectStore('slides').delete(s.id)
        if (s.assetId) slideLoose.push(s.assetId)
      }
    }
  }
  await tx.done
  const loose = [...new Set([...removedPanels.map((p) => p.assetId), ...slideLoose].filter((x): x is string => !!x))]
  if (loose.length) await keepLoose(episodeId, loose)
  const ep = await getEpisode(episodeId)
  const patch: Partial<Episode> = { panelsRevision: (ep?.panelsRevision ?? 0) + 1 }
  if (mode === 'replace') {
    patch.panelsBaseStoryRevision = storyRevision
    patch.needsReview = ep?.confirmedPanelRevision !== undefined
    patch.reviewReason = patch.needsReview ? '새 콘티 적용 — 재확인 필요' : undefined
  } else if (ep?.confirmedPanelRevision !== undefined) {
    patch.needsReview = true
    patch.reviewReason = '확정 이후 콘티가 수정됨 — 재확인 필요'
  }
  const episode = await patchEpisode(episodeId, patch)
  await logActivity(episodeId, operation, removedPanels.length ? { removedPanels } : undefined, episode.revision)
  return { episode, skipped, removedPanels }
}

export async function confirmPanels(ep: Episode) {
  const next = await patchEpisode(ep.id, {
    confirmedPanelRevision: ep.panelsRevision,
    needsReview: false,
    reviewReason: undefined,
    status: ['idea', 'story'].includes(ep.status) ? 'confirmed_panels' : ep.status,
  })
  await logActivity(ep.id, `콘티 확정 (r${ep.panelsRevision})`, { status: ep.status }, next.revision)
  return next
}

/** 에피소드의 이미지 제작 메모 (없는 항목은 설정 기본값) */
export function imageMemoOf(ep: Episode, s: CharacterSettings): ImageMemo {
  return { ...s.imageDefaults, ...ep.imageMemo }
}

/* ───────── Assets ───────── */

async function keepLoose(episodeId: string, assetIds: string[]) {
  const ep = await getEpisode(episodeId)
  if (!ep) return
  await patchEpisode(episodeId, { looseAssetIds: [...new Set([...(ep.looseAssetIds ?? []), ...assetIds])] })
}

/** 다른 곳에서 쓰지 않을 때만 파일 삭제 */
export async function deleteAssetIfUnused(id: string) {
  const used = await referencedAssetIds()
  if (!used.has(id)) await (await db()).delete('assets', id)
}

export const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp']
export const MAX_BYTES = 15 * 1024 * 1024

export async function validateImage(file: File): Promise<{ width: number; height: number }> {
  if (!ALLOWED_MIME.includes(file.type)) throw new Error(`지원하지 않는 형식이에요 (${file.type || '알 수 없음'}). PNG·JPEG·WebP만 가능합니다.`)
  if (file.size > MAX_BYTES) throw new Error(`파일이 15MB를 넘어요 (${(file.size / 1024 / 1024).toFixed(1)}MB).`)
  try {
    const bmp = await createImageBitmap(file)
    const r = { width: bmp.width, height: bmp.height }
    bmp.close()
    return r
  } catch {
    throw new Error('이미지를 읽을 수 없어요. 파일이 손상됐거나 형식이 확장자와 다를 수 있습니다.')
  }
}

export async function putAsset(file: File, purpose: Asset['purpose']): Promise<Asset> {
  const { width, height } = await validateImage(file)
  const a: Asset = { ...base(), blob: file, fileName: file.name, mimeType: file.type, byteSize: file.size, width, height, purpose }
  await (await db()).put('assets', a)
  return a
}

export async function getAsset(id: string) {
  return (await db()).get('assets', id)
}

export async function referencedAssetIds() {
  const d = await db()
  const ids = new Set<string>()
  for (const p of await d.getAll('panels')) if (p.assetId) ids.add(p.assetId)
  for (const s of await d.getAll('slides')) if (s.assetId) ids.add(s.assetId)
  for (const e of await d.getAll('episodes')) {
    e.sourceAssetIds?.forEach((x) => ids.add(x))
    e.looseAssetIds?.forEach((x) => ids.add(x))
  }
  for (const st of await d.getAll('settings')) {
    st.referenceAssetIds.forEach((x) => ids.add(x))
    st.cardnews?.styleRefIds?.forEach((x) => ids.add(x))
    st.cardnews?.charRefIds?.forEach((x) => ids.add(x))
    st.cardnews?.catRefIds?.forEach((x) => ids.add(x))
  }
  return ids
}

/** 어디에서도 참조하지 않는 파일만 정리 */
export async function cleanupOrphanAssets() {
  const d = await db()
  const used = await referencedAssetIds()
  const keys = await d.getAllKeys('assets')
  let n = 0
  for (const k of keys) {
    if (!used.has(k)) {
      await d.delete('assets', k)
      n++
    }
  }
  return n
}

/* ───────── Slides & Publication ───────── */

export async function saveSlides(episodeId: string, slides: Slide[]) {
  const d = await db()
  const tx = d.transaction('slides', 'readwrite')
  const existing = await tx.store.index('episodeId').getAllKeys(episodeId)
  const keep = new Set(slides.map((s) => s.id))
  for (const k of existing) if (!keep.has(k)) await tx.store.delete(k)
  for (const [i, s] of slides.entries()) await tx.store.put({ ...s, order: i + 1, updatedAt: nowISO() })
  await tx.done
  broadcast('episode', episodeId)
}

export function newSlide(episodeId: string, order: number, kind: Slide['kind'], panelIds: string[] = [], assetId?: string): Slide {
  return { ...base(), episodeId, order, kind, panelIds, assetId, altText: '', isFinalImage: !!assetId }
}

export function newPublication(episodeId: string, sourceRevision: number): Publication {
  return {
    ...base(),
    episodeId,
    coverText: '',
    caption: '',
    question: '',
    includeQuestion: false,
    hashtags: [],
    includeHashtags: true,
    manuallyConfirmed: false,
    sourceRevision,
    orderConfirmed: false,
    checkDialogue: false,
    checkNames: false,
    history: [],
  }
}

export async function savePublication(p: Publication) {
  const next = { ...p, updatedAt: nowISO() }
  await (await db()).put('publications', next)
  return next
}

/* ───────── Drafts ───────── */

export async function saveDraft(dr: Omit<GenerationDraft, 'id' | 'createdAt' | 'updatedAt'>) {
  const full: GenerationDraft = { ...base(), ...dr }
  await (await db()).put('drafts', full)
  return full
}
export async function updateDraft(dr: GenerationDraft) {
  await (await db()).put('drafts', { ...dr, updatedAt: nowISO() })
}

/* ───────── Metrics ───────── */

export async function saveMetric(m: Metric) {
  await (await db()).put('metrics', { ...m, updatedAt: nowISO() })
}
export async function deleteMetric(id: string) {
  await (await db()).delete('metrics', id)
}
export function newMetric(episodeId: string, publishedAt?: string): Metric {
  const t = nowISO()
  const hrs = publishedAt ? Math.max(0, Math.round((Date.parse(t) - Date.parse(publishedAt)) / 3_600_000)) : undefined
  return { ...base(), episodeId, observedAt: t, hoursSincePost: hrs, values: {}, source: '인스타그램 인사이트(수동 확인)', note: '' }
}
export async function allMetrics() {
  return (await db()).getAll('metrics')
}
export async function allPublications() {
  return (await db()).getAll('publications')
}

/* ───────── Settings ───────── */

export function defaultSettings(): CharacterSettings {
  const t = nowISO()
  return {
    id: SETTINGS_ID,
    createdAt: t,
    updatedAt: t,
    revision: 0,
    characterName: '뚜구리',
    seriesName: '뚜구리툰',
    introduction:
      '회사는 바뀌어도 별일은 계속된다. 여러 회사에서 직접 겪은 프리랜서 디자이너의 웃픈 실화.\n성격·고정 말투·시그니처 행동은 아직 미확정 — 임의로 만들지 않는다.',
    voiceRules:
      '한컷 또는 4컷. 한컷으로 충분한 이야기를 4컷으로 늘리지 않는다.\n짧은 대사, 건조한 유머, 작은 표정 변화, 시각적 반전. 한 컷에 대사 1~2문장.\n실제 한국 직장인이 쓰는 자연스럽고 짧은 구어체. 그림으로 보여줄 수 있는 것은 대사로 설명하지 않는다.\n4컷: 기(상황) → 승(진행) → 전(모순·반전 단서) → 결(공감·반전·허무한 결말). 각 컷에 핵심 행동 하나.',
    prohibitions:
      '실화에 없는 사건·대사를 사실처럼 쓰지 않기(각색은 표시)\n억지 교훈, 억지 감동, 과장된 악역, 설명형 마무리, 장황한 독백 금지\n결말 숨기기로 분량 늘리지 않기\n이미 만든 에피소드와 같은 농담 반복 금지\n회사·개인 식별 정보 익명화\n주변 인물은 얼굴·세부 특징을 생략한 익명 실루엣',
    styleNotes: '뚜구리는 화면 중심보다 약간 아래.\n이미지에는 글자·말풍선·제목을 넣지 않고 텍스트 여백을 확보.',
    imageDefaults: {
      ratio: '4:5',
      composition: '',
      placement: '',
      characterLook: 'Figma에서 확정한 기본 디자인 유지',
      extras: '얼굴 없는 익명 실루엣',
      background: '',
      direction: '',
      text: '이미지에는 넣지 않고 Figma에서 작업',
    },
    referenceAssetIds: [],
    recurringExpressions: [],
    topics: DEFAULT_TOPICS.map((t) => ({ ...t })),
    watchlist: [],
    cardnews: defaultCardNews(),
  }
}

/** 카드뉴스 계정 소개 기본값 (어쩌다 발견: 해외 지식 큐레이션) */
export const CARD_INTRO =
  '띵냥이: 고양이를 비롯한 동물 소식과 세상의 신기한 이야기를 발견하는 해외 지식 큐레이션 계정. 보는 사람은 동물을 좋아하는 호기심 많은 20~40대, 팔로우해 두면 매일 하나씩 신기한 사실을 알게 되는 채널. 말투는 친근하고 재미있지만 과장하지 않고, 한 장에 메시지 하나. 해외 게시물 번역에서 그치지 않고 추가 조사와 팩트체크를 붙인다.'
/** 선비가 진행자이던 때의 기본 소개. 저장된 값이 이것 그대로이고 진행자가 고양이면 새 기본으로 본다 */
export const SEONBI_CARD_INTRO =
  '어쩌다 발견: 조선의 선비가 현대 세상을 탐험하며 신기한 기술·동물·과학·세상 이야기를 발견하는 해외 지식 큐레이션 계정. 보는 사람은 호기심 많은 20~40대, 팔로우해 두면 매일 하나씩 신기한 사실을 알게 되는 채널. 말투는 친근하고 재미있지만 과장하지 않고, 한 장에 메시지 하나. 해외 게시물 번역에서 그치지 않고 추가 조사와 팩트체크를 붙인다.'
const OLD_CARD_INTRO = 'AI 활용법과 새 소식을 직장인이 바로 써먹을 수 있게 정리하는 정보 카드뉴스 계정. 말투는 친근하지만 과장하지 않고, 한 장에 메시지 하나.'

export function defaultCardNews(): CardNewsSettings {
  return {
    intro: CARD_INTRO,
    ...MINT_STYLE,
    design: 'mint',
    designV: 4,
    brand: { ...SEODANG_BRAND },
    styleRefIds: [],
    topics: CARD_TOPICS.map((t) => ({ ...t, keywords: [...t.keywords] })),
    watchlist: [],
  }
}

export const CARD_TOPICS = [
  { id: 'cat', name: '고양이', keywords: ['고양이', '길고양이', '반려묘', '캣맘', '냥이', '캣타워', '그루밍', '골골송'] },
  { id: 'pet', name: '강아지·반려동물', keywords: ['강아지', '반려견', '반려동물', '유기견', '유기묘', '입양', '펫', '산책', '동물병원', '수의사'] },
  { id: 'wild', name: '야생동물·자연', keywords: ['야생동물', '멸종위기', '동물원', '철새', '고래', '곰', '판다', '수달', '문어', '신종', '생태'] },
]

/** 예전 기본 주제 (AI 뉴스 채널 시절). 저장된 값이 이것 그대로면 새 기본(동물)으로 본다 */
export const OLD_CARD_TOPICS = [
  { id: 'ai-service', name: 'AI 서비스', keywords: ['AI', '인공지능', '챗GPT', 'ChatGPT', 'OpenAI', '오픈AI', '제미나이', 'Gemini', '클로드', 'Claude', '앤트로픽', '그록', '퍼플렉시티', '코파일럿', '딥시크', '엔비디아', '하이퍼클로바', '뤼튼'] },
  { id: 'ai-tools', name: '생성 AI 도구', keywords: ['미드저니', '나노바나나', '소라', 'Sora', '비오', 'Veo', '런웨이', '클링', '히그스필드', '수노', '일레븐랩스', '캔바', '노트북LM'] },
  { id: 'ai-issue', name: 'AI 이슈', keywords: ['AI 규제', 'AI 기본법', '딥페이크', '저작권', '일자리', '반도체', '데이터센터', '개인정보'] },
]

export const DEFAULT_TOPICS = [
  { id: 'office', name: '회사생활', keywords: ['회사', '직장', '출근', '퇴근', '회식', '연차', '월급', '연봉', '상사', '야근', '재택', '보너스', '성과급', '이직'] },
  { id: 'daily', name: '일상', keywords: ['날씨', '한파', '폭염', '주말', '연휴', '카페', '다이어트', '운동', '배달', '편의점', '수능', '크리스마스'] },
  { id: 'design', name: '디자인·프리랜서', keywords: ['디자인', '디자이너', '프리랜서', '피그마', 'AI', '챗GPT', '외주'] },
]

export async function getSettings(): Promise<CharacterSettings> {
  const saved = await (await db()).get('settings', SETTINGS_ID)
  if (!saved) return defaultSettings()
  // 나중에 추가된 항목은 기본값으로 채운다
  const d = defaultSettings()
  // 예전 기본값('master'·'어쩌다 발견' 어두운 판)으로 저장된 설정은 새 기본 '어쩌다 발견 민트'로 한 번 옮긴다.
  // 그림체·규칙이 예전 기본(AI 서당 먹색)이거나 비어 있으면 민트 그림체로 바꾸고, 직접 고친 글은 그대로 둔다
  const sc = saved.cardnews
  const oldStyle = (v?: string, def?: string) => !v?.trim() || v === def
  const moved =
    sc && (sc.designV ?? 0) < 3 && (!sc.design || sc.design === 'master' || sc.design === 'eojjeoda')
      ? {
          design: 'mint' as const,
          designV: 3,
          ...(oldStyle(sc.imageStyle, SEODANG_STYLE.imageStyle) ? { imageStyle: MINT_STYLE.imageStyle } : {}),
          ...(oldStyle(sc.imageRules, SEODANG_STYLE.imageRules) ? { imageRules: MINT_STYLE.imageRules } : {}),
        }
      : {}
  // v4 (어쩌다 발견 해외 지식 큐레이션 + 3D 선비 그림체): 예전 기본값 그대로인 소개·그림체·규칙만 새 기본으로
  const sc2 = { ...sc, ...moved }
  const moved4 =
    sc && (sc2.designV ?? 0) < 4
      ? {
          designV: 4,
          ...(oldStyle(sc2.intro, OLD_CARD_INTRO) ? { intro: sc2.host === 'seonbi' ? SEONBI_CARD_INTRO : CARD_INTRO } : {}),
          ...(designOf(sc2) === 'mint' && oldStyle(sc2.imageStyle, MINT_STYLE_V3.imageStyle) ? { imageStyle: MINT_STYLE.imageStyle } : {}),
          ...(designOf(sc2) === 'mint' && oldStyle(sc2.imageRules, MINT_STYLE_V3.imageRules) ? { imageRules: MINT_STYLE.imageRules } : {}),
        }
      : {}
  // 주제 키워드가 예전 기본(AI 세 묶음) 그대로면 동물 주제로 바꾼다. 하나라도 고쳤으면 그대로 둔다
  const topicsKey = (t?: { id: string; name: string; keywords: string[] }[]) => JSON.stringify((t ?? []).map((x) => [x.id, x.name, x.keywords]))
  const movedTopics = sc?.topics && topicsKey(sc.topics) === topicsKey(OLD_CARD_TOPICS) ? { topics: d.cardnews!.topics } : {}
  // 계정 소개가 선비 시절 기본 그대로이고 진행자가 고양이면 동물 뉴스 소개로 바꾼다. 직접 고친 글은 그대로 둔다
  const movedIntro = sc && sc.host !== 'seonbi' && (moved4 as { intro?: string }).intro === undefined && (sc.intro === SEONBI_CARD_INTRO || sc.intro === CARD_INTRO.replace(/^띵냥이:/, '어쩌다 발견:')) ? { intro: CARD_INTRO } : {}
  // 민트 그림체가 선비 시절 기본(조선 소품) 그대로이고 진행자가 고양이면 새 그림체로 바꾼다
  const movedStyle = sc && sc.host !== 'seonbi' && !('imageStyle' in moved) && !('imageStyle' in moved4) && sc.imageStyle === MINT_STYLE_SEONBI.imageStyle ? { imageStyle: MINT_STYLE.imageStyle } : {}
  const merged = { ...d.cardnews!, ...sc, ...moved, ...moved4, ...movedTopics, ...movedIntro, ...movedStyle }
  // 목록에서 뺀 디자인(크림 고양이·어두운 판·피그마 마스터·서당·기본)으로 저장돼 있으면 띵냥이 민트로 옮긴다.
  // 그림체·규칙은 비어 있거나 예전 기본값 그대로일 때만 민트 것으로, 계정 소개는 비어 있을 때만 채운다. 직접 고친 글은 그대로 둔다
  const oldDefault = (v: string | undefined, ...defs: string[]) => !v?.trim() || defs.includes(v)
  const movedDesign =
    sc && !SETTING_DESIGNS.includes(designOf(merged))
      ? {
          design: 'mint' as const,
          ...(oldDefault(merged.imageStyle, SEODANG_STYLE.imageStyle, MINT_STYLE_V3.imageStyle, MINT_STYLE_SEONBI.imageStyle, CREAM_STYLE.imageStyle) ? { imageStyle: MINT_STYLE.imageStyle } : {}),
          ...(oldDefault(merged.imageRules, SEODANG_STYLE.imageRules, MINT_STYLE_V3.imageRules, CREAM_STYLE.imageRules) ? { imageRules: MINT_STYLE.imageRules } : {}),
          ...(oldDefault(merged.intro, CREAM_INTRO) ? { intro: CARD_INTRO } : {}),
        }
      : {}
  return { ...d, ...saved, imageDefaults: { ...d.imageDefaults, ...saved.imageDefaults }, cardnews: { ...merged, ...movedDesign } }
}

export async function saveSettings(s: CharacterSettings) {
  const next = { ...s, id: SETTINGS_ID, revision: s.revision + 1, updatedAt: nowISO() }
  await (await db()).put('settings', next)
  broadcast('settings')
  return next
}
