'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { IDEA_LENGTHS } from '@/lib/work/carouselIdeas'
import { enqueue, missingArt, parseQueueLines } from '@/lib/work/queue'
import { QUICK_STEPS, TOON_STEPS, hasCheckNote, quickMake, quickToon } from '@/lib/work/quickMake'
import { createEpisode, getBundle, type Bundle } from '@/lib/work/repo'
import { finalCaption } from '@/lib/work/zip'
import CaptionQuickEdit from './CaptionQuickEdit'
import CardQuickEdit from './CardQuickEdit'
import CardResult from './CardResult'
import { Notice } from './ui'

const LEN_KEY = 'quick-make-len'
/** 마지막으로 끝까지 만든 편 (화면을 떠났다 와도 결과를 다시 열 수 있게) */
const lastKey = (toon: boolean) => `quick-make-last-${toon ? 'toon' : 'card'}`

interface Done {
  id: string
  b: Bundle | null
  problem?: string
  note?: string
  overflow: number
  /** 그림이 빠진 장 수 (카드뉴스) */
  missing: number
}

const TOON_SAMPLE = '새 프로젝트에 들어갔는데 앞자리, 뒷자리, 옆자리 사람이 다 나가고 나 혼자 남았다.'

/**
 * 한 번에 만들기: 주제나 기사 링크(카드뉴스) · 있었던 일(인스타툰) 한 줄 → 완성 이미지와 캡션까지.
 * 버튼은 하나. 고치고 싶을 때만 작업 화면으로 들어간다.
 */
