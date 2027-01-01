'use client'

import { useEffect, useRef, useState } from 'react'
import { savePublication } from '@/lib/work/repo'
import type { Publication } from '@/lib/work/types'
import { Field, ListField } from './ui'

/** 타자를 멈추고 이만큼 지나면 저장한다 */
const WAIT_MS = 500

type CaptionText = Pick<Publication, 'caption' | 'question' | 'hashtags'>
const keyOf = (t: CaptionText) => JSON.stringify([t.caption, t.question ?? '', t.hashtags])

/**
 * 한 번에 만들기 결과에서 인스타에 붙여넣을 글(캡션·질문·해시태그)을 그 자리에서 고친다.
 * 적는 대로 아래 미리보기에 보이고(onChange), 타자를 멈추면 저장한다.
 */
export default function CaptionQuickEdit({ pub, onChange }: { pub: Publication; onChange: (p: Publication) => void }) {
  const [state, setState] = useState<'idle' | 'wait' | 'ok' | 'err'>('idle')
  const [err, setErr] = useState('')
  const saved = useRef(keyOf(pub))
  const latest = useRef(pub)
  latest.current = pub

  async function flush() {
    const p = latest.current
    if (keyOf(p) === saved.current) return
    try {
      await savePublication(p)
      saved.current = keyOf(p)
      setState('ok')
    } catch (e) {
      setErr((e as Error).message)
      setState('err')
    }
  }

  const key = keyOf(pub)
  useEffect(() => {
    if (key === saved.current) return
    setState('wait')
    const h = setTimeout(flush, WAIT_MS)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // 기다리는 중에 닫아도 적은 글은 저장한다
  useEffect(
    () => () => {
      void flush()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const edit = (patch: Partial<CaptionText>) => onChange({ ...pub, ...patch })

  return (
    <div className="quick-edit" aria-label="인스타에 붙여넣을 글 고치기">
      <Field label="캡션" value={pub.caption} rows={4} onChange={(v) => edit({ caption: v })} />
      {pub.includeQuestion && <Field label="끝에 붙는 질문" value={pub.question ?? ''} rows={1} onChange={(v) => edit({ question: v })} />}
      <ListField label="해시태그" value={pub.hashtags} onChange={(v) => edit({ hashtags: v })} hint="# 없이 쉼표로 구분" />
      <p className="hint" role="status" aria-live="polite">
        {state === 'wait' && '적는 중…'}
        {state === 'ok' && '저장했어요. 아래 글이 인스타에 올라갈 모습이에요.'}
        {state === 'idle' && '고치면 아래 글에 바로 보여요. 출처·AI 이미지 표기는 끝에 자동으로 붙어요.'}
      </p>
      {state === 'err' && <p className="error">저장하지 못했어요: {err}</p>}
    </div>
  )
}
