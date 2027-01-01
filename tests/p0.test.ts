/*
 * 콘텐츠 자동 제작 P0: 기획 JSON 검증 · 중복 키 · 검수 승인 규칙
 * 실행: npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PLAN_SAMPLE, dedupeKeys, inboxToPlan, normalizeUrl, parsePlanText, planRights, validatePlan } from '../lib/work/plan'
import { AI_NOTE, approvalFor, assertExportable, canApprove, contentRev, exportName, hasAiMix, imageOrigin, review, withAiMix, withOrigin } from '../lib/work/approval'
import { finalCaption } from '../lib/work/zip'
import { designForFormat, episodeKeys } from '../lib/work/draftCreate'
import { typoAll } from '../lib/work/cardTypo'
import { renderKeyOf } from '../lib/work/cardSync'
import type { Episode, Panel, Publication, Slide } from '../lib/work/types'

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

test('T05 명세 예시 JSON은 그대로 통과하고 원문을 보존한다', () => {
  const r = parsePlanText(JSON.stringify(PLAN_SAMPLE))
  assert.equal(r.fatal, undefined)
  assert.equal(r.drafts.length, 1)
  const d = r.drafts[0]
  assert.deepEqual(d.issues, [])
  assert.equal(d.draft!.format, 'ANIMAL_MINI_STORY')
  assert.equal(d.draft!.cards.length, 3)
  assert.equal(d.draft!.fact.status, 'unverified')
  assert.equal(planRights(d.draft!), 'unknown')
  assert.match(d.draft!.memo, /사실 확인: 확인 전/)
  assert.deepEqual(d.raw, PLAN_SAMPLE) // 원문 객체 그대로
})

test('T05 문법 오류는 줄·칸 위치, 값 오류는 경로와 허용 값', () => {
  const bad = parsePlanText('{\n  "schema_version": 1,\n  "channel": "animal_news",\n}')
  assert.ok(bad.fatal)
  assert.match(bad.fatal!.path, /번째 줄/)

  const x = clone(PLAN_SAMPLE) as Record<string, unknown>
  x.channel = 'cats'
  x.format = 'ANIMAL_MINI_STORY'
  ;(x.media as Record<string, unknown>[])[0].rights_status = 'ok'
  ;(x.cards as unknown[]).splice(1, 2) // 1장 → 미니 카드뉴스 3~5장 위반
  delete x.schema_version
  const v = validatePlan(x)
  const paths = v.issues.map((i) => i.path)
  assert.ok(paths.includes('channel'))
  assert.ok(paths.includes('schema_version'))
  assert.ok(paths.includes('media[0].rights_status'))
  assert.ok(paths.includes('cards'))
  assert.match(v.issues.find((i) => i.path === 'media[0].rights_status')!.message, /unknown \/ allowed/)
})

test('T05 배열 중 일부만 오류: 나머지는 가져올 수 있고, 같은 붙여넣기 안 중복도 잡는다', () => {
  const a = clone(PLAN_SAMPLE)
  const b = { ...clone(PLAN_SAMPLE), draft_key: 'other-002', source: { url: 'https://example.com/another-story' } }
  const c = { ...clone(PLAN_SAMPLE), draft_key: 'x3', cards: [] }
  const r = parsePlanText(JSON.stringify({ drafts: [a, b, c, clone(PLAN_SAMPLE)] }))
  assert.deepEqual(r.drafts.map((d) => d.issues.length > 0), [false, false, true, true])
  assert.match(r.drafts[3].issues[0].message, /1번째 기획과 같은 소재/)
})

test('AI 이미지를 실제 사진으로 둘 수 없고, 가져오기는 항상 초안', () => {
  const x = clone(PLAN_SAMPLE) as Record<string, unknown>
  ;(x.media as Record<string, unknown>[])[0].is_ai_generated = true
  x.approval_status = 'approved'
  const v = validatePlan(x)
  assert.ok(v.issues.some((i) => i.path === 'media[0].origin'))
  assert.ok(v.issues.some((i) => i.path === 'approval_status'))
})

test('URL 정규화와 중복 키 (T04)', () => {
  assert.equal(normalizeUrl('https://www.example.com/a/?utm_source=x&b=2&fbclid=1#top'), 'example.com/a?b=2')
  assert.equal(normalizeUrl('https://www.instagram.com/reel/AbC_1/?igsh=zz'), 'instagram.com/p/AbC_1')
  assert.equal(normalizeUrl('javascript:alert(1)'), '')
  const d = validatePlan(PLAN_SAMPLE).draft!
  const keys = dedupeKeys(d)
  assert.ok(keys.includes('draft:animal_news:example-candidate-001'))
  assert.ok(keys.includes('url:animal_news:example.com/animal-story'))
  // 같은 원문이 다른 draft_key 로 와도 같은 소재
  const other = validatePlan({ ...clone(PLAN_SAMPLE), draft_key: 'zzz', source: { url: 'http://example.com/animal-story/?utm_medium=a' } }).draft!
  assert.ok(dedupeKeys(other).some((k) => keys.includes(k)))
  // 예전 수집함 편(inboxPageId 만 있음)도 노션 페이지로 찾는다
  const ep = { inboxPageId: '438EEEE4-E5B1-815B-881B-C76A634AE29B' } as Episode
  const plan = inboxToPlan({ id: '438eeee4e5b1815b881bc76a634ae29b', url: '', title: 't', rights: '', source: '', link: '', instagram: '', photo: '', fact: false }, { meta: [], slides: [], caption: '', hashtags: [], designNotes: [] }, '')
  assert.ok(episodeKeys(ep).some((k) => dedupeKeys(plan).includes(k)))
})

test('포맷 → 템플릿', () => {
  assert.equal(designForFormat('ANIMAL_REEL_PHOTO'), 'animal_reel')
  assert.equal(designForFormat('ANIMAL_MINI_STORY'), 'animal')
  assert.equal(designForFormat('TOON_COMIC'), undefined)
})

/* ───────── 검수·승인 ───────── */

