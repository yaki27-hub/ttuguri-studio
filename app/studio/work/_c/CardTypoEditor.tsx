'use client'

import { useState } from 'react'
import { patchPanelMeta } from '@/lib/work/repo'
import { saver } from '@/lib/work/saver'
import { isAnimal } from '@/lib/work/cardDesign'
import { designOfEp } from '@/lib/work/cardSync'
import { canRender } from '@/lib/work/cardRender'
import { CARD_FONTS, TYPO_SLOT_LABEL, fontOf, typoDefaults, typoFor, type CardTypo, type TypoAlign, type TypoPatch, type TypoSlot } from '@/lib/work/cardTypo'
import type { Panel } from '@/lib/work/types'
import { useWS } from './Workspace'

const ALIGN_LABEL: Record<TypoAlign, string> = { left: '왼쪽', center: '가운데', right: '오른쪽' }

/** #RRGGBB 로만 고를 수 있는 색상 칸에 넣을 값 (rgba 기본값은 가장 가까운 불투명 색으로 보여 준다) */
function hexOf(c: string) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)
  if (!m) return '#000000'
  return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
}

/**
 * 카드뉴스 장의 글자 디자인 (글꼴·크기·굵기·자간·행간·색·강조색·정렬).
 * 범위: '이 장만'(Panel.cardTypo) / '이 편 전체'(Episode.cardTypo). 그림은 다시 만들지 않고 PNG만 '다시 필요'가 된다.
 */
