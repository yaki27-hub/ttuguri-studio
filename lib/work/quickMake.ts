/*
 * 한 번에 만들기 (카드뉴스): 주제·링크 한 줄 → 기사 읽기 → 내용 정리 → 장 구성 → 그림 → 캡션 → 완성본 PNG.
 * 앞 단계는 대기 목록의 draftQueued 를 그대로 쓰고, 마지막에 완성본만 붙인다.
 */
import { categoryOf } from './cardCategory'
import { cardSettings } from './cards'
import { brandOf, designOf } from './cardDesign'
import { applyRendered, canRender, renderCards } from './cardRender'
import { draftQueued, type QueueOptions } from './queue'
import {
  applyPanelDraft, getAsset, getBundle, getSettings, imageMemoOf, newPublication, newSlide, patchEpisode, patchPanelMeta, putAsset, savePublication, saveSlides,
} from './repo'
import { countRange, extOf } from './format'
import { aiDraft, aiImage } from '@/app/studio/work/actions'
import { cutGenPrompt } from './imagegen'
import { aiImageFile, referencePayload } from './imageRefs'
import { panelsPrompt, parsePanelsDoc, parsePublish, publishPrompt } from './prompts'
import { shotPlan } from './shots'
import { renderToon } from './toonRender'
import type { Episode, Format, ImageMemo, Shot, Slide } from './types'

export const QUICK_STEPS = ['기사 읽기', '내용 정리', '장 구성', '그림 그리기', '캡션 쓰기', '완성본 만들기']

/** draftQueued 가 알려 주는 말 → 몇 번째 단계인지 */
export function quickStepOf(s: string) {
  if (s.startsWith('기사')) return 0
  if (s.startsWith('사실')) return 1
  if (s.startsWith('장 구성')) return 2
  if (s.startsWith('이미지')) return 3
  if (s.startsWith('캡션')) return 4
  return 5
}

export interface FinishResult {
  slides: number
  /** 글이 넘친 장 수 */
  overflow: number
}

/** 장 구성이 있는 편의 완성본 PNG를 만들어 게시 슬라이드에 붙인다. 그릴 수 없는 디자인이면 undefined */
export async function finishCard(id: string): Promise<FinishResult | undefined> {
  const cn = cardSettings(await getSettings())
  const design = designOf(cn)
  if (!canRender(design)) return
  const b = await getBundle(id)
  if (!b?.panels.length) return
  const todo = b.panels.filter((p) => !(p.assetIsFinal && p.assetId))
  const cat = categoryOf(b.episode.cardCategory)
  const out = await renderCards(design, todo, brandOf(cn).series, b.panels, cat && { text: cat.label, color: cat.color })
  const slides = await applyRendered(id, b.panels, b.slides, out)
  await patchEpisode(id, { stage: 'publish' })
  return { slides, overflow: out.filter((r) => r.overflow).length }
}

export interface QuickResult {
  episode?: Episode
  finish?: FinishResult
  /** 끝까지 못 갔을 때 사용자에게 보여 줄 말 */
  problem?: string
  /** 다 만들었지만 알아 둘 것 (예: 기사 없이 메모만 보고 썼어요) */
  note?: string
}

/** 한 편을 처음부터 끝까지. 중간에 멈춘 편을 다시 넣으면 남은 단계만 이어서 한다 */
export async function quickMake(id: string, onStep: (step: number, detail: string) => void, opts: QueueOptions): Promise<QuickResult> {
  const ep = await draftQueued(id, (s) => onStep(quickStepOf(s), s), opts)
  if (!ep) return { problem: '만들던 편을 찾을 수 없어요.' }
  const problem = ep.queue === 'check' ? ep.queueNote || '중간에 멈췄어요.' : undefined
  const b = await getBundle(id)
  if (!b?.panels.length) return { episode: ep, problem: problem ?? '장 구성을 만들지 못했어요.' }
  onStep(5, '완성본 만드는 중')
  try {
    const finish = await finishCard(id)
    return { episode: ep, finish, problem, note: problem ? undefined : ep.queueNote || undefined }
  } catch (e) {
    return { episode: ep, problem: [problem, `완성본을 만들지 못했어요: ${(e as Error).message}`].filter(Boolean).join(' · ') }
  }
}

