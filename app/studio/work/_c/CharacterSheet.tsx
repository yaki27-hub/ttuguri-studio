'use client'

import { useEffect, useState } from 'react'
import { putAsset } from '@/lib/work/repo'
import { aiImageFile, referencePayload } from '@/lib/work/imageRefs'
import { PROMPT_BLOCKS, SHEET_RATIO, langOf, sheetPrompt } from '@/lib/work/promptBlocks'
import type { CharacterSettings, PromptLang } from '@/lib/work/types'
import { aiImage } from '../actions'
import { CopyButton, Field } from './ui'

type Gen = { mimeType: string; data: string }

/**
 * 설정: 캐릭터 락 문장 + 캐릭터 시트(왼쪽 전신 + 오른쪽 표정 7종) 만들기.
 * 마음에 드는 시트를 등록하면 레퍼런스 맨 앞에 두어, 모든 컷 생성에 항상 첨부된다.
 */
export function CharacterSheetBox({ s, edit, imageReady }: { s: CharacterSettings; edit: (patch: Partial<CharacterSettings>, now?: boolean) => void; imageReady: boolean }) {
  const [gen, setGen] = useState<Gen>()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  // 시트 자체는 레퍼런스로 다시 넣지 않는다 (예전 시트를 따라 그리며 굳어지는 것 방지)
  const refIds = s.referenceAssetIds.filter((x) => x !== s.sheetAssetId).slice(0, 4)

  useEffect(() => {
    if (!gen) return setUrl('')
    const u = URL.createObjectURL(aiImageFile(gen, 'sheet'))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [gen])

  async function make() {
    setBusy(true)
    setMsg('')
    try {
      const refs = await referencePayload(refIds)
      const r = await aiImage(sheetPrompt(s, refs.length), refs, SHEET_RATIO)
      if ('error' in r && r.error) throw new Error(r.error)
      setGen(r as Gen)
    } catch (e) {
      setMsg(`시트를 만들지 못했어요: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  async function register() {
    if (!gen) return
    setBusy(true)
    try {
      const a = await putAsset(aiImageFile(gen, 'character-sheet'), 'reference')
      // 맨 앞에 둬야 컷 생성(최대 4장 첨부)에 항상 들어간다. 예전 시트는 레퍼런스에 그대로 남겨 둔다
      edit({ sheetAssetId: a.id, referenceAssetIds: [a.id, ...s.referenceAssetIds.filter((x) => x !== a.id)] }, true)
      setGen(undefined)
      setMsg('캐릭터 시트를 레퍼런스 맨 앞에 등록했어요. 이제 모든 컷 생성에 같이 첨부돼요.')
    } catch (e) {
      setMsg(`등록하지 못했어요: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  return (
    <section className="card" aria-labelledby="sheet-title">
      <h2 id="sheet-title">캐릭터 락 · 캐릭터 시트</h2>
      <Field
        label="캐릭터 락 (모든 컷에 같은 문장으로 들어가요)"
        value={s.characterLock ?? ''}
        rows={3}
        placeholder="예) 둥근 갈색 몸통과 머리가 하나로 이어진 2등신, 반쯤 감긴 무덤덤한 눈, 주황색 뾰족한 코, 볼 터치, 앞니 두 개, 주황색 손, 파란 목줄 사원증. 절대 실사 비율로 그리지 않음."
        onChange={(v) => edit({ characterLock: v })}
        hint="얼굴·머리·몸 색·옷·대표 소품·등신 비율을 짧게. 비워 두면 편마다의 ‘캐릭터 외형’ 메모를 써요."
      />
      <p className="muted small">
        캐릭터 시트는 왼쪽에 전신, 오른쪽에 표정 7종이 있는 한 장이에요. 아래 레퍼런스(시트 제외 최대 4장)를 보고 Gemini가 그려요. 등록하면 레퍼런스 맨 앞에 들어가서 모든 컷 생성에 항상 첨부돼요.
      </p>
      <div className="row-inline wraps">
        {imageReady && (
          <button type="button" className="btn small primary" disabled={busy} onClick={make}>
            {busy && !gen ? 'Gemini 그리는 중… (20~40초)' : gen || s.sheetAssetId ? '시트 다시 만들기' : '캐릭터 시트 만들기'}
          </button>
        )}
        <CopyButton text={() => sheetPrompt(s, refIds.length)} label="시트 프롬프트 복사" className="small" />
      </div>
      {!imageReady && <p className="hint">GEMINI_API_KEY가 없어 여기서는 만들 수 없어요. 프롬프트를 복사해 다른 도구에서 만든 뒤 레퍼런스로 올려 주세요.</p>}
      {url && (
        <div className="sheet-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="새로 만든 캐릭터 시트" />
          <div className="row-inline wraps">
            <button type="button" className="btn small primary" disabled={busy} onClick={register}>
              이 시트를 레퍼런스로 등록
            </button>
            <button type="button" className="btn small" disabled={busy} onClick={() => setGen(undefined)}>
              버리기
            </button>
          </div>
        </div>
      )}
      {msg && <p className={msg.includes('못') ? 'error' : 'flash'}>{msg}</p>}
    </section>
  )
}

/** 설정: 이미지 프롬프트 8블록 — 블록마다 한국어/영어 */
export function PromptBlockSettings({ s, edit }: { s: CharacterSettings; edit: (patch: Partial<CharacterSettings>) => void }) {
  const set = (id: (typeof PROMPT_BLOCKS)[number]['id'], v: PromptLang) => edit({ promptLang: { ...(s.promptLang ?? {}), [id]: v } })
  const allEn = PROMPT_BLOCKS.every((b) => langOf(s, b.id) === 'en')
  return (
    <section className="card" aria-labelledby="blocks-title">
      <div className="card-head">
        <h2 id="blocks-title">이미지 프롬프트 블록</h2>
        <button type="button" className="btn small ghost" onClick={() => edit({ promptLang: Object.fromEntries(PROMPT_BLOCKS.map((b) => [b.id, allEn ? 'ko' : 'en'])) })}>
          {allEn ? '모두 한국어로' : '모두 영어로'}
        </button>
      </div>
      <p className="muted small">컷 이미지 프롬프트는 이 8블록을 이 순서로 이어 붙여요. 같은 컷을 한국어·영어로 바꿔 뽑아 비교해 보세요. 이미지 단계의 ‘Gemini 프롬프트 복사’로 실제 문장을 볼 수 있어요.</p>
      <ul className="block-list">
        {PROMPT_BLOCKS.map((b) => (
          <li key={b.id}>
            <span className="block-name">{b.label}</span>
            <span className="muted small">{b.source}</span>
            <span className="seg" role="radiogroup" aria-label={`${b.label} 언어`}>
              {(['ko', 'en'] as PromptLang[]).map((l) => (
                <label key={l} className={langOf(s, b.id) === l ? 'on' : ''}>
                  <input type="radio" name={`lang-${b.id}`} checked={langOf(s, b.id) === l} onChange={() => set(b.id, l)} />
                  {l === 'ko' ? '한국어' : 'English'}
                </label>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
