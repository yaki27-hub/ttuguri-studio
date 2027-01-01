'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { createEpisode } from '@/lib/work/repo'
import { enqueue } from '@/lib/work/queue'
import { DuplicateRefError, createReference, listReferences, normalizeUrl } from '@/lib/work/refs'
import { onBroadcast } from '@/lib/work/db'
import { matchTopics as matchAny } from '@/lib/topics'
import type { Topic } from '@/lib/work/types'
import { loadAnimalNews } from './actions'
import { Notice } from '../work/_c/ui'

type Group = 'kr' | 'global' | 'media' | 'science'
interface News {
  title: string
  url: string
  source: string
  at: string
  score?: number
  comments?: number
  discuss?: string
}

const GROUPS: [Group, string, string][] = [
  ['kr', '한국 뉴스', 'Google 뉴스 검색 (최근 7일)'],
  ['global', '해외 뉴스', 'Google News 검색 (최근 7일)'],
  ['media', '동물 매체', 'The Dodo · National Geographic · ScienceDaily · Phys.org'],
  ['science', '과학·자연', 'ScienceAlert · Live Science · Space.com · ScienceDaily'],
]

/** 한국·해외 뉴스 검색어 묶음. 내 토픽도 칩으로 붙는다 */
const PRESETS: { id: string; name: string; kr: string[]; en: string[] }[] = [
  { id: 'all', name: '동물 전체', kr: [], en: [] },
  {
    id: 'cat',
    name: '고양이',
    kr: ['고양이', '길고양이', '반려묘'],
    en: ['cat', 'cats', 'kitten', '"cat behavior"', 'feline'],
  },
  {
    id: 'pet',
    name: '강아지·반려동물',
    kr: ['강아지', '반려견', '반려동물', '유기견', '펫'],
    en: ['dog', 'puppy', 'pets', '"pet owners"', '"animal shelter"'],
  },
  {
    id: 'wild',
    name: '야생동물',
    kr: ['야생동물', '멸종위기', '동물원', '철새', '고래', '곰'],
    en: ['wildlife', '"endangered species"', 'zoo', 'whale', '"rare animal"'],
  },
  {
    id: 'study',
    name: '연구·발견',
    kr: ['동물 연구', '동물 행동', '신종 발견', '동물 지능', '생태 연구'],
    en: ['"animal behavior"', '"new species"', '"animal cognition"', '"study finds" animals', 'biologists'],
  },
]

const matchTopics = (text: string, topics: Topic[]): Topic[] => matchAny(text, topics)

