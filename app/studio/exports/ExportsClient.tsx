'use client'

import { useCallback, useEffect, useState } from 'react'
import { getBundle, getSettings, listEpisodes } from '@/lib/work/repo'
import { review, type Review } from '@/lib/work/approval'
import { buildFinalZip, reviewInput, type FinalResult, type ImageFormat } from '@/lib/work/finalExport'
import { downloadBlob, fmtDateTime } from '@/lib/work/format'
import type { Episode } from '@/lib/work/types'
import { Notice } from '../work/_c/ui'

interface Row {
  ep: Episode
  r: Review
  slides: number
}

type Filter = 'approved' | 'review' | 'all'

/**
 * 일괄 내보내기 (명세 4·9.1): 승인된 편만 골라 한 ZIP으로 (편마다 폴더 + 전체 metadata.csv).
 * 승인 전·승인 후 수정된 편은 목록에 보이지만 고를 수 없다. 한 편이 실패해도 나머지는 내보내고 실패 이유를 남긴다.
 * 이 화면은 이 브라우저에 저장된 편만 본다.
 */
export default function ExportsClient() {
  const [rows, setRows] = useState<Row[]>()
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<Filter>('approved')
  const [fmt, setFmt] = useState<ImageFormat>('png')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<FinalResult>()

  const load = useCallback(async () => {
    const [eps, settings] = await Promise.all([listEpisodes(), getSettings()])
    const out: Row[] = []
    for (const ep of eps) {
      if (ep.status === 'on_hold') continue
      const b = await getBundle(ep.id)
      if (!b) continue
      out.push({ ep, r: review(reviewInput(b, settings)), slides: b.slides.length })
    }
    out.sort((a, b) => (b.ep.approval?.at ?? b.ep.updatedAt).localeCompare(a.ep.approval?.at ?? a.ep.updatedAt))
    setRows(out)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const ok = (x: Row) => x.r.approved && !x.r.blockers.length
  const shown = (rows ?? []).filter((x) => (filter === 'approved' ? ok(x) : filter === 'review' ? !ok(x) && x.slides > 0 : true))
  const counts = { approved: (rows ?? []).filter(ok).length, stale: (rows ?? []).filter((x) => x.r.staleApproval).length }

  async function run(ids: string[]) {
    setBusy(true)
    setRes(undefined)
    try {
      const r = await buildFinalZip(ids, fmt)
      setRes(r)
      if (r.blob) {
        const d = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/-/g, '')
        downloadBlob(r.blob, `${d}_ttuguri_export_${r.done.length}편_${fmt}.zip`)
      }
    } catch (e) {
      setRes({ done: [], failed: [{ id: '', title: '전체', reason: (e as Error).message }] })
    }
    setBusy(false)
  }

  return (
    <>
      <header className="sub-top">
        <h1>내보내기</h1>
        <button type="button" className="btn small" onClick={load}>
          새로고침
        </button>
      </header>
      <p className="muted small">
        승인된 편만 게시용 파일로 내보내요. 승인 {counts.approved}편{counts.stale ? ` · 승인 후 수정돼 다시 승인이 필요한 편 ${counts.stale}편` : ''}. 내보내도 ‘게시 완료’로 바뀌지 않아요 — 직접 올린 뒤 편에서 기록하세요.
      </p>
      <div className="filters">
        <select aria-label="보기" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          <option value="approved">승인됨 (내보낼 수 있음)</option>
          <option value="review">검수 필요</option>
          <option value="all">전체</option>
        </select>
        <select aria-label="이미지 형식" value={fmt} onChange={(e) => setFmt(e.target.value as ImageFormat)}>
          <option value="png">PNG</option>
          <option value="jpg">JPG</option>
        </select>
        <button type="button" className="btn primary small" disabled={busy || !pick.size} onClick={() => run([...pick])}>
          {busy ? '만드는 중…' : `선택한 ${pick.size}편 내보내기 (.zip)`}
        </button>
      </div>
      {!rows && <p className="muted small">불러오는 중…</p>}
      {rows && !shown.length && <p className="muted small">{filter === 'approved' ? '아직 승인된 편이 없어요. 편의 게시 단계에서 검수·승인하세요.' : '해당하는 편이 없어요.'}</p>}
      <ol className="export-rows">
        {shown.map((x) => (
          <li key={x.ep.id} className="card">
            <label className="check">
              <input
                type="checkbox"
                disabled={!ok(x)}
                checked={pick.has(x.ep.id)}
                onChange={(e) => setPick((s) => (e.target.checked ? new Set(s).add(x.ep.id) : new Set([...s].filter((i) => i !== x.ep.id))))}
              />
              <b>{x.ep.title}</b>
            </label>
            <span className="muted small">
              {' '}
              · {x.ep.contentType === 'cardnews' ? '카드뉴스' : '인스타툰'} · 슬라이드 {x.slides}장 ·{' '}
              {x.r.approved ? `승인 v${x.ep.approval?.no} (${fmtDateTime(x.ep.approval!.at)})` : x.r.staleApproval ? `v${x.ep.approval?.no} 승인 후 수정됨` : '승인 전'}
            </span>{' '}
            <a className="link small" href={`/studio/work/${x.ep.id}?stage=publish`}>
              편 열기
            </a>
            {x.r.blockers.length > 0 && <p className="small warn-text">{x.r.blockers[0].message}{x.r.blockers.length > 1 ? ` 외 ${x.r.blockers.length - 1}건` : ''}</p>}
          </li>
        ))}
      </ol>
      {res && (
        <>
          {res.done.length > 0 && <Notice kind="ok">{res.done.length}편을 내보냈어요.</Notice>}
          {res.failed.length > 0 && (
            <Notice kind="warn">
              내보내지 못한 편 {res.failed.length}개 (성공한 편은 ZIP에 들어 있어요):
              <ul className="small">
                {res.failed.map((f) => (
                  <li key={f.id}>
                    {f.title}: {f.reason}
                  </li>
                ))}
              </ul>
              <button type="button" className="btn small" disabled={busy} onClick={() => run(res.failed.map((f) => f.id).filter(Boolean))}>
                실패한 편만 다시
              </button>
            </Notice>
          )}
        </>
      )}
    </>
  )
}
