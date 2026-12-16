'use client'

import { useCallback, useRef, useState } from 'react'

/** 일괄 작업 한 건의 상태. done·dup 은 다시 돌리지 않는다 (실패만 재시도) */
export type BatchState = 'wait' | 'run' | 'done' | 'dup' | 'fail' | 'skip'

export interface BatchRow {
  key: string
  label: string
  state: BatchState
  /** 만든(또는 이미 있던) 편 ID */
  episodeId?: string
  note?: string
}

export type BatchOutcome = { state: 'done' | 'dup' | 'skip'; episodeId?: string; note?: string }

export const BATCH_LABEL: Record<BatchState, string> = { wait: '대기', run: '만드는 중', done: '완료', dup: '이미 있음', fail: '실패', skip: '건너뜀' }

/**
 * 순서대로 하나씩 실행 (같은 브라우저 저장소에 동시에 쓰지 않게). 취소하면 지금 건까지만 하고 멈춘다.
 * 실패한 건은 이유를 남기고, 재시도는 실패한 건만.
 */
export function useBatch() {
  const [rows, setRows] = useState<BatchRow[]>([])
  const [running, setRunning] = useState(false)
  const stop = useRef(false)

  const patch = (key: string, p: Partial<BatchRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))

  const run = useCallback(async (list: { key: string; label: string }[], one: (key: string) => Promise<BatchOutcome>, only?: Set<string>) => {
    stop.current = false
    setRunning(true)
    if (!only) setRows(list.map((x) => ({ ...x, state: 'wait' })))
    for (const x of list) {
      if (only && !only.has(x.key)) continue
      if (stop.current) break
      patch(x.key, { state: 'run', note: undefined })
      try {
        const r = await one(x.key)
        patch(x.key, { state: r.state, episodeId: r.episodeId, note: r.note })
      } catch (e) {
        patch(x.key, { state: 'fail', note: (e as Error).message })
      }
    }
    setRunning(false)
  }, [])

  const counts = rows.reduce<Record<BatchState, number>>((c, r) => ({ ...c, [r.state]: c[r.state] + 1 }), { wait: 0, run: 0, done: 0, dup: 0, fail: 0, skip: 0 })
  return { rows, running, counts, run, cancel: () => (stop.current = true), reset: () => setRows([]) }
}
