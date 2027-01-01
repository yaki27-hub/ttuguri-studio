/*
 * 민트 디자인: 선비는 끝에서 둘째·마지막 장에만, 표지에는 나오지 않는다
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardRefIds, seonbiPage } from '../lib/work/cardDesign'
import { cardGenPrompt } from '../lib/work/imagegen'
import { cardOpPrompt, cardPublishPrompt, cardsPrompt } from '../lib/work/cards'
import { titlePrompt } from '../lib/work/cardTitles'
import { PLAN_SAMPLE, validatePlan } from '../lib/work/plan'
import { defaultCardNews } from '../lib/work/repo'
import type { CharacterSettings, Episode, ImageMemo, Panel } from '../lib/work/types'

const pages = (n: number) => Array.from({ length: n }, (_, i) => i).filter((i) => seonbiPage(i, n)).map((i) => i + 1)

test('선비가 나오는 장: 표지는 빠지고 끝 두 장만 (4장 미만은 마지막만)', () => {
  assert.deepEqual(pages(1), [])
  assert.deepEqual(pages(3), [3])
  assert.deepEqual(pages(4), [3, 4])
  assert.deepEqual(pages(6), [5, 6])
})

test('표지 그림 지시문에 선비를 넣지 않고 선비 참고 그림도 보내지 않는다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint', host: 'seonbi' } } as unknown as CharacterSettings
  const p = { productionNotes: '순록 얼굴', scene: '제목', narration: '부제' } as Panel
  const memo = { ratio: '4:5' } as unknown as ImageMemo
  assert.match(cardGenPrompt(p, 0, 6, s, memo), /사람은 등장시키지 마\(선비 포함\)/)
  assert.match(cardGenPrompt(p, 5, 6, s, memo), /등장인물: 조선 시대 선비/)
  const c = { design: 'mint' as const, host: 'seonbi' as const, styleRefIds: ['style'], charRefIds: ['seonbi'] }
  assert.deepEqual(cardRefIds(c, 0, 6), { ids: ['style'], charCount: 0 })
  assert.deepEqual(cardRefIds(c, 5, 6), { ids: ['seonbi', 'style'], charCount: 1 })
})

test('선비를 끈 편: 어느 장에도 선비 그림·참고 그림이 없다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint', host: 'seonbi' } } as unknown as CharacterSettings
  const p = { productionNotes: '순록 얼굴', scene: '제목', narration: '부제' } as Panel
  const c = { design: 'mint' as const, host: 'seonbi' as const, styleRefIds: ['style'], charRefIds: ['seonbi'] }
  for (let i = 0; i < 6; i++) {
    const t = cardGenPrompt(p, i, 6, s, { ratio: '4:5' } as unknown as ImageMemo, 1, 0, true)
    assert.doesNotMatch(t, /등장인물/)
    assert.match(t, /사람은 등장시키지 마\(선비 포함\)/)
    assert.deepEqual(cardRefIds(c, i, 6, true), { ids: ['style'], charCount: 0 })
  }
})

test('선비를 끈 편: 글 지시문에도 선비 장면·선비의 한마디가 없고, 켠 편은 그대로다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint', host: 'seonbi' } } as unknown as CharacterSettings
  const on = { title: '순록', originalMemo: '메모', facts: [], contentType: 'cardnews' } as unknown as Episode
  const off = { ...on, noSeonbi: true }
  const p = { id: 'a', scene: '제목', narration: '부제', direction: '', dialogue: '', action: '', productionNotes: '', adaptationNotes: '' } as unknown as Panel
  const all = (ep: Episode) => [cardsPrompt(ep, s, 6, [], []), cardOpPrompt('rewrite', p, [p], ep, s, ''), cardPublishPrompt(ep, [p], [], s), titlePrompt(ep, [p], s)]
  for (const t of all(off)) {
    assert.match(t, /이 편은 선비 없이 만든다/)
    assert.doesNotMatch(t, /선비의 한마디|3D 조선 선비|가능한 일이오|조선에서 왔더니|정해진 장에 나온다/)
  }
  for (const t of all(on)) assert.doesNotMatch(t, /선비 없이 만든다/)
  assert.match(cardsPrompt(on, s, 6, [], []), /선비의 한마디/)
})

test('기획 JSON의 seonbi: false 를 읽는다', () => {
  assert.equal(validatePlan({ ...PLAN_SAMPLE, seonbi: false }).draft?.noSeonbi, true)
  assert.equal(validatePlan(PLAN_SAMPLE).draft?.noSeonbi, undefined)
  assert.ok(validatePlan({ ...PLAN_SAMPLE, seonbi: 'no' }).issues.some((i) => i.path === 'seonbi'))
})

test('진행자가 고양이(기본): 끝 두 장에 고양이가 나오고 선비와 선비 말투는 없다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint' } } as unknown as CharacterSettings
  const p = { productionNotes: '문어 모형', scene: '제목', narration: '부제' } as Panel
  const memo = { ratio: '4:5' } as unknown as ImageMemo
  assert.match(cardGenPrompt(p, 0, 6, s, memo), /사람은 등장시키지 마\(선비 포함\)/)
  for (const i of [4, 5]) {
    const t = cardGenPrompt(p, i, 6, s, memo, 2, 1)
    assert.match(t, /진행자: 이 계정의 진행자 고양이/)
    assert.match(t, /앞 1장이 이 고양이 레퍼런스/)
    assert.doesNotMatch(t, /조선 시대 선비/)
  }
  assert.doesNotMatch(cardGenPrompt(p, 5, 6, s, memo, 0, 0, true), /진행자 고양이/)
  // 참고 그림: 고양이 것만 보내고 선비 것은 보내지 않는다
  const c = { design: 'mint' as const, styleRefIds: ['style'], charRefIds: ['seonbi'], catRefIds: ['cat'] }
  assert.deepEqual(cardRefIds(c, 0, 6), { ids: ['style'], charCount: 0 })
  assert.deepEqual(cardRefIds(c, 5, 6), { ids: ['cat', 'style'], charCount: 1 })
  assert.deepEqual(cardRefIds(c, 5, 6, true), { ids: ['style'], charCount: 0 })
  const ep = { contentType: 'cardnews', cardCount: 6, title: '문어', notes: '', facts: [], links: [], articles: [] } as unknown as Episode
  const t = cardsPrompt(ep, s, 6, [], [])
  assert.match(t, /진행자 고양이/)
  assert.match(t, /이 계정은 조선 선비를 쓰지 않는다/)
  assert.doesNotMatch(t, /선비의 한마디|3D 조선 선비|가능한 일이오|조선에서 왔더니|조선의 선비가/)
})

test('진행자 이름: 끝 두 장 글에서만 부르고, 이름을 비우거나 진행자를 끈 편에서는 부르지 않는다', () => {
  const mk = (extra: object) => ({ cardnews: { ...defaultCardNews(), design: 'mint', ...extra } }) as unknown as CharacterSettings
  const ep = { contentType: 'cardnews', cardCount: 6, title: '문어', notes: '', facts: [], links: [], articles: [] } as unknown as Episode
  const t = cardsPrompt(ep, mk({}), 6, [], [])
  assert.match(t, /띵냥이의 한마디/)
  assert.match(t, /띵냥이가 묻습니다/)
  assert.match(cardsPrompt(ep, mk({ hostName: '나옹식' }), 6, [], []), /나옹식의 한마디/)
  for (const x of [cardsPrompt(ep, mk({ hostName: '' }), 6, [], []), cardsPrompt({ ...ep, noSeonbi: true } as Episode, mk({}), 6, [], []), cardsPrompt(ep, mk({ host: 'seonbi' }), 6, [], [])]) assert.doesNotMatch(x, /띵냥이의 한마디|띵냥이가 묻습니다|띵냥이가 물어다/)
})

test('모든 장에 진행자가 나오는 편: 표지부터 고양이와 참고 그림이 들어가고, 기획 JSON의 host: "all" 을 읽는다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint' } } as unknown as CharacterSettings
  const p = { productionNotes: '턱시도 고양이 얼굴', scene: '제목', narration: '부제' } as Panel
  const memo = { ratio: '4:5' } as unknown as ImageMemo
  for (let i = 0; i < 9; i++) {
    const t = cardGenPrompt(p, i, 9, s, memo, 1, 1, 'all')
    assert.match(t, /모든 장에 이 고양이가 주인공/)
    assert.doesNotMatch(t, /사람은 등장시키지 마/)
  }
  const c = { design: 'mint' as const, styleRefIds: [], catRefIds: ['cat'] }
  assert.deepEqual(cardRefIds(c, 0, 9, 'all'), { ids: ['cat'], charCount: 1 })
  const d = validatePlan({ ...PLAN_SAMPLE, seonbi: false, host: 'all' }).draft
  assert.equal(d?.hostAll, true)
  assert.equal(d?.noSeonbi, undefined)
  assert.ok(validatePlan({ ...PLAN_SAMPLE, host: 'every' }).issues.some((i) => i.path === 'host'))
})