const T0 = '2026-12-16T00:00:00.000Z'
function fixture() {
  const ep = {
    id: 'abcdef12-0000-0000-0000-000000000000', title: '고양이 그림자', contentType: 'cardnews', status: 'idea', links: [], inboxPageId: '438eeee4e5b1815b881bc76a634ae29b',
    photoRights: '확인 전', factStatus: 'unverified', cardDesign: 'animal', createdAt: T0, updatedAt: T0,
  } as unknown as Episode
  const panels = [0, 1, 2].map((i) => ({ id: `p${i}`, episodeId: ep.id, order: i + 1, scene: `제목 ${i}`, narration: '본문', direction: '', dialogue: '', action: i === 0 ? '' : '', cast: [], productionNotes: '', adaptationNotes: '', locked: false, revision: 1, assetId: `a${i}`, assetIsFinal: false, createdAt: T0, updatedAt: T0 })) as Panel[]
  const slides = panels.map((p, i) => ({ id: `s${i}`, episodeId: ep.id, order: i + 1, kind: 'content', panelIds: [p.id], assetId: `png${i}`, altText: `${i + 1}장`, isFinalImage: true, createdAt: T0, updatedAt: T0 })) as Slide[]
  const pub = { caption: '귀여운 고양이', hashtags: ['고양이'], includeHashtags: true, includeQuestion: false } as Publication
  return { ep, panels, slides, pub, images: ['fresh', 'fresh', 'fresh'] as const }
}

test('T06 사진 권리·사실 확인 전: 승인·최종 출력 막힘', () => {
  const f = fixture()
  const r = review({ ...f, images: [...f.images] })
  assert.equal(r.origin, 'external')
  const ids = r.blockers.map((b) => b.id)
  assert.ok(ids.includes('rights'))
  assert.ok(ids.includes('fact'))
  assert.equal(canApprove(r, ['fact', 'rights', 'read', 'text', 'identity']), false)
  assert.throws(() => assertExportable({ ...f, images: [...f.images] }), /승인하지 않은/)
})

test('T07 사진 허가는 있는데 출처 없음 → 입력 요구', () => {
  const f = fixture()
  f.ep.photoRights = '공식 사용 허용'
  f.ep.factStatus = 'verified'
  let r = review({ ...f, images: [...f.images] })
  assert.deepEqual(r.blockers.map((b) => b.id), ['credit'])
  f.panels[0].action = '사진 @meow___aki'
  r = review({ ...f, images: [...f.images] })
  assert.deepEqual(r.blockers, [])
})

test('T08 AI 생성 이미지 표시 누락 → 실패, 표시하면 통과', () => {
  const f = fixture()
  f.ep.factStatus = 'verified'
  f.ep.media = withOrigin(f.ep.media, 'ai')
  assert.equal(imageOrigin(f.ep), 'ai')
  // 캡션이 아직 없으면 표시도 없다 → 막힘
  let r = review({ ...f, pub: undefined, images: [...f.images] })
  assert.deepEqual(r.blockers.map((b) => b.id), ['ai-label'])
  assert.ok(r.required.includes('ai'))
  // 캡션이 있으면 끝에 AI 문구가 자동으로 붙어 통과
  r = review({ ...f, images: [...f.images] })
  assert.deepEqual(r.blockers, [])
  assert.ok(finalCaption(f.pub, { ep: f.ep, panels: f.panels }).endsWith(AI_NOTE))
  // 이미 적어 둔 캡션에는 다시 붙이지 않는다
  f.pub = { ...f.pub, caption: '귀여운 고양이 (AI 생성 이미지)' }
  assert.ok(!finalCaption(f.pub, { ep: f.ep, panels: f.panels }).includes(AI_NOTE))
})

