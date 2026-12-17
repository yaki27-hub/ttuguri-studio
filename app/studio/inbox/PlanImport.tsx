'use client'

import { useEffect, useMemo, useState } from 'react'
import { listEpisodes } from '@/lib/work/repo'
import { PLAN_SAMPLE, RIGHTS_LABEL, parsePlanText, planRights, type PlanParse } from '@/lib/work/plan'
import { createFromPlan, findExisting } from '@/lib/work/draftCreate'
import type { Episode } from '@/lib/work/types'
import { Notice } from '../work/_c/ui'
import { BatchRows } from './BatchRows'
import { useBatch } from './useBatch'

const FACT_LABEL = { unverified: '사실 확인 전', partial: '일부 확인', verified: '확인 완료' } as const

/**
 * 기획 JSON 가져오기 (ChatGPT 예약 리서치·노션에서 복사한 기획).
 * 붙여넣은 원문은 그대로 두고 검사 결과만 보여 준다. 가져오기는 AI·다운로드 없이 글만 편으로 옮긴다.
 */
export function PlanImport() {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<PlanParse>()
  const [eps, setEps] = useState<Episode[]>([])
  const [dups, setDups] = useState<Record<number, Episode | undefined>>({})
  const [pick, setPick] = useState<Set<number>>(new Set())
  const [byFormat, setByFormat] = useState(true)
  const b = useBatch()

  async function check(src = text) {
    const p = parsePlanText(src)
    setParsed(p)
    const all = await listEpisodes()
    setEps(all)
    const d: Record<number, Episode | undefined> = {}
    for (const x of p.drafts) if (x.draft) d[x.index] = await findExisting(x.draft, all)
    setDups(d)
    setPick(new Set(p.drafts.filter((x) => x.draft && !x.issues.length && !d[x.index]).map((x) => x.index)))
    b.reset()
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    if (f.size > 512 * 1024) {
      setParsed({ drafts: [], fatal: { index: -1, path: '', message: '파일이 너무 커요 (최대 512KB).' } })
      return
    }
    const t = await f.text()
    setText(t)
    check(t)
  }

  const valid = useMemo(() => (parsed?.drafts ?? []).filter((x) => x.draft && !x.issues.length), [parsed])

  async function importPicked(only?: Set<string>) {
    if (!parsed) return
    const list = parsed.drafts.filter((x) => pick.has(x.index) && x.draft).map((x) => ({ key: String(x.index), label: `${x.index + 1}. ${x.draft!.title}` }))
    await b.run(
      list,
      async (key) => {
        const d = parsed.drafts[Number(key)].draft!
        const r = await createFromPlan(d, { design: byFormat ? undefined : null, operation: '기획 JSON 가져오기' })
        return r.status === 'created' ? { state: 'done', episodeId: r.episode.id } : { state: 'dup', episodeId: r.episode.id, note: '같은 소재로 만든 편이 있어 만들지 않았어요.' }
      },
      only,
    )
    setEps(await listEpisodes())
  }

  useEffect(() => {
    if (!b.running && b.rows.some((r) => r.state === 'done')) listEpisodes().then(setEps)
  }, [b.running, b.rows])

  return (
    <details className="card plan-import">
      <summary>
        <b>기획 JSON 가져오기</b> <span className="muted small">ChatGPT 리서치·노션 기획을 붙여넣어 여러 편을 한 번에 (AI 호출 없음)</span>
      </summary>
      <label className="small" htmlFor="plan-json">
        JSON (객체 하나, 배열, 또는 {'{ "drafts": [...] }'} · schema_version 1)
      </label>
      <textarea id="plan-json" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={JSON.stringify(PLAN_SAMPLE, null, 2).slice(0, 400) + '\n…'} spellCheck={false} />
      <div className="row-inline wraps">
        <button type="button" className="btn small primary" disabled={!text.trim()} onClick={() => check()}>
          검사하기
        </button>
        <label className="btn small">
          파일 열기 (.json)
          <input type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <button type="button" className="btn small ghost" onClick={() => setText(JSON.stringify(PLAN_SAMPLE, null, 2))}>
          예시 넣기
        </button>
      </div>

      {parsed?.fatal && (
        <Notice kind="error">
          {parsed.fatal.path && <b>{parsed.fatal.path}: </b>}
          {parsed.fatal.message} — 붙여넣은 글은 그대로 있어요. 고친 뒤 다시 검사하세요.
        </Notice>
      )}

      {parsed && !parsed.fatal && (
        <>
          <p className="small">
            {parsed.drafts.length}개 중 가져올 수 있는 것 {valid.length}개{valid.length < parsed.drafts.length && ' · 오류가 있는 기획은 고친 뒤 다시 검사하세요'}
          </p>
          <ol className="plan-list">
            {parsed.drafts.map((x) => {
              const d = x.draft
              const dup = dups[x.index]
              const ok = d && !x.issues.length
              return (
                <li key={x.index} className={ok ? '' : 'bad'}>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={!ok || b.running}
                      checked={pick.has(x.index)}
                      onChange={(e) => setPick((s) => (e.target.checked ? new Set(s).add(x.index) : new Set([...s].filter((i) => i !== x.index))))}
                    />
                    <b>{d?.title || `${x.index + 1}번째 기획`}</b>
                  </label>
                  {d && (
                    <span className="muted small">
                      {' '}
                      · {d.format} · {d.cards.length}장 · {FACT_LABEL[d.fact.status]} · 사진 {RIGHTS_LABEL[planRights(d)]}
                      {d.media.some((m) => m.ai) && ' · AI 생성 이미지 포함'}
                    </span>
                  )}
                  {dup && (
                    <div className="small warn-text">
                      이미 이 브라우저에 같은 소재 편이 있어요 —{' '}
                      <a className="link" href={`/studio/work/${dup.id}`}>
                        {dup.title}
                      </a>
                      {' '}(체크하면 복제하지 않고 건너뛰어요)
                    </div>
                  )}
                  {x.issues.length > 0 && (
                    <ul className="plan-issues small">
                      {x.issues.map((i, k) => (
                        <li key={k}>
                          <code>{i.path || '(전체)'}</code> {i.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ol>
          <label className="check small">
            <input type="checkbox" checked={byFormat} onChange={(e) => setByFormat(e.target.checked)} /> 기획 포맷대로 템플릿 정하기 (ANIMAL_REEL_PHOTO → 사진 릴스, 나머지 ANIMAL → 미니 카드뉴스). 끄면 설정 템플릿
          </label>
          <button type="button" className="btn primary" disabled={!pick.size || b.running} onClick={() => importPicked()}>
            {b.running ? '가져오는 중…' : `선택한 ${pick.size}개 초안 만들기`}
          </button>
          <p className="hint">가져온 편은 이 브라우저에 저장돼요. 이미지는 내려받지 않아요 — 권리를 확인한 사진만 이미지 단계에서 직접 첨부하세요. 저장된 편 {eps.length}개.</p>
          <BatchRows {...b} onRetry={() => importPicked(new Set(b.rows.filter((r) => r.state === 'fail').map((r) => r.key)))} onCancel={b.cancel} />
        </>
      )}
    </details>
  )
}
