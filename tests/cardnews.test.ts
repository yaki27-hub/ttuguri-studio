/*
 * 카드뉴스 1차 개선 단위 테스트: 글자 디자인 기본값·우선순위, PNG 지문, 대체텍스트 동기화, 제목 후보
 * 실행: npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typoFor, typoAll, weightFor, eojCoverTitleSize, eojBodySteps } from '../lib/work/cardTypo'
import { altFromPanel, altKeyOf, altState, nextAlt, renderKeyOf, slideImageState, type RenderCtx } from '../lib/work/cardSync'
import { candidatesOf, hooksFromMemo, makeCandidates, mergeCandidates, parseTitles } from '../lib/work/cardTitles'
import { pickMemo } from '../lib/work/cardTopics'
import type { Panel, Slide } from '../lib/work/types'

const panel = (o: Partial<Panel> = {}): Panel => ({
  id: 'p1', episodeId: 'e1', order: 1, createdAt: '', updatedAt: '',
  scene: '2028년,\n고양이와 대화할 수 있다고?', action: '', cast: [], direction: '고양이', dialogue: '', narration: '연구진이 번역기를 만들었다', productionNotes: '', adaptationNotes: '',
  locked: false, revision: 1, assetId: 'a1', assetIsFinal: false, ...o,
})
const slide = (o: Partial<Slide> = {}): Slide => ({ id: 's1', episodeId: 'e1', createdAt: '', updatedAt: '', order: 1, kind: 'content', panelIds: ['p1'], altText: '', isFinalImage: true, ...o })
const ctx: RenderCtx = { design: 'mint', series: '어쩌다 발견' }

test('민트 기본값은 예전 하드코딩 값과 같다 (기존 편 PNG 그대로)', () => {
  const t = typoFor('mint', 'title')
  assert.equal(t.size, 80); assert.equal(t.size * t.leading, 104); assert.equal(t.weight, 800); assert.equal(t.tracking, -1.5)
  const b = typoFor('mint', 'body')
  assert.equal(b.size, 48); assert.equal(b.size * b.leading, 52)
  const s = typoFor('mint', 'source')
  assert.equal(s.size, 21); assert.equal(s.size * s.leading, 28)
  assert.deepEqual(t.changed, [])
})

test('어두운 판 기본값: 864 기준 값 × 1.25', () => {
  const t = typoFor('eojjeoda', 'title')
  assert.equal(t.size, 77 * 1.25); assert.equal(t.size * t.leading, 104 * 1.25)
  assert.equal(eojCoverTitleSize(t, '짧은 제목'), 77 * 1.25)
  assert.equal(eojCoverTitleSize(t, '열다섯 글자가 넘는 아주 긴 제목이에요'), 54 * 1.25)
  assert.equal(eojBodySteps(typoFor('eojjeoda', 'body')).length, 3)
})

test('우선순위: 이 장 > 이 편 > 기본값, 없는 굵기는 가까운 굵기로', () => {
  const ep = { cardTypo: { title: { size: 70, color: '#111111' } } }
  const p = { cardTypo: { title: { size: 60 } } }
  const t = typoFor('mint', 'title', ep, p)
  assert.equal(t.size, 60); assert.equal(t.color, '#111111')
  assert.ok(t.changed.includes('size'))
  assert.equal(weightFor('black-han-sans', 800), 400)
  // 크기를 바꾸면 어두운 판의 자동 줄이기를 쓰지 않는다
  const e = typoFor('eojjeoda', 'title', undefined, p)
  assert.equal(eojCoverTitleSize(e, '열다섯 글자가 넘는 아주 긴 제목이에요'), 60)
})

test('PNG 지문: 제목·글자 디자인이 바뀌면 달라지고, 이미지 메모는 영향 없음', () => {
  const k = renderKeyOf(panel(), 0, 8, ctx)
  assert.notEqual(renderKeyOf(panel({ scene: '새 제목' }), 0, 8, ctx), k)
  assert.notEqual(renderKeyOf(panel({ cardTypo: { title: { size: 70 } } }), 0, 8, ctx), k)
  assert.notEqual(renderKeyOf(panel(), 0, 8, { ...ctx, ep: { cardTypo: { body: { font: 'noto-sans' } } } }), k)
  assert.equal(renderKeyOf(panel({ productionNotes: '그림 메모만 바꿈' }), 0, 8, ctx), k)
  assert.notEqual(renderKeyOf(panel(), 0, 6, ctx), k) // 쪽수
})

test('슬라이드 상태: 최신 / 다시 필요 / 없음 / 피그마 완성본', () => {
  const p = panel()
  const key = renderKeyOf(p, 0, 8, ctx)
  assert.equal(slideImageState(slide({ assetId: 'png', renderKey: key }), p, 0, 8, ctx), 'fresh')
  assert.equal(slideImageState(slide({ assetId: 'png', renderKey: key }), panel({ scene: '바뀐 제목' }), 0, 8, ctx), 'stale')
  assert.equal(slideImageState(slide({ assetId: undefined }), p, 0, 8, ctx), 'missing')
  assert.equal(slideImageState(slide({ assetId: 'a1' }), panel({ assetIsFinal: true }), 0, 8, ctx), 'final')
})

test('버그 재현: 제목을 바꾼 뒤 PNG를 다시 만들면 대체텍스트도 새 제목 (자동·예전 데이터)', () => {
  const before = panel({ scene: '옛 제목' })
  const after = panel({ scene: '새 제목' })
  // 예전 데이터: 지문 없이 옛 제목이 든 대체텍스트
  const legacy = slide({ altText: '1장 표지. 옛 제목. 연구진이 번역기를 만들었다.' })
  assert.equal(altState(legacy, before), 'ok')
  assert.equal(altState(legacy, after), 'stale')
  const n = nextAlt(legacy, after, 0, 8)
  assert.match(n.altText, /새 제목/)
  assert.doesNotMatch(n.altText, /옛 제목/)
  assert.equal(n.altAuto, true)
  assert.equal(n.altKey, altKeyOf(after))
  // 자동으로 쓴 대체텍스트 (지문 있음)
  const auto = slide({ altText: altFromPanel(before, 0, 8), altKey: altKeyOf(before), altAuto: true })
  assert.match(nextAlt(auto, after, 0, 8).altText, /새 제목/)
})

test('직접 고친 대체텍스트는 덮어쓰지 않고 예전 글 기준으로만 표시', () => {
  const before = panel({ scene: '옛 제목' })
  const after = panel({ scene: '새 제목' })
  const manual = slide({ altText: '내가 쓴 설명', altKey: altKeyOf(before), altAuto: false })
  assert.equal(altState(manual, after), 'stale')
  const n = nextAlt(manual, after, 0, 8)
  assert.equal(n.altText, '내가 쓴 설명')
  assert.equal(n.altAuto, false)
})

test('대체텍스트 문장: 장 글을 그대로, 표지 아닌 장은 출처까지', () => {
  assert.equal(altFromPanel(panel({ scene: '제목', narration: '본문입니다' }), 0, 5), '1장 표지. 제목. 본문입니다.')
  assert.equal(altFromPanel(panel({ scene: '제목', narration: '', action: 'Nature' }), 2, 5), '3장 본문. 제목. 출처: Nature.')
})

test('제목 후보: 원문 메모(pickMemo 형식)에서 옮기고, 겹치는 건 하나로', () => {
  const memo = pickMemo({ title: '고양이 번역기', hook: 'A', hooks: ['고양이와 대화?', '번역기 나왔다', '고양이와  대화?'], angle: '', sources: [] } as never, [])
  const hooks = hooksFromMemo(memo)
  assert.deepEqual(hooks, ['고양이와 대화?', '번역기 나왔다', '고양이와  대화?'])
  const c = candidatesOf({ originalMemo: memo })
  assert.equal(c.length, 2)
  assert.equal(c[0].source, 'memo')
  const merged = mergeCandidates(c, makeCandidates(['번역기 나왔다', '새 후보'], 'ai'))
  assert.deepEqual(merged.map((x) => x.text), ['고양이와 대화?', '번역기 나왔다', '새 후보'])
  // 저장된 후보가 있으면 그걸 쓴다
  assert.equal(candidatesOf({ originalMemo: memo, titleCandidates: [] }).length, 0)
})

test('제목 다시 추천 결과 읽기: 최대 10개, \\n 줄바꿈 살림', () => {
  const r = parseTitles({ titles: Array.from({ length: 12 }, (_, i) => ({ text: `제목 ${i}\\n둘째 줄`, why: '이유' })) })
  assert.equal(r.length, 10)
  assert.equal(r[0].text, '제목 0\n둘째 줄')
  assert.throws(() => parseTitles({ titles: [] }))
})

test('typoAll: 다섯 칸 모두', () => {
  assert.deepEqual(Object.keys(typoAll('mint')).sort(), ['body', 'footer', 'source', 'subtitle', 'title'])
})
