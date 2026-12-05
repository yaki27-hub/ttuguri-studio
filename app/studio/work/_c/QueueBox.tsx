'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { listEpisodes, patchEpisode } from '@/lib/work/repo'
import { categoryMix, categoryOf, mixText, WEEKDAY_FOCUS, WEEKDAY_LABEL, weekdayKST } from '@/lib/work/cardCategory'
import { DAILY_COUNTS, DEFAULT_DAILY, addDailyTopics, dailyDue, readDailyConfig, readDailyLog, saveDailyConfig, todayKST, type DailyAutoConfig, type DailyAutoLog } from '@/lib/work/dailyAuto'
import { DEFAULT_QUEUE_OPTIONS, QUEUE_LABEL, draftQueued, enqueue, parseQueueLines, type QueueOptions } from '@/lib/work/queue'
import { fmtDateTime } from '@/lib/work/format'
import type { Episode, QueueState } from '@/lib/work/types'

const AUTO_KEY = 'card-queue-autorun'
const readAuto = () => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1'
  } catch {
    return false
  }
}
const OPT_KEY = 'card-queue-options'
export const readOpts = (): QueueOptions => {
  try {
    return { ...DEFAULT_QUEUE_OPTIONS, ...JSON.parse(localStorage.getItem(OPT_KEY) || '{}') }
  } catch {
    return DEFAULT_QUEUE_OPTIONS
  }
}
const ORDER: Record<QueueState, number> = { running: 0, check: 1, waiting: 2, done: 3 }

/**
 * 카드뉴스 대기 목록. 주제·링크를 한 줄씩 적어 두면
 * '초안 만들기' 한 번에 기사 읽기 → 사실 정리 → 장 구성까지 차례로 만든다.
 */
