'use client'

import { useEffect, useState } from 'react'
import { onBroadcast } from '@/lib/work/db'
import { listReferences } from '@/lib/work/refs'
import type { Episode, Reference } from '@/lib/work/types'

/** 이 편에 연결된 레퍼런스 (뜯어보기·게시물 내용을 장 구성·기사 읽기에 쓰려고) */
export function useEpRefs(ep: Pick<Episode, 'referenceIds'>) {
  const ids = (ep.referenceIds ?? []).join(',')
  const [refs, setRefs] = useState<Reference[]>([])
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!ids) return setRefs([])
    let alive = true
    const load = () => listReferences().then((all) => alive && setRefs(all.filter((r) => ids.split(',').includes(r.id))))
    load()
    const off = onBroadcast((m) => m.kind === 'references' && load())
    return () => {
      alive = false
      off()
    }
  }, [ids, tick])
  return { refs, reload: () => setTick((t) => t + 1) }
}
