'use client'

import JSZip from 'jszip'
import { useEffect, useState, type ReactNode } from 'react'
import { downloadBlob } from '@/lib/work/format'
import { slideFiles } from '@/lib/work/quickMake'
import type { Slide } from '@/lib/work/types'
import { AssetImage, CopyButton, Lightbox } from './ui'

/**
 * 완성본 한눈에 보기: 완성 이미지 줄 + 캡션 + 받기·공유.
 * 한 번에 만들기 결과와 게시 단계 맨 위에서 같이 쓴다.
 */
export default function CardResult({ title, slides, caption, children }: { title: string; slides: Slide[]; caption: string; children?: ReactNode }) {
  const [big, setBig] = useState<{ id: string; alt: string }>()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [canShare, setCanShare] = useState(false)
  const ready = slides.filter((s) => s.assetId)
  const name = title.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 30) || 'card'

  // 휴대폰에서는 사진 앱·인스타로 바로 보낼 수 있다 (파일 공유를 지원하는 브라우저만)
  useEffect(() => {
    try {
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })
      setCanShare(typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] }) && window.matchMedia('(pointer: coarse)').matches)
    } catch {
      setCanShare(false)
    }
  }, [])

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
      const files = await slideFiles(slides, name)
      if (!files.length) throw new Error('보낼 이미지가 없어요.')
      await navigator.share({ files })
    } catch (e) {
      // 공유 창을 그냥 닫은 건 오류가 아니다
      if ((e as Error).name !== 'AbortError') setMsg(`보내지 못했어요: ${(e as Error).message} 아래 ‘이미지 모두 받기’를 써 주세요.`)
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
              <li key={s.id}>
                <AssetImage id={s.assetId} alt={s.altText || `${i + 1}장`} className="result-img" onClick={() => setBig({ id: s.assetId!, alt: s.altText || `${i + 1}장` })} />
                <span className="result-no">{i + 1}</span>
              </li>
            ) : null,
          )}
        </ol>
      ) : (
        <p className="muted small">아직 완성 이미지가 없어요.</p>
      )}
      {ready.length > 0 && (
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
      {caption.trim() && (
        <div className="result-caption">
          <div className="card-head">
            <b>인스타에 붙여넣을 글</b>
            <CopyButton text={caption} label="글 복사" className="small" />
          </div>
          <pre className="body-text">{caption}</pre>
        </div>
      )}
      {children}
      {big && <Lightbox id={big.id} alt={big.alt} onClose={() => setBig(undefined)} />}
    </div>
  )
}
