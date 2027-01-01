/*
 * 크림 고양이 디자인: 민트 배치에 색만 다르고, 선비 없이 모든 장에 크림색 고양이, 장 구성은 9장 공식
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CREAM, CREAM_INTRO, CREAM_STYLE, cardRefIds, isDark, mintLike, mintPalette } from '../lib/work/cardDesign'
import { canRender } from '../lib/work/cardRender'
import { typoAll, typoFor } from '../lib/work/cardTypo'
import { cardGenPrompt } from '../lib/work/imagegen'
import { cardOpPrompt, cardPublishPrompt, cardsPrompt } from '../lib/work/cards'
import { defaultCardNews } from '../lib/work/repo'
import type { CharacterSettings, Episode, ImageMemo, Panel } from '../lib/work/types'

const s = { cardnews: { ...defaultCardNews(), design: 'cream', ...CREAM_STYLE, intro: CREAM_INTRO, charRefIds: ['seonbi1'], styleRefIds: ['st1'] } } as unknown as CharacterSettings
const p = { id: 'a', scene: '고양이에게\n이걸 하세요', narration: '부제', direction: '', dialogue: '', action: '', productionNotes: '눈을 반쯤 감은 고양이', adaptationNotes: '' } as unknown as Panel

test('크림 고양이: 민트 배치를 쓰고 사이트에서 PNG로 그리며, 색은 크림 바탕·갈색 글자·테라코타 강조', () => {
  assert.ok(mintLike('cream') && mintLike('mint') && !mintLike('eojjeoda'))
  assert.ok(canRender('cream'))
  assert.equal(isDark({ design: 'cream' }), false)
  assert.equal(mintPalette('cream').bg, '#FAF6F0')
  assert.equal(mintPalette('mint').bg, '#D9EEE6')
  assert.equal(typoFor('cream', 'title').color, CREAM.deep)
  assert.match(typoFor('cream', 'title').accent, /201,112,79/)
  // 글자 크기는 민트와 같다
  for (const k of ['title', 'subtitle', 'body', 'source', 'footer'] as const) assert.equal(typoAll('cream')[k].size, typoAll('mint')[k].size)
})

test('크림 고양이 그림 지시문: 그림 틀이 들어가고 모든 장에 고양이, 선비와 선비 참고 그림은 없다', () => {
  const memo = { ratio: '4:5' } as unknown as ImageMemo
  for (const i of [0, 4, 7, 8]) {
    const t = cardGenPrompt(p, i, 9, s, memo, 1)
    assert.match(t, /warm minimal flat editorial illustration style/)
    assert.match(t, /크림색 코리안 숏헤어 고양이/)
    assert.match(t, /아래 35%는 빈 크림 바탕/)
    assert.doesNotMatch(t, /등장인물: 조선 시대 선비|민트/)
    assert.deepEqual(cardRefIds(s.cardnews!, i, 9), { ids: ['st1'], charCount: 0 })
  }
})

test('크림 고양이 글 지시문: 9장 공식과 부탁 하나, 참여 낚시 금지가 들어가고 선비 콘셉트는 빠진다', () => {
  const ep = { title: '천천히 눈 깜빡이기', originalMemo: '메모', facts: [], contentType: 'cardnews' } as unknown as Episode
  const t = cardsPrompt(ep, s, 9, [], [])
  assert.match(t, /9장 공식/)
  assert.match(t, /한 장 요약/)
  assert.match(t, /부탁 하나/)
  assert.match(t, /참여 부탁 금지/)
  assert.match(t, /공식 출처 확인 필요/)
  for (const x of [t, cardOpPrompt('rewrite', p, [p], ep, s, ''), cardPublishPrompt(ep, [p], [], s)]) assert.doesNotMatch(x, /선비의 한마디|조선에서 왔더니|해외 지식 큐레이션/)
})
