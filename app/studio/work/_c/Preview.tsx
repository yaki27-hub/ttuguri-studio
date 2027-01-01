'use client'

import { categoryOf, type CardCategoryInfo } from '@/lib/work/cardCategory'
import { FORMAT_LABEL } from '@/lib/work/format'
import { dialogueLines } from '@/lib/work/prompts'
import { cardName, cardSettings, cardStyleOf, overLimits } from '@/lib/work/cards'
import { brandOf, isAnimal, mintLike } from '@/lib/work/cardDesign'
import { altState, designOfEp, renderCtxOf, slideImageState } from '@/lib/work/cardSync'
import { CanvasCard } from './CanvasCard'
import { cssVars, eojBodySteps, eojCoverTitleLeading, eojCoverTitleSize, loadTypoFonts, typoAll } from '@/lib/work/cardTypo'
import type { CardDesign, Episode, Panel } from '@/lib/work/types'
import { useEffect } from 'react'
import { AssetImage } from './ui'
import { useWS } from './Workspace'

/** 오른쪽(모바일은 ‘미리보기’ 탭): 슬라이드가 있으면 게시 순서, 없으면 콘티 */
export default function Preview() {
  const { ep, b, story, settings } = useWS()
  const cn = cardSettings(settings)
  const design = designOfEp(ep, settings)
  const animal = isAnimal(design)
  const eoj = design === 'eojjeoda'
  const mint = mintLike(design)
  const card = ep.contentType === 'cardnews'
  const ctx = renderCtxOf(ep, settings)
  const series = brandOf(cn).series
  const cat = categoryOf(ep.cardCategory)
  useCardFonts(card && (mint || eoj) ? ep : undefined, b.panels, design)
  /** 사이트가 그리는 템플릿이면 그 장을 실시간 합성으로 */
  const live = (p: Panel, i: number) =>
    animal ? <CanvasCard ctx={ctx} p={p} all={b.panels} alt={`${i + 1}장 미리보기`} /> : mint ? <MintCard p={p} i={i} n={b.panels.length} series={series} cat={cat} ep={ep} design={design} /> : eoj ? <EojCard p={p} i={i} n={b.panels.length} series={series} ep={ep} design={design} /> : null
  if (b.slides.length)
    return (
      <div className="preview">
        <h2 className="small muted">게시 미리보기 · {b.slides.length}장</h2>
        {ep.contentType === 'cardnews' && b.slides.length !== b.panels.length && (
          <p className="small warn-text">게시 슬라이드({b.slides.length}장)가 지금 장 수({b.panels.length}장)와 달라요. 이미지 단계에서 ‘완성본 PNG 만들기’를 다시 누르면 맞춰져요.</p>
        )}
        <ol className="pv-slides">
          {b.slides.map((s, i) => {
            // 카드뉴스: 슬라이드 = 장 하나. PNG가 없거나 글·디자인이 바뀌었으면 그 장을 실시간 합성으로 보여 준다
            const pi = card && s.panelIds.length === 1 ? b.panels.findIndex((p) => p.id === s.panelIds[0]) : -1
            const p = pi >= 0 ? b.panels[pi] : undefined
            const st = p ? slideImageState(s, p, pi, b.panels.length, ctx) : undefined
            const face = p && (st === 'missing' || st === 'stale') ? live(p, pi) : null
            const altOld = p ? altState(s, p) === 'stale' : false
            return (
              <li key={s.id}>
                {face ? (
                  <div className="pv-live">
                    {face}
                    <span className={`pv-state ${st}`}>{st === 'stale' ? '글·디자인 바뀜 · PNG 다시 필요' : '실시간 미리보기 · PNG 아직 없음'}</span>
                  </div>
                ) : (
                  <div className="pv-frame">
                    {s.assetId ? <AssetImage id={s.assetId} alt={s.altText || `슬라이드 ${i + 1}`} className="slot-img" /> : <div className="slot-empty">이미지 없음</div>}
                    <span className="pv-no">
                      {i + 1}/{b.slides.length}
                    </span>
                  </div>
                )}
                <p className={`small ${altOld ? 'warn-text' : 'muted'}`}>
                  {altOld && <b>대체텍스트가 예전 글 기준이에요 · </b>}
                  {s.altText || '대체텍스트 없음'}
                </p>
              </li>
            )
          })}
        </ol>
      </div>
    )
  if (ep.contentType === 'cardnews')
    return (
      <div className="preview">
        <h2 className="small muted">카드뉴스 미리보기 · {b.panels.length}장</h2>
        {b.panels.length === 0 ? (
          <p className="muted small">아직 장이 없어요.</p>
        ) : (
          <ol className="pv-cards">
            {b.panels.map((p, i) => (
              <li key={p.id} className={i === 0 ? 'cover' : ''}>
                {/* 글자 포함 최종 이미지(피그마 완성본)는 그대로 보여 주고, 앱 글자를 겹쳐 그리지 않는다 */}
                {(mint || eoj || animal) && !(p.assetId && p.assetIsFinal) ? (
                  live(p, i)
                ) : (
                  <div className={`pv-card ${p.assetId && p.assetIsFinal ? 'final' : ''}`}>
                    {p.assetId && <AssetImage id={p.assetId} alt={`${i + 1}장`} className="pv-card-bg" />}
                    <span className="pv-no">
                      {i + 1}/{b.panels.length}
                    </span>
                    {!(p.assetId && p.assetIsFinal) && (
                      <>
                        <b className="pv-card-head">{p.scene || '제목 미정'}</b>
                        {p.narration && <span className="pv-card-body">{p.narration}</span>}
                        {p.direction && <span className="pv-card-hl">{p.direction}</span>}
                      </>
                    )}
                  </div>
                )}
                {overLimits(p, i, b.panels.length, cardStyleOf(ep)).length > 0 && <p className="small warn-text">{cardName(i, b.panels.length)}: 글자 수 초과</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    )
  return (
    <div className="preview">
      <h2 className="small muted">콘티 미리보기 · {FORMAT_LABEL[ep.format]}</h2>
      <p className="pv-summary">「{ep.title}」</p>
      {story?.summary && <p className="small muted">{story.summary}</p>}
      {b.panels.length === 0 ? (
        <p className="muted small">아직 컷이 없어요.</p>
      ) : (
        <ol className="pv-panels">
          {b.panels.map((p, i) => (
            <li key={p.id}>
              <div className="pv-frame small-frame">
                {p.assetId ? <AssetImage id={p.assetId} alt={`컷 ${i + 1}`} className="slot-img" /> : <span className="pv-scene">{p.scene || '화면 미정'}</span>}
                <span className="pv-no">{i + 1}</span>
              </div>
              {dialogueLines(p).map((d, k) => (
                <p key={k} className="pv-dialogue">
                  {d}
                </p>
              ))}
              {p.narration && <p className="small muted">{p.narration}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** 제목에서 강조색으로 칠할 범위: 강조 단어가 있으면 그 부분, 없고 두 줄이면 둘째 줄 (피그마 paintAccent 와 같은 규칙) */
function accentParts(t: string, hl: string, lineFallback = true): [string, string, string] {
  const k = hl.trim() ? t.indexOf(hl.trim()) : -1
  if (k >= 0) return [t.slice(0, k), hl.trim(), t.slice(k + hl.trim().length)]
  const nl = t.indexOf('\n')
  if (lineFallback && nl > 0) return [t.slice(0, nl + 1), t.slice(nl + 1), '']
  return [t, '', '']
}

/** 미리보기에 쓸 글꼴 받기 (PNG와 같은 웹폰트) */
function useCardFonts(ep: Episode | undefined, panels: Panel[], design: CardDesign) {
  const styles = ep ? panels.flatMap((p) => Object.values(typoAll(design, ep, p))) : []
  const fonts = [...new Set(styles.map((s) => s.font))].join(',')
  const sample = ep ? panels.map((p) => p.scene + p.narration + p.dialogue + p.action).join('') : ''
  useEffect(() => {
    if (ep && fonts) loadTypoFonts(styles, sample)
    // 글꼴 종류가 바뀔 때만 (글자 조각은 웹폰트가 알아서 받는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fonts])
}

/** 강조 부분 띠 (민트 형광펜) — 색만 글자 디자인에서 */
const markBg = (c: string) => `linear-gradient(180deg, transparent 48%, ${c} 48%, ${c} 88%, transparent 88%)`

/** '어쩌다 발견' 템플릿 미리보기 (864×1080 원본 좌표를 카드 폭에 맞춰 줄인다 · 글자는 lib/work/cardTypo 값) */
function EojCard({ p, i, n, series, ep, design }: { p: Panel; i: number; n: number; series: string; ep: Episode; design: CardDesign }) {
  const T = typoAll(design, ep, p)
  // 표지 제목은 강조 단어가 있을 때만 칠한다 (원본 템플릿은 흰 글씨)
  const head = p.scene || '제목 미정'
  const [a, hl, z] = accentParts(head, p.direction, i > 0)
  const titleSize = i === 0 ? eojCoverTitleSize(T.title, head) : T.title.size
  const titleStyle = { ...cssVars(T.title, '--p', titleSize), ...(i === 0 ? { lineHeight: `calc(${titleSize * eojCoverTitleLeading(T.title)} * var(--p))` } : {}) }
  const title = (
    <b className="eoj-title" style={titleStyle}>
      {a}
      {hl && (
        <span className="eoj-hl" style={{ color: T.title.accent }}>
          {hl}
        </span>
      )}
      {z}
    </b>
  )
  if (i === 0)
    return (
      <div className="eoj cover">
        {p.assetId ? <AssetImage id={p.assetId} alt="1장 그림" className="eoj-hero" /> : <div className="eoj-hero eoj-noimg">표지 그림</div>}
        <div className="eoj-fade" />
        <div className="eoj-cstack">
          <span className="eoj-pill">{series || '어쩌다 발견'}</span>
          {title}
          {p.narration && (
            <span className="eoj-lead" style={cssVars(T.subtitle, '--p')}>
              {p.narration}
            </span>
          )}
        </div>
      </div>
    )
  const tag = p.dialogue.trim()
  const foot = tag || (p.action.trim() ? `출처 · ${p.action.trim()}` : '')
  const step = eojBodySteps(T.body)[0]
  return (
    <div className="eoj">
      <i className="eoj-rule top" />
      <span className="eoj-pill center">{series || '어쩌다 발견'}</span>
      <div className="eoj-main">
        {title}
        <div className="eoj-body" style={{ ...cssVars(T.body, '--p', step.size), lineHeight: `calc(${step.line} * var(--p))`, gap: `calc(${step.gap} * var(--p))` }}>
          {p.narration
            .split(/\n\s*\n/)
            .filter((x) => x.trim())
            .map((x, k) => (
              <span key={k}>{x.trim()}</span>
            ))}
        </div>
      </div>
      <div className="eoj-foot" style={{ fontFamily: cssVars(T.footer, '--p').fontFamily, fontSize: `calc(${T.footer.size} * var(--p))`, fontWeight: T.footer.weight, color: tag ? T.footer.accent : T.footer.color }}>
        <span>{foot}</span>
        <span className="eoj-page" style={{ fontSize: `calc(${(T.footer.size * 24) / 26} * var(--p))`, color: T.footer.color }}>
          {i + 1}/{n}
        </span>
      </div>
      <i className="eoj-rule bottom" />
    </div>
  )
}

/** '어쩌다 발견 민트' 미리보기 (1080×1350 좌표를 카드 폭에 맞춰 줄인다 · lib/work/cardRender renderMint 와 짝, 글자는 lib/work/cardTypo 값) */
function MintCard({ p, i, n, series, cat, ep, design }: { p: Panel; i: number; n: number; series: string; cat?: CardCategoryInfo; ep: Episode; design: CardDesign }) {
  const T = typoAll(design, ep, p)
  const [a, hl, z] = accentParts(p.scene || '제목 미정', p.direction, false)
  const cover = i === 0
  const tag = p.dialogue.trim()
  const src = p.action.trim()
  const foot = cover ? '' : tag || (src ? `출처 · ${src}` : '')
  const nn = (x: number) => String(x).padStart(2, '0')
  const B = cover ? T.subtitle : T.body
  return (
    <div className={`mint ${design === 'cream' ? 'cream' : ''} ${cover ? 'cover' : ''}`}>
      {p.assetId ? <AssetImage id={p.assetId} alt={`${i + 1}장 그림`} className="mint-img" /> : <div className="mint-img mint-noimg">{cover ? '표지 그림' : `${i + 1}장 그림`}</div>}
      <div className="mint-fade" />
      <div className="mint-stack">
        <span className="mint-pills">
          <span className="mint-pill">{series || '어쩌다 발견'}</span>
          {cover && cat && (
            <span className="mint-pill" style={{ background: cat.color }}>
              {cat.label}
            </span>
          )}
        </span>
        <b className="mint-title" style={cssVars(T.title, '--m')}>
          {a}
          {hl && <mark style={{ background: markBg(T.title.accent) }}>{hl}</mark>}
          {z}
        </b>
        {p.narration.trim() && (
          <span className="mint-body" style={cssVars(B, '--m')}>
            {p.narration.trim().replace(/\n\s*\n/g, '\n')}
          </span>
        )}
        {!cover && tag && src && (
          <span className="mint-src" style={cssVars(T.source, '--m')}>
            출처 · {src}
          </span>
        )}
      </div>
      <div className="mint-foot" style={{ fontFamily: cssVars(T.footer, '--m').fontFamily, fontSize: `calc(${T.footer.size} * var(--m))`, fontWeight: T.footer.weight, letterSpacing: `calc(${T.footer.tracking} * var(--m))`, color: T.footer.accent }}>
        <span style={{ color: tag ? T.footer.accent : T.footer.color }}>{foot}</span>
        <span style={{ color: T.footer.color, fontSize: `calc(${(T.footer.size * 36) / 26} * var(--m))`, letterSpacing: 0 }}>
          {nn(i + 1)}/{nn(n)}
        </span>
      </div>
    </div>
  )
}