export default function QueueBox({ eps, aiReady, onChange }: { eps: Episode[] | null; aiReady: boolean; onChange: () => void }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [run, setRun] = useState<{ id: string; step: string; n: number; total: number } | null>(null)
  const [auto, setAuto] = useState(false)
  const [opts, setOpts] = useState<QueueOptions>(DEFAULT_QUEUE_OPTIONS)
  const setOpt = (k: keyof QueueOptions, v: boolean) => {
    const next = { ...opts, [k]: v }
    setOpts(next)
    try {
      localStorage.setItem(OPT_KEY, JSON.stringify(next))
    } catch {
      /* 저장 못 해도 이번 화면에서는 동작 */
    }
  }
  const stop = useRef(false)
  const optsRef = useRef(opts)
  optsRef.current = opts
  const autoDone = useRef(false)
  const [daily, setDaily] = useState<DailyAutoConfig>(DEFAULT_DAILY)
  const [dailyLog, setDailyLog] = useState<DailyAutoLog | null>(null)
  const busy = useRef(false)
  const setDailyCfg = (patch: Partial<DailyAutoConfig>) => {
    const next = { ...daily, ...patch }
    setDaily(next)
    saveDailyConfig(next)
  }

  const items = (eps ?? []).filter((e) => e.queue).sort((a, b) => ORDER[a.queue!] - ORDER[b.queue!] || (a.queuedAt ?? '').localeCompare(b.queuedAt ?? ''))
  // 만드는 중인데 지금 돌고 있지 않으면 (화면을 떠나 멈춘 것) 다시 할 수 있게 대기로 본다
  const stateOf = (e: Episode): QueueState => (e.queue === 'running' && run?.id !== e.id ? 'waiting' : e.queue!)
  const waiting = items.filter((e) => stateOf(e) === 'waiting')
  const lines = parseQueueLines(text)

  async function add() {
    if (!lines.length) return
    setErr('')
    try {
      for (const l of lines) await enqueue(l.line, l.urls)
      setText('')
      onChange()
    } catch (e) {
      setErr(`넣지 못했어요: ${(e as Error).message}`)
    }
  }

  async function runAll(list = waiting) {
    if (busy.current || !list.length) return
    busy.current = true
    stop.current = false
    for (let i = 0; i < list.length; i++) {
      if (stop.current) break
      const ep = list[i]
      setRun({ id: ep.id, step: '시작하는 중', n: i + 1, total: list.length })
      await draftQueued(ep.id, (step) => setRun({ id: ep.id, step, n: i + 1, total: list.length }), optsRef.current)
      onChange()
    }
    busy.current = false
    setRun(null)
    onChange()
  }

  /** 오늘 소재 N개를 골라 대기에 넣고, 대기 중인 것을 전부 초안까지 만든다 */
  async function runDaily(count = daily.count, focus = daily.focus) {
    if (busy.current) return
    busy.current = true
    setErr('')
    setRun({ id: '', step: `오늘 해외 소식에서 소재 ${count}개 고르는 중`, n: 0, total: count })
    try {
      await addDailyTopics(count, focus)
    } catch (e) {
      setErr(`오늘 소재를 못 골랐어요: ${(e as Error).message}`)
    }
    setDailyLog(readDailyLog())
    onChange()
    busy.current = false
    setRun(null)
    const fresh = (await listEpisodes()).filter((e) => e.queue === 'waiting' || e.queue === 'running').sort((a, b) => (a.queuedAt ?? '').localeCompare(b.queuedAt ?? ''))
    await runAll(fresh)
  }

  async function set(ep: Episode, patch: Partial<Episode>) {
    await patchEpisode(ep.id, patch)
    onChange()
  }

  // 설정해 두면 이 화면을 열 때 대기 중인 것을 바로 만든다 (아침에 열기만 하면 되게)
  useEffect(() => {
    setDaily(readDailyConfig())
    setDailyLog(readDailyLog())
    setAuto(readAuto())
    const o = readOpts()
    setOpts(o)
    optsRef.current = o
  }, [])
  useEffect(() => {
    if (!auto || autoDone.current || !aiReady || !eps) return
    autoDone.current = true
    // 오늘 자동 소재를 넣을 차례면 그쪽이 대기 것까지 같이 만든다
    if (dailyDue(readDailyConfig(), readDailyLog())) return
    if (waiting.length) runAll(waiting)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, aiReady, eps])

  // 매일 자동: 화면이 열려 있는 동안 1분마다 확인 (정한 시각이 지나면 하루 한 번)
  const dailyRef = useRef(runDaily)
  dailyRef.current = runDaily
  useEffect(() => {
    if (!daily.on || !aiReady) return
    const tick = () => {
      const c = readDailyConfig()
      if (!busy.current && dailyDue(c, readDailyLog())) dailyRef.current(c.count, c.focus)
    }
    tick()
    const t = setInterval(tick, 60_000)
    return () => clearInterval(t)
  }, [daily.on, daily.hour, aiReady])

  const today = todayKST()
  const doneToday = dailyLog?.date === today && dailyLog.added != null
  const wd = weekdayKST()
  const focusToday = daily.focus ? WEEKDAY_FOCUS[wd] : undefined

  return (
    <section className="card queue-box" aria-labelledby="queue-title">
      <div className="card-head">
        <h2 id="queue-title">대기 목록</h2>
        <span className="muted small">
          대기 {waiting.length} · 전체 {items.length}
        </span>
      </div>
      <p className="muted small">
        만들 주제나 기사 링크를 한 줄에 하나씩 적어 두세요. ‘초안 만들기’를 누르면 기사 읽기 → 사실 정리 → 장 구성 → 장 이미지 → 캡션까지 차례로 만들어 둬요.
      </p>

      <label className="sr-only" htmlFor="queue-input">
        대기 목록에 넣을 주제
      </label>
      <textarea
        id="queue-input"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'예)\nhttps://www.theverge.com/… (기사 링크만 넣어도 돼요)\n클로드 새 기능 정리 https://www.anthropic.com/news/…'}
      />
      <div className="row-inline wraps">
        <button type="button" className="btn" disabled={!lines.length} onClick={add}>
          {lines.length > 1 ? `${lines.length}개 대기에 넣기` : '대기에 넣기'}
        </button>
        <button type="button" className="btn primary" disabled={!aiReady || !!run || !waiting.length} onClick={() => runAll()}>
          {run ? (run.id ? `만드는 중 ${run.n}/${run.total}…` : `${run.step}…`) : `대기 ${waiting.length}개 초안 만들기`}
        </button>
        {run && (
          <button type="button" className="btn ghost small" onClick={() => (stop.current = true)}>
            이번 것까지만
          </button>
        )}
      </div>
      <div className="q-opts">
        <span className="muted small">어디까지:</span>
        <span className="small q-fixed">장 구성</span>
        <label className="check small">
          <input type="checkbox" checked={opts.images} disabled={!!run} onChange={(e) => setOpt('images', e.target.checked)} /> 장 이미지 (한 편에 1~3분)
        </label>
        <label className="check small">
          <input type="checkbox" checked={opts.caption} disabled={!!run} onChange={(e) => setOpt('caption', e.target.checked)} /> 캡션·해시태그
        </label>
      </div>
      <label className="check small">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked)
            try {
              localStorage.setItem(AUTO_KEY, e.target.checked ? '1' : '0')
            } catch {
              /* 저장 못 해도 이번 화면에서는 동작 */
            }
          }}
        />{' '}
        이 화면을 열면 대기 중인 것 바로 만들기 (이 브라우저에서만)
      </label>
      <div className="q-daily">
        <label className="check small">
          <input type="checkbox" checked={daily.on} onChange={(e) => setDailyCfg({ on: e.target.checked })} /> <b>매일 자동 카드뉴스</b>
        </label>
        <label className="small">
          하루{' '}
          <select value={daily.count} onChange={(e) => setDailyCfg({ count: Number(e.target.value) })} aria-label="하루에 만들 편 수">
            {DAILY_COUNTS.map((n) => (
              <option key={n} value={n}>
                {n}개
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          한국 시간{' '}
          <select value={daily.hour} onChange={(e) => setDailyCfg({ hour: Number(e.target.value) })} aria-label="자동으로 시작할 시각">
            {Array.from({ length: 18 }, (_, i) => i + 5).map((h) => (
              <option key={h} value={h}>
                {h}시
              </option>
            ))}
          </select>{' '}
          이후
        </label>
        <label className="check small" title="월 AI·기술 / 수 동물·과학 / 금 세상발견 비중을 키워요">
          <input type="checkbox" checked={daily.focus} onChange={(e) => setDailyCfg({ focus: e.target.checked })} /> 요일 집중
        </label>
        <button type="button" className="btn small" disabled={!aiReady || !!run} onClick={() => runDaily()}>
          지금 소재 {daily.count}개 뽑아 만들기
        </button>
        <p className="hint">
          오늘({WEEKDAY_LABEL[wd]}){focusToday ? ` ${focusToday.map((c) => categoryOf(c)!.label).join('·')} 집중` : ''}: {mixText(categoryMix(daily.count, wd, daily.focus))}
          <br />
          켜 두면 하루 한 번, 정한 시각이 지나 이 화면이 열려 있을 때 오늘 해외 소식에서 소재 {daily.count}개를 카테고리별로 골라 대기에 넣고 바로 초안까지 만들어요. 작업물이 이 브라우저에
          저장되므로 이 탭을 열어 두거나 아침에 한 번 열어 주세요.{' '}
          {doneToday ? `오늘 ${dailyLog!.added}개 넣음 (${fmtDateTime(dailyLog!.at)}).` : dailyLog?.date === today && dailyLog.error ? `오늘 실패: ${dailyLog.error} (30분 뒤 다시 시도)` : ''}
        </p>
      </div>
      {!aiReady && <p className="hint">AI 키가 없어 초안을 만들 수 없어요. 설정에서 Gemini 키를 확인해 주세요.</p>}
      {err && <p className="flash bad">{err}</p>}

      {items.length > 0 && (
        <ul className="queue-list">
          {items.map((e) => {
            const s = stateOf(e)
            const active = run?.id === e.id
            return (
              <li key={e.id} className={`q-${s}`}>
                <span className={`q-tag q-${s}`}>{active ? run!.step : QUEUE_LABEL[s]}</span>
                <div className="q-body">
                  {categoryOf(e.cardCategory) && (
                    <span className="cat-chip" style={{ background: categoryOf(e.cardCategory)!.color }}>
                      {categoryOf(e.cardCategory)!.label}
                    </span>
                  )}
                  <Link className="clamp" href={`/studio/work/${e.id}`}>
                    {e.title}
                  </Link>
                  {e.queueNote && <p className={`small ${s === 'check' ? 'warn-text' : 'muted'}`}>{e.queueNote}</p>}
                  {s === 'done' && <p className="hint">{fmtDateTime(e.updatedAt)} 완료 · 열어서 사실·이미지를 확인한 뒤 피그마로 보내세요</p>}
                </div>
                <div className="q-actions">
                  {s === 'check' && (
                    <button type="button" className="btn small" disabled={!!run} onClick={() => set(e, { queue: 'waiting', queueNote: '' })}>
                      다시 대기
                    </button>
                  )}
                  {!active && (
                    <button type="button" className="btn ghost small" onClick={() => set(e, { queue: undefined, queueNote: undefined })} title="목록에서만 빼요. 작업은 소재 목록에 남아요.">
                      {s === 'done' ? '확인함' : '빼기'}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
