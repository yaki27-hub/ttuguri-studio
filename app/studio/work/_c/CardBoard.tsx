'use client'

import Link from 'next/link'
import { categoryOf } from '@/lib/work/cardCategory'
import { QUEUE_LABEL } from '@/lib/work/queue'
import type { Episode } from '@/lib/work/types'

export type BoardCol = 'idea' | 'draft' | 'final' | 'posted'
export const BOARD_COLS: { id: BoardCol; label: string; desc: string }[] = [
  { id: 'idea', label: '아이디어', desc: '장 구성 전 (대기 중 포함)' },
  { id: 'draft', label: '초안', desc: '장 구성이 생긴 편' },
  { id: 'final', label: '완성', desc: '완성본이 나왔거나 게시 준비 중' },
  { id: 'posted', label: '발행', desc: '게시 완료' },
]

/** 작업 상태 → 보드 칸. 단계를 넘어갈 때마다 다음 칸으로 옮겨 간다 */
export function boardCol(e: Episode): BoardCol {
  if (e.status === 'published') return 'posted'
  if (e.status === 'ready') return 'final'
  if (e.queue === 'waiting' || e.queue === 'running') return 'idea'
  // 게시 단계까지 간 편(한 번에 만들기로 완성본까지 나온 편 포함)은 완성으로 본다
  if (e.stage === 'publish') return 'final'
  if (e.stage === 'panels' || e.stage === 'images' || e.status === 'confirmed_panels' || e.status === 'illustrating') return 'draft'
  return 'idea'
}

/** 카드뉴스 상태별 보드: 아이디어 → 초안 → 완성 → 발행 */
export default function CardBoard({ eps }: { eps: Episode[] }) {
  return (
    <div className="cboard">
      {BOARD_COLS.map((c) => {
        const list = eps.filter((e) => boardCol(e) === c.id)
        return (
          <section key={c.id} className={`cboard-col c-${c.id}`} aria-label={`${c.label} ${list.length}편`}>
            <h3 title={c.desc}>
              {c.label} <span className="muted">{list.length}</span>
            </h3>
            {list.length === 0 && <p className="hint">없음</p>}
            <ul>
              {list.map((e) => {
                const cat = categoryOf(e.cardCategory)
                return (
                  <li key={e.id}>
                    <Link href={`/studio/work/${e.id}?stage=${e.stage}`} className="cboard-card">
                      <span className="cboard-title">{e.title}</span>
                      <span className="cboard-meta">
                        {cat && (
                          <span className="cat-chip" style={{ background: cat.color }}>
                            {cat.label}
                          </span>
                        )}
                        {e.queue && e.queue !== 'done' && <span className={`q-tag q-${e.queue}`}>{QUEUE_LABEL[e.queue]}</span>}
                        {e.status === 'on_hold' && <span className="tag warn">보류</span>}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
