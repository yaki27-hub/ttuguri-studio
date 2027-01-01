'use client'

import { useEffect, useRef, useState } from 'react'
import { CARD_INTRO, cleanupOrphanAssets, defaultCardNews, defaultSettings, deleteAssetIfUnused, getSettings, newPanel, putAsset, saveSettings } from '@/lib/work/repo'
import { cardSettings, cardSystem } from '@/lib/work/cards'
import { cardGenPrompt } from '@/lib/work/imagegen'

import { IMAGE_MEMO_FIELDS, RATIO_LABEL, buildSystem } from '@/lib/work/prompts'
import { saver } from '@/lib/work/saver'
import { fmtDateTime } from '@/lib/work/format'
import type { CardDesign, CardHost, CharacterSettings, Ratio } from '@/lib/work/types'
import { ANIMAL_SERIES, CARD_DESIGN_LABEL, CREAM_INTRO, CREAM_STYLE, EPISODE_DESIGNS, MINT_STYLE, SEODANG_BRAND, SEODANG_STYLE, ANIMAL_NAME, HOST_LABEL, applySeodang, brandOf, designOf, hostOf, isDark, usesBrand } from '@/lib/work/cardDesign'
import { AssetImage, CopyButton, Field, FilePick, Lightbox, ListField, Notice } from './ui'
import { BackupButtons, SaveIndicator } from './Backup'
import ArtGuideSettings from './ArtGuideSettings'
import { CharacterSheetBox, PromptBlockSettings } from './CharacterSheet'

interface Env {
  ai: { provider: string; ready: boolean; model: string }
  image?: { ready: boolean; model: string }
  notion: { ready: boolean }
  instagram: { ready: boolean; expires: string; daysLeft: number | null; since: string }
  instagramCard: { ready: boolean; expires: string; daysLeft: number | null; since: string; tokenVar: string }
  cron: boolean
  password: boolean
}

