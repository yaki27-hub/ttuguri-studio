/*
 * 민트 디자인: 선비는 끝에서 둘째·마지막 장에만, 표지에는 나오지 않는다
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardRefIds, seonbiPage } from '../lib/work/cardDesign'
import { cardGenPrompt } from '../lib/work/imagegen'
import { defaultCardNews } from '../lib/work/repo'
import type { CharacterSettings, ImageMemo, Panel } from '../lib/work/types'

const pages = (n: number) => Array.from({ length: n }, (_, i) => i).filter((i) => seonbiPage(i, n)).map((i) => i + 1)

test('선비가 나오는 장: 표지는 빠지고 끝 두 장만 (4장 미만은 마지막만)', () => {
  assert.deepEqual(pages(1), [])
  assert.deepEqual(pages(3), [3])
  assert.deepEqual(pages(4), [3, 4])
  assert.deepEqual(pages(6), [5, 6])
})

test('표지 그림 지시문에 선비를 넣지 않고 선비 참고 그림도 보내지 않는다', () => {
  const s = { cardnews: { ...defaultCardNews(), design: 'mint' } } as unknown as CharacterSettings
  const p = { productionNotes: '순록 얼굴', scene: '제목', narration: '부제' } as Panel
  const memo = { ratio: '4:5' } as unknown as ImageMemo
  assert.match(cardGenPrompt(p, 0, 6, s, memo), /사람은 등장시키지 마\(선비 포함\)/)
  assert.match(cardGenPrompt(p, 5, 6, s, memo), /등장인물: 조선 시대 선비/)
  const c = { design: 'mint' as const, styleRefIds: ['style'], charRefIds: ['seonbi'] }
  assert.deepEqual(cardRefIds(c, 0, 6), { ids: ['style'], charCount: 0 })
  assert.deepEqual(cardRefIds(c, 5, 6), { ids: ['seonbi', 'style'], charCount: 1 })
})
