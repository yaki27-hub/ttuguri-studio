'use client'

import { BATCH_LABEL, type BatchRow, type BatchState } from './useBatch'

/** 일괄 작업 진행률 · 결과 목록 */
export function BatchRows({ rows, running, counts, onRetry, onCancel }: { rows: BatchRow[]; running: boolean; counts: Record<BatchState, number>; onRetry: () => void; onCancel: () => void }) {
  if (!rows.length) return null
  const total = rows.length
  const finished = total - counts.wait - counts.run
  return (
    <div className="batch" aria-live="polite">
      <div className="row-inline wraps small">
        <progress max={total} value={finished} aria-label="진행률" />
        <span>
          {finished}/{total} · 완료 {counts.done} · 이미 있음 {counts.dup} · 실패 {counts.fail}
          {counts.skip ? ` · 건너뜀 ${counts.skip}` : ''}
        </span>
        {running ? (
          <button type="button" className="btn small" onClick={onCancel}>
            멈추기 (지금 건까지)
          </button>
        ) : (
          counts.fail > 0 && (
            <button type="button" className="btn small" onClick={onRetry}>
              실패한 {counts.fail}개만 다시
            </button>
          )
        )}
      </div>
      <ol className="batch-rows small">
        {rows.map((r) => (
          <li key={r.key} className={`b-${r.state}`}>
            <span className="b-state">{BATCH_LABEL[r.state]}</span> <span className="b-label">{r.label}</span>
            {r.episodeId && (
              <>
                {' '}
                <a className="link" href={`/studio/work/${r.episodeId}`} target="_blank" rel="noreferrer">
                  편 열기
                </a>
              </>
            )}
            {r.note && <div className="muted">{r.note}</div>}
          </li>
        ))}
      </ol>
    </div>
  )
}
