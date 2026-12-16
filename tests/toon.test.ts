/*
 * 인스타툰 템플릿: 자막 줄 · 컷 묶음 · 낡은 PNG 판단
 * 실행: npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toonGroups, toonKey, toonLines, toonOf, toonStates } from '../lib/work/toonRender'
import type { Panel, Slide } from '../lib/work/types'

const P = (i: number, over: Partial<Panel> = {}): Panel =>
  ({ id: `p${i}`, episodeId: 'e', order: i, scene: `장면${i}`, action: '', cast: [], direction: '', dialogue: '', narration: '', productionNotes: '', adaptationNotes: '', locked: false, revision: 1, assetIsFinal: false, createdAt: '', updatedAt: '', ...over }) as Panel

test('자막 줄: 한 명이면 이름 없이, 여러 명이면 이름 붙임, 내레이션이 먼저', () => {
  const one = P(1, { cast: [{ id: 'c', position: 'center', name: '뚜구리', action: '', dialogue: '오늘은 칼퇴' }] })
  assert.deepEqual(toonLines(one), ['오늘은 칼퇴'])
  const two = P(2, { narration: '오후 6시', cast: [{ id: 'a', position: 'left', name: '뚜구리', action: '', dialogue: '퇴근!' }, { id: 'b', position: 'right', name: '팀장', action: '', dialogue: '잠깐만' }], dialogue: '(정적)' })
  assert.deepEqual(toonLines(two), ['오후 6시', '뚜구리: 퇴근!', '팀장: 잠깐만', '(정적)'])
  assert.deepEqual(toonLines(one, true), ['뚜구리: 오늘은 칼퇴'])
})

test('형식에서 템플릿 짐작, 4컷씩 묶기', () => {
  assert.equal(toonOf({ format: 'single' }).layout, 'single')
  assert.equal(toonOf({ format: 'four' }).layout, 'comic')
  assert.equal(toonOf({ format: 'captions' }).layout, 'cuts')
  assert.equal(toonOf({ format: 'four', toonTemplate: { layout: 'cuts' } }).layout, 'cuts')
  const ps = [1, 2, 3, 4, 5].map((i) => P(i))
  assert.deepEqual(toonGroups(ps, 'comic').map((g) => g.length), [4, 1])
  assert.equal(toonGroups(ps, 'cuts').length, 5)
})

test('대사·그림·템플릿이 바뀌면 PNG가 낡은 것으로, 장면 설명만 바뀌면 그대로', () => {
  const ps = [1, 2, 3, 4].map((i) => P(i, { assetId: `a${i}`, dialogue: `대사${i}` }))
  const t = { layout: 'comic' as const }
  const slide = { id: 's', order: 1, assetId: 'png', renderKey: toonKey(ps, t, 1, 1) } as Slide
  assert.deepEqual(toonStates(ps, [slide], t), ['fresh'])
  assert.deepEqual(toonStates([ps[0], ps[1], ps[2], { ...ps[3], scene: '바뀐 장면' }], [slide], t), ['fresh'])
  assert.deepEqual(toonStates([ps[0], ps[1], ps[2], { ...ps[3], dialogue: '고친 대사' }], [slide], t), ['stale'])
  assert.deepEqual(toonStates([ps[0], ps[1], ps[2], { ...ps[3], assetId: 'new' }], [slide], t), ['stale'])
  assert.deepEqual(toonStates(ps, [slide], { layout: 'comic', size: 40 }), ['stale'])
  assert.deepEqual(toonStates(ps, [], t), ['missing'])
})
