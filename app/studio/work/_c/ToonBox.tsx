'use client'

import { useState } from 'react'
import { TOON_LAYOUTS, TOON_LAYOUT_LABEL, applyToon, renderToon, toonGroups, toonOf, toonSize, toonStates, type ToonTemplate } from '@/lib/work/toonRender'
import { AssetImage, Notice } from './ui'
import { useWS } from './Workspace'

/** 인스타툰: 컷 그림 + 대사를 사이트에서 바로 게시용 PNG로 (피그마 없이). 그림은 다시 만들지 않는다 */
export default function ToonBox() {
  const ws = useWS()
  const { ep, b } = ws
  const t = toonOf(ep)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [warn, setWarn] = useState(false)
  const panels = [...b.panels].sort((a, z) => a.order - z.order)
  const groups = toonGroups(panels, t.layout)
  const states = toonStates(panels, b.slides, t)
  const changed = states.map((s, i) => (s === 'fresh' ? -1 : i)).filter((i) => i >= 0)
  const noArt = panels.filter((p) => !p.assetId).length
  const slides = [...b.slides].sort((a, z) => a.order - z.order)
  const set = (patch: Partial<ToonTemplate>) => ws.editEp({ toonTemplate: { ...t, ...patch } })

  async function run(only?: number[]) {
    setBusy(true)
    setMsg('')
    try {
      const { out, fontOk } = await renderToon(panels, t, only)
      const n = await ws.act(() => applyToon(ep.id, panels, b.slides, t, out))
      const notes = out.flatMap((r) => r.notes)
      setWarn(notes.length > 0 || !fontOk)
      if (n !== undefined)
        setMsg(
          `${out.length}장을 PNG로 만들어 게시 슬라이드 ${n}장에 붙였어요. 그림은 다시 만들지 않아요.${notes.length ? ` 확인할 것: ${notes.join(' / ')}` : ''}${fontOk ? '' : ' Pretendard 글꼴을 못 불러와 기본 글꼴로 그렸어요. 인터넷 연결을 확인하고 다시 만들어 주세요.'}`,
        )
    } catch (e) {
      setMsg(`만들지 못했어요: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="figma-box toon-box">
      <div className="row-inline wraps">
        <label className="small">
          템플릿{' '}
          <select aria-label="툰 템플릿" value={t.layout} onChange={(e) => set({ layout: e.target.value as ToonTemplate['layout'] })}>
            {TOON_LAYOUTS.map((l) => (
              <option key={l} value={l}>
                {TOON_LAYOUT_LABEL[l]}
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          대사 크기{' '}
          <input type="number" min={22} max={72} step={2} value={toonSize(t)} onChange={(e) => set({ size: Math.min(72, Math.max(22, Number(e.target.value) || toonSize(t))) })} style={{ width: 72 }} />
        </label>
        <label className="check small">
          <input type="checkbox" checked={t.names ?? false} onChange={(e) => set({ names: e.target.checked })} /> 화자 이름 붙이기
        </label>
      </div>
      {t.layout !== 'cuts' && (
        <div className="row-inline wraps">
          <input aria-label="맨 위 제목" placeholder="맨 위 제목 (비우면 없음)" value={t.header ?? ''} onChange={(e) => set({ header: e.target.value })} />
          {!t.header && (
            <button type="button" className="btn small ghost" onClick={() => set({ header: ep.hookText?.trim() || ep.title })}>
              작업 제목 넣기
            </button>
          )}
        </div>
      )}
      <div className="row-inline wraps">
        <button type="button" className="btn small primary" disabled={busy || !panels.length} onClick={() => run()}>
          {busy ? '그리는 중…' : `게시용 PNG 만들기 (${groups.length}장)`}
        </button>
        {slides.length > 0 && changed.length > 0 && changed.length < groups.length && (
          <button type="button" className="btn small" disabled={busy} onClick={() => run(changed)}>
            바뀐 장만 다시 만들기 ({changed.length}장)
          </button>
        )}
        <span className="muted small">피그마 없이 1080×1350 · 대사는 콘티의 인물 대사·대사·내레이션에서 가져와요</span>
      </div>
      {t.layout === 'comic' && panels.length > 4 && <p className="hint">컷이 {panels.length}개라 4컷씩 {groups.length}장으로 나눠요.</p>}
      {t.layout === 'comic' && panels.length === 1 && <p className="hint">컷이 1개예요. 1컷 템플릿이 더 잘 맞아요.</p>}
      {noArt > 0 && <p className="hint">그림이 없는 컷이 {noArt}개 있어요. 없으면 빈 칸으로 나와요.</p>}
      {slides.some((s) => s.assetId) && changed.length > 0 && (
        <Notice kind="warn">
          대사·그림·템플릿이 바뀌었거나 PNG가 없는 장이 {changed.length}개 있어요: {changed.map((i) => `${i + 1}장`).join(', ')}. 다시 만들어야 게시 이미지에 반영돼요. (게시 단계에서 직접 고른 이미지를 쓰는 중이면 무시해도 돼요.)
        </Notice>
      )}
      {msg && (warn ? <Notice kind="warn">{msg}</Notice> : <p className="small">{msg}</p>)}
      {slides.some((s) => s.assetId && s.renderKey) && (
        <div className="thumbs">
          {slides
            .filter((s) => s.assetId)
            .map((s, i) => (
              <AssetImage key={s.id} id={s.assetId!} alt={`게시 ${i + 1}장`} className="thumb-img" />
            ))}
        </div>
      )}
    </div>
  )
}
