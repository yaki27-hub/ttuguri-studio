'use client'

import { useState } from 'react'
import { deleteAssetIfUnused, getBundle, patchEpisode, patchPanelMeta, putAsset, savePanel } from '@/lib/work/repo'
import { isInstaUrl, photoSources, withExternalMedia } from '@/lib/work/photoImport'
import { findPhotos, readPhoto } from '../actions'
import { Notice } from './ui'
import { useWS } from './Workspace'

const RIGHTS_NOTE: Record<string, { kind: 'ok' | 'warn' | 'error'; text: string }> = {
  '공식 사용 허용': { kind: 'ok', text: '사진 이용권이 ‘공식 사용 허용’이에요. 출처만 표기하면 돼요.' },
  '확인 전': { kind: 'warn', text: '사진 이용권이 ‘확인 전’이에요. 가져와서 미리 볼 수는 있지만, 허락·라이선스를 확인하고 게시 준비의 ‘사진 이용권’을 바꿔야 승인돼요.' },
  '재현 일러스트': { kind: 'warn', text: '사진 이용권이 ‘재현 일러스트’예요. 실제 사진 대신 그림으로 만드는 소재라, 사진을 넣으면 검수에서 막혀요.' },
  '사용 불가': { kind: 'error', text: '사진 이용권이 ‘사용 불가’예요. 이 사진은 게시할 수 없어요.' },
}

interface Found {
  images: string[]
  site: string
  instagram: boolean
  note: string
  /** 찾을 때 넣은 주소 (출처 후보를 다시 찾는 데 쓴다) */
  from: string
}