export default function CardTypoEditor({ p, i }: { p: Panel; i: number }) {
  const ws = useWS()
  const { ep } = ws
  const design = designOfEp(ep, ws.settings)
  const free = isAnimal(design)
  const cover = i === 0
  const slots: TypoSlot[] = cover ? (free ? ['title', 'subtitle', 'source'] : ['title', 'subtitle']) : ['title', 'body', 'source', 'footer']
  const [slot, setSlot] = useState<TypoSlot>('title')
  const [scope, setScope] = useState<'panel' | 'episode'>('panel')
  const cur = slots.includes(slot) ? slot : slots[0]

  if (!canRender(design))
    return <p className="hint">지금 템플릿은 피그마 플러그인이 그려서, 글자 디자인은 사이트에서 그리는 템플릿(민트·어두운 판)에만 적용돼요.</p>

  const epTypo = ep.cardTypo ?? {}
  const pTypo = p.cardTypo ?? {}
  const shown = typoFor(design, cur, ep, p)
  const own: TypoPatch = (scope === 'panel' ? pTypo : epTypo)[cur] ?? {}
  const base = typoDefaults(design, cur)

  function setPanel(next: CardTypo) {
    ws.setLocal((x) => ({ ...x, panels: x.panels.map((q) => (q.id === p.id ? { ...q, cardTypo: next } : q)) }))
    // 잠긴 장도 글자 디자인은 바꿀 수 있게 (내용 저장 savePanel 이 아니라 메타 저장). 저장 뒤 revision 을 맞춰 글 편집과 충돌하지 않게 한다
    saver.schedule(`typo:${p.id}`, async () => {
      const r = await patchPanelMeta(p.id, { cardTypo: next })
      ws.setLocal((x) => ({ ...x, panels: x.panels.map((q) => (q.id === p.id ? { ...q, revision: r.revision, updatedAt: r.updatedAt } : q)) }))
    })
  }

  function patch(v: TypoPatch) {
    const src = scope === 'panel' ? pTypo : epTypo
    const merged: TypoPatch = { ...(src[cur] ?? {}), ...v }
    // 기본값과 같아진 속성은 지워서 '기본값 사용'으로 둔다
    for (const k of Object.keys(merged) as (keyof TypoPatch)[]) if (merged[k] === undefined || merged[k] === base[k]) delete merged[k]
    const next: CardTypo = { ...src, [cur]: merged }
    if (!Object.keys(merged).length) delete next[cur]
    if (scope === 'panel') setPanel(next)
    else ws.editEp({ cardTypo: next })
  }

  function reset(all: boolean) {
    if (scope === 'panel') {
      const next = { ...pTypo }
      if (all) for (const s of slots) delete next[s]
      else delete next[cur]
      setPanel(next)
    } else {
      const next = { ...epTypo }
      if (all) for (const s of slots) delete next[s]
      else delete next[cur]
      ws.editEp({ cardTypo: next })
    }
  }

  const num = (k: 'size' | 'tracking' | 'leading' | 'x' | 'y' | 'w' | 'maxLines', v: string) => {
    const n = parseFloat(v)
    patch({ [k]: Number.isFinite(n) ? n : undefined })
  }
  const font = fontOf(shown.font)
  const changedHere = Object.keys(own).length > 0
  const panelOverrides = Object.keys(pTypo).length > 0

  return (
    <details className="typo-edit">
      <summary className="small">
        글자 디자인 {panelOverrides && <span className="tag">이 장 따로</span>} {Object.keys(epTypo).length > 0 && <span className="tag">이 편 전체</span>}
      </summary>
      <div className="typo-row">
        <div className="seg mini" role="radiogroup" aria-label="적용 범위">
          <button type="button" className={scope === 'panel' ? 'on' : ''} aria-pressed={scope === 'panel'} onClick={() => setScope('panel')}>
            이 장만
          </button>
          <button type="button" className={scope === 'episode' ? 'on' : ''} aria-pressed={scope === 'episode'} onClick={() => setScope('episode')}>
            이 편 전체
          </button>
        </div>
        <div className="seg mini" role="radiogroup" aria-label="글자 칸">
          {slots.map((s) => (
            <button key={s} type="button" className={cur === s ? 'on' : ''} aria-pressed={cur === s} onClick={() => setSlot(s)}>
              {TYPO_SLOT_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      {scope === 'episode' && Object.keys(pTypo[cur] ?? {}).length > 0 && <p className="hint">이 장은 ‘이 장만’으로 따로 바꾼 값이 있어서, 그 속성은 이 장에서 이 편 전체 값보다 먼저 쓰여요.</p>}
      <div className="typo-grid">
        <label>
          글꼴
          <select value={shown.font} onChange={(e) => patch({ font: e.target.value })}>
            {CARD_FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          크기
          <input type="number" min={10} max={200} step={1} value={Math.round(shown.size * 10) / 10} onChange={(e) => num('size', e.target.value)} />
        </label>
        <label>
          굵기
          <select value={shown.weight} onChange={(e) => patch({ weight: Number(e.target.value) })}>
            {font.weights.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label>
          자간
          <input type="number" min={-10} max={20} step={0.5} value={Math.round(shown.tracking * 10) / 10} onChange={(e) => num('tracking', e.target.value)} />
        </label>
        <label>
          행간 (배)
          <input type="number" min={0.8} max={3} step={0.05} value={Math.round(shown.leading * 100) / 100} onChange={(e) => num('leading', e.target.value)} />
        </label>
        <label>
          글자색
          <input type="color" value={hexOf(shown.color)} onChange={(e) => patch({ color: e.target.value })} />
        </label>
        <label>
          {cur === 'title' ? '강조색' : cur === 'footer' ? '해시태그 색' : '강조색'}
          <input type="color" value={hexOf(shown.accent)} onChange={(e) => patch({ accent: e.target.value })} />
        </label>
        <label>
          정렬
          <select value={shown.align} onChange={(e) => patch({ align: e.target.value as TypoAlign })}>
            {(Object.keys(ALIGN_LABEL) as TypoAlign[]).map((a) => (
              <option key={a} value={a}>
                {ALIGN_LABEL[a]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {free && cur !== 'footer' && (
        <div className="typo-grid">
          <label>
            X (왼쪽)
            <input type="number" min={0} max={1080} step={2} placeholder="자동" value={own.x ?? ''} onChange={(e) => num('x', e.target.value)} />
          </label>
          <label>
            Y (위)
            <input type="number" min={0} max={1920} step={2} placeholder="자동" value={own.y ?? ''} onChange={(e) => num('y', e.target.value)} />
          </label>
          <label>
            폭
            <input type="number" min={120} max={1080} step={2} placeholder="자동" value={own.w ?? ''} onChange={(e) => num('w', e.target.value)} />
          </label>
          <label>
            최대 줄 수
            <input type="number" min={1} max={12} step={1} value={shown.maxLines ?? ''} onChange={(e) => num('maxLines', e.target.value)} />
          </label>
        </div>
      )}
      <div className="row-inline">
        <button type="button" className="btn ghost small" disabled={!changedHere} onClick={() => reset(false)}>
          {TYPO_SLOT_LABEL[cur]} 기본값으로
        </button>
        <button type="button" className="btn ghost small" onClick={() => reset(true)}>
          {scope === 'panel' ? '이 장' : '이 편'} 전부 기본값으로
        </button>
      </div>
      <p className="hint">줄바꿈은 글 칸에서 Enter로 직접 넣어요. 글자 디자인을 바꿔도 그림은 다시 만들지 않고, 완성본 PNG만 ‘다시 필요’가 돼요.{free && ' 위치를 비우면 템플릿이 사진 아래에 자동으로 쌓아요. 줄 수를 넘으면 최소 크기까지만 줄이고 미리보기에 경고가 떠요.'}</p>
    </details>
  )
}