const ago = (iso: string) => {
  if (!iso) return ''
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 60) return `${Math.max(1, m)}분 전`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}시간 전` : `${Math.round(h / 24)}일 전`
}

export default function AnimalNews({ topics }: { topics: Topic[] }) {
  const router = useRouter()
  const [group, setGroup] = useState<Group>('kr')
  const [preset, setPreset] = useState('cat')
  const [data, setData] = useState<{ items: News[]; errors: string[] }>()
  const [picked, setPicked] = useState<string[]>([])
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const chips = useMemo(() => [...PRESETS.map((p) => ({ id: p.id, name: p.name })), ...topics.filter((t) => !PRESETS.some((p) => p.name === t.name)).map((t) => ({ id: `t:${t.id}`, name: t.name }))], [topics])
  const searchable = group === 'kr' || group === 'global'

  const terms = useMemo(() => {
    const p = PRESETS.find((x) => x.id === preset)
    if (p) return { kr: p.kr, en: p.en }
    const t = topics.find((x) => `t:${x.id}` === preset)
    const kw = t?.keywords ?? []
    return { kr: kw, en: kw.filter((k) => /^[\x20-\x7e]+$/.test(k)) }
  }, [preset, topics])

  useEffect(() => {
    setData(undefined)
    setPicked([])
    loadAnimalNews(group, terms).then((r) => setData(r as { items: News[]; errors: string[] }))
  }, [group, terms])

  const refreshSaved = () => listReferences().then((rs) => setSaved(new Set(rs.map((r) => r.url))))
  useEffect(() => {
    refreshSaved()
    return onBroadcast((m) => m.kind === 'references' && refreshSaved())
  }, [])
  const isSaved = (u: string) => {
    try {
      return saved.has(normalizeUrl(u))
    } catch {
      return false
    }
  }

  const items = data?.items ?? []
  const pickedItems = items.filter((x) => picked.includes(x.url))

  async function star(n: News) {
    try {
      await createReference({
        url: n.url,
        account: n.source.replace(/\s+/g, '_').slice(0, 30) || '뉴스',
        tags: matchTopics(n.title, topics).map((t) => t.name),
        likes: n.score,
        comments: n.comments,
        views: undefined,
        metricsAt: n.score !== undefined ? new Date().toISOString() : undefined,
        metricsSource: '',
        take: '',
        note: n.title,
        caption: '',
        channel: 'card',
      })
      setMsg('레퍼런스 보드에 담았어요.')
    } catch (e) {
      setMsg(e instanceof DuplicateRefError ? '이미 보드에 있는 링크예요.' : `담지 못했어요: ${(e as Error).message}`)
    }
    refreshSaved()
  }

  /** 고른 소식으로 카드뉴스 편 만들기. 메모에는 제목·출처·링크만 넣고, 사실은 작가가 덧붙이게 한다 */
  async function toCardNews(list: News[]) {
    if (!list.length) return
    setBusy(true)
    const line = (n: News) => `- ${n.title}\n  출처: ${n.source}${n.at ? ` (${n.at.slice(0, 10)})` : ''} ${n.url}`
    const memo =
      list.length === 1
        ? `[동물 소식] ${list[0].title}\n출처: ${list[0].source}${list[0].at ? ` (${list[0].at.slice(0, 10)})` : ''} ${list[0].url}\n\n기사에서 확인한 내용을 여기에 덧붙여 주세요. 장 구성은 이 메모 범위 안에서만 써요.`
        : `[동물 소식 묶음] 이번 주 동물 소식 ${list.length}개\n${list.map(line).join('\n')}\n\n각 기사에서 확인한 핵심을 한 줄씩 덧붙여 주세요. 장 구성은 이 메모 범위 안에서만 써요.`
    try {
      const ep = await createEpisode(memo, {
        contentType: 'cardnews',
        cardCount: list.length === 1 ? 5 : Math.min(10, list.length + 2),
        title: list.length === 1 ? list[0].title.slice(0, 40) : `이번 주 동물 소식 ${list.length}개`,
        titleIsAuto: false,
        links: list.map((n) => ({ id: crypto.randomUUID(), url: n.url, note: `${n.source} · ${n.title}` })),
      })
      router.push(`/studio/work/${ep.id}`)
    } catch (e) {
      setMsg(`만들지 못했어요: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  /** 고른 소식을 한 편씩 카드뉴스 대기 목록에 넣는다 (작업 화면에서 한꺼번에 초안 만들기) */
  async function toQueue(list: News[]) {
    if (!list.length) return
    setBusy(true)
    try {
      for (const n of list) {
        await enqueue(`[동물 소식] ${n.title}\n출처: ${n.source}${n.at ? ` (${n.at.slice(0, 10)})` : ''} ${n.url}`, [n.url], {
          title: n.title.slice(0, 40),
          titleIsAuto: false,
          cardCount: 5,
        })
      }
      setPicked([])
      setMsg(`대기 목록에 ${list.length}개 넣었어요. 작업 화면에서 ‘초안 만들기’를 누르면 만들어져요.`)
    } catch (e) {
      setMsg(`넣지 못했어요: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card ai-news" aria-label="동물 소식">
      <div className="card-head">
        <h2>동물 소식</h2>
        <span className="muted small">{GROUPS.find((g) => g[0] === group)?.[2]}</span>
      </div>
      <div className="seg mini" role="tablist" aria-label="소식 종류">
        {GROUPS.map(([g, l]) => (
          <button key={g} type="button" role="tab" aria-selected={group === g} className={group === g ? 'on' : ''} onClick={() => setGroup(g)}>
            {l}
          </button>
        ))}
      </div>
      {searchable && (
        <div className="chips news-chips" role="group" aria-label="검색어">
          {chips.map((c) => (
            <button key={c.id} type="button" className={`chip ${preset === c.id ? 'on' : ''}`} aria-pressed={preset === c.id} onClick={() => setPreset(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {msg && <p className="flash">{msg}</p>}
      {!data && <p className="muted small">불러오는 중…</p>}
      {data && data.errors.length > 0 && <Notice kind="warn">일부 소스를 못 불러왔어요: {data.errors.join(' / ')}</Notice>}
      {data && items.length === 0 && <p className="muted small">조건에 맞는 소식이 없어요.</p>}

      {pickedItems.length > 0 && (
        <div className="pick-bar">
          <span className="small">
            <b>{pickedItems.length}개</b> 골랐어요
          </span>
          <button type="button" className="btn small primary" disabled={busy} onClick={() => toCardNews(pickedItems)}>
            {pickedItems.length === 1 ? '이걸로 카드뉴스 만들기' : `${pickedItems.length}개 묶어 카드뉴스 만들기`}
          </button>
          <button type="button" className="btn small" disabled={busy} onClick={() => toQueue(pickedItems)}>
            {pickedItems.length === 1 ? '대기 목록에 넣기' : `${pickedItems.length}개 따로 대기에 넣기`}
          </button>
          <button type="button" className="btn small ghost" onClick={() => setPicked([])}>
            선택 해제
          </button>
        </div>
      )}

      <ul className="news-list">
        {items.map((n) => {
          const on = picked.includes(n.url)
          const hit = matchTopics(n.title, topics)
          return (
            <li key={n.url} className={`news ${on ? 'on' : ''}`}>
              <input type="checkbox" aria-label={`${n.title} 고르기`} checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== n.url) : [...picked, n.url])} />
              <div className="news-body">
                <a className="news-title" href={n.url} target="_blank" rel="noreferrer">
                  {n.title}
                </a>
                <span className="small muted">
                  {n.source}
                  {n.at && ` · ${ago(n.at)}`}
                  {n.score !== undefined && ` · ▲${n.score} · 💬${n.comments ?? 0}`}
                  {n.discuss && (
                    <>
                      {' · '}
                      <a className="link" href={n.discuss} target="_blank" rel="noreferrer">
                        토론 보기
                      </a>
                    </>
                  )}
                </span>
                {hit.length > 0 && (
                  <span className="ep-meta">
                    {hit.map((h) => (
                      <span key={h.id} className="tag good">
                        {h.name}
                      </span>
                    ))}
                  </span>
                )}
              </div>
              <button type="button" className="btn ghost small" disabled={isSaved(n.url)} onClick={() => star(n)} aria-label={isSaved(n.url) ? '보드에 있음' : '보드에 담기'} title={isSaved(n.url) ? '보드에 있음' : '레퍼런스 보드에 담기'}>
                {isSaved(n.url) ? '★' : '☆'}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hint">체크해서 여러 개를 고르면 ‘이번 주 동물 소식’ 카드뉴스 한 편으로 묶여요. 기사 내용은 메모에 직접 덧붙여야 AI가 사실을 지어내지 않아요.</p>
    </section>
  )
}
