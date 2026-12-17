'use client'

import { useState } from 'react'
import { deleteAssetIfUnused, patchEpisode, patchPanelMeta, putAsset, savePanel } from '@/lib/work/repo'
import { photoSources, withExternalMedia } from '@/lib/work/photoImport'
import { readPhoto } from '../actions'
import { Notice } from './ui'
import { useWS } from './Workspace'

const RIGHTS_NOTE: Record<string, { kind: 'ok' | 'warn' | 'error'; text: string }> = {
  '공식 사용 허용': { kind: 'ok', text: '사진 이용권이 ‘공식 사용 허용’이에요. 출처만 표기하면 돼요.' },
  '확인 전': { kind: 'warn', text: '사진 이용권이 ‘확인 전’이에요. 가져와서 미리 볼 수는 있지만, 허락·라이선스를 확인하고 게시 준비의 ‘사진 이용권’을 바꿔야 승인돼요.' },
  '재현 일러스트': { kind: 'warn', text: '사진 이용권이 ‘재현 일러스트’예요. 실제 사진 대신 그림으로 만드는 소재라, 사진을 넣으면 검수에서 막혀요.' },
  '사용 불가': { kind: 'error', text: '사진 이용권이 ‘사용 불가’예요. 이 사진은 게시할 수 없어요.' },
}

/** 카드뉴스: 원본 사진(또는 기사 대표 사진)을 주소에서 바로 받아 장에 넣는다 */
export default function PhotoBox() {
  const ws = useWS()
  const { ep, b } = ws
  const sources = photoSources(ep)
  const panels = [...b.panels].sort((x, y) => x.order - y.order)
  const [url, setUrl] = useState(sources[0]?.url ?? '')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const panel = panels.find((p) => p.id === target) ?? panels[0]
  const rights = ep.photoRights ?? '확인 전'
  const note = RIGHTS_NOTE[rights]

  async function run() {
    const src = url.trim()
    if (!src || !panel) return
    setBusy(true)
    setMsg(undefined)
    try {
      const r = await readPhoto(src)
      if (!r.photo) throw new Error(r.error || '가져오지 못했어요.')
      const { data, mime, imageUrl, site } = r.photo
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const file = new File([bytes], `photo.${mime.split('/')[1].replace('jpeg', 'jpg')}`, { type: mime })
      const a = await putAsset(file, 'panel')
      const credit = sources.find((s) => s.url === src)?.credit || site
      const n = panels.indexOf(panel) + 1
      const done = await ws.act(async () => {
        const old = panel.assetId
        const next = await patchPanelMeta(panel.id, { assetId: a.id, assetIsFinal: false })
        if (old) await deleteAssetIfUnused(old)
        // 출처 칸이 비어 있으면 채운다 (이미 적은 것은 그대로)
        if (!next.action.trim() && credit) await savePanel({ ...next, action: credit }, '사진 출처')
        await patchEpisode(ep.id, { media: withExternalMedia(ep, imageUrl, credit), photoRights: rights })
        return true
      })
      if (done) setMsg({ ok: true, text: `${n}장에 사진을 넣었어요 (${a.width}×${a.height} · 출처 ${credit}). 아래 ‘완성본 PNG 만들기’를 다시 누르면 반영돼요.` })
      else await deleteAssetIfUnused(a.id)
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="figma-box photo-box">
      <b>원본 사진 가져오기</b>
      <p className="muted small">사진 주소나 기사 주소를 넣으면 사진을 받아 장에 바로 넣어요. 기사 주소면 그 기사의 대표 사진을 가져와요.</p>
      {sources.length > 1 && (
        <div className="chips">
          {sources.map((s) => (
            <button key={s.url} type="button" className={`chip ${url === s.url ? 'on' : ''}`} onClick={() => setUrl(s.url)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="row-inline wraps">
        <input className="grow" aria-label="사진 또는 기사 주소" placeholder="https:// 사진 또는 기사 주소" value={url} onChange={(e) => setUrl(e.target.value)} />
        <select aria-label="넣을 장" value={panel?.id ?? ''} onChange={(e) => setTarget(e.target.value)}>
          {panels.map((p, i) => (
            <option key={p.id} value={p.id}>
              {i === 0 ? '표지(1장)' : `${i + 1}장`}
              {p.assetId ? ' · 교체' : ''}
            </option>
          ))}
        </select>
        <button type="button" className="btn small primary" disabled={busy || !url.trim() || !panel} onClick={run}>
          {busy ? '가져오는 중…' : '가져와서 넣기'}
        </button>
      </div>
      {note && note.kind !== 'ok' && <Notice kind={note.kind}>{note.text}</Notice>}
      {msg && <Notice kind={msg.ok ? 'ok' : 'error'}>{msg.text}</Notice>}
    </div>
  )
}