test('가져온 사진과 AI 그림을 섞은 편: 캡션 끝에 사진 출처와 AI 문구가 함께 붙고, 그림이 없으면 아무것도 안 붙는다', () => {
  const f = fixture()
  f.ep.photoRights = '공식 사용 허용'
  f.ep.factStatus = 'verified'
  f.ep.media = [{ slot: 'hero', origin: 'external', sourceUrl: 'https://zoo.example/a.jpg', credit: '사진 @seoul_zoo', rights: 'allowed', evidence: null, ai: false }]
  assert.equal(finalCaption(f.pub, { ep: f.ep, panels: f.panels }), '귀여운 고양이\n\n#고양이\n\n사진 @seoul_zoo')
  f.ep.media = withAiMix(f.ep.media, true)
  assert.equal(imageOrigin(f.ep), 'external')
  assert.ok(hasAiMix(f.ep))
  assert.equal(finalCaption(f.pub, { ep: f.ep, panels: f.panels }), `귀여운 고양이\n\n#고양이\n\n사진 @seoul_zoo\n${AI_NOTE}`)
  const r = review({ ...f, images: [...f.images] })
  assert.deepEqual(r.blockers, [])
  assert.ok(r.required.includes('rights') && r.required.includes('ai'))
  assert.equal(hasAiMix({ ...f.ep, media: withAiMix(f.ep.media, false) }), false)
  const bare = f.panels.map((p) => ({ ...p, assetId: undefined }))
  assert.equal(finalCaption(f.pub, { ep: f.ep, panels: bare }), '귀여운 고양이\n\n#고양이')
})

test('T13·T14 승인 → 내보내기 가능, 승인 뒤 글을 고치면 승인 무효 · 번호 증가', () => {
  const f = fixture()
  f.ep.factStatus = 'verified'
  f.ep.photoRights = '공식 사용 허용'
  f.panels[1].action = '사진 제공 OO동물원'
  const r = review({ ...f, images: [...f.images] })
  const checks = r.required
  f.ep.approval = approvalFor(r, checks, undefined, T0)
  assert.equal(f.ep.approval.no, 1)
  assert.doesNotThrow(() => assertExportable({ ...f, images: [...f.images] }))
  assert.equal(exportName(f.ep, 0, 'png', new Date(T0)), '20261216_animal_abcdef_01_v1.png')

  f.panels[2].narration = '본문 고침'
  const r2 = review({ ...f, images: [...f.images] })
  assert.equal(r2.approved, false)
  assert.equal(r2.staleApproval, true)
  assert.throws(() => assertExportable({ ...f, images: [...f.images] }), /승인 뒤 내용이 바뀌었/)
  f.ep.approval = approvalFor(r2, checks, f.ep.approval, T0)
  assert.equal(f.ep.approval.no, 2)

  // 대체텍스트·캡션도 승인 대상
  const before = contentRev(f)
  f.slides[0].altText = '바뀐 대체텍스트'
  assert.notEqual(contentRev(f), before)
})

test('PNG가 예전 글 기준이면 승인 불가', () => {
  const f = fixture()
  f.ep.factStatus = 'verified'
  f.ep.media = withOrigin(undefined, 'own')
  const r = review({ ...f, images: ['fresh', 'stale', 'missing'] })
  assert.deepEqual(r.blockers.map((b) => b.id), ['png'])
  assert.match(r.blockers[0].message, /2, 3장/)
})

test('예전 편(동물 소재 아님)은 사실·권리 막힘 없이 기존대로', () => {
  const f = fixture()
  delete (f.ep as Partial<Episode>).inboxPageId
  delete (f.ep as Partial<Episode>).cardDesign
  delete (f.ep as Partial<Episode>).factStatus
  delete (f.ep as Partial<Episode>).photoRights
  const r = review({ ...f, images: [...f.images] })
  assert.equal(r.origin, 'ai')
  assert.deepEqual(r.blockers, [])
})

test('새 템플릿 기본 글자값은 기존 민트·어두운 판 지문을 바꾸지 않는다', () => {
  const p = { id: 'x', scene: '제목', narration: '본문', direction: '', dialogue: '', action: '', assetId: 'a' } as Panel
  // 민트 기본값에 위치·줄 수 칸이 생기지 않았는지 (지문이 바뀌면 기존 PNG가 모두 '다시 필요'가 된다)
  for (const s of Object.values(typoAll('mint'))) assert.deepEqual(['x', 'y', 'w', 'maxLines'].filter((k) => k in s), [])
  for (const s of Object.values(typoAll('eojjeoda'))) assert.deepEqual(['x', 'y', 'w', 'maxLines'].filter((k) => k in s), [])
  const k1 = renderKeyOf(p, 0, 3, { design: 'mint', series: '어쩌다 발견' })
  const k2 = renderKeyOf(p, 0, 3, { design: 'animal', series: '어쩌다 발견' })
  assert.notEqual(k1, k2)
  assert.equal(typoAll('animal').title.maxLines, 3)
  assert.equal(typoAll('animal_reel').title.size, 84)
})
