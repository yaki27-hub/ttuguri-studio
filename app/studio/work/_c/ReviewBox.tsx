'use client'

import { useState, type ReactNode } from 'react'
import { ORIGIN_LABEL, REVIEW_CHECKS, approvalFor, canApprove, hasAiMix, isAnimalNews, review, withAiMix, withOrigin } from '@/lib/work/approval'
import { buildFinalZip, reviewInput, type ImageFormat } from '@/lib/work/finalExport'
import { downloadBlob, fmtDateTime } from '@/lib/work/format'
import type { FactStatus, MediaOrigin } from '@/lib/work/plan'
import type { Bundle } from '@/lib/work/repo'
import { saver } from '@/lib/work/saver'
import { shareSlides, useCanShare } from './CardResult'
import { Notice } from './ui'
import { useWS } from './Workspace'

const RIGHTS = ['확인 전', '공식 사용 허용', '재현 일러스트', '사용 불가']
const FACT: Record<FactStatus, string> = { unverified: '확인 전', partial: '일부 확인', verified: '확인 완료' }

/**
 * 검수·승인 → 게시용 최종 출력 (명세 9.2). 승인은 지금 내용 지문에 묶여 글·사진·캡션을 고치면 자동으로 풀린다.
 * 초안 확인용 게시 패키지 ZIP(아래)은 그대로 두고, 이 상자는 '승인본'만 내보낸다.
 */
export interface ExtraCheck {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
}

/**
 * extraChecks: 이 편 종류에만 있는 직접 확인 항목 (인스타툰의 잘린 대사·실명 노출). 승인 전에 같이 체크해야 한다.
 * onApproved: 승인할 때 같이 할 일 (이미지 순서 확인 표시). children: 체크리스트 아래에 놓을 것 (인스타툰 그림 검수).
 */
export default function ReviewBox({ extraChecks = [], onApproved, children }: { extraChecks?: ExtraCheck[]; onApproved?: () => void; children?: ReactNode }) {
  const ws = useWS()
  const { ep, b, settings } = ws
  const input = reviewInput(b as Bundle, settings)
  const r = review(input)
  const [checks, setChecks] = useState<string[]>(() => (r.approved ? ep.approval?.checks ?? [] : []))
  const [fmt, setFmt] = useState<ImageFormat>('png')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const animal = isAnimalNews(ep)
  const ready = canApprove(r, checks) && extraChecks.every((c) => c.checked)
  const canShare = useCanShare()
  const fileName = ep.title.replace(/[\\/:*?"<>|\n]/g, ' ').slice(0, 40).trim() || 'export'

  function approve() {
    try {
      ws.editEp({ approval: approvalFor(r, checks, ep.approval) })
      onApproved?.()
      setMsg('확인을 마쳤어요. 이제 게시용 파일을 받을 수 있어요. 글·사진·캡션을 고치면 다시 확인해야 해요.')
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
      downloadBlob(res.blob, `${fileName}_v${ep.approval?.no ?? 0}_${fmt}.zip`)
      setMsg(`승인본 v${ep.approval?.no}을(를) ${fmt.toUpperCase()}로 내보냈어요. 게시는 직접 올린 뒤 아래 ‘게시 완료’로 기록하세요 — 내보내기만으로 발행 완료로 바뀌지 않아요.`)
    } catch (e) {
      setMsg(`내보내지 못했어요: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  /** 휴대폰: 승인된 지금 이미지를 사진 앱·인스타로 바로 보낸다 */
  async function sharePhone() {
    setBusy(true)
    setMsg('')
    try {
      await saver.flush()
      await shareSlides(input.slides, fileName)
    } catch (e) {
      setMsg(`보내지 못했어요: ${(e as Error).message} ‘게시용 파일 받기’를 써 주세요.`)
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
        {r.origin === 'external' && (
          <label className="check small">
            <input type="checkbox" checked={hasAiMix(ep)} onChange={(e) => ws.editEp({ media: withAiMix(ep.media, e.target.checked) })} /> AI로 만든 그림도 섞어 썼어요
          </label>
        )}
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
      {r.hasImages && (r.origin === 'ai' || r.origin === 'illustration' || hasAiMix(ep)) && <p className="hint">캡션 맨 끝에 AI 생성·재현 이미지 문구가 자동으로 붙어요. 가져온 사진은 출처에 적은 계정이 “사진 @계정”으로 붙어요.</p>}
      {ep.inboxPageId && <p className="hint">여기서 바꾼 이용권·사실 확인은 이 편에만 저장돼요. 노션 수집함 값은 바꾸지 않으니 노션에도 같이 고쳐 주세요.</p>}

      {r.blockers.length > 0 && (
        <Notice kind="warn">
          <b>아직 게시용 파일을 받을 수 없어요</b> (아래를 먼저 고쳐 주세요)
          <ul className="small">
            {r.blockers.map((x, i) => (
              <li key={i}>{x.message}</li>
            ))}
          </ul>
        </Notice>
      )}

      <fieldset className="review-checks">
        <legend className="small">올리기 전 확인 (여기 한 곳만 체크하면 돼요)</legend>
        {REVIEW_CHECKS.filter((c) => r.required.includes(c.id)).map((c) => (
          <label key={c.id} className="check small">
            <input type="checkbox" checked={checks.includes(c.id)} disabled={r.approved} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.label}
          </label>
        ))}
        {extraChecks.map((c) => (
          <label key={c.label} className="check small">
            <input type="checkbox" checked={c.checked} disabled={r.approved} onChange={(e) => c.onChange(e.target.checked)} /> {c.label}
          </label>
        ))}
      </fieldset>
      {children}

      {!r.approved && (
        <button type="button" className="btn primary" disabled={!ready} onClick={approve}>
          {r.staleApproval ? '지금 내용으로 다시 확인 완료' : '확인 완료 · 게시용 파일 받기 열기'}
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
            {busy ? '만드는 중…' : '게시용 파일 받기 (.zip)'}
          </button>
          {canShare && (
            <button type="button" className="btn" disabled={busy || r.blockers.length > 0} onClick={sharePhone}>
              휴대폰에 저장 · 공유
            </button>
          )}
        </div>
      )}
      <p className="hint">
        파일 이름: 날짜_채널_편ID_순번_v승인번호 · caption.txt · metadata.json/csv(출처·이미지 출처·AI 여부·대체텍스트·승인 번호). 권리 증빙 메모와 원문 메모는 넣지 않아요. 여러 편은 <a className="link" href="/studio/exports">내보내기</a>에서 한 번에.
      </p>
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}
