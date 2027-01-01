/*
 * 기획(PlanDraft) → 스튜디오 편 하나. 노션 수집함 · 기획 JSON · 일괄 초안이 모두 이 길로 만든다.
 *
 * - AI·이미지 생성·외부 다운로드를 하지 않는다. 적힌 글만 옮긴다.
 * - 같은 소재(draft_key · 노션 페이지 · 원문 URL)로 만든 편이 이 브라우저에 있으면 만들지 않고 그 편을 알려 준다.
 *   일부러 하나 더 만들 때만 force (명시적 복제).
 * - 같은 브라우저에서 동시에 눌러도 한 번에 하나씩 (중복 검사와 생성 사이에 끼어들지 않게).
 */
import type { CardDesign, Episode, Format, RefLink } from './types'
import type { PanelDraftItem } from './repo'
import { applyPanelDraft, createEpisode, getBundle, listEpisodes, newPublication, newSlide, savePublication, saveSlides } from './repo'
import { makeCandidates } from './cardTitles'
import { altKeyOf } from './cardSync'
import { RIGHTS_LABEL, dedupeKeys, normPageId, planRights, type PlanDraft, type PlanFormat } from './plan'

/** 포맷 → 편마다 쓰는 템플릿. undefined = 설정의 카드뉴스 디자인 그대로 */
export function designForFormat(f: PlanFormat): CardDesign | undefined {
  if (f === 'ANIMAL_REEL_PHOTO' || f === 'ANIMAL_ORIGINAL_AI') return 'animal_reel'
  if (f.startsWith('ANIMAL')) return 'animal'
  return undefined
}

const toonFormat = (f: PlanFormat): Format => (f === 'TOON_SINGLE' ? 'single' : 'four')

/** 이 편이 그 소재에서 왔는지 (예전 편은 inboxPageId 만 있다) */
export function episodeKeys(e: Episode): string[] {
  return [...(e.dedupeKeys ?? []), e.inboxPageId && `notion:${normPageId(e.inboxPageId)}`, e.draftKey && `draft:${e.contentType === 'instatoon' ? 'toon' : 'animal_news'}:${e.draftKey}`].filter((x): x is string => !!x)
}

/** 같은 소재로 만든 편 (이 브라우저) */
export async function findExisting(d: Pick<PlanDraft, 'channel' | 'draftKey' | 'source' | 'media'>, all?: Episode[]): Promise<Episode | undefined> {
  const keys = new Set(dedupeKeys(d))
  if (!keys.size) return undefined
  const eps = all ?? (await listEpisodes())
  return eps.find((e) => episodeKeys(e).some((k) => keys.has(k)))
}

export interface CreateOpts {
  /** 템플릿을 직접 고른 값 (없으면 포맷에서). null = 설정 디자인 따름 */
  design?: CardDesign | null
  /** 같은 소재 편이 있어도 하나 더 (사용자가 명시적으로 고른 복제) */
  force?: boolean
  /** 장 문구 적용 기록 이름 */
  operation?: string
}

export type CreateResult = { status: 'created'; episode: Episode } | { status: 'duplicate'; episode: Episode }

let lock: Promise<unknown> = Promise.resolve()
const serial = <T>(f: () => Promise<T>): Promise<T> => {
  const run = lock.then(f, f)
  lock = run.catch(() => undefined)
  return run
}

export function createFromPlan(d: PlanDraft, opts: CreateOpts = {}): Promise<CreateResult> {
  return serial(async () => {
    if (!opts.force) {
      const dup = await findExisting(d)
      if (dup) return { status: 'duplicate', episode: dup }
    }
    const toon = d.channel === 'toon'
    const rights = planRights(d)
    const links: RefLink[] = [
      d.source.url && { id: crypto.randomUUID(), url: d.source.url, note: d.source.publisher ? `원문 · ${d.source.publisher}` : '원문' },
      d.source.instagram && { id: crypto.randomUUID(), url: d.source.instagram, note: '인스타그램 게시물 (1차 출처 아님 — 원래 기사 확인)' },
      ...d.media.filter((m) => m.sourceUrl).map((m) => ({ id: crypto.randomUUID(), url: m.sourceUrl!, note: `원본 사진 ${m.slot} · 사진 이용권: ${RIGHTS_LABEL[m.rights]}${m.credit ? ` · ${m.credit}` : ''}` })),
      d.source.notionUrl && { id: crypto.randomUUID(), url: d.source.notionUrl, note: '노션 수집함 페이지' },
    ].filter((x): x is RefLink => !!x)
    const hook = (d.headline || d.cards[0]?.headline || '').trim()
    const design = opts.design === null ? undefined : opts.design ?? designForFormat(d.format)
    const ep = await createEpisode(d.memo || d.title, {
      contentType: toon ? 'instatoon' : 'cardnews',
      title: d.title || hook.replace(/\n/g, ' ').slice(0, 60) || '새 기획',
      titleIsAuto: false,
      stage: d.cards.length ? 'panels' : 'source',
      links,
      notes: d.notes,
      ...(toon ? { format: toonFormat(d.format) } : {}),
      ...(!toon && d.cards.length ? { cardCount: d.cards.length } : {}),
      ...(hook ? { hookText: hook.replace(/\n/g, ' ') } : {}),
      ...(d.candidates.length ? { titleCandidates: makeCandidates(d.candidates, 'idea') } : {}),
      ...(d.source.notionPageId ? { inboxPageId: d.source.notionPageId } : {}),
      ...(d.draftKey ? { draftKey: d.draftKey } : {}),
      ...(design ? { cardDesign: design } : {}),
      ...(!toon && d.noSeonbi ? { noSeonbi: true } : {}),
      ...(!toon && d.hostAll ? { hostAll: true } : {}),
      planFormat: d.format,
      dedupeKeys: dedupeKeys(d),
      factStatus: d.fact.status,
      media: d.media,
      photoRights: d.rightsLabel || RIGHTS_LABEL[rights],
    })
    if (d.cards.length) {
      const items: PanelDraftItem[] = d.cards.map((c) => ({
        scene: c.headline,
        narration: toon ? '' : c.body,
        dialogue: toon ? c.body : c.tags,
        direction: c.emphasis,
        action: c.credit,
        productionNotes: [c.imageNote, c.slot && `사진 자리: ${c.slot}`].filter(Boolean).join('\n'),
        adaptationNotes: c.adaptation ?? '',
        cast: [],
      }))
      await applyPanelDraft(ep.id, items, 'replace', opts.operation ?? '기획 가져오기', 0)
      // 기획에 대체텍스트가 있으면 그 글을 '직접 쓴 것'으로 보존 (PNG를 붙여도 덮어쓰지 않는다)
      if (d.cards.some((c) => c.alt.trim())) {
        const b = await getBundle(ep.id)
        const panels = (b?.panels ?? []).sort((a, z) => a.order - z.order)
        const slides = panels.map((p, i) => {
          const s = newSlide(ep.id, i + 1, 'content', [p.id])
          const alt = d.cards[i]?.alt.trim()
          return alt ? { ...s, altText: alt, altAuto: false, altKey: altKeyOf(p) } : s
        })
        await saveSlides(ep.id, slides)
      }
    }
    if (d.caption || d.hashtags.length) await savePublication({ ...newPublication(ep.id, 0), caption: d.caption, hashtags: d.hashtags, includeHashtags: true })
    return { status: 'created', episode: ep }
  })
}
