import test from 'node:test'
import assert from 'node:assert/strict'
import { photoSources, withExternalMedia } from '../lib/work/photoImport'
import { pagePhoto } from '../lib/photo.js'

const link = (url: string, note: string) => ({ id: url, url, note })
const article = (url: string, site: string, from: 'fetch' | 'paste' = 'fetch') => ({ id: url, url, title: '', site, text: '', from, addedAt: '' })

test('사진 주소 후보: 원본 사진 → 기사 → 원문 순, 인스타그램·붙여넣은 글·중복은 뺀다', () => {
  const s = photoSources({
    media: [
      { slot: 'hero', origin: 'external', sourceUrl: 'https://zoo.example/a.jpg', credit: '서울동물원', rights: 'allowed', evidence: null, ai: false },
      { slot: 'b', origin: 'ai', sourceUrl: 'https://ai.example/x.png', credit: null, rights: 'allowed', evidence: null, ai: true },
    ],
    links: [
      link('https://news.example/post', '원문 · 뉴스사'),
      link('https://zoo.example/a.jpg', '원본 사진 hero · 사진 이용권: 공식 사용 허용'),
      link('https://www.instagram.com/p/abc/', '원본 사진 hero'),
      link('https://notion.so/x', '노션 수집함 페이지'),
    ],
    articles: [article('https://news.example/post', '뉴스사'), article('', '붙여넣기', 'paste')],
  })
  assert.deepEqual(s.map((x) => x.url), ['https://zoo.example/a.jpg', 'https://news.example/post'])
  assert.equal(s[0].credit, '서울동물원')
  assert.equal(s[1].credit, '뉴스사')
})

test('가져온 사진은 외부 사진으로 기록: 이미 있으면 빈 칸만 채우고, 없으면 새로 넣고 편 전체 출처(all)는 뺀다', () => {
  const a = withExternalMedia({ media: [{ slot: 'hero', origin: 'external', sourceUrl: null, credit: null, rights: 'allowed', evidence: null, ai: false }] }, 'https://x/a.jpg', '뉴스사')
  assert.deepEqual(a, [{ slot: 'hero', origin: 'external', sourceUrl: 'https://x/a.jpg', credit: '뉴스사', rights: 'allowed', evidence: null, ai: false }])
  const b = withExternalMedia({ media: [{ slot: 'all', origin: 'ai', sourceUrl: null, credit: null, rights: 'allowed', evidence: null, ai: true }], photoRights: '확인 전' }, 'https://x/a.jpg', '뉴스사')
  assert.deepEqual(b, [{ slot: 'hero', origin: 'external', sourceUrl: 'https://x/a.jpg', credit: '뉴스사', rights: 'unknown', evidence: null, ai: false }])
})

test('페이지의 대표 사진: og:image 를 절대 주소로, 없으면 빈 값', () => {
  const html = '<html><head><meta property="og:site_name" content="뉴스사"><meta property="og:image" content="/img/a.jpg"></head><body></body></html>'
  assert.deepEqual(pagePhoto(html, 'https://www.news.example/post/1'), { image: 'https://www.news.example/img/a.jpg', site: '뉴스사' })
  assert.deepEqual(pagePhoto('<html><head></head><body></body></html>', 'https://www.news.example/p'), { image: '', site: 'news.example' })
})
