'use client'

import { useEffect, useRef, useState } from 'react'
import { CARD_FIELD_LABEL, cardName, cardRole, cardStyleOf, len, limitsOf } from '@/lib/work/cards'
import { reviseCard, type CardText } from '@/lib/work/quickMake'
import type { Bundle } from '@/lib/work/repo'
import { Field } from './ui'

/** 타자를 멈추고 이만큼 지나면 이미지를 다시 만든다 */
const WAIT_MS = 800

const keyOf = (t: CardText) => JSON.stringify([t.scene, t.narration, t.direction])

function Count({ v, max }: { v: string; max: number }) {
  const n = len(v)
  return <span className={n > max ? 'count over' : 'count'}>{n}/{max}</span>
}

/**
 * 한 번에 만들기 결과에서 한 장의 글(제목·본문·강조)을 그 자리에서 고친다.
 * 타자를 멈추면 저장하고 그 장 PNG만 다시 만든다. 장을 바꿀 때는 key 로 새로 띄운다.
 */
export default function CardQuickEdit({ b, panelId, onSaved, onClose }: { b: Bundle; panelId: string; onSaved: (b: Bundle) => void; onClose: () => void }) {
  const i = b.panels.findIndex((p) => p.id === panelId)
  const p = b.panels[i]
  const [t, setT] = useState<CardText>({ scene: p?.scene ?? '', narration: p?.narration ?? '', direction: p?.direction ?? '' })
  const [state, setState] = useState<'idle' | 'wait' | 'busy' | 'ok' | 'err'>('idle')
  const [err, setErr] = useState('')
  const [overflow, setOverflow] = useState(false)
  const saved = useRef(keyOf(t))
  const latest = useRef(t)
  const running = useRef(false)
  const id = b.episode.id

  /** 마지막으로 적은 글이 이미지에 들어갈 때까지 한 번에 하나씩 다시 만든다 */
  async function flush() {
    if (running.current) return
    running.current = true
    try {
      while (keyOf(latest.current) !== saved.current) {
        const v = latest.current
        if (!v.scene.trim()) break
        setState('busy')
        setErr('')
        const r = await reviseCard(id, panelId, v)
        saved.current = keyOf(v)
        setOverflow(r.overflow)
        onSaved(r.bundle)
      }
      setState(keyOf(latest.current) === saved.current ? 'ok' : 'idle')
    } catch (e) {
      setErr((e as Error).message)
      setState('err')
    } finally {
      running.current = false
    }
  }

  useEffect(() => {
    latest.current = t
    if (keyOf(t) === saved.current) return
    setState('wait')
    const h = setTimeout(flush, WAIT_MS)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t])

  // 기다리는 중에 다른 장으로 넘어가거나 닫아도 적은 글은 반영한다
  useEffect(
    () => () => {
      void flush()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  if (!p) return null
  const n = b.panels.length
  const role = cardRole(i, n)
  const style = cardStyleOf(b.episode)
  const L = limitsOf(style)[role]
  const F = CARD_FIELD_LABEL[role]
  const fixed = p.assetIsFinal && !!p.assetId
  const long = style === 'story' && role !== 'cover'
  const mark = t.direction.trim()

  return (
    <div className="quick-edit" aria-label={`${i + 1}장 글 고치기`}>
      <div className="card-head">
        <b>{cardName(i, n)} 글 고치기</b>
        <span className="muted small" role="status" aria-live="polite">
          {state === 'wait' && '적는 중…'}
          {state === 'busy' && '이미지 다시 만드는 중…'}
          {state === 'ok' && '이미지에 반영했어요'}
        </span>
        <span className="spacer" />
        <button type="button" className="btn ghost small" onClick={onClose}>
          닫기
        </button>
      </div>
      {fixed ? (
        <p className="hint">이 장은 피그마에서 만든 완성본이 붙어 있어 여기서는 글을 바꿀 수 없어요.</p>
      ) : (
        <>
          <Field label={F.headline} value={t.scene} rows={1} onChange={(v) => setT((c) => ({ ...c, scene: v }))} className="dialogue" hint={<>{<Count v={t.scene} max={L.headline} />} · Enter로 줄바꿈</>} />
          <Field label={long ? `${F.body} (문단은 빈 줄로)` : F.body} value={t.narration} rows={long ? 5 : 2} onChange={(v) => setT((c) => ({ ...c, narration: v }))} hint={<Count v={t.narration} max={L.body} />} />
          <Field
            label="강조할 말 (선택)"
            value={t.direction}
            rows={1}
            onChange={(v) => setT((c) => ({ ...c, direction: v }))}
            hint={
              <>
                <Count v={t.direction} max={L.highlight} />
                {mark && !t.scene.includes(mark) && ' · 제목에 없는 말이에요. 제목 안의 말을 그대로 적으면 그 부분이 칠해져요.'}
              </>
            }
          />
          {!t.scene.trim() && <p className="hint">제목을 적으면 이미지를 다시 만들어요.</p>}
          {overflow && state !== 'busy' && <p className="error">글이 길어 칸을 넘쳤어요. 조금 줄여 주세요.</p>}
          {state === 'err' && (
            <p className="error">
              이미지를 다시 만들지 못했어요: {err}{' '}
              <button type="button" className="btn small" onClick={() => void flush()}>
                다시 해 보기
              </button>
            </p>
          )}
        </>
      )}
    </div>
  )
}
