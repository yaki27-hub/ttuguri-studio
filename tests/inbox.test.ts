/*
 * 노션 '동물뉴스 수집함' 페이지 → 장 구성·캡션 (실제 페이지 형식 그대로)
 * 실행: npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inboxMemo, parseInbox, toInboxBlocks, type InboxBlock } from '../lib/work/inboxParse'

const li = (text: string): InboxBlock => ({ kind: 'li', text })
const p = (text: string): InboxBlock => ({ kind: 'p', text })
const h2 = (text: string): InboxBlock => ({ kind: 'h2', text })
const h3 = (text: string): InboxBlock => ({ kind: 'h3', text })

// 노션 '고양이 그림자가 공룡이었다' 페이지 (2026-12-16)
const page: InboxBlock[] = [
  li('계정: @discover_bychance (선비가 수집한 귀여움)'),
  li('형식: 캐러셀 5장, 4:5 (1080×1350)'),
  li('소재 출처: Instagram @meow___aki 게시물 (2026-12-09)'),
  li('주의: 그림자는 연출·합성으로 보임. 단정하지 말고 가능성으로 표기.'),
  h2('슬라이드 문구'),
  h3('1장 표지 (현대어 훅)'),
  li('큰 제목: 고양이 그림자가\n공룡이 됐어요'),
  li('작은 문구: 선비가 수집한 귀여움'),
  li('사진: 일어서 있는 회색 고양이와 벽의 공룡 그림자'),
  h3('2장 발견'),
  li('제목: 본체는 작은 고양이'),
  li('본문: 두 발로 서서 입을 벌린\n스코티시폴드 고양이오.'),
  li('사진: 고양이 확대 컷'),
  h3('5장 마무리'),
  li('제목: 오늘의 귀여움 수집 완료'),
  li('본문: 다음 발견에서 만나요.<br />팔로우하면 매일 하나씩 수집해드리오.'),
  li('출처 표기: 사진 @meow___aki'),
  h3('3장 그림자'),
  li('제목: 그림자는 티라노사우루스'),
  li('연출 메모 아무거나'),
  h2('캡션'),
  p('고양이 그림자가 공룡이 된 순간을 수집했어요 🦖🐱'),
  p('여러분 반려동물의 그림자는 어떤 모습인가요? 댓글로 알려주시오 👇'),
  p('#어쩌다발견 #귀여움수집 #고양이'),
  h2('디자인 메모'),
  li('표지 제목은 현대어로 두 줄 이내'),
]

test('장 문구를 그대로 옮기고 장 번호 순서로', () => {
  const d = parseInbox(page)
  assert.deepEqual(d.slides.map((s) => s.no), [1, 2, 3, 5])
  const [c, s2, s3, s5] = d.slides
  assert.equal(c.item.scene, '고양이 그림자가\n공룡이 됐어요')
  assert.equal(c.item.narration, '선비가 수집한 귀여움') // 표지 '작은 문구' → 부제
  assert.equal(c.item.productionNotes, '일어서 있는 회색 고양이와 벽의 공룡 그림자')
  assert.equal(c.label, '표지 (현대어 훅)')
  assert.equal(s2.item.narration, '두 발로 서서 입을 벌린\n스코티시폴드 고양이오.')
  assert.equal(s5.item.narration, '다음 발견에서 만나요.\n팔로우하면 매일 하나씩 수집해드리오.') // <br /> → 줄바꿈
  assert.equal(s5.item.action, '사진 @meow___aki')
  assert.equal(s3.item.adaptationNotes, '연출 메모 아무거나') // 모르는 줄은 버리지 않는다
})

test('맨 위 메모·캡션·해시태그·디자인 메모', () => {
  const d = parseInbox(page)
  assert.equal(d.meta.length, 4)
  assert.match(d.meta[3], /^주의:/)
  assert.equal(d.caption, '고양이 그림자가 공룡이 된 순간을 수집했어요 🦖🐱\n\n여러분 반려동물의 그림자는 어떤 모습인가요? 댓글로 알려주시오 👇')
  assert.deepEqual(d.hashtags, ['어쩌다발견', '귀여움수집', '고양이'])
  assert.deepEqual(d.designNotes, ['표지 제목은 현대어로 두 줄 이내'])
})

test('장 구성이 없는 소재(링크만 저장한 것)', () => {
  const d = parseInbox([p('https://instagram.com/p/abc'), p('귀여운 수달')])
  assert.equal(d.slides.length, 0)
  assert.deepEqual(d.meta, ['https://instagram.com/p/abc', '귀여운 수달'])
})

test('노션 API 블록 → 블록 종류', () => {
  const b = toInboxBlocks([
    { type: 'heading_3', heading_3: { rich_text: [{ plain_text: '1장 표지' }] } },
    { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: '큰 제목: ' }, { plain_text: 'A\nB' }] } },
    { type: 'image', image: {} },
  ])
  assert.deepEqual(b, [{ kind: 'h3', text: '1장 표지' }, { kind: 'li', text: '큰 제목: A\nB' }, { kind: 'other', text: '' }])
})

test('원문 메모: 속성과 맨 위 메모를 보관', () => {
  const m = inboxMemo({ title: '고양이 그림자', animal: '고양이', source: '@meow', rights: '확인 전', notionUrl: 'https://notion.so/x' }, parseInbox(page))
  assert.match(m, /^\[수집함 소재\] 고양이 그림자/)
  assert.match(m, /사진 이용권: 확인 전/)
  assert.match(m, /- 주의: 그림자는 연출/)
  assert.match(m, /노션: https:\/\/notion\.so\/x/)
})
