'use client'

import { useEffect, useRef, useState } from 'react'
import { canvasSize, renderCards } from '@/lib/work/cardRender'
import type { RenderCtx } from '@/lib/work/cardSync'
import type { Panel } from '@/lib/work/types'

/**
 * 동물 템플릿 실시간 미리보기: 내보낼 PNG와 같은 그리기 함수(renderCards)로 그려서 보여 준다 (CSS로 흉내 내지 않음).
 * 글을 고칠 때마다 0.3초 뒤 다시 그린다. AI·네트워크 호출 없음 (글꼴만 처음 한 번 받음).
 */
export function CanvasCard({ ctx, p, all, alt }: { ctx: RenderCtx; p: Panel; all: Panel[]; alt: string }) {
  const [url, setUrl] = useState<string>()
  const [notes, setNotes] = useState<string[]>([])
  const [fontOk, setFontOk] = useState(true)
  const last = useRef<string | undefined>(undefined)
  const i = all.findIndex((x) => x.id === p.id)
  const key = JSON.stringify([ctx.design, ctx.ep?.cardTypo, p.scene, p.narration, p.direction, p.action, p.assetId, p.cardTypo, i, all.length])
  useEffect(() => {
    let alive = true
    const t = setTimeout(async () => {
      try {
        const [r] = await renderCards(ctx, [p], all)
        if (!alive || !r) return
        const u = URL.createObjectURL(r.blob)
        if (last.current) URL.revokeObjectURL(last.current)
        last.current = u
        setUrl(u)
        setNotes(r.notes ?? [])
        // 글꼴이 실제로 받아졌는지 (못 받으면 캔버스가 다른 글꼴로 그린다)
        setFontOk(typeof document === 'undefined' || !document.fonts || document.fonts.check('800 32px "Pretendard Variable"', p.scene || '가'))
      } catch {
        /* 미리보기 실패는 무시 (PNG 만들기에서 다시 알린다) */
      }
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
    // key 가 그리기 입력 전부
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => () => void (last.current && URL.revokeObjectURL(last.current)), [])
  const { w, h } = canvasSize(ctx.design)
  return (
    <div className="canvas-card">
      <div className="canvas-frame" style={{ aspectRatio: `${w} / ${h}` }}>
        {url ? <img src={url} alt={alt} /> : <span className="muted small">그리는 중…</span>}
      </div>
      {notes.length > 0 && (
        <ul className="canvas-notes small warn-text">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {!fontOk && <p className="small warn-text">글꼴을 아직 받지 못했어요 — 다른 글꼴로 보일 수 있어요. 네트워크를 확인하고 다시 열어 주세요.</p>}
    </div>
  )
}