/** 카드뉴스: 기사·공식 사이트·인스타그램 게시물의 사진을 찾아, 고른 것을 장에 차례로 넣는다 */
export default function PhotoBox() {
  const ws = useWS()
  const { ep, b } = ws
  const sources = photoSources(ep)
  const panels = [...b.panels].sort((x, y) => x.order - y.order)
  const firstEmpty = panels.find((p) => !p.assetId) ?? panels[0]
  const [url, setUrl] = useState(sources[0]?.url ?? '')
  const [start, setStart] = useState('')
  const [found, setFound] = useState<Found>()
  const [picked, setPicked] = useState<string[]>([])
  const [broken, setBroken] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const startAt = Math.max(0, panels.findIndex((p) => p.id === (start || firstEmpty?.id)))
  const room = panels.length - startAt
  const rights = ep.photoRights ?? '확인 전'
  const note = RIGHTS_NOTE[rights]
  const name = (i: number) => (i === 0 ? '표지' : `${i + 1}장`)
  const targets = picked.slice(0, room).map((_, k) => name(startAt + k))

  async function find(src = url.trim()) {
    if (!src) return
    setBusy('find')
    setMsg(undefined)
    setFound(undefined)
    setBroken([])
    try {
      const r = await findPhotos(src)
      if (!r.found) throw new Error(r.error || '사진을 찾지 못했어요.')
      const f: Found = { images: r.found.images, site: r.found.site, instagram: r.found.instagram, note: r.found.note, from: src }
      setFound(f)
      // 한 장이면 바로 고른 상태로, 여러 장이면 남은 장 수만큼 앞에서부터 골라 둔다
      setPicked(f.images.slice(0, Math.max(1, panels.filter((p) => !p.assetId).length || 1)))
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy('')
    }
  }

  const toggle = (u: string) => setPicked((cur) => (cur.includes(u) ? cur.filter((x) => x !== u) : [...cur, u]))

  async function put() {
    if (!found || !picked.length) return
    const list = picked.slice(0, room)
    const credit = sources.find((s) => s.url === found.from)?.credit || found.site
    setBusy('put')
    setMsg(undefined)
    const done: string[] = []
    const failed: string[] = []
    let firstUrl = ''
    try {
      let slot = startAt
      for (const [k, img] of list.entries()) {
        setBusy(`put:${k + 1}/${list.length}`)
        try {
          const r = await readPhoto(img)
          if (!r.photo) throw new Error(r.error || '받지 못했어요.')
          const bytes = Uint8Array.from(atob(r.photo.data), (c) => c.charCodeAt(0))
          const file = new File([bytes], `photo-${k + 1}.${r.photo.mime.split('/')[1].replace('jpeg', 'jpg')}`, { type: r.photo.mime })
          const a = await putAsset(file, 'panel')
          // 도중에 장이 바뀌었을 수 있으니 지금 상태를 다시 읽는다
          const cur = (await getBundle(ep.id))?.panels.find((p) => p.id === panels[slot].id)
          if (!cur) {
            await deleteAssetIfUnused(a.id)
            throw new Error('장이 지워졌어요.')
          }
          const next = await patchPanelMeta(cur.id, { assetId: a.id, assetIsFinal: false })
          if (cur.assetId) await deleteAssetIfUnused(cur.assetId)
          // 출처 칸이 비어 있으면 채운다 (이미 적은 것은 그대로)
          if (!next.action.trim() && credit) await savePanel({ ...next, action: credit }, '사진 출처')
          firstUrl ||= r.photo.imageUrl
          done.push(name(slot))
          slot++
        } catch (e) {
          failed.push(`${k + 1}번째 사진: ${(e as Error).message}`)
        }
      }
      if (done.length) {
        // 인스타그램에서 온 사진은 퍼 온 계정일 수 있으니, 이용권을 정해 둔 적이 없으면 '확인 전'으로 둔다
        await ws.act(() => patchEpisode(ep.id, { media: withExternalMedia(ep, firstUrl, credit), photoRights: rights }))
        setFound(undefined)
        setPicked([])
      }
      const skipped = picked.length - list.length
      setMsg({
        ok: done.length > 0 && !failed.length,
        text:
          (done.length ? `${done.join('·')}에 사진을 넣었어요 (출처 ${credit}). 아래 ‘완성본 PNG 만들기’를 다시 누르면 반영돼요.` : '사진을 넣지 못했어요.') +
          (failed.length ? ` 못 넣은 것 — ${failed.join(' / ')}` : '') +
          (skipped > 0 ? ` 장이 모자라 ${skipped}장은 넣지 않았어요.` : ''),
      })
    } finally {
      setBusy('')
    }
  }

  const working = !!busy
  // 미리보기를 못 띄우는 사진(다른 사이트에서 보여 주기를 막은 것)도 고를 수는 있게 남긴다
  const shown = found?.images ?? []

  return (
    <div className="figma-box photo-box">
      <b>원본 사진 가져오기</b>
      <p className="muted small">기사·공식 사이트·인스타그램 게시물 주소를 넣으면 그 안의 사진을 찾아 보여 줘요. 고른 사진을 장에 차례로 넣어요.</p>
      {sources.length > 1 && (
        <div className="chips">
          {sources.map((s) => (
            <button key={s.url} type="button" className={`chip ${url === s.url ? 'on' : ''}`} disabled={working} onClick={() => (setUrl(s.url), find(s.url))}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <form
        className="row-inline wraps"
        onSubmit={(e) => {
          e.preventDefault()
          find()
        }}
      >
        <input className="grow" aria-label="사진·기사·인스타그램 게시물 주소" placeholder="https:// 기사·사진·인스타그램 게시물 주소" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className={`btn small ${found ? '' : 'primary'}`} disabled={working || !url.trim() || !panels.length}>
          {busy === 'find' ? '찾는 중…' : '사진 찾기'}
        </button>
      </form>

      {found && (
        <>
          <p className="small photo-count">
            사진 {shown.length}장을 찾았어요 · {found.site}. 넣을 사진을 누르세요 (누른 순서대로 들어가요).
          </p>
          {found.note && <p className="hint">{found.note}</p>}
          <div className="photo-grid">
            {shown.map((u) => {
              const n = picked.indexOf(u)
              return (
                <button key={u} type="button" className={`photo-pick ${n >= 0 ? 'on' : ''}`} aria-pressed={n >= 0} aria-label={`사진 ${shown.indexOf(u) + 1}${n >= 0 ? ` · ${n + 1}번째로 고름` : ''}`} disabled={working} onClick={() => toggle(u)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {broken.includes(u) ? <span className="photo-blind">미리보기 없음</span> : <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken((x) => [...x, u])} />}
                  {n >= 0 && <span className="photo-num">{n + 1}</span>}
                </button>
              )
            })}
          </div>
          <div className="row-inline wraps">
            <label className="small">
              넣기 시작할 장{' '}
              <select aria-label="넣기 시작할 장" value={panels[startAt]?.id ?? ''} onChange={(e) => setStart(e.target.value)} disabled={working}>
                {panels.map((p, i) => (
                  <option key={p.id} value={p.id}>
                    {i === 0 ? '표지(1장)' : `${i + 1}장`}
                    {p.assetId ? ' · 그림 있음' : ''}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn small primary" disabled={working || !picked.length} onClick={put}>
              {busy.startsWith('put') ? `넣는 중… ${busy.split(':')[1] ?? ''}` : picked.length ? `고른 ${Math.min(picked.length, room)}장 넣기` : '사진을 골라 주세요'}
            </button>
            {picked.length > 0 && (
              <span className="muted small">
                {targets.join('·')}에 들어가요{panels.slice(startAt, startAt + targets.length).some((p) => p.assetId) ? ' (있던 그림은 바뀌어요)' : ''}
                {picked.length > room ? ` · 장이 모자라 ${picked.length - room}장은 빠져요` : ''}
              </span>
            )}
          </div>
          {(found.instagram || isInstaUrl(found.from)) && (
            <Notice kind="warn">인스타그램 게시물 사진이에요. 올린 계정이 사진 주인이 아닐 수 있어요(퍼 온 사진). 원래 출처와 사용 허락을 확인한 뒤 게시하세요.</Notice>
          )}
        </>
      )}
      {note && note.kind !== 'ok' && <Notice kind={note.kind}>{note.text}</Notice>}
      {msg && <Notice kind={msg.ok ? 'ok' : 'error'}>{msg.text}</Notice>}
    </div>
  )
}
