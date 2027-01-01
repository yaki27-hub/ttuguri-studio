'use client'

import JSZip from 'jszip'
import { useEffect, useState, type ReactNode } from 'react'
import { downloadBlob } from '@/lib/work/format'
import { slideFiles } from '@/lib/work/quickMake'
import type { Slide } from '@/lib/work/types'
import { AssetImage, CopyButton, Lightbox } from './ui'

/** 휴대폰에서 사진 앱·인스타로 바로 보낼 수 있는지 (파일 공유를 지원하는 브라우저만) */
export function useCanShare() {
  const [can, setCan] = useState(false)
  useEffect(() => {
    try {
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })
      setCan(typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] }) && window.matchMedia('(pointer: coarse)').matches)
    } catch {
      setCan(false)
    }
  }, [])
  return can
}

/** 완성 이미지를 휴대폰 공유 창으로 보낸다. 공유 창을 그냥 닫은 것은 오류가 아니다 (false 를 돌려준다) */
export async function shareSlides(slides: Slide[], name: string) {
  const files = await slideFiles(slides, name)
  if (!files.length) throw new Error('보낼 이미지가 없어요.')
  try {
    await navigator.share({ files })
    return true
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false
    throw e
  }
}

/**
 * 완성본 한눈에 보기: 완성 이미지 줄 + 캡션 + 받기·공유.
 * 한 번에 만들기 결과와 게시 단계 맨 위에서 같이 쓴다.
 */
export default function CardResult({
  title, slides, caption, children, onEdit, editing, editor, captionTools, captionEditor, download = true,
}: {
  title: string
  slides: Slide[]
  caption: string
  children?: ReactNode
  /** 주면 이미지마다 ‘글 고치기’ 버튼이 붙는다 (한 번에 만들기 결과) */
  onEdit?: (s: Slide) => void
  /** 지금 고치는 슬라이드 */
  editing?: string
  /** 이미지 줄 바로 아래에 놓을 것 (글 고치는 칸) */
  editor?: ReactNode
  /** 캡션 제목 줄에 놓을 버튼 (글 고치기) */
  captionTools?: ReactNode
  /** 캡션 미리보기 위에 놓을 것 (캡션 고치는 칸). 있으면 캡션이 비어도 칸을 보여 준다 */
  captionEditor?: ReactNode
  /** false 면 받기·공유 버튼을 숨긴다 (게시 단계: 검수·승인 뒤에만 받는다) */
  download?: boolean
}) {
  const [big, setBig] = useState<{ id: string; alt: string }>()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const canShare = useCanShare()
  const ready = slides.filter((s) => s.assetId)
  const name = title.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 30) || 'card'

  async function zip() {
    setBusy('zip')
    setMsg('')
    try {
      const files = await slideFiles(slides, name)
      if (!files.length) throw new Error('받을 이미지가 없어요.')
      const z = new JSZip()
      for (const f of files) z.file(f.name, f)
      if (caption.trim()) z.file('caption.txt', caption + '\n')
      downloadBlob(await z.generateAsync({ type: 'blob' }), `${name}.zip`)
    } catch (e) {
      setMsg(`받지 못했어요: ${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }

  async function share() {
    setBusy('share')
    setMsg('')
    try {
      await shareSlides(slides, name)
    } catch (e) {
      setMsg(`보내지 못했어요: ${(e as Error).message} 아래 ‘이미지 모두 받기’를 써 주세요.`)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="result">
      {ready.length > 0 ? (
        <ol className="result-strip" aria-label={`완성 이미지 ${ready.length}장`}>
          {slides.map((s, i) =>
            s.assetId ? (
              <li key={s.id} className={editing === s.id ? 'on' : ''}>
                <AssetImage id={s.assetId} alt={s.altText || `${i + 1}장`} className="result-img" onClick={() => setBig({ id: s.assetId!, alt: s.altText || `${i + 1}장` })} />
                <span className="result-no">{i + 1}</span>
                {onEdit && (
                  <button type="button" className="btn small block result-edit" aria-pressed={editing === s.id} aria-label={`${i + 1}장 글 고치기`} onClick={() => onEdit(s)}>
                    {editing === s.id ? '고치는 중' : '글 고치기'}
                  </button>
                )}
              </li>
            ) : null,
          )}
        </ol>
      ) : (
        <p className="muted small">아직 완성 이미지가 없어요.</p>
      )}
      {editor}
      {download && ready.length > 0 && (
        <div className="row-inline wraps">
          {canShare && (
            <button type="button" className="btn primary" disabled={!!busy} onClick={share}>
              {busy === 'share' ? '준비 중…' : '휴대폰에 저장 · 공유'}
            </button>
          )}
          <button type="button" className={`btn ${canShare ? '' : 'primary'}`} disabled={!!busy} onClick={zip}>
            {busy === 'zip' ? '묶는 중…' : `이미지 ${ready.length}장 모두 받기`}
          </button>
        </div>
      )}
      {msg && <p className="error">{msg}</p>}
      {(caption.trim() || captionEditor) && (
        <div className="result-caption">
          <div className="card-head">
            <b>인스타에 붙여넣을 글</b>
            <span className="row-inline">
              {captionTools}
              <CopyButton text={caption} label="글 복사" className="small" />
            </span>
          </div>
          {captionEditor}
          <pre className="body-text">{caption || '(아직 글이 없어요)'}</pre>
        </div>
      )}
      {children}
      {big && <Lightbox id={big.id} alt={big.alt} onClose={() => setBig(undefined)} />}
    </div>
  )
}
