'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { onBroadcast } from '@/lib/work/db'
import { createEpisode, deleteEpisode, getEpisode, listEpisodes, toggleHold } from '@/lib/work/repo'
import { FORMAT_LABEL, STATUS_LABEL, fmtDate, fmtDateTime } from '@/lib/work/format'
import type { ContentType, Episode, Format, Reference, Status } from '@/lib/work/types'
import { deleteReference, listReferences, onlyUrl, updateReference } from '@/lib/work/refs'
import { originMix, refArticles, variantMemo, variantNotes } from '@/lib/work/reflab'
import RefLab from './RefLab'
import QueueBox from './QueueBox'
import { QUEUE_LABEL } from '@/lib/work/queue'
import SimilarFinder from './SimilarFinder'
import { RefCard, RefDetail, RefForm, useRefFilter } from './Refs'
import { addNotionMemo } from '../actions'
import { Modal, Notice } from './ui'
import { SaveIndicator } from './Backup'
import NotionIdeas from './NotionIdeas'
import CarouselMaker from './CarouselMaker'
import CardBoard from './CardBoard'
import QuickMake from './QuickMake'

const SAMPLE = '새 프로젝트에 들어갔는데 앞자리, 뒷자리, 옆자리 사람이 다 나가고 나 혼자 남았다.'