export default function SettingsClient({ env, channel = 'toon' }: { env: Env; channel?: 'toon' | 'card' }) {
  const card = channel === 'card'
  const [s, setS] = useState<CharacterSettings>()
  const ref = useRef<CharacterSettings>(undefined)
  const [big, setBig] = useState<string>()
  const [usage, setUsage] = useState('')
  const [msg, setMsg] = useState('')

  const load = () =>
    getSettings().then((x) => {
      ref.current = x
      setS(x)
    })
  useEffect(() => {
    load()
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined && e.quota) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)}MB 사용 / 약 ${(e.quota / 1024 / 1024 / 1024).toFixed(1)}GB 가능`)
    })
  }, [])

  if (!s) return <p className="muted small">불러오는 중…</p>

  const edit = (patch: Partial<CharacterSettings>, immediate = false) => {
    const next = { ...ref.current!, ...patch }
    ref.current = next
    setS(next)
    saver.schedule(
      'settings',
      async () => {
        const saved = await saveSettings(ref.current!)
        ref.current = { ...ref.current!, revision: saved.revision, updatedAt: saved.updatedAt }
        setS(ref.current)
      },
      immediate ? 0 : 700,
    )
  }

  const days = env.instagram.daysLeft

  return (
    <div className="stack">
      <header className="sub-top">
        <h1>설정</h1>
        <SaveIndicator />
      </header>

      {!card && (
        <>
      <section className="card">
        <div className="card-head">
          <h2>인스타툰 캐릭터 · 작품</h2>
          <span className="muted small">{s.revision ? `r${s.revision} · ${fmtDateTime(s.updatedAt)}` : '기본값 (아직 저장 전)'}</span>
        </div>
        <p className="muted small">여기 적은 내용이 인스타툰 AI 요청과 복사용 프롬프트의 지시문이 돼요 — 소재 추천·콘티·이미지. 카드뉴스는 아래 ‘카드뉴스’ 설정을 따로 써요. 이미 확정한 에피소드에는 소급 적용하지 않아요.</p>
        <Notice kind="warn">
          예전 AI 지시문에는 “회사 일과 개인 프로젝트를 병행하는 직장인 두더지 (회사 9to6, 내 일 6to12)”라고 되어 있었고, 새 브리프에는 “여러 회사에서 일한 프리랜서 디자이너의 실화”로 되어 있어요. 아래 소개를 맞는 쪽으로 고쳐 주세요.
        </Notice>
        <div className="grid2">
          <Field label="캐릭터 이름" single value={s.characterName} onChange={(v) => edit({ characterName: v })} />
          <Field label="툰 이름" single value={s.seriesName} onChange={(v) => edit({ seriesName: v })} />
        </div>
        <Field label="소개 · 캐릭터 설정" value={s.introduction} rows={3} onChange={(v) => edit({ introduction: v })} />
        <Field label="말투 · 연출 규칙" value={s.voiceRules} rows={4} onChange={(v) => edit({ voiceRules: v })} />
        <Field label="금지사항 (한 줄에 하나)" value={s.prohibitions} rows={5} onChange={(v) => edit({ prohibitions: v })} />
        <Field
          label="그림체 · 이미지 제작 메모"
          value={s.styleNotes}
          rows={3}
          onChange={(v) => edit({ styleNotes: v })}
          hint={/4:5[^\n]*고정/.test(s.styleNotes) ? '‘4:5 고정’ 문구가 있어요. 화면 비율은 이제 아래 ‘이미지 제작 기본값’과 편마다의 콘티에서 정하니 이 문구는 지우는 걸 권해요.' : undefined}
        />
        <ListField label="반복 표현" value={s.recurringExpressions} onChange={(v) => edit({ recurringExpressions: v })} placeholder="쉼표로 구분" />
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            if (!confirm('캐릭터 설정을 기본값으로 되돌릴까요? 레퍼런스 이미지는 유지돼요.')) return
            const d = defaultSettings()
            edit({ ...d, revision: s.revision, referenceAssetIds: s.referenceAssetIds, createdAt: s.createdAt, cardnews: s.cardnews, topics: s.topics, watchlist: s.watchlist }, true)
          }}
        >
          기본값으로 되돌리기
        </button>
      </section>

      <section className="card">
        <h2>이미지 제작 기본값</h2>
        <p className="muted small">새 콘티의 ‘이미지 제작 메모’ 처음 값이에요. 편마다 콘티 단계에서 따로 바꿀 수 있고, 콘티 문서 복사·장면 설명에 표로 들어가요.</p>
        <div className="memo-grid">
          <div className="field">
            <label htmlFor="def-ratio">화면 비율</label>
            <select id="def-ratio" value={s.imageDefaults.ratio} onChange={(e) => edit({ imageDefaults: { ...s.imageDefaults, ratio: e.target.value as Ratio } })}>
              {Object.entries(RATIO_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {IMAGE_MEMO_FIELDS.map((f) => (
            <Field key={f.k} label={f.label(s)} single value={s.imageDefaults[f.k]} placeholder={f.placeholder} onChange={(v) => edit({ imageDefaults: { ...s.imageDefaults, [f.k]: v } })} />
          ))}
        </div>
      </section>

      <ArtGuideSettings s={s} edit={edit} />

      <CharacterSheetBox s={s} edit={edit} imageReady={!!env.image?.ready} />

      <section className="card">
        <h2>캐릭터 레퍼런스</h2>
        {s.referenceAssetIds.length === 0 ? (
          <p className="muted small">등록 전이에요. 등록 전에는 AI가 외형을 새로 정하지 않도록 지시해요.</p>
        ) : (
          <p className="muted small">{s.referenceAssetIds.length}장 등록 · Gemini 컷 생성에는 앞에서부터 4장까지 자동으로 첨부돼요{s.sheetAssetId && s.referenceAssetIds[0] === s.sheetAssetId ? ' (첫 장 = 캐릭터 시트)' : ''}. 다른 도구(Higgsfield 등)에는 직접 첨부해 주세요.</p>
        )}
        <div className="thumbs">
          {s.referenceAssetIds.map((a) => (
            <div key={a} className="thumb-item">
              <AssetImage id={a} alt="캐릭터 레퍼런스" className="thumb-img" onClick={() => setBig(a)} />
              {a === s.sheetAssetId && <span className="tag">캐릭터 시트</span>}
              <button
                type="button"
                className="btn ghost small danger-text"
                onClick={async () => {
                  edit({ referenceAssetIds: s.referenceAssetIds.filter((x) => x !== a), ...(a === s.sheetAssetId ? { sheetAssetId: undefined } : {}) }, true)
                  await saver.flush()
                  await deleteAssetIfUnused(a)
                }}
              >
                빼기
              </button>
            </div>
          ))}
        </div>
        <FilePick
          label="+ 레퍼런스 이미지"
          className="small"
          onFile={async (f) => {
            try {
              const a = await putAsset(f, 'reference')
              edit({ referenceAssetIds: [...ref.current!.referenceAssetIds, a.id] }, true)
            } catch (e) {
              setMsg((e as Error).message)
            }
          }}
        />
        {msg && <p className="error">{msg}</p>}
      </section>

      <PromptBlockSettings s={s} edit={edit} />

      <section className="card">
        <div className="card-head">
          <h2>AI 지시문 미리보기</h2>
          <CopyButton text={() => buildSystem(s)} label="복사" className="small" />
        </div>
        <details>
          <summary className="small">실제로 보내는 공통 지시문 보기</summary>
          <pre className="body-text">{buildSystem(s)}</pre>
        </details>
      </section>

        </>
      )}

      {card && <CardNewsSettingsBox s={s} edit={edit} onBig={setBig} setMsg={setMsg} />}

      <section className="card">
        <h2>연결 상태</h2>
        <p className="muted small">키 값은 서버(Vercel 환경변수)에만 있고 여기에는 있음/없음만 보여요. 바꾼 뒤에는 Vercel에서 Redeploy해야 적용돼요.</p>
        <ul className="checklist">
          <li className={env.ai.ready ? 'ok' : 'bad'}>
            {env.ai.ready ? '✓' : '✕'} AI ({env.ai.provider === 'claude' ? 'Claude' : 'Gemini'}
            {env.ai.model ? ` · ${env.ai.model}` : ' · 모델 자동'}) —{' '}
            {env.ai.ready ? '연결됨' : `${env.ai.provider === 'claude' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY'} 없음. 작업실은 프롬프트 복사로 계속 쓸 수 있어요.`}
            <span className="hint"> AI_PROVIDER 환경변수로 gemini/claude 전환</span>
          </li>
          <li className={env.notion.ready ? 'ok' : 'bad'}>{env.notion.ready ? '✓ 노션 에피소드 DB 연결됨' : '✕ NOTION_TOKEN / NOTION_DATA_SOURCE_ID 없음'}</li>
          <li className={!env.instagram.ready ? 'bad' : days !== null && days <= 14 ? 'warn' : 'ok'}>
            {env.instagram.ready ? '✓' : '✕'} 인스타그램 (뚜구리툰 계정) —{' '}
            {env.instagram.ready
              ? `토큰 만료 ${env.instagram.expires || '미입력'}${days !== null ? ` (${days > 0 ? `${days}일 남음` : '만료됨'})` : ''}${env.instagram.since ? ` · ${env.instagram.since} 이후 게시물` : ''}`
              : 'IG_ACCESS_TOKEN / IG_USER_ID 없음'}
          </li>
          <li className={!env.instagramCard.ready ? 'bad' : env.instagramCard.daysLeft !== null && env.instagramCard.daysLeft <= 14 ? 'warn' : 'ok'}>
            {env.instagramCard.ready ? '✓' : '✕'} 인스타그램 (어쩌다 발견 계정) —{' '}
            {env.instagramCard.ready
              ? `토큰 만료 ${env.instagramCard.expires || '미입력'}${env.instagramCard.daysLeft !== null ? ` (${env.instagramCard.daysLeft > 0 ? `${env.instagramCard.daysLeft}일 남음` : '만료됨'})` : ''}`
              : 'CARD_IG_ACCESS_TOKEN / CARD_IG_USER_ID 없음 (CARD_TOKEN_EXPIRES_AT, CARD_SINCE_DATE 도 함께)'}
          </li>
          <li className={env.cron ? 'ok' : 'bad'}>{env.cron ? '✓ 매일 09:00 자동 동기화 보호값 있음' : '✕ CRON_SECRET 없음'}</li>
        </ul>
        <details>
          <summary className="small">토큰 60일 갱신 방법</summary>
          <ol className="small">
            <li>Meta 액세스 토큰 디버거에 현재 토큰을 넣고 ‘액세스 토큰 확장’</li>
            <li>Vercel → Settings → Environment Variables에서 IG_ACCESS_TOKEN과 TOKEN_EXPIRES_AT 교체</li>
            <li>Deployments → 최신 배포 → Redeploy</li>
          </ol>
        </details>
      </section>

      <section className="card">
        <h2>작업실 데이터 보관</h2>
        <p className="muted small">
          작업실의 원문·콘티·이미지·설정은 지금 쓰는 <b>이 브라우저(이 기기)</b>에만 저장돼요. 다른 기기와 자동으로 맞춰지지 않고, 브라우저의 사이트 데이터를 지우면 사라져요. 정기적으로 백업 ZIP을 받아 두세요. 노션에는 메모·상태·성과만 남아요.
        </p>
        {usage && <p className="small">{usage}</p>}
        <BackupButtons onRestored={load} />
        <button
          type="button"
          className="btn small ghost"
          onClick={async () => {
            const n = await cleanupOrphanAssets()
            setMsg(n ? `어디에도 연결되지 않은 파일 ${n}개를 정리했어요.` : '정리할 파일이 없어요.')
          }}
        >
          연결 안 된 첨부 정리
        </button>
      </section>

      {big && <Lightbox id={big} alt="캐릭터 레퍼런스" onClose={() => setBig(undefined)} />}
    </div>
  )
}