/** 게시 슬라이드의 완성 이미지 파일들 (순서대로). 이미지가 없는 장은 뺀다 */
export async function slideFiles(slides: Slide[], name = 'card'): Promise<File[]> {
  const files: File[] = []
  for (const [i, s] of slides.entries()) {
    const a = s.assetId ? await getAsset(s.assetId) : undefined
    if (a) files.push(new File([a.blob], `${name}-${String(i + 1).padStart(2, '0')}.${extOf(a.mimeType)}`, { type: a.mimeType }))
  }
  return files
}

/** '확인 필요' 칸에 근거 표시(근거 F1, F3) 말고 실제로 확인할 말이 적혀 있는지 */
export const hasCheckNote = (note: string) => !!note.replace(/^\s*근거\s*((?:F\d+[\s,·]*)+)[.\/:·-]?\s*/, '').trim()

/* ───────── 인스타툰 한 번에 만들기 ───────── */

export const TOON_STEPS = ['콘티 짜기', '그림 그리기', '캡션 쓰기', '완성본 만들기']
const MAX_REFS = 4

/** 컷이 있는 편의 완성본(그림 + 제목·대사·자막)을 만들어 게시 슬라이드에 붙인다 */
export async function finishToon(id: string): Promise<FinishResult | undefined> {
  const settings = await getSettings()
  const b = await getBundle(id)
  if (!b?.panels.length) return
  // 그림이 없는 컷은 글자만 얹어도 쓸 수 없으니 그리지 않는다. 최종 이미지가 붙은 컷은 그대로 쓴다
  const todo = b.panels.filter((p) => p.assetId && !p.assetIsFinal)
  const out = await renderToon({ ep: b.episode, panels: todo, all: b.panels, settings, memo: imageMemoOf(b.episode, settings) })
  const slides = await applyRendered(id, b.panels, b.slides, out)
  await patchEpisode(id, { stage: 'publish' })
  return { slides, overflow: out.filter((r) => r.overflow).length }
}

/**
 * 메모 한 줄 → 콘티 → 컷 그림 → 캡션 → 완성본. 이미 된 단계는 건너뛰므로 멈춘 편을 다시 넣으면 이어서 한다.
 * 작업 화면의 ‘콘티 뽑기(형식 자동)’ · ‘한 번에 만들기’ · ‘게시 문구 초안’과 같은 요청을 쓴다.
 */
