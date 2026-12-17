/*
 * 레퍼런스 → 카드뉴스: 변주 주제 분야 · 게시물 내용 넣기 · 뜯어보기 틀이 장 구성에 들어가는지
 * 실행: npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { breakdownPrompt, refArticles, variantsPrompt } from '../lib/work/reflab'
import { cardsPrompt, refGuide } from '../lib/work/cards'
import { defaultSettings } from '../lib/work/repo'
import type { Episode, Reference } from '../lib/work/types'

const ref = (over: Partial<Reference> = {}): Reference =>
  ({
    id: 'r1', createdAt: '', updatedAt: '', url: 'https://www.instagram.com/p/ABC/', platform: 'instagram', account: 'fluffy', tags: [], likes: 22000,
    metricsSource: '', take: '', note: '', channel: 'card',
    caption: 'This cat has two settings: staring at you from a distance, or staring at you from a slightly different distance\n\nHe hears everything',
    ...over,
  }) as Reference

const bd = { hook: '두 가지 모드 반전', flow: ['1장: 모순 제시', '2장: 관찰 디테일', '3장: 공감 키워드', '4장: 질문'], why: '극내향형 공감', reactions: '', formula: '모순된 습관 → 관찰 디테일 → 성향 키워드 → 질문', updatedAt: '' }

test('카드뉴스 변주: AI·직장인 주제로 끌고 가지 않고 같은 분야 안에서 바꾼다', () => {
  const p = variantsPrompt(ref({ breakdown: bd }), defaultSettings(), [], 5, 'card')
  assert.doesNotMatch(p, /직장인이 AI를 실제로 쓰는/)
  assert.match(p, /같은 분야 안에서만/)
  assert.match(p, /지어낸 사례·수치·연구 금지/)
  assert.match(p, /This cat has two settings/)
})

test('장별 글자를 읽었으면 뜯어보기·변주가 그것을 쓰고, 없으면 추정 표시를 요구한다', () => {
  assert.match(breakdownPrompt(ref(), ''), /캡션으로 추정/)
  const withSlides = breakdownPrompt(ref({ slidesText: '[1장]\n원문: TWO SETTINGS\n번역: 두 가지 모드' }), '')
  assert.match(withSlides, /장별 이미지 글자를 읽은 것/)
  assert.doesNotMatch(withSlides, /캡션으로 추정/)
})

test('레퍼런스 게시물 → 기사 읽기 본문 (장별 글자 우선, 없으면 캡션)', () => {
  const a = refArticles(ref()).articles!
  assert.equal(a.length, 1)
  assert.equal(a[0].from, 'instagram')
  assert.match(a[0].text, /\[캡션 원문\]/)
  assert.equal(refArticles(ref({ slidesText: 'SLIDES' })).articles![0].text, 'SLIDES')
  assert.deepEqual(refArticles(ref({ caption: '' })), {})
})

test('뜯어본 틀이 장 구성 프롬프트에 들어가고, 뜯어보지 않았으면 아무것도 안 넣는다', () => {
  assert.equal(refGuide([ref()]), '')
  const ep = { id: 'e', title: 't', originalMemo: '@fluffy 게시물', notes: '', facts: [], articles: [], links: [], contentType: 'cardnews' } as unknown as Episode
  const s = defaultSettings()
  const without = cardsPrompt(ep, s, 4, [], [])
  const withRef = cardsPrompt(ep, s, 4, [], [], [ref({ breakdown: bd })])
  assert.doesNotMatch(without, /참고 게시물의 틀/)
  assert.match(withRef, /참고 게시물의 틀/)
  assert.match(withRef, /모순된 습관 → 관찰 디테일/)
  assert.match(withRef, /1장: 모순 제시/)
})
