'use client'

import { useEffect, useState } from 'react'
import { createEpisode } from '@/lib/work/repo'
import { fmtDateTime } from '@/lib/work/format'
import type { Episode } from '@/lib/work/types'
import { listNotionIdeas, trashNotionIdea } from '../actions'

type Idea = { id: string; memo: string; createdTime?: string; url?: string }
const HIDE_KEY = 'ddg.hiddenNotionIdeas'

function hidden(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HIDE_KEY) || '[]')
  } catch {
    return []
  }
}

/**
 * 노션 ‘아이디어’로 남긴 소재 메모 중 이 기기 작업실에 아직 없는 것.
 * 작업실은 기기(브라우저)마다 따로 저장되니, 휴대폰에서 저장한 메모를 PC 로 가져올 때 쓴다.
 */
export default function NotionIdeas({ eps, onImported }: { eps: Episode[] | null; onImported: () => void }) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [hide, setHide] = useState<string[]>([])

  const fetchIdeas = async () => {
    setErr('')
    setBusy('load')
    const r = await listNotionIdeas()
    setBusy('')
    if (r.error) return setErr(`노션 아이디어를 불러오지 못했어요: ${r.error}`)
    setIdeas(r.ideas ?? [])
  }
  useEffect(() => {
    setHide(hidden())
    fetchIdeas()
  }, [])

  if (!eps) return null
  const have = new Set(eps.map((e) => e.notionPageId).filter(Boolean))
  const fresh = (ideas ?? []).filter((i) => !have.has(i.id) && !hide.includes(i.id))

  async function bring(list: Idea[]) {
    setBusy(list.length > 1 ? 'all' : list[0].id)
    setMsg('')
    try {
      // 오래된 것부터 만들어야 작업 목록(최근순)에서 노션 순서대로 보인다
      for (const i of [...list].reverse()) await createEpisode(i.memo, { contentType: 'instatoon', notionPageId: i.id })
      setMsg(`노션 아이디어 ${list.length}개를 작업실로 가져왔어요.`)
      onImported()
    } catch (e) {
      setErr(`가져오지 못했어요: ${(e as Error).message}`)
    }
    setBusy('')
  }

  async function trash(i: Idea) {
    const head = i.memo.length > 40 ? `${i.memo.slice(0, 40)}…` : i.memo
    if (!confirm(`노션에서 이 아이디어를 지울까요?\n\n“${head}”\n\n노션 휴지통으로 옮겨져요 (30일 안에는 노션에서 되살릴 수 있어요). 작업실로 가져온 작업은 그대로예요.`)) return
    setBusy(`del:${i.id}`)
    setErr('')
    setMsg('')
    const r = await trashNotionIdea(i.id)
    setBusy('')
    if (r.error) return setErr(`지우지 못했어요: ${r.error}`)
    setIdeas((xs) => (xs ?? []).filter((x) => x.id !== i.id))
    setMsg('노션에서 지웠어요 (노션 휴지통).')
  }

  function dismiss(id: string) {
    const next = [...hide, id]
    setHide(next)
    try {
      localStorage.setItem(HIDE_KEY, JSON.stringify(next.slice(-300)))
    } catch {}
  }

  if (!fresh.length && !err && !msg) return null
  return (
    <section className="card notion-ideas" aria-labelledby="notion-ideas-title">
      <div className="card-head">
        <h2 id="notion-ideas-title">노션에만 있는 아이디어</h2>
        <button type="button" className="btn small" disabled={!!busy} onClick={fetchIdeas}>
          {busy === 'load' ? '불러오는 중…' : '↻ 새로고침'}
        </button>
      </div>
      <p className="muted small">다른 기기(휴대폰 등)에서 ‘노션에도 남기기’로 저장한 소재 메모예요. 작업실은 기기마다 따로 저장돼서, 여기서 가져와야 이 기기에서도 보여요.</p>
      {fresh.length > 0 && (
        <>
          <ul className="notion-idea-list">
            {fresh.map((i) => (
              <li key={i.id}>
                <p className="notion-idea-memo">{i.memo}</p>
                <div className="row">
                  {i.createdTime && <span className="muted small">{fmtDateTime(i.createdTime)}</span>}
                  <button type="button" className="btn small primary" disabled={!!busy} onClick={() => bring([i])}>
                    {busy === i.id ? '가져오는 중…' : '작업실로 가져오기'}
                  </button>
                  <button type="button" className="btn small" disabled={!!busy} onClick={() => dismiss(i.id)} title="이 기기에서 이 아이디어를 더 보이지 않게 해요 (노션은 그대로)">
                    숨기기
                  </button>
                  <button type="button" className="btn small danger-text" disabled={!!busy} onClick={() => trash(i)} title="노션 휴지통으로 옮겨요">
                    {busy === `del:${i.id}` ? '지우는 중…' : '노션에서 지우기'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {fresh.length > 1 && (
            <button type="button" className="btn block" disabled={!!busy} onClick={() => bring(fresh)}>
              {busy === 'all' ? '가져오는 중…' : `${fresh.length}개 모두 가져오기`}
            </button>
          )}
        </>
      )}
      {msg && <p className="flash">{msg}</p>}
      {err && <p className="flash bad">{err}</p>}
    </section>
  )
}