export default function QuickMake({ kind = 'card', aiReady, imageReady, onChange }: { kind?: 'card' | 'toon'; aiReady: boolean; imageReady: boolean; onChange: () => void }) {
  const toon = kind === 'toon'
  const what = toon ? '인스타툰' : '카드뉴스'
  const steps = toon ? TOON_STEPS : QUICK_STEPS
  const [text, setText] = useState('')
  const [len, setLen] = useState(5)
  const [run, setRun] = useState<{ id: string; step: number; detail: string } | null>(null)
  const [done, setDone] = useState<Done>()
  const [err, setErr] = useState('')
  /** 결과 화면에서 지금 글을 고치는 장 */
  const [editId, setEditId] = useState<string>()
  /** 결과 화면에서 캡션을 고치는 중인지 */
  const [capEdit, setCapEdit] = useState(false)
  const [last, setLast] = useState<{ id: string; title: string }>()
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    const n = Number(localStorage.getItem(LEN_KEY))
    if (IDEA_LENGTHS.includes(n)) setLen(n)
    try {
      const v = JSON.parse(localStorage.getItem(lastKey(toon)) ?? 'null')
      if (v?.id) setLast({ id: String(v.id), title: String(v.title ?? '') })
    } catch {
      /* 못 읽으면 다시 보기 버튼만 없다 */
    }
    return () => {
      alive.current = false
    }
  }, [])

  // 만드는 중에 창을 닫으려 하면 한 번 물어본다 (화면을 떠나면 멈춘다)
  useEffect(() => {
    if (!run) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [run])

  async function go(id: string) {
    setErr('')
    setDone(undefined)
    setEditId(undefined)
    setCapEdit(false)
    setRun({ id, step: 0, detail: '시작하는 중' })
    try {
      const onStep = (step: number, detail: string) => alive.current && setRun({ id, step, detail })
      const r = toon ? await quickToon(id, onStep, { images: imageReady }) : await quickMake(id, onStep, { images: imageReady, caption: true })
      const b = await getBundle(id)
      if (!alive.current) return
      setDone({ id, b, problem: r.problem, note: r.note, overflow: r.finish?.overflow ?? 0, missing: toon ? 0 : await missingArt(id) })
      if (b?.slides.some((s) => s.assetId)) {
        const v = { id, title: b.episode.title }
        setLast(v)
        try {
          localStorage.setItem(lastKey(toon), JSON.stringify(v))
        } catch {
          /* 저장 못 해도 이번 결과는 보인다 */
        }
      }
    } catch (e) {
      if (alive.current) setErr(`만들지 못했어요: ${(e as Error).message}`)
    } finally {
      if (alive.current) setRun(null)
      onChange()
    }
  }

  /** 마지막으로 만든 편의 결과 화면을 다시 연다 (다시 만들지 않는다) */
  async function reopen() {
    if (!last) return
    setErr('')
    const b = await getBundle(last.id)
    if (!b?.slides.some((s) => s.assetId)) {
      setLast(undefined)
      try {
        localStorage.removeItem(lastKey(toon))
      } catch {
        /* 그대로 둬도 다음에 다시 확인한다 */
      }
      setErr('그 편을 찾을 수 없어요. 지웠거나 완성 이미지가 없어요.')
      return
    }
    setDone({ id: last.id, b, overflow: 0, missing: toon ? 0 : await missingArt(last.id) })
  }

  async function start() {
    const line = text.trim().replace(/\s*\n\s*/g, ' ')
    if (!text.trim()) return
    try {
      const [first] = parseQueueLines(line)
      const ep = toon ? await createEpisode(text.trim(), { contentType: 'instatoon' }) : await enqueue(first.line, first.urls, { cardCount: len })
      setText('')
      onChange()
      await go(ep.id)
    } catch (e) {
      setErr(`시작하지 못했어요: ${(e as Error).message}`)
    }
  }

  const slides = done?.b?.slides ?? []
  const made = slides.some((s) => s.assetId)
  // 글만 고쳐 다시 그릴 수 있는 것은 카드뉴스뿐 (인스타툰 대사는 작업 화면에서)
  const canEdit = !toon && made
  // 캡션은 카드뉴스·인스타툰 모두 결과 화면에서 고친다
  const pub = made ? done?.b?.publication : undefined
  const checks = (done?.b?.panels ?? []).filter((p) => hasCheckNote(p.adaptationNotes)).length

  return (
    <section className="card quick" aria-labelledby="quick-title">
      <h2 id="quick-title">{toon ? '어떤 일을 인스타툰으로 만들까요?' : '무엇에 대한 카드뉴스를 만들까요?'}</h2>
      {!run && !done && (
        <>
          <p className="muted small">{toon ? '있었던 일을 한두 문장으로 적어 주세요. 콘티·그림·대사·캡션까지 한 번에 만들어 드려요.' : '주제를 한 줄로 적거나 기사 링크를 붙여넣으세요. 글·그림·캡션까지 한 번에 만들어 드려요.'}</p>
          <form
            className="memo-form"
            onSubmit={(e) => {
              e.preventDefault()
              start()
            }}
          >
            <label className="sr-only" htmlFor="quick-topic">
              {toon ? '있었던 일' : '주제 또는 기사 링크'}
            </label>
            <textarea id="quick-topic" rows={toon ? 3 : 2} value={text} onChange={(e) => setText(e.target.value)} placeholder={toon ? `예) ${TOON_SAMPLE}` : '예) 문어는 심장이 3개다  ·  또는 https:// 기사 링크'} />
            {!toon && <div className="quick-row">
              <span className="muted small">장 수</span>
              <div className="seg mini" role="group" aria-label="장 수">
                {IDEA_LENGTHS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={len === n ? 'on' : ''}
                    aria-pressed={len === n}
                    onClick={() => {
                      setLen(n)
                      try {
                        localStorage.setItem(LEN_KEY, String(n))
                      } catch {
                        /* 저장 못 해도 이번에는 동작 */
                      }
                    }}
                  >
                    {n}장
                  </button>
                ))}
              </div>
            </div>}
            <button type="submit" className="btn primary block" disabled={!aiReady || !text.trim()}>
              {what} 만들기
            </button>
          </form>
          {aiReady ? (
            <p className="hint">
              {toon ? '2~4분쯤 걸려요. 한컷·4컷 같은 형식은 이야기에 맞게 AI가 골라요.' : '2~4분쯤 걸려요. 링크를 넣으면 기사 본문을 읽고 그 내용으로만 써요.'}
              {!imageReady && (toon ? ' 지금은 그림을 만들 수 없어 콘티와 캡션까지만 만들어져요.' : ' 지금은 그림 없이 글만 들어간 카드로 만들어져요.')}
            </p>
          ) : (
            <p className="hint">AI가 아직 연결되지 않아 만들 수 없어요. 설정의 ‘연결 상태’를 확인해 주세요.</p>
          )}
          {last && (
            <button type="button" className="btn block" onClick={reopen}>
              방금 만든 ‘{last.title || what}’ 결과 다시 보기 · 글 고치기
            </button>
          )}
        </>
      )}

      {run && (
        <div className="quick-run" role="status" aria-live="polite">
          <ol className="quick-steps">
            {steps.map((s, i) => (
              <li key={s} className={i < run.step ? 'done' : i === run.step ? 'on' : ''}>
                <span className="quick-dot" aria-hidden>
                  {i < run.step ? '✓' : i + 1}
                </span>
                {s}
                {i === run.step && <span className="muted small"> · {run.detail}…</span>}
              </li>
            ))}
          </ol>
          <p className="hint">만드는 동안 이 화면을 열어 두세요. 닫거나 다른 메뉴로 가면 멈춰요 (다시 누르면 이어서 만들어요).</p>
        </div>
      )}

      {err && <Notice kind="error">{err}</Notice>}

      {done && (
        <div className="quick-done">
          {made ? <p className="quick-ok">다 만들었어요. 아래 이미지를 받아서 인스타에 올리면 돼요.</p> : <Notice kind="error">끝까지 만들지 못했어요. {done.problem}</Notice>}
          {made && done.problem && <Notice kind="warn">일부는 빠졌어요: {done.problem}</Notice>}
          {made && done.note && <Notice kind="warn">{done.note}</Notice>}
          {made && done.overflow > 0 && <Notice kind="warn">{toon ? `대사가 길어 그림을 많이 가린 컷이 ${done.overflow}개 있어요. ‘글·그림 고치기’에서 줄여 주세요.` : `만들 때 글이 길어 칸을 넘친 장이 ${done.overflow}개 있었어요. 그림 아래 ‘글 고치기’로 줄여 주세요.`}</Notice>}
          {made && !toon && checks > 0 && <Notice kind="warn">숫자·사실을 확인해야 하는 장이 {checks}개 있어요. 올리기 전에 한 번 확인해 주세요.</Notice>}
          <CardResult
            title={done.b?.episode.title ?? 'card'}
            slides={slides}
            caption={done.b?.publication ? finalCaption(done.b.publication, { ep: done.b.episode, panels: done.b.panels }) : ''}
            onEdit={canEdit ? (s) => setEditId((cur) => (cur === s.panelIds[0] ? undefined : s.panelIds[0])) : undefined}
            editing={editId ? slides.find((s) => s.panelIds[0] === editId)?.id : undefined}
            captionTools={
              pub ? (
                <button type="button" className="btn small" aria-pressed={capEdit} onClick={() => setCapEdit((v) => !v)}>
                  {capEdit ? '고치기 닫기' : '글 고치기'}
                </button>
              ) : undefined
            }
            captionEditor={pub && capEdit ? <CaptionQuickEdit pub={pub} onChange={(p) => setDone((d) => (d?.b ? { ...d, b: { ...d.b, publication: p } } : d))} /> : undefined}
            editor={
              canEdit && editId && done.b ? (
                <CardQuickEdit key={editId} b={done.b} panelId={editId} onSaved={(b) => setDone((d) => (d ? { ...d, b: { ...b, publication: d.b?.publication ?? b.publication } } : d))} onClose={() => setEditId(undefined)} />
              ) : canEdit ? (
                <p className="hint">글을 바꾸고 싶으면 그림 아래 ‘글 고치기’를 누르세요. 고치면 그 장 이미지가 바로 다시 만들어져요.</p>
              ) : undefined
            }
          >
            <div className="row-inline wraps">
              {!made && (
                <button type="button" className="btn primary" onClick={() => go(done.id)}>
                  이어서 다시 만들기
                </button>
              )}
              {made && done.missing > 0 && imageReady && (
                <button type="button" className="btn primary" onClick={() => go(done.id)}>
                  빠진 그림 {done.missing}장만 다시 그리기
                </button>
              )}
              <Link className="btn" href={`/studio/work/${done.id}?stage=panels`}>
                글·그림 고치기
              </Link>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEditId(undefined)
                  setCapEdit(false)
                  setDone(undefined)
                }}
              >
                새로 하나 더 만들기
              </button>
            </div>
          </CardResult>
        </div>
      )}
    </section>
  )
}