export default function WorkHome({ notionReady: notionEnv, aiReady, imageReady = false, channel = 'toon' }: { notionReady: boolean; aiReady: boolean; imageReady?: boolean; channel?: 'toon' | 'card' }) {
  const card = channel === 'card'
  // 노션 에피소드 DB는 뚜구리툰 것이라 카드뉴스 채널에서는 쓰지 않는다
  const notionReady = notionEnv && !card
  const router = useRouter()
  const [eps, setEps] = useState<Episode[] | null>(null)
  const [memo, setMemo] = useState('')
  const [toNotion, setToNotion] = useState(notionReady)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<Status | ''>('')
  const [fmt, setFmt] = useState<Format | ''>('')
  const [scheduled, setScheduled] = useState(false)
  const [sort, setSort] = useState<'updated' | 'scheduled'>('updated')
  const [del, setDel] = useState<Episode>()
  const [view, setView] = useState<'board' | 'list'>('board')
  const ctype: ContentType = card ? 'cardnews' : 'instatoon'
  const [refs, setRefs] = useState<Reference[] | null>(null)
  const [openRef, setOpenRef] = useState<Reference>()
  const [delRef, setDelRef] = useState<Reference>()
  const [refMsg, setRefMsg] = useState('')
  const rf = useRefFilter(refs)
  const link = onlyUrl(memo)

  const load = () => {
    listEpisodes().then((x) => setEps(x.filter((e) => card === (e.contentType === 'cardnews'))), (e) => setErr(`불러오지 못했어요: ${e.message}`))
    listReferences().then((x) => setRefs(x.filter((r) => (r.channel ?? 'toon') === channel)), (e) => setErr(`레퍼런스를 불러오지 못했어요: ${e.message}`))
  }
  useEffect(() => {
    load()
    return onBroadcast(() => load())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel])

  async function save(text: string, extra: Partial<Episode> = {}, after?: (ep: Episode) => Promise<unknown>) {
    if (!text.trim()) return setErr('메모를 입력해 주세요.')
    setBusy(true)
    setErr('')
    try {
      let notionPageId: string | undefined
      let notionMsg = ''
      if (toNotion && !extra.isSample) {
        const r = await addNotionMemo(text)
        if (r.id) notionPageId = r.id
        else notionMsg = `노션 저장은 실패했어요 (${r.error}). 작업실에는 저장했어요.`
      }
      const ep = await createEpisode(text, { contentType: ctype, ...extra, notionPageId })
      await after?.(ep)
      if (notionMsg) sessionStorage.setItem('work-flash', notionMsg)
      router.push(`/studio/work/${ep.id}`)
    } catch (e) {
      setErr(`저장하지 못했어요: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  const filtered = useMemo(() => {
    if (!eps) return []
    const t = q.trim().toLowerCase()
    let list = eps.filter(
      (e) =>
        (!t || e.title.toLowerCase().includes(t) || e.originalMemo.toLowerCase().includes(t) || e.tags.some((g) => g.toLowerCase().includes(t))) &&
        (!st || e.status === st) &&
        (!fmt || e.format === fmt) &&
        (!scheduled || !!e.scheduledAt),
    )
    if (sort === 'scheduled') list = [...list].sort((a, b) => (a.scheduledAt ?? '9').localeCompare(b.scheduledAt ?? '9'))
    return list
  }, [eps, q, st, fmt, scheduled, sort])

  const filtering = q || st || fmt || scheduled
  const mix = useMemo(() => originMix(eps ?? []), [eps])

  const memoBox = (
      <section className="card">
        <h2>{card ? '직접 메모, 또는 링크 저장' : '있었던 일 한두 문장, 또는 링크'}</h2>
        <p className="muted small">글을 쓰면 소재 메모로, 게시물 링크를 붙이면 레퍼런스로 저장해요.</p>
        <form
          className="memo-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!link) save(memo)
          }}
        >
          <label className="sr-only" htmlFor="memo">
            소재 메모
          </label>
          <textarea id="memo" rows={3} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={card ? '예) 제미나이에 GIF 만들기 기능이 생김. 무료 사용자도 하루 몇 번까지 되는지 확인해서 정리' : `예) ${SAMPLE}`} />
          {link ? (
            <RefForm
              key={link}
              url={link}
              channel={channel}
              onCancel={() => setMemo('')}
              onExisting={(r) => setOpenRef(r)}
              onSaved={(r) => {
                setMemo('')
                setRefMsg(`@${r.account} 레퍼런스를 저장했어요.`)
                load()
              }}
            />
          ) : (
            <>
          {notionReady && (
            <label className="check">
              <input type="checkbox" checked={toNotion} onChange={(e) => setToNotion(e.target.checked)} /> 노션 에피소드 DB에도 ‘아이디어’로 남기기
            </label>
          )}
          <button type="submit" className="btn primary block" disabled={busy || !memo.trim()}>
            {busy ? '저장 중…' : '소재 저장'}
          </button>
            </>
          )}
        </form>
        {refMsg && !link && <p className="flash">{refMsg}</p>}
        <p className="muted small">
          소재가 막히면{' '}
          <Link className="link" href="/studio/recommend">
            소재 추천 받기
          </Link>
        </p>
        {err && <p className="flash bad">{err}</p>}
      </section>
  )

  const listBox = (
      <section className="card">
        <div className="card-head">
          <h2>{card ? '내 카드뉴스' : '내 인스타툰'}</h2>
          {card && eps && eps.length > 0 && (
            <div className="seg mini" role="group" aria-label="보기">
              <button type="button" className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}>
                보드
              </button>
              <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
                목록
              </button>
            </div>
          )}
          <span className="muted small">{eps ? `${filtered.length}/${eps.length}편` : '불러오는 중…'}</span>
        </div>
        {card && view === 'board' && eps && eps.length > 0 && <CardBoard eps={filtered} />}
        {!(card && view === 'board') && mix.total > 0 && (
          <div className="mix" title="처음엔 검증된 레퍼런스 7~8 : 내 이야기 2~3 정도가 빨리 자라요">
            <div className="mix-bar" aria-hidden>
              <span style={{ width: `${(mix.fromRef / mix.total) * 100}%` }} />
              <span style={{ width: `${(mix.own / mix.total) * 100}%` }} />
            </div>
            <span className="muted small">
              최근 30일 새 소재 {mix.total}편 — 레퍼런스에서 {mix.fromRef} · 내 이야기 {mix.own} <span className="hint">(성장기 목표 8:2)</span>
            </span>
            <div className="mix-bar role" aria-hidden>
              <span style={{ width: `${(mix.reach / mix.total) * 100}%` }} />
              <span style={{ width: `${(mix.convert / mix.total) * 100}%` }} />
            </div>
            <span className="muted small">
              목적 — 유입용 {mix.reach} · 전환용 {mix.convert}
              {mix.noRole > 0 && <> · 미정 {mix.noRole}</>}
              {mix.reach + mix.convert > 0 && (
                <span className="hint"> (유입 {Math.round((mix.reach / (mix.reach + mix.convert)) * 10)} : 전환 {10 - Math.round((mix.reach / (mix.reach + mix.convert)) * 10)})</span>
              )}
            </span>
          </div>
        )}
        {eps && eps.length > 0 && !(card && view === 'board') && (
          <div className="filters">
            <input type="search" aria-label="제목·원문·태그 검색" placeholder="제목·원문·태그 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="상태" value={st} onChange={(e) => setSt(e.target.value as Status | '')}>
              <option value="">모든 상태</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select aria-label="형식" value={fmt} onChange={(e) => setFmt(e.target.value as Format | '')}>
              <option value="">모든 형식</option>
              <option value="single">한컷</option>
              <option value="four">4컷</option>
              <option value="captions">컷자막형</option>
            </select>
            <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'scheduled')}>
              <option value="updated">최근 수정순</option>
              <option value="scheduled">게시 예정순</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={scheduled} onChange={(e) => setScheduled(e.target.checked)} /> 게시 예정일 있는 것만
            </label>
          </div>
        )}

        {eps && eps.length === 0 && card && <p className="muted small">아직 만든 카드뉴스가 없어요. 위에 주제를 한 줄 적고 ‘카드뉴스 만들기’를 눌러 보세요.</p>}
        {eps && eps.length === 0 && !card && (
          <div className="empty-box">
            <p className="muted small">아직 만든 인스타툰이 없어요. 위에 있었던 일을 적고 ‘인스타툰 만들기’를 눌러 보세요. 단계를 하나씩 따라가 보고 싶다면 예시로 체험할 수 있어요.</p>
            <button type="button" className="btn" disabled={busy} onClick={() => save(SAMPLE, { isSample: true, title: `[샘플] ${SAMPLE.slice(0, 22)}…`, titleIsAuto: false })}>
              예시로 체험하기
            </button>
          </div>
        )}
        {eps && eps.length > 0 && filtered.length === 0 && (
          <div className="empty-box">
            <p className="muted small">조건에 맞는 소재가 없어요.</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setQ('')
                setSt('')
                setFmt('')
                setScheduled(false)
              }}
            >
              필터 초기화
            </button>
          </div>
        )}

        {!(card && view === 'board') && <ul className="ep-list">
          {filtered.map((e) => (
            <li key={e.id} className="ep-card">
              <Link href={`/studio/work/${e.id}?stage=${e.stage}`} className="ep-item">
                <span className="ep-title">
                  {e.isSample && <span className="tag warn">샘플</span>} {e.title}
                </span>
                <span className="muted small clamp">{e.originalMemo}</span>
                <span className="ep-meta">
                  <span className={`status s-${e.status}`}>{STATUS_LABEL[e.status]}</span>
                  {e.queue && <span className={`q-tag q-${e.queue}`}>대기 목록 · {QUEUE_LABEL[e.queue]}</span>}
                  {e.contentType === 'cardnews' && <span className="tag good">카드뉴스</span>}
                  {e.contentType !== 'cardnews' && <span className="tag">{FORMAT_LABEL[e.format]}</span>}
                  {e.hookId && <span className="tag hot">후킹 {e.hookId}</span>}
                  {!!e.referenceIds?.length && <span className="tag">레퍼런스 {e.referenceIds.length}</span>}
                  {e.tags.slice(0, 4).map((t) => (
                    <span key={t} className="tag">
                      #{t}
                    </span>
                  ))}
                  {e.notionPageId && <span className="tag good">노션 연결</span>}
                  {e.needsReview && <span className="tag warn">재확인 필요</span>}
                  {e.scheduledAt && <span className="tag">📅 {fmtDate(e.scheduledAt)}</span>}
                  <span className="muted small">수정 {fmtDateTime(e.updatedAt)}</span>
                </span>
              </Link>
              <div className="ep-actions">
                <Link className="btn small" href={`/studio/work/${e.id}?stage=${e.stage}`}>
                  이어서 작업
                </Link>
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => {
                    const cur = await getEpisode(e.id)
                    if (cur) await toggleHold(cur)
                    load()
                  }}
                >
                  {e.status === 'on_hold' ? '보류 해제' : '보류'}
                </button>
                <button type="button" className="btn small ghost danger-text" onClick={() => setDel(e)}>
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>}
      </section>
  )

  const refsBox = (
      <section className="card" id="refs">
        <div className="card-head">
          <h2>레퍼런스 보드</h2>
          <span className="muted small">{refs ? `${rf.list.length}/${refs.length}개` : '불러오는 중…'}</span>
        </div>
        {refs && refs.length === 0 && <p className="muted small">참고할 게시물 링크를 위 입력칸에 붙여넣으면 여기에 모여요.</p>}
        {refs && refs.length > 0 && rf.controls}
        {refs && refs.length > 0 && rf.list.length === 0 && (
          <div className="empty-box">
            <p className="muted small">조건에 맞는 레퍼런스가 없어요.</p>
            <button type="button" className="btn" onClick={rf.reset}>
              필터 초기화
            </button>
          </div>
        )}
        <ul className="ref-grid">
          {rf.list.map((r) => (
            <RefCard key={r.id} r={r} proven={rf.proven(r)} onOpen={() => setOpenRef(r)} />
          ))}
        </ul>
      </section>
  )

  return (
    <>
      <header className="sub-top">
        <h1>{card ? '어쩌다 발견 작업' : '작업'}</h1>
        <SaveIndicator />
      </header>

      {card ? (
        <>
          <QuickMake key="card" aiReady={aiReady} imageReady={imageReady} onChange={load} />
          <HomeFold id="ideas" title="주제가 없다면" desc="AI가 오늘 소식·내 자료에서 주제를 골라 드려요">
            <CarouselMaker refs={refs} aiReady={aiReady} onChange={load} />
          </HomeFold>
          {listBox}
          <HomeFold id="more" title="더 많은 도구" desc="메모·링크 저장 · 여러 편 예약 · 매일 자동 · 참고 게시물 모음" openOnHash="#refs">
            {memoBox}
            <QueueBox eps={eps} aiReady={aiReady} onChange={load} />
            {refsBox}
          </HomeFold>
        </>
      ) : (
        <>
          <QuickMake key="toon" kind="toon" aiReady={aiReady} imageReady={imageReady} onChange={load} />
          {listBox}
          <HomeFold id="toon-more" title="더 많은 도구" desc="메모·링크 저장 · 노션 아이디어 · 참고 게시물 모음" openOnHash="#refs">
            {memoBox}
            {notionReady && <NotionIdeas eps={eps} onImported={load} />}
            {refsBox}
          </HomeFold>
        </>
      )}

      {openRef && (
        <RefDetail
          r={openRef}
          onClose={() => setOpenRef(undefined)}
          footer={
            <>
              <button type="button" className="btn ghost danger-text" onClick={() => (setDelRef(openRef), setOpenRef(undefined))}>
                삭제
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  const r = openRef
                  const first = r.caption.split('\n').map((x) => x.trim()).find(Boolean)?.slice(0, 80)
                  const seed = r.take || r.note || (first ? `@${r.account} 게시물: ${first}` : `@${r.account} 게시물 참고`)
                  // 카드뉴스: 게시물 내용(장별 글자·캡션)을 '기사 읽기'에 넣어 장 구성이 제목만 보고 쓰지 않게 한다
                  save(seed, { referenceIds: [r.id], ...(card ? refArticles(r) : {}) })
                }}
              >
                이 소재로 에피소드 만들기
              </button>
            </>
          }
        >
          <RefLab
            r={openRef}
            channel={channel}
            aiReady={aiReady}
            busy={busy}
            onSaved={load}
            onCreate={async (v) => {
              const latest = async () => (await listReferences()).find((x) => x.id === openRef.id) ?? openRef
              const r = await latest()
              await save(variantMemo(v), { referenceIds: [r.id], notes: variantNotes(r, v), hookText: v.hook || undefined, title: v.title, titleIsAuto: false }, async (ep) => {
                const cur = await latest()
                await updateReference({ ...cur, variants: (cur.variants ?? []).map((x) => (x.id === v.id ? { ...x, answer: v.answer, episodeId: ep.id } : x)) })
              })
            }}
          />
          <SimilarFinder key={openRef.id} r={openRef} aiReady={aiReady} channel={channel} onSaved={load} />
        </RefDetail>
      )}

      {delRef && (
        <Modal
          title="레퍼런스 삭제"
          onClose={() => setDelRef(undefined)}
          footer={
            <button
              type="button"
              className="btn danger"
              onClick={async () => {
                await deleteReference(delRef.id)
                setDelRef(undefined)
                load()
              }}
            >
              삭제하기
            </button>
          }
        >
          <p>
            <b>@{delRef.account}</b> 레퍼런스를 삭제할까요? 연결된 에피소드에서도 빠지고 되돌릴 수 없어요.
          </p>
        </Modal>
      )}

      {del && (
        <Modal
          title="소재 삭제"
          onClose={() => setDel(undefined)}
          footer={
            <button
              type="button"
              className="btn danger"
              onClick={async () => {
                await deleteEpisode(del.id)
                setDel(undefined)
                load()
              }}
            >
              삭제하기
            </button>
          }
        >
          <p>
            <b>“{del.title}”</b>을(를) 삭제할까요? 원문·콘티·첨부 이미지·반응 기록이 이 브라우저에서 모두 지워지고 되돌릴 수 없어요.
          </p>
          {del.notionPageId && <Notice>노션 에피소드 행은 지우지 않아요.</Notice>}
        </Modal>
      )}
    </>
  )
}

/** 첫 화면에서 접어 두는 묶음. 펼친 상태는 이 브라우저에 기억한다 */
function HomeFold({ id, title, desc, openOnHash, children }: { id: string; title: string; desc: string; openOnHash?: string; children: ReactNode }) {
  const key = `home-fold-${id}`
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const byHash = () => !!openOnHash && location.hash === openOnHash
    setOpen(localStorage.getItem(key) === '1' || byHash())
    const onHash = () => byHash() && setOpen(true)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [key, openOnHash])
  return (
    <details
      className="home-fold"
      open={open}
      onToggle={(e) => {
        const o = e.currentTarget.open
        setOpen(o)
        try {
          localStorage.setItem(key, o ? '1' : '0')
        } catch {
          /* 기억 못 해도 동작 */
        }
      }}
    >
      <summary>
        <b>{title}</b> <span className="muted small">{desc}</span>
      </summary>
      <div className="home-fold-body">{children}</div>
    </details>
  )
}
