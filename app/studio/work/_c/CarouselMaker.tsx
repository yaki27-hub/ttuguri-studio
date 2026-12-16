'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { getSettings, listEpisodes } from '@/lib/work/repo'
import { cardSettings, cardSystem } from '@/lib/work/cards'
import { CARD_CATEGORIES, categoryMix, categoryOf, type CardCategory } from '@/lib/work/cardCategory'
import { type News, type TopicPick, parsePicks, pickCategory, pickMemo, pickSources } from '@/lib/work/cardTopics'
import { IDEA_LENGTHS, IDEA_SOURCES, freshIdeasPrompt, materialFromRefs, mineIdeasPrompt, type IdeaSource } from '@/lib/work/carouselIdeas'
import { draftQueued, enqueue } from '@/lib/work/queue'
import { ParseError } from '@/lib/work/prompts'
import type { Reference } from '@/lib/work/types'
import { cardRecommendPrompt } from '../../trends/actions'
import { aiDraft, readArticle } from '../actions'
import { readOpts } from './QueueBox'
import { makeCandidates } from '@/lib/work/cardTitles'

const PREF_KEY = 'carousel-maker'
const IDEA_COUNT = 5
const URL_RE = /https?:\/\/[^\s<>"')]+/g

interface Pref {
  src: IdeaSource
  only: CardCategory | ''
  len: number
}
const readPref = (): Pref => {
  try {
    return { src: 'news', only: '', len: 8, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }
  } catch {
    return { src: 'news', only: '', len: 8 }
  }
}

interface Made {
  id: string
  title: string
  step: string
  done?: boolean
}

/**
 * 캐러셀 만들기 (미르식): ① 소스 고르기 → ② 아이디어 카드 5장 → ③ 고른 카드로 초안까지.
 * 초안은 대기 목록과 같은 순서로 만든다 (기사 읽기 → 사실 정리 → 장 구성 → 이미지 → 캡션).
 */
export default function CarouselMaker({ refs, aiReady, onChange }: { refs: Reference[] | null; aiReady: boolean; onChange: () => void }) {
  const [pref, setPrefState] = useState<Pref>({ src: 'news', only: '', len: 8 })
  const [hint, setHint] = useState('')
  const [paste, setPaste] = useState('')
  const [refSel, setRefSel] = useState<Set<string>>(new Set())
  const [ideas, setIdeas] = useState<TopicPick[]>([])
  const [news, setNews] = useState<News[]>([])
  const [mineNote, setMineNote] = useState('')
  const [hookOf, setHookOf] = useState<Record<number, number>>({})
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [made, setMade] = useState<Made[]>([])
  const stop = useRef(false)

  useEffect(() => setPrefState(readPref()), [])
  const setPref = (patch: Partial<Pref>) => {
    const next = { ...pref, ...patch }
    setPrefState(next)
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(next))
    } catch {
      /* 저장 못 해도 이번 화면에서는 동작 */
    }
  }

  const step = made.length ? 3 : ideas.length ? 2 : 1
  const mineRefs = (refs ?? []).filter((r) => refSel.has(r.id))
  const canAsk = aiReady && !busy && (pref.src !== 'mine' || mineRefs.length > 0 || !!paste.trim())

  async function getIdeas() {
    setBusy('아이디어 찾는 중… (10~30초)')
    setErr('')
    setIdeas([])
    setSel(new Set())
    setHookOf({})
    setMade([])
    try {
      const s = await getSettings()
      const system = cardSystem(s)
      const recent = (await listEpisodes()).filter((e) => e.contentType === 'cardnews').map((e) => e.title)
      const only = pref.only || undefined
      let prompt = ''
      let list: News[] = []
      let note = ''
      if (pref.src === 'news') {
        setBusy('오늘 해외 소식 읽는 중… (10~30초)')
        const r = await cardRecommendPrompt({ system, recent, topics: cardSettings(s).topics ?? [], count: IDEA_COUNT, mix: only ? { [only]: IDEA_COUNT } : categoryMix(IDEA_COUNT) })
        prompt = r.prompt
        list = r.news
      } else if (pref.src === 'mine') {
        list = materialFromRefs(mineRefs)
        const notes: { title: string; text: string }[] = []
        const urls = [...new Set(paste.match(URL_RE) ?? [])].slice(0, 2)
        for (const u of urls) {
          setBusy('붙여넣은 링크 읽는 중…')
          const r = await readArticle(u)
          if (r.article) {
            list.push({ i: list.length + 1, title: r.article.title, source: r.article.site, url: r.article.url })
            notes.push({ title: `${list.length}. ${r.article.title} (본문)`, text: r.article.text })
          }
        }
        const text = paste.replace(URL_RE, '').trim()
        if (text) notes.push({ title: '내 메모', text })
        // 레퍼런스 캡션도 근거로 같이 준다
        for (const [k, r] of mineRefs.entries()) if (r.caption.trim()) notes.push({ title: `${k + 1}번 자료 캡션`, text: r.caption.slice(0, 1200) })
        note = [text, ...mineRefs.map((r) => `@${r.account}: ${(r.take || r.note || r.caption).trim().slice(0, 400)}`)].filter(Boolean).join('\n\n')
        setBusy('아이디어 찾는 중… (10~30초)')
        prompt = mineIdeasPrompt({ system, material: list, notes, recent, count: IDEA_COUNT, only })
      } else {
        const kw = (cardSettings(s).topics ?? []).flatMap((t) => t.keywords ?? [])
        prompt = freshIdeasPrompt({ system, recent, keywords: kw, count: IDEA_COUNT, only, hint })
      }
      const r = await aiDraft(prompt)
      if (r.error) throw new Error(r.error)
      setNews(list)
      setMineNote(note)
      setIdeas(parsePicks(r.output, IDEA_COUNT))
    } catch (e) {
      setErr(e instanceof ParseError ? e.errors.join(' ') : (e as Error).message)
    } finally {
      setBusy('')
    }
  }

  async function makeDrafts() {
    const picks = [...sel].sort((a, b) => a - b)
    if (!picks.length) return
    setErr('')
    stop.current = false
    const opts = readOpts()
    const list: Made[] = []
    for (const k of picks) {
      const t = ideas[k]
      const hook = t.hooks[hookOf[k] ?? 0] || t.hook
      const src = pickSources(t, news)
      const memo = [pickMemo({ ...t, hook, hooks: [hook, ...t.hooks.filter((h) => h !== hook)] }, news, { askFacts: false }), pref.src === 'mine' && mineNote && `자료 메모:\n${mineNote.slice(0, 3000)}`]
        .filter(Boolean)
        .join('\n\n')
      // 인스타 게시물 링크는 기사로 읽지 않는다 (레퍼런스로만 연결)
      const urls = src.map((n) => n.url).filter((u) => /^https?:\/\//.test(u) && !/instagram\.com|threads\.net|tiktok\.com/.test(u)).slice(0, 3)
      const ep = await enqueue(memo, urls, {
        title: t.title.slice(0, 40),
        titleIsAuto: false,
        hookText: hook || undefined,
        titleCandidates: makeCandidates([hook, ...t.hooks], 'idea'),
        cardCategory: pickCategory(t, news),
        cardCount: pref.len,
        ...(pref.src === 'mine' && mineRefs.length ? { referenceIds: mineRefs.map((r) => r.id) } : {}),
      })
      list.push({ id: ep.id, title: t.title, step: '대기' })
    }
    setMade(list)
    onChange()
    setBusy('초안 만드는 중')
    for (const [n, m] of list.entries()) {
      if (stop.current) break
      const upd = (step: string, done = false) => setMade((xs) => xs.map((x) => (x.id === m.id ? { ...x, step, done } : x)))
      const ep = await draftQueued(m.id, (s) => {
        upd(s)
        setBusy(`초안 만드는 중 ${n + 1}/${list.length}`)
      }, opts)
      upd(ep?.queue === 'check' ? `확인 필요 · ${ep.queueNote ?? ''}` : '초안 완성', true)
      onChange()
    }
    setBusy('')
  }

  return (
    <section className="card carousel" aria-labelledby="carousel-title">
      <div className="card-head">
        <h2 id="carousel-title">캐러셀 만들기</h2>
        <ol className="cm-steps" aria-label="진행 단계">
          {['소스 고르기', '아이디어 고르기', '초안 만들기'].map((x, i) => (
            <li key={x} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}>
              {i + 1}. {x}
            </li>
          ))}
        </ol>
      </div>

      <div className="cm-row">
        <span className="cm-label">소스</span>
        <div className="seg mini" role="group" aria-label="아이디어 소스">
          {IDEA_SOURCES.map((x) => (
            <button key={x.id} type="button" className={pref.src === x.id ? 'on' : ''} title={x.desc} onClick={() => setPref({ src: x.id })}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div className="cm-row">
        <span className="cm-label">카테고리</span>
        <div className="seg mini" role="group" aria-label="카테고리">
          <button type="button" className={!pref.only ? 'on' : ''} onClick={() => setPref({ only: '' })}>
            골고루
          </button>
          {CARD_CATEGORIES.map((c) => (
            <button key={c.id} type="button" className={pref.only === c.id ? 'on' : ''} onClick={() => setPref({ only: c.id })}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="cm-row">
        <span className="cm-label">장 수</span>
        <div className="seg mini" role="group" aria-label="장 수">
          {IDEA_LENGTHS.map((n) => (
            <button key={n} type="button" className={pref.len === n ? 'on' : ''} onClick={() => setPref({ len: n })}>
              {n}장
            </button>
          ))}
        </div>
      </div>

      {pref.src === 'mine' && (
        <div className="cm-mine">
          {refs && refs.length > 0 ? (
            <ul className="cm-refs">
              {refs.slice(0, 12).map((r) => (
                <li key={r.id}>
                  <label className="check small">
                    <input
                      type="checkbox"
                      checked={refSel.has(r.id)}
                      onChange={(e) => {
                        const next = new Set(refSel)
                        if (e.target.checked) next.add(r.id)
                        else next.delete(r.id)
                        setRefSel(next)
                      }}
                    />
                    <span className="clamp">
                      <b>@{r.account}</b> {(r.take || r.note || r.caption).split('\n')[0]}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">저장한 레퍼런스가 없어요. 아래에 메모나 기사 링크를 붙여넣어도 돼요.</p>
          )}
          <textarea rows={2} aria-label="메모·기사 링크" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="메모나 기사 링크 (링크는 2개까지 읽어요)" />
        </div>
      )}
      {pref.src === 'fresh' && <input type="text" className="cm-hint" aria-label="방향" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="방향 (선택) 예) 겨울에 어울리는 동물 이야기" />}

      <button type="button" className="btn primary block" disabled={!canAsk} onClick={getIdeas}>
        {busy && !made.length ? busy : ideas.length ? '아이디어 다시 받기' : `아이디어 ${IDEA_COUNT}개 받기`}
      </button>
      {!aiReady && <p className="hint">AI 키가 없어 아이디어를 받을 수 없어요. 설정에서 Gemini 키를 확인해 주세요.</p>}
      {err && <p className="flash bad">{err}</p>}

      {ideas.length > 0 && (
        <>
          <ul className="cm-ideas" aria-busy={!!busy}>
            {ideas.map((t, k) => {
              const cat = categoryOf(pickCategory(t, news))
              const src = pickSources(t, news)
              const on = sel.has(k)
              return (
                <li key={k} className={`cm-idea ${on ? 'on' : ''}`}>
                  <label className="cm-pick">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={made.length > 0}
                      onChange={(e) => {
                        const next = new Set(sel)
                        if (e.target.checked) next.add(k)
                        else next.delete(k)
                        setSel(next)
                      }}
                    />
                    <span className="cm-title">{t.hooks[hookOf[k] ?? 0] || t.title}</span>
                  </label>
                  <div className="cm-tags">
                    {cat && (
                      <span className="cat-chip" style={{ background: cat.color }}>
                        {cat.label}
                      </span>
                    )}
                    {t.viral && (
                      <span className="tag" title={t.viral.why}>
                        {'★'.repeat(t.viral.score)}
                        {'☆'.repeat(5 - t.viral.score)}
                      </span>
                    )}
                    <span className="tag">{src.length ? `출처 ${src.length}` : '출처 없음'}</span>
                    {src.slice(0, 3).map((n) =>
                      n.url ? (
                        <a key={n.i} className="tag src-chip" href={n.url} target="_blank" rel="noreferrer" title={n.title}>
                          {n.source}
                        </a>
                      ) : null,
                    )}
                  </div>
                  <p className="cm-angle clamp">{t.angle || t.title}</p>
                  <details className="cm-more">
                    <summary>펼치기</summary>
                    {t.hooks.length > 1 && (
                      <div className="cm-hooks" role="radiogroup" aria-label="표지 제목">
                        {t.hooks.map((h, j) => (
                          <button key={j} type="button" role="radio" aria-checked={(hookOf[k] ?? 0) === j} className={`chip ${(hookOf[k] ?? 0) === j ? 'on' : ''}`} onClick={() => setHookOf({ ...hookOf, [k]: j })}>
                            {h}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="small">
                      <b>작업 제목</b> {t.title}
                    </p>
                    {t.viral?.why && <p className="small muted">바이럴: {t.viral.why}</p>}
                    {t.why && <p className="small muted">💡 {t.why}</p>}
                    {src.length > 0 && (
                      <ul className="small src-list">
                        {src.map((n) => (
                          <li key={n.i}>
                            {n.url ? (
                              <a className="link" href={n.url} target="_blank" rel="noreferrer">
                                {n.title}
                              </a>
                            ) : (
                              n.title
                            )}{' '}
                            <span className="muted">· {n.source}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {t.check && <p className="small warn-text">확인할 것: {t.check}</p>}
                  </details>
                </li>
              )
            })}
          </ul>
          {!made.length && (
            <button type="button" className="btn primary block" disabled={!sel.size || !!busy} onClick={makeDrafts}>
              {sel.size ? `고른 ${sel.size}개 초안 만들기 (${pref.len}장씩)` : '만들 아이디어를 골라 주세요'}
            </button>
          )}
        </>
      )}

      {made.length > 0 && (
        <div className="cm-made">
          <ul className="queue-list">
            {made.map((m) => (
              <li key={m.id}>
                <span className={`q-tag ${m.done ? (m.step.startsWith('확인') ? 'q-check' : 'q-done') : 'q-running'}`}>{m.done ? (m.step.startsWith('확인') ? '확인 필요' : '완료') : m.step}</span>
                <div className="q-body">
                  <Link className="clamp" href={`/studio/work/${m.id}`}>
                    {m.title}
                  </Link>
                  {m.done && m.step.startsWith('확인') && <span className="hint clamp">{m.step.replace(/^확인 필요 · /, '')}</span>}
                </div>
              </li>
            ))}
          </ul>
          <div className="row-inline wraps">
            {busy ? (
              <button type="button" className="btn ghost small" onClick={() => (stop.current = true)}>
                이번 편까지만 만들고 멈추기
              </button>
            ) : (
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  setMade([])
                  setSel(new Set())
                }}
              >
                다른 아이디어도 만들기
              </button>
            )}
            <span className="hint">화면을 떠나면 멈춰요. 남은 편은 대기 목록에서 이어서 만들 수 있어요.</span>
          </div>
        </div>
      )}
    </section>
  )
}
