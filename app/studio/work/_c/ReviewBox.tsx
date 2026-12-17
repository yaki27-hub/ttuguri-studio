'use client'

import { useState } from 'react'
import { ORIGIN_LABEL, REVIEW_CHECKS, approvalFor, canApprove, isAnimalNews, review, withOrigin } from '@/lib/work/approval'
import { buildFinalZip, reviewInput, type ImageFormat } from '@/lib/work/finalExport'
import { downloadBlob, fmtDateTime } from '@/lib/work/format'
import type { FactStatus, MediaOrigin } from '@/lib/work/plan'
import type { Bundle } from '@/lib/work/repo'
import { saver } from '@/lib/work/saver'
import { Notice } from './ui'
import { useWS } from './Workspace'

const RIGHTS = ['확인 전', '공식 사용 허용', '재현 일러스트', '사용 불가']
const FACT: Record<FactStatus, string> = { unverified: '확인 전', partial: '일부 확인', verified: '확인 완료' }

/**
 * 검수·승인 → 게시용 최종 출력 (명세 9.2). 승인은 지금 내용 지문에 묶여 글·사진·캡션을 고치면 자동으로 풀린다.
 * 초안 확인용 게시 패키지 ZIP(아래)은 그대로 두고, 이 상자는 '승인본'만 내보낸다.
 */
export default function ReviewBox() {
  const ws = useWS()
  const { ep, b, settings } = ws
  const input = reviewInput(b as Bundle, settings)
  const r = review(input)
  const [checks, setChecks] = useState<string[]>(() => (r.approved ? ep.approval?.checks ?? [] : []))
  const [fmt, setFmt] = useState<ImageFormat>('png')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const animal = isAnimalNews(ep)
  const ready = canApprove(r, checks)

  function approve() {
    try {
      ws.editEp({ approval: approvalFor(r, checks, ep.approval) })
      setMsg('승인했어요. 이제 게시용 파일을 내보낼 수 있어요. 글·사진·캡션을 고치면 승인이 풀려요.')
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  async function exportFinal() {
    setBusy(true)
    setMsg('')
    try {
      // 아직 저장 대기 중인 수정이 있으면 먼저 저장 (내보내기는 저장된 내용으로 다시 검사한다)
      await saver.flush()
      const res = await buildFinalZip([ep.id], fmt)
      if (!res.blob) throw new Error(res.failed[0]?.reason ?? '내보내지 못했어요.')
      downloadBlob(res.blob, `${ep.title.replace(/[\\/:*?"<>|\n]/g, ' ').slice(0, 40).trim() || 'export'}_v${ep.approval?.no ?? 0}_${fmt}.zip`)
      setMsg(`승인본 v${ep.approval?.no}을(를) ${fmt.toUpperCase()}로 내보냈어요. 게시는 직접 올린 뒤 아래 ‘게시 완료’로 기록하세요 — 내보내기만으로 발행 완료로 바뀌지 않아요.`)
    } catch (e) {
      setMsg(`내보내지 못했어요: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  const toggle = (id: string, on: boolean) => setChecks((c) => (on ? [...new Set([...c, id])] : c.filter((x) => x !== id)))
  const setOrigin = (o: MediaOrigin) => ws.editEp({ media: withOrigin(ep.media, o) })

  return (
    <section className="card review-box" aria-label="검수와 승인">
      <div className="card-head">
        <h2>검수 · 승인</h2>
        <span className={`tag ${r.approved ? 'good' : r.staleApproval ? 'warn' : ''}`}>
          {r.approved ? `승인됨 v${ep.approval?.no} · ${fmtDateTime(ep.approval!.at)}` : r.staleApproval ? `v${ep.approval?.no} 승인 후 수정됨 — 다시 승인 필요` : '승인 전 (초안)'}
        </span>
      </div>

      <div className="review-props">
        <label className="small">
          이미지 출처{' '}
          <select value={r.origin} onChange={(e) => setOrigin(e.target.value as MediaOrigin)}>
            {(Object.keys(ORIGIN_LABEL) as MediaOrigin[]).map((o) => (
              <option key={o} value={o}>
                {ORIGIN_LABEL[o]}
              </option>
            ))}
          </select>
        </label>
        {(animal || ep.photoRights) && (
          <label className="small">
            사진 이용권{' '}
            <select value={ep.photoRights ?? '확인 전'} onChange={(e) => ws.editEp({ photoRights: e.target.value })}>
              {RIGHTS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        {animal && (
          <label className="small">
            사실 확인{' '}
            <select value={ep.factStatus ?? 'unverified'} onChange={(e) => ws.editEp({ factStatus: e.target.value as FactStatus })}>
              {(Object.keys(FACT) as FactStatus[]).map((x) => (
                <option key={x} value={x}>
                  {FACT[x]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {ep.inboxPageId && <p className="hint">여기서 바꾼 이용권·사실 확인은 이 편에만 저장돼요. 노션 수집함 값은 바꾸지 않으니 노션에도 같이 고쳐 주세요.</p>}

      {r.blockers.length > 0 && (
        <Notice kind="warn">
          <b>게시용 출력이 막혀 있어요</b> (초안 미리보기·텍스트 초안은 그대로 쓸 수 있어요)
          <ul className="small">
            {r.blockers.map((x, i) => (
              <li key={i}>{x.message}</li>
            ))}
          </ul>
        </Notice>
      )}

      <fieldset className="review-checks">
        <legend className="small">최종 검수 체크리스트</legend>
        {REVIEW_CHECKS.filter((c) => r.required.includes(c.id)).map((c) => (
          <label key={c.id} className="check small">
            <input type="checkbox" checked={checks.includes(c.id)} disabled={r.approved} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.label}
          </label>
        ))}
      </fieldset>

      {!r.approved && (
        <button type="button" className="btn primary" disabled={!ready} onClick={approve}>
          {r.staleApproval ? '지금 내용으로 다시 승인' : '이 내용으로 승인'}
        </button>
      )}
      {r.approved && (
        <div className="row-inline wraps">
          <label className="small">
            형식{' '}
            <select value={fmt} onChange={(e) => setFmt(e.target.value as ImageFormat)}>
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
            </select>
          </label>
          <button type="button" className="btn primary" disabled={busy || r.blockers.length > 0} onClick={exportFinal}>
            {busy ? '만드는 중…' : '게시용 최종 파일 내보내기 (.zip)'}
          </button>
        </div>
      )}
      <p className="hint">
        파일 이름: 날짜_채널_편ID_순번_v승인번호 · caption.txt · metadata.json/csv(출처·이미지 출처·AI 여부·대체텍스트·승인 번호). 권리 증빙 메모와 원문 메모는 넣지 않아요. 여러 편은 <a className="link" href="/studio/exports">내보내기</a>에서 한 번에.
      </p>
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}
