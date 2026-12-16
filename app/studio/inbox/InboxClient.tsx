'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { applyPanelDraft, createEpisode, getEpisode, newPublication, savePublication } from '@/lib/work/repo'
import { inboxMemo, parseInbox, type InboxBlock, type InboxDoc } from '@/lib/work/inboxParse'
import { makeCandidates } from '@/lib/work/cardTitles'
import { fmtDateTime } from '@/lib/work/format'
import { Notice } from '../work/_c/ui'
import { inboxGet, inboxList, inboxMarkMade } from './actions'

interface Item {
  id: string
  url: string
  title: string
  status: string
  rights: string
  dup: string
  route: string
  cute: string
  animal: string
  source: string
  link: string
  instagram: string
  photo: string
  memo: string
  fact: boolean
  planned: string | null
  studioId: string
  collected: string
}

const STATUSES = ['수집됨', '선정', '제작 중', '발행 완료', '보류']
const RIGHTS = ['확인 전', '공식 사용 허용', '재현 일러스트', '사용 불가']
const ROUTES = ['뮤즈', 'GPT', '직접']
const DUPS = ['새 소재', '이미 발행', '일부러 재발행']

/** 사진 이용권별 안내 (실제 사진은 허락·라이선스가 있을 때만) */
const RIGHTS_NOTE: Record<string, { kind: 'ok' | 'info' | 'warn'; text: string }> = {
  '공식 사용 허용': { kind: 'ok', text: '원본 사진을 써도 돼요. ‘원본 사진’ 주소에서 받아 이미지 단계에서 장마다 첨부하고, 출처를 꼭 표기하세요.' },
  '재현 일러스트': { kind: 'info', text: '실제 사진 대신 그림으로 만들어요. 이미지 단계에서 Gemini로 장마다 그릴 수 있어요.' },
  '확인 전': { kind: 'warn', text: '사진 권리를 아직 확인하지 않았어요. 허락이나 라이선스를 받기 전에는 실제 사진을 게시하지 마세요.' },
  '사용 불가': { kind: 'warn', text: '실제 사진은 쓸 수 없어요. 그림으로 만들어 주세요.' },
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * 소재 수집함: 노션 '동물뉴스 수집함'을 PC에서 훑고 골라 카드뉴스로 만든다.
 * 폰에서는 노션 앱 공유 메뉴로 이 DB에 저장한다 (어느 기기에서 열어도 같은 목록).
 */
export default function InboxClient({ ready }: { ready: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState('')
  const [st, setSt] = useState('')
  const [rights, setRights] = useState('')
  const [route, setRoute] = useState('')
  const [dup, setDup] = useState('')
  const [hideDone, setHideDone] = useState(true)
  const [sel, setSel] = useState<string>()

  const load = useCallback(async () => {
    if (!ready) return
    setLoading(true)
    const r = await inboxList()
    setLoading(false)
    if ('error' in r && r.error) setErr(r.error)
    else {
      setErr('')
      setItems((r as { items: Item[] }).items)
    }
  }, [ready])

  useEffect(() => {
    load()
    // 폰에서 저장하고 PC로 돌아왔을 때 다시 불러오기
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  const list = useMemo(() => {
    if (!items) return []
    const t = q.trim().toLowerCase()
    return items.filter(
      (x) =>
        (!t || [x.title, x.animal, x.source, x.memo, x.link, x.instagram].some((v) => v.toLowerCase().includes(t))) &&
        (!st || x.status === st) &&
        (!rights || x.rights === rights) &&
        (!route || x.route === route) &&
        (!dup || x.dup === dup) &&
        (!hideDone || !['발행 완료', '보류'].includes(x.status) || x.status === st),
    )
  }, [items, q, st, rights, route, dup, hideDone])

  const current = items?.find((x) => x.id === sel)

  if (!ready)
    return (
      <section className="card">
        <h1>소재 수집함</h1>
        <Notice kind="warn">노션 연결(NOTION_TOKEN)이 없어 수집함을 불러올 수 없어요.</Notice>
      </section>
    )

  return (
    <>
      <header className="sub-top">
        <h1>소재 수집함</h1>
        <button type="button" className="btn small" disabled={loading} onClick={load}>
          {loading ? '불러오는 중…' : '새로고침'}
        </button>
      </header>
      <p className="muted small">
        노션 ‘동물뉴스 수집함’이에요. 폰에서는 노션 앱 공유 메뉴로 링크를 이 DB에 저장하고, 여기서 골라 카드뉴스로 만들어요.
      </p>
      {err && (
        <Notice kind="error">
          불러오지 못했어요: {err}
          {/could not find|object_not_found|restricted|unauthorized/i.test(err) && (
            <span className="small"> — 노션에서 ‘동물뉴스 수집함’(또는 ‘콘텐츠 스튜디오’) 페이지 오른쪽 위 ••• → 연결 → ‘뚜구리 스튜디오’를 추가해 주세요.</span>
          )}
          {/fetch failed|ENOTFOUND|ECONNRESET|timeout/i.test(err) && <span className="small"> — 노션 서버에 닿지 못했어요. 잠시 뒤 새로고침해 주세요.</span>}
        </Notice>
      )}

      <div className="filters inbox-filters">
        <input type="search" aria-label="제목·동물·출처·메모 검색" placeholder="제목·동물·출처·메모 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <Pick label="발행 상태" value={st} options={STATUSES} onChange={setSt} />
        <Pick label="사진 이용권" value={rights} options={RIGHTS} onChange={setRights} />
        <Pick label="수집경로" value={route} options={ROUTES} onChange={setRoute} />
        <Pick label="중복 확인" value={dup} options={DUPS} onChange={setDup} />
        <label className="check">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> 발행 완료·보류 숨기기
        </label>
      </div>

      <div className={`inbox-grid ${current ? 'has-detail' : ''}`}>
        <section className="card inbox-list" aria-label="소재 목록">
          <div className="card-head">
            <h2>소재</h2>
            <span className="muted small">{items ? `${list.length}/${items.length}개` : err ? '목록 없음' : '불러오는 중…'}</span>
          </div>
          {items && list.length === 0 && <p className="muted small">조건에 맞는 소재가 없어요.</p>}
          <ol className="inbox-rows">
            {list.map((x) => (
              <li key={x.id}>
                <button type="button" className={`inbox-row ${x.id === sel ? 'on' : ''}`} onClick={() => setSel(x.id)} aria-pressed={x.id === sel}>
                  <span className="inbox-title">{x.title}</span>
                  <span className="inbox-sub small muted">
                    {[x.animal, x.source || host(x.link || x.instagram), fmtDateTime(x.collected)].filter(Boolean).join(' · ')}
                  </span>
                  <span className="inbox-tags">
                    {x.status && <span className={`tag st-${x.status.replace(/\s/g, '')}`}>{x.status}</span>}
                    {x.rights && <span className={`tag ${x.rights === '공식 사용 허용' ? 'good' : x.rights === '확인 전' || x.rights === '사용 불가' ? 'warn' : ''}`}>📷 {x.rights}</span>}
                    {x.dup === '이미 발행' && <span className="tag bad">이미 발행</span>}
                    {x.cute && <span className="tag">{x.cute}</span>}
                    {x.studioId && <span className="tag good">스튜디오 연결</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
        {current && <Detail key={current.id} item={current} onClose={() => setSel(undefined)} onChanged={load} />}
      </div>
    </>
  )
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}: 전체</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )
}

function Detail({ item, onClose, onChanged }: { item: Item; onClose: () => void; onChanged: () => void }) {
  const router = useRouter()
  const [doc, setDoc] = useState<InboxDoc>()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<'yes' | 'no' | 'none'>('none')

  useEffect(() => {
    let alive = true
    inboxGet(item.id).then((r) => {
      if (!alive) return
      if ('error' in r && r.error) setErr(r.error)
      else setDoc(parseInbox((r as { blocks: InboxBlock[] }).blocks))
    })
    if (item.studioId) getEpisode(item.studioId).then((e) => alive && setLocal(e ? 'yes' : 'no'), () => alive && setLocal('no'))
    return () => {
      alive = false
    }
  }, [item.id, item.studioId])

  async function make() {
    if (!doc) return
    if (local === 'yes' && !confirm('이 소재로 만든 편이 이 브라우저에 이미 있어요. 그래도 새로 하나 더 만들까요?')) return
    setBusy(true)
    setErr('')
    try {
      const slides = doc.slides
      const hook = slides[0]?.item.scene.trim()
      const links = [
        item.link && { id: crypto.randomUUID(), url: item.link, note: '수집함 링크' },
        item.instagram && { id: crypto.randomUUID(), url: item.instagram, note: '인스타그램 게시물 (1차 출처 아님 — 원래 기사 확인)' },
        item.photo && { id: crypto.randomUUID(), url: item.photo, note: `원본 사진 · 사진 이용권: ${item.rights || '확인 전'}` },
        { id: crypto.randomUUID(), url: item.url, note: '노션 수집함 페이지' },
      ].filter((x): x is { id: string; url: string; note: string } => !!x)
      const ep = await createEpisode(inboxMemo({ ...item, rights: item.rights, notionUrl: item.url }, doc), {
        contentType: 'cardnews',
        title: item.title.slice(0, 60),
        titleIsAuto: false,
        stage: slides.length ? 'panels' : 'source',
        links,
        notes: doc.designNotes.length ? `디자인 메모 (수집함)\n${doc.designNotes.map((d) => `- ${d}`).join('\n')}` : '',
        ...(slides.length ? { cardCount: slides.length } : {}),
        ...(hook ? { hookText: hook.replace(/\n/g, ' '), titleCandidates: makeCandidates([hook], 'idea') } : {}),
        inboxPageId: item.id,
        photoRights: item.rights || '확인 전',
      })
      // 장 문구는 페이지에 적힌 그대로 (AI 없이)
      if (slides.length) await applyPanelDraft(ep.id, slides.map((s) => s.item), 'replace', '노션 수집함에서 가져오기', 0)
      if (doc.caption || doc.hashtags.length) await savePublication({ ...newPublication(ep.id, 0), caption: doc.caption, hashtags: doc.hashtags, includeHashtags: true })
      // 노션: 스튜디오 편 ID + (수집됨·선정이면) 제작 중. 실패해도 편은 이미 만들어졌으니 알리기만
      const r = await inboxMarkMade(item.id, ep.id)
      if ('error' in r && r.error) sessionStorage.setItem('work-flash', `편은 만들었지만 노션 수집함 상태를 바꾸지 못했어요: ${r.error}`)
      onChanged()
      router.push(`/studio/work/${ep.id}${slides.length ? '?stage=panels' : ''}`)
    } catch (e) {
      setErr(`만들지 못했어요: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  const note = RIGHTS_NOTE[item.rights || '확인 전']
  return (
    <section className="card inbox-detail" aria-label="소재 상세">
      <div className="card-head">
        <h2>{item.title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose} aria-label="상세 닫기">
          ✕
        </button>
      </div>
      <dl className="inbox-props small">
        {item.animal && (
          <>
            <dt>동물</dt>
            <dd>{item.animal}</dd>
          </>
        )}
        {item.source && (
          <>
            <dt>출처</dt>
            <dd>{item.source}</dd>
          </>
        )}
        <dt>상태</dt>
        <dd>
          {item.status || '—'} · 팩트체크 {item.fact ? '완료' : '전'}
          {item.dup && ` · ${item.dup}`}
        </dd>
        {item.memo && (
          <>
            <dt>메모</dt>
            <dd className="pre">{item.memo}</dd>
          </>
        )}
      </dl>
      <div className="row-inline wraps">
        {item.link && (
          <a className="btn small" href={item.link} target="_blank" rel="noreferrer noopener">
            원문 열기
          </a>
        )}
        {item.instagram && (
          <a className="btn small" href={item.instagram} target="_blank" rel="noreferrer noopener">
            인스타그램
          </a>
        )}
        {item.photo && (
          <a className="btn small" href={item.photo} target="_blank" rel="noreferrer noopener">
            원본 사진
          </a>
        )}
        <a className="btn small" href={item.url} target="_blank" rel="noreferrer noopener">
          노션에서 열기
        </a>
      </div>
      {note && <Notice kind={note.kind === 'ok' ? 'ok' : note.kind === 'warn' ? 'warn' : 'info'}>📷 {item.rights || '확인 전'} — {note.text}</Notice>}
      {item.instagram && !item.link && <p className="hint">인스타그램 게시물은 1차 출처가 아니에요. 원래 기사 링크를 노션 ‘링크’ 칸에 넣어 두면 사실 확인이 쉬워요.</p>}

      {err && <Notice kind="error">{err}</Notice>}
      {!doc && !err && <p className="muted small">페이지 내용 읽는 중…</p>}
      {doc && (
        <>
          <h3 className="small">{doc.slides.length ? `장 구성 ${doc.slides.length}장 (페이지에 적힌 그대로 옮겨요)` : '장 구성이 아직 없어요'}</h3>
          {doc.slides.length > 0 ? (
            <ol className="inbox-slides small">
              {doc.slides.map((s) => (
                <li key={s.no}>
                  <b className="pre">{s.item.scene || '(제목 없음)'}</b>
                  {s.label && <span className="muted"> · {s.label}</span>}
                  {s.item.narration && <div className="pre muted">{s.item.narration}</div>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">만들면 원문 메모만 담긴 편이 생기고, 장 구성 단계에서 AI로 뽑거나 직접 쓸 수 있어요.</p>
          )}
          {doc.caption && (
            <details className="small">
              <summary>캡션</summary>
              <p className="pre">{doc.caption}</p>
              {doc.hashtags.length > 0 && <p className="muted">{doc.hashtags.map((t) => `#${t}`).join(' ')}</p>}
            </details>
          )}
          {local === 'yes' && (
            <Notice kind="ok">
              이 소재로 만든 편이 이 브라우저에 있어요.{' '}
              <a className="link" href={`/studio/work/${item.studioId}`}>
                편 열기
              </a>
            </Notice>
          )}
          {local === 'no' && <Notice kind="info">이 소재는 다른 PC나 브라우저에서 이미 만든 적이 있어요(편 ID {item.studioId.slice(0, 8)}…). 작업 중인 편은 만든 브라우저에만 저장돼요.</Notice>}
          <button type="button" className="btn primary block" disabled={busy} onClick={make}>
            {busy ? '만드는 중…' : local === 'yes' ? '새로 하나 더 만들기' : `카드뉴스로 만들기${doc.slides.length ? ` (${doc.slides.length}장)` : ''}`}
          </button>
          <p className="hint">만든 편(장 구성·그림·PNG)은 이 PC 브라우저에 저장돼요. 노션에는 ‘스튜디오 편 ID’와 ‘제작 중’ 상태만 남겨요.</p>
        </>
      )}
    </section>
  )
}
