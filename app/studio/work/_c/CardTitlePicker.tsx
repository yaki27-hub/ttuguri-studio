'use client'

import { useEffect, useState } from 'react'
import { TITLE_MAX, TITLE_MIN, candidatesOf, makeCandidates, mergeCandidates, parseTitles, titlePrompt, type TitleRec } from '@/lib/work/cardTitles'
import type { Panel, TitleCandidate } from '@/lib/work/types'
import GenBox from './GenBox'
import { useWS } from './Workspace'

const SOURCE_LABEL: Record<TitleCandidate['source'], string> = { idea: '아이디어', memo: '메모', ai: '추천', manual: '직접' }
const same = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

/**
 * 표지 후킹 제목 후보: 고르면 표지(1장) 제목만 바뀐다. 나머지 장과 그림은 그대로.
 * 후보는 Episode.titleCandidates 에 저장 (예전 편은 원문 메모의 "후킹 제목 후보"를 처음 열 때 옮긴다).
 */
export default function CardTitlePicker({ cover }: { cover: Panel }) {
  const ws = useWS()
  const { ep, b } = ws
  const list = candidatesOf(ep)
  const [draft, setDraft] = useState('')
  const [count, setCount] = useState(8)
  const [editing, setEditing] = useState<string>()

  // 예전 편: 메모에서 읽은 후보를 구조화해서 저장해 둔다 (한 번만)
  useEffect(() => {
    if (!ep.titleCandidates && list.length) ws.editEp({ titleCandidates: list })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ep.id])

  const save = (next: TitleCandidate[]) => ws.editEp({ titleCandidates: next })

  function apply(text: string) {
    if (cover.locked) {
      ws.flash('표지가 잠겨 있어서 제목을 바꾸지 않았어요. 잠금을 풀고 다시 골라 주세요.', 'warn')
      return
    }
    // 표지 제목만 (첫 화면 문구도 같이 맞춘다 — 다른 장·그림은 건드리지 않는다)
    ws.editPanel(cover.id, { scene: text })
    ws.editEp({ hookText: text.replace(/\n/g, ' ') })
  }

  const current = cover.scene.trim()
  const hl = cover.direction.trim()

  return (
    <div className="title-pick">
      <div className="card-head">
        <b className="small">표지 제목 후보</b>
        <span className="muted small">{list.length}개 · 고르면 표지 제목만 바뀌어요</span>
      </div>
      {list.length === 0 && <p className="hint">아직 후보가 없어요. 아래에서 직접 적거나 다시 추천받아 보세요.</p>}
      <ol className="title-list">
        {list.map((c) => {
          const on = !!current && same(c.text, current)
          return (
            <li key={c.id} className={on ? 'on' : ''}>
              {editing === c.id ? (
                <textarea
                  rows={2}
                  autoFocus
                  defaultValue={c.text}
                  aria-label="후보 고치기"
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    setEditing(undefined)
                    if (v && v !== c.text) save(list.map((x) => (x.id === c.id ? { ...x, text: v } : x)))
                  }}
                />
              ) : (
                <button type="button" className="title-text" onClick={() => apply(c.text)} aria-pressed={on} title="표지 제목으로 적용">
                  <span className="pre">{c.text}</span>
                </button>
              )}
              <span className="tag">{SOURCE_LABEL[c.source]}</span>
              {on && <span className="tag good">적용됨</span>}
              <button type="button" className="btn ghost small" onClick={() => setEditing(c.id)} aria-label="이 후보 고치기">
                고치기
              </button>
              <button type="button" className="btn ghost small" onClick={() => save(list.filter((x) => x.id !== c.id))} aria-label="이 후보 빼기">
                ✕
              </button>
            </li>
          )
        })}
      </ol>
      {current && !list.some((c) => same(c.text, current)) && (
        <p className="hint">
          지금 표지 제목 「{current.replace(/\n/g, ' / ')}」은 후보에 없어요.{' '}
          <button type="button" className="linklike" onClick={() => save(mergeCandidates(list, makeCandidates([current], 'manual')))}>
            후보에 넣기
          </button>
        </p>
      )}
      {hl && current && !current.includes(hl) && <p className="hint">강조 「{hl}」가 지금 제목에 없어서 칠해지지 않아요. 아래 ‘제목 강조’ 칸을 고쳐 주세요.</p>}
      <div className="row-inline">
        <label className="sr-only" htmlFor={`title-add-${ep.id}`}>
          제목 후보 직접 적기
        </label>
        <textarea id={`title-add-${ep.id}`} rows={1} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="직접 적기 (Enter로 줄바꿈)" />
        <button
          type="button"
          className="btn small"
          disabled={!draft.trim()}
          onClick={() => {
            save(mergeCandidates(list, makeCandidates([draft], 'manual')))
            setDraft('')
          }}
        >
          후보에 추가
        </button>
      </div>
      <div className="row-inline">
        <span className="muted small">다시 추천 개수</span>
        <div className="seg mini" role="radiogroup" aria-label="추천 개수">
          {[TITLE_MIN, 8, TITLE_MAX].map((n) => (
            <button key={n} type="button" className={count === n ? 'on' : ''} aria-pressed={count === n} onClick={() => setCount(n)}>
              {n}개
            </button>
          ))}
        </div>
      </div>
      <GenBox<TitleRec[]>
        key={count}
        title={`제목 후보 ${count}개 다시 추천`}
        target="source"
        targetIds={[ep.id]}
        operation="표지 제목 후보 추천"
        compact
        getBase={() => 0}
        buildPrompt={() => titlePrompt(ep, b.panels, ws.settings, count)}
        parse={parseTitles}
        preview={(o) => (
          <ol className="small">
            {o.map((t, k) => (
              <li key={k}>
                <b className="pre">{t.text}</b> {t.why && <span className="muted">— {t.why}</span>}
              </li>
            ))}
          </ol>
        )}
        applyLabel="후보에 더하기"
        apply={async (o) => {
          save(mergeCandidates(list, makeCandidates(o.map((t) => t.text), 'ai')))
          ws.flash(`제목 후보 ${o.length}개를 더했어요. 마음에 드는 걸 누르면 표지 제목만 바뀌어요.`, 'ok')
        }}
      />
    </div>
  )
}
