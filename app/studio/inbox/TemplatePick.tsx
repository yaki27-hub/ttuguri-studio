'use client'

import type { CardDesign } from '@/lib/work/types'

/** 만들 때 고르는 템플릿. settings = 설정의 카드뉴스 디자인(민트 등) 그대로 */
export type TemplateChoice = Extract<CardDesign, 'animal' | 'animal_reel'> | 'settings'

export const TEMPLATE_CHOICES: { v: TemplateChoice; label: string; hint: string }[] = [
  { v: 'animal', label: '동물 미니 카드뉴스 (4:5)', hint: '실제 사진 위 · 어두운 녹회색 · 흰 글씨 · 3~5장' },
  { v: 'animal_reel', label: '동물 사진 릴스 (9:16)', hint: '장마다 1080×1920 한 장 · 사진 + 큰 제목 (영상은 직접 이어 붙여요)' },
  { v: 'settings', label: '설정 템플릿 (민트 등)', hint: '설정 → 카드뉴스 디자인을 그대로 써요' },
]

export function TemplatePick({ value, onChange, count }: { value: TemplateChoice; onChange: (v: TemplateChoice) => void; count?: number }) {
  const cur = TEMPLATE_CHOICES.find((t) => t.v === value)
  return (
    <label className="tpl-pick small">
      템플릿{' '}
      <select value={value} onChange={(e) => onChange(e.target.value as TemplateChoice)}>
        {TEMPLATE_CHOICES.map((t) => (
          <option key={t.v} value={t.v}>
            {t.label}
          </option>
        ))}
      </select>
      <span className="muted"> {cur?.hint}</span>
      {value === 'animal' && count !== undefined && count > 0 && (count < 3 || count > 5) && <span className="warn-text"> · 미니 카드뉴스는 3~5장을 권해요 (지금 {count}장, 그대로 만들 수 있어요)</span>}
    </label>
  )
}