/** 카드뉴스 전용: 계정 소개·이미지 그림체·규칙·그림체 참고 이미지 (뚜구리 설정과 분리) */
function CardNewsSettingsBox({ s, edit, onBig, setMsg }: { s: CharacterSettings; edit: (p: Partial<CharacterSettings>, immediate?: boolean) => void; onBig: (id: string) => void; setMsg: (m: string) => void }) {
  const c = cardSettings(s)
  const set = (patch: Partial<typeof c>, immediate = false) => edit({ cardnews: { ...c, ...patch } }, immediate)
  const sample = () => {
    const p = { ...newPanel('preview', 1), scene: '수정은 2회까지', narration: '횟수를 적지 않으면 수정이 끝없이 이어져요.', productionNotes: '수정 요청 메일이 쌓인 모니터' }
    return cardGenPrompt(p, 1, 5, s, { ...s.imageDefaults, ratio: '4:5' }, c.styleRefIds.length)
  }
  return (
    <section className="card" id="cardnews">
      <div className="card-head">
        <h2>카드뉴스</h2>
        <span className="muted small">뚜구리 설정과 따로 써요</span>
      </div>
      <p className="muted small">카드뉴스의 장 구성·게시 문구·이미지 생성은 인스타툰 캐릭터(뚜구리)와 그림체를 쓰지 않고 여기 값만 써요.</p>
      <div className="field">
        <label htmlFor="cdesign">디자인 템플릿</label>
        <select id="cdesign" value={designOf(c)} onChange={(e) => set({ design: e.target.value as CardDesign }, true)}>
          {(Object.keys(CARD_DESIGN_LABEL) as CardDesign[]).filter((d) => !EPISODE_DESIGNS.includes(d)).map((d) => (
            <option key={d} value={d}>
              {CARD_DESIGN_LABEL[d]}
            </option>
          ))}
        </select>
        <p className="hint">
          {designOf(c) === 'mint'
            ? '모든 장을 4:5로 꽉 채운 민트 배경 광고 사진 위, 아래 35% 여백에 연재 알약·제목(강조는 세이지 형광펜)·본문·해시태그·쪽수를 올려요. 진행자(고양이 또는 선비, 아래에서 골라요)는 인사이트(끝에서 둘째)·마지막 장 그림에만 나오고, 나머지 장은 정보 중심 사물 사진이에요. 이미지 단계의 ‘완성본 PNG 만들기’로 바로 게시 이미지를 만들고, 피그마 플러그인 v8로도 같은 배치를 만들 수 있어요.'
            : designOf(c) === 'cream'
            ? '민트와 같은 배치에 색만 달라요. 크림 바탕(#FAF6F0)에 갈색 글자, 강조는 테라코타 형광펜이에요. 모든 장에 같은 크림색 고양이가 나와요. 장 구성은 9장 공식(표지·공감·핵심 넷·주의·한 장 요약·부탁 하나)을 따라요. 이미지 단계의 ‘완성본 PNG 만들기’로 게시 이미지를 만들어요. 피그마 플러그인에는 이 디자인이 없어요.'
            : designOf(c) === 'eojjeoda'
            ? '표지만 그림 위에 연재 알약·큰 제목·부제가 올라가고, 나머지 장은 그림 없이 어두운 배경에 위아래 청록 선·가운데 알약·제목(둘째 줄 청록)·문단·해시태그·쪽수로 만들어요. 그래서 이미지는 표지 한 장만 만들면 돼요. 피그마 플러그인 v4가 어느 파일에서든 이 배치로 프레임을 만들어요.'
            : designOf(c) === 'master'
            ? '피그마 플러그인을 마스터 파일(어쩌다 발견 · 표지 MASTER)에서 실행하면, 그 파일의 ai_title(그림 있는 장)·page(글만 있는 장·마무리) 컴포넌트를 복제해 글자와 그림만 채워요. 마스터를 고치면 모든 카드에 그대로 반영돼요. 컴포넌트가 없는 파일에서는 AI 서당 배치로 만들어요.'
            : '피그마로 보낼 때 이 배치로 프레임을 만들고, 이미지도 이 배치에 맞는 여백으로 그려요.'}
        </p>
      </div>
      {usesBrand(c) && (
        <>
          <div className="row-inline wraps">
            <Field label="계정 이름 (첫 단어가 청록색)" single value={brandOf(c).name} onChange={(v) => set({ brand: { ...brandOf(c), name: v } })} />
            <Field label="@계정" single value={brandOf(c).handle} onChange={(v) => set({ brand: { ...brandOf(c), handle: v } })} />
          </div>
          <fieldset className="series-box">
            <legend>시리즈 소개</legend>
            <p className="hint">AI가 장 구성·게시 문구를 쓸 때 이 콘셉트와 말투를 따라요. 연재 이름은 피그마 표지에도 들어가요.</p>
            <div className="row-inline wraps">
              <Field label="연재 이름 (예: 어쩌다 발견)" single value={brandOf(c).series} onChange={(v) => set({ brand: { ...brandOf(c), series: v } })} />
              <Field label="시리즈 제목" single value={brandOf(c).seriesTitle ?? ''} onChange={(v) => set({ brand: { ...brandOf(c), seriesTitle: v } })} />
            </div>
            <Field label="한 줄 태그라인" single value={brandOf(c).tagline ?? ''} onChange={(v) => set({ brand: { ...brandOf(c), tagline: v } })} />
            <Field label="소개" value={brandOf(c).about ?? ''} rows={2} onChange={(v) => set({ brand: { ...brandOf(c), about: v } })} />
            {brandOf(c).series !== SEODANG_BRAND.series && (
              <button type="button" className="btn small" onClick={() => set({ brand: { ...brandOf(c), ...SEODANG_BRAND, ...(hostOf(c) === 'cat' ? ANIMAL_SERIES : {}), name: brandOf(c).name, handle: brandOf(c).handle } }, true)}>
                {hostOf(c) === 'cat' ? '‘어쩌다 발견 · 세상에 이런 동물이’로 채우기' : '‘어쩌다 발견 · 조선에서 왔더니’로 채우기'}
              </button>
            )}
          </fieldset>
          {(() => {
            // 진행자가 고양이인데 글에 선비·AI 얘기가 남아 있으면 동물 뉴스 기본 글로 한 번에 바꾸게 한다
            if (hostOf(c) !== 'cat') return null
            const b = brandOf(c)
            const old = /선비|조선|AI|인공지능/
            const cream = designOf(c) === 'cream'
            const left = [
              old.test([b.seriesTitle, b.tagline, b.about].join(' ')) && '시리즈 소개',
              !cream && old.test(c.intro) && '계정 소개',
              designOf(c) === 'mint' && old.test(c.imageStyle) && '이미지 그림체',
            ].filter(Boolean) as string[]
            if (!left.length) return null
            return (
              <Notice kind="warn">
                {left.join(', ')}에 선비·AI 얘기가 남아 있어요. 동물 뉴스 기본 글로 바꾸면 지금 적힌 글은 덮어써요. 계정 이름과 @계정은 그대로 둬요.{' '}
                <button
                  type="button"
                  className="btn small"
                  onClick={() =>
                    set(
                      {
                        brand: { ...b, ...ANIMAL_SERIES },
                        ...(!cream && old.test(c.intro) ? { intro: CARD_INTRO } : {}),
                        ...(designOf(c) === 'mint' && old.test(c.imageStyle) ? { ...MINT_STYLE } : {}),
                      },
                      true,
                    )
                  }
                >
                  동물 뉴스 글로 채우기
                </button>
              </Notice>
            )
          })()}
          {designOf(c) === 'cream' && (c.imageStyle !== CREAM_STYLE.imageStyle || c.intro !== CREAM_INTRO) && (
            <Notice>
              계정 소개·그림체·규칙이 크림 고양이 판과 달라요. 지금 적힌 글은 덮어써요.{' '}
              <button type="button" className="btn small" onClick={() => set({ ...CREAM_STYLE, intro: CREAM_INTRO }, true)}>
                크림 고양이 판으로 채우기
              </button>
            </Notice>
          )}
          {designOf(c) === 'mint' && c.imageStyle !== MINT_STYLE.imageStyle && (
            <Notice>
              그림체·규칙이 민트 콘셉트 기본값과 달라요.{' '}
              <button type="button" className="btn small" onClick={() => set({ ...MINT_STYLE }, true)}>
                민트 콘셉트 그림체로 채우기
              </button>
            </Notice>
          )}
          {isDark(c) && c.imageStyle !== SEODANG_STYLE.imageStyle && (
            <Notice>
              그림체·규칙이 먹색 서당 스타일과 달라요.{' '}
              <button type="button" className="btn small" onClick={() => set(applySeodang(c), true)}>
                먹색 서당 그림체로 채우기
              </button>
            </Notice>
          )}
        </>
      )}
      <Field label="계정 소개 · 말투" value={c.intro} rows={3} onChange={(v) => set({ intro: v })} hint="장 구성·장 수정·게시 문구 AI 지시문의 첫머리에 들어가요." />
      <Field label="이미지 그림체 · 톤" value={c.imageStyle} rows={3} onChange={(v) => set({ imageStyle: v })} placeholder="예) 깔끔한 플랫 일러스트, 밝은 단색 배경, 포인트 색 1~2개" />
      <Field label="이미지 규칙 (한 줄에 하나)" value={c.imageRules} rows={3} onChange={(v) => set({ imageRules: v })} />
      {designOf(c) === 'mint' && (
        <div className="field">
          <label htmlFor="chost">끝 두 장의 진행자</label>
          <select id="chost" value={hostOf(c)} onChange={(e) => set({ host: e.target.value as CardHost }, true)}>
            {(Object.keys(HOST_LABEL) as CardHost[]).map((h) => (
              <option key={h} value={h}>
                {HOST_LABEL[h]}
              </option>
            ))}
          </select>
          <p className="hint">
            {hostOf(c) === 'cat'
              ? '인사이트(끝에서 둘째)·마지막 장 그림에 스카프를 맨 크림색 고양이가 나와요. 글에는 선비 말투를 쓰지 않아요.'
              : '인사이트(끝에서 둘째)·마지막 장 그림에 조선 선비가 나오고, 표지와 마지막 장 글에 선비 말투를 살짝 써요.'}
          </p>
          {hostOf(c) === 'cat' && (
            <Field
              label="진행자 이름"
              single
              value={c.hostName ?? ANIMAL_NAME}
              onChange={(v) => set({ hostName: v })}
              hint="끝에서 둘째 장과 마지막 장 글에서만 이 이름을 불러요(예: ○○의 한마디, ○○가 묻습니다). 비워 두면 글에서 이름을 부르지 않아요. 이미 만든 글은 바뀌지 않아요."
            />
          )}
        </div>
      )}
      {designOf(c) === 'mint' && (() => {
        const cat = hostOf(c) === 'cat'
        const key = cat ? 'catRefIds' : 'charRefIds'
        const ids = (cat ? c.catRefIds : c.charRefIds) ?? []
        const who = cat ? '고양이' : '선비'
        return (
          <div className="field">
            <label>{who} 진행자 레퍼런스 (최대 3장 사용)</label>
            <p className="hint">
              {cat
                ? '인사이트·마지막 장 그림을 만들 때만 같이 보내서 고양이 얼굴·털빛·무늬를 맞춰요. 넣지 않으면 글로 적은 생김새(크림색 코리안 숏헤어, 세이지 그린 스카프)만으로 그려서 편마다 조금씩 달라질 수 있어요.'
                : '인사이트·마지막 장 그림을 만들 때만 같이 보내서 선비 얼굴·갓·한복을 맞춰요. 정보 장에는 보내지 않아요.'}
            </p>
            <div className="thumbs">
              {ids.map((a) => (
                <div key={a} className="thumb-item">
                  <AssetImage id={a} alt={`${who} 레퍼런스`} className="thumb-img" onClick={() => onBig(a)} />
                  <button
                    type="button"
                    className="btn ghost small danger-text"
                    onClick={async () => {
                      set({ [key]: ids.filter((x) => x !== a) }, true)
                      await saver.flush()
                      await deleteAssetIfUnused(a)
                    }}
                  >
                    빼기
                  </button>
                </div>
              ))}
            </div>
            <FilePick
              label={`+ ${who} 레퍼런스`}
              className="small"
              onFile={async (f) => {
                try {
                  const a = await putAsset(f, 'reference')
                  set({ [key]: [...ids, a.id] }, true)
                } catch (e) {
                  setMsg((e as Error).message)
                }
              }}
            />
          </div>
        )
      })()}
      <div className="field">
        <label>그림체 참고 이미지 (선택, 진행자 레퍼런스와 합쳐 최대 4장)</label>
        <p className="hint">잘된 카드뉴스나 핀터레스트에서 고른 그림을 넣으면 색감·선·질감만 따라 해요. 그 안의 내용·글자·구도는 따라 하지 않게 지시해요.</p>
        <div className="thumbs">
          {c.styleRefIds.map((a) => (
            <div key={a} className="thumb-item">
              <AssetImage id={a} alt="카드뉴스 그림체 참고" className="thumb-img" onClick={() => onBig(a)} />
              <button
                type="button"
                className="btn ghost small danger-text"
                onClick={async () => {
                  set({ styleRefIds: c.styleRefIds.filter((x) => x !== a) }, true)
                  await saver.flush()
                  await deleteAssetIfUnused(a)
                }}
              >
                빼기
              </button>
            </div>
          ))}
        </div>
        <FilePick
          label="+ 참고 이미지"
          className="small"
          onFile={async (f) => {
            try {
              const a = await putAsset(f, 'reference')
              set({ styleRefIds: [...c.styleRefIds, a.id] }, true)
            } catch (e) {
              setMsg((e as Error).message)
            }
          }}
        />
      </div>
      <div className="row-inline wraps">
        <CopyButton text={() => cardSystem(s)} label="글 지시문 복사" className="small" />
        <CopyButton text={sample} label="이미지 프롬프트 예시 복사" className="small" />
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            if (confirm('카드뉴스 설정을 기본값으로 되돌릴까요? 참고 이미지는 유지돼요.')) set({ ...defaultCardNews(), styleRefIds: c.styleRefIds, charRefIds: c.charRefIds }, true)
          }}
        >
          기본값으로 되돌리기
        </button>
      </div>
      <details>
        <summary className="small">이미지 프롬프트 예시 보기 (2장 · 본문)</summary>
        <pre className="body-text">{sample()}</pre>
      </details>
    </section>
  )
}