export async function quickToon(id: string, onStep: (step: number, detail: string) => void, opts: { images: boolean }): Promise<QuickResult> {
  const settings = await getSettings()
  let b = await getBundle(id)
  if (!b) return { problem: '만들던 편을 찾을 수 없어요.' }
  let ep = b.episode
  const notes: string[] = []
  try {
    // ① 콘티 (형식은 AI가 고른다)
    if (!b.panels.length) {
      onStep(0, '콘티 짜는 중')
      const memo = imageMemoOf(ep, settings)
      const r = await aiDraft(panelsPrompt(ep, b.stories[b.stories.length - 1], 'auto', settings, [], memo, []))
      if (r.error) throw new Error(`콘티를 만들지 못했어요: ${r.error}`)
      const doc = parsePanelsDoc(r.output, { range: [1, 6] })
      const res = await applyPanelDraft(id, doc.items, 'replace', '콘티 초안 (한 번에 만들기)', ep.storyRevision)
      const patch: Partial<Episode> = { stage: 'panels' }
      if (doc.title && res.episode.titleIsAuto) patch.title = doc.title
      if (doc.hook) patch.hookText = doc.hook
      const next: ImageMemo = { ...memo }
      for (const [k, v] of Object.entries(doc.imageMemo) as [keyof ImageMemo, string][]) if (!memo[k].trim()) (next as unknown as Record<string, string>)[k] = v
      if (JSON.stringify(next) !== JSON.stringify(memo)) patch.imageMemo = next
      const k = doc.items.length
      const fits = (f: Format) => k >= countRange(f)[0] && k <= countRange(f)[1]
      const f: Format | undefined = doc.format && fits(doc.format) ? doc.format : k === 1 ? 'single' : k === 4 ? 'four' : k <= 4 ? 'captions' : 'info'
      if (f) patch.format = f
      ep = await patchEpisode(id, patch)
      b = (await getBundle(id))!
    }

    // ② 컷마다 그림 (그림이 없는 컷만). 한 컷이 실패해도 나머지는 계속
    if (opts.images && b.panels.some((p) => !p.assetId)) {
      const memo = imageMemoOf(ep, settings)
      const refIds = settings.referenceAssetIds.slice(0, MAX_REFS)
      const refs = await referencePayload(refIds, settings.sheetAssetId)
      const plan = shotPlan(b.panels)
      let failed = 0
      for (const [i, p] of b.panels.entries()) {
        if (p.assetId) continue
        onStep(1, `그림 ${i + 1}/${b.panels.length}`)
        const shot = plan[i]?.shot ?? 'medium'
        const near = [plan[i - 1]?.shot, plan[i + 1]?.shot].filter((x): x is Shot => !!x)
        const r = await aiImage(cutGenPrompt(p, i, settings, memo, refIds.length, shot, near), refs, memo.ratio)
        if ('error' in r && r.error) {
          failed += 1
          continue
        }
        const a = await putAsset(aiImageFile(r as { mimeType: string; data: string }, `gemini-${i + 1}`), 'panel')
        await patchPanelMeta(p.id, { assetId: a.id, assetIsFinal: false })
      }
      if (failed) notes.push(`그림 ${failed}컷을 못 그렸어요. ‘이어서 다시 만들기’를 누르면 빠진 컷만 다시 그려요`)
      ep = await patchEpisode(id, { stage: 'images' })
      b = (await getBundle(id))!
    }
    if (!opts.images) notes.push('그림을 만들 수 없는 상태라 콘티와 캡션만 만들었어요')

    // ③ 캡션·해시태그·대체텍스트 (캡션이 비어 있을 때만)
    if (!b.publication?.caption) {
      onStep(2, '캡션 쓰는 중')
      let slides = b.slides
      if (!slides.length) {
        slides = b.panels.map((p, i) => newSlide(id, i + 1, 'content', [p.id]))
        await saveSlides(id, slides)
      }
      const r = await aiDraft(publishPrompt(ep, b.stories[b.stories.length - 1], b.panels, slides, settings))
      if (r.error) notes.push(`캡션을 쓰지 못했어요 (${r.error})`)
      else {
        const o = parsePublish(r.output, slides.map((x) => x.id))
        const pub = b.publication ?? newPublication(id, ep.panelsRevision)
        await savePublication({ ...pub, caption: o.caption, question: o.question, includeQuestion: !!o.question && pub.includeQuestion, hashtags: o.hashtags })
        const alt = new Map(o.slides.map((x) => [x.slideId, x.altText]))
        await saveSlides(id, slides.map((x) => (alt.has(x.id) ? { ...x, altText: alt.get(x.id)! } : x)))
      }
    }

    // ④ 완성본: 그림 위에 제목·대사·자막
    onStep(3, '완성본 만드는 중')
    const finish = await finishToon(id)
    return { episode: ep, finish, note: notes.join(' · ') || undefined }
  } catch (e) {
    return { episode: ep, problem: [...notes, (e as Error).message].join(' · ') }
  }
}
