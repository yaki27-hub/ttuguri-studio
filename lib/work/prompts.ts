import type { CastItem, CastPosition, CharacterSettings, Episode, FactStatus, Format, ImageMemo, Panel, Purpose, Ratio, Shot, Slide, StoryVersion } from './types'
import { artKontiLines } from './artGuide'
import { FORMAT_LABEL, byPage, countRange } from './format'
import { hookBlock } from './hooks'
import type { PanelDraftItem } from './repo'
import { SHOTS, SHOT_HINT, SHOT_LABEL, isShot, shotPlan } from './shots'

/* ───────── 프롬프트 ───────── */

/** 설정으로 만든 공통 지시문. 서버(AI 호출)와 수동 프롬프트가 같이 쓴다. */
export function buildSystem(s: CharacterSettings) {
  const ref = s.referenceAssetIds.length
    ? `캐릭터 레퍼런스 이미지 ${s.referenceAssetIds.length}장 등록됨 (작업자가 별도 첨부). 외형은 레퍼런스를 따른다.`
    : '캐릭터 레퍼런스 미등록. 외형을 새로 확정하거나 묘사하지 말 것.'
  return [
    `너는 인스타툰 「${s.seriesName}」의 제작 보조다. 주인공: ${s.characterName}.`,
    s.introduction && `작품 소개: ${s.introduction}`,
    s.voiceRules && `말투·연출: ${s.voiceRules}`,
    s.prohibitions && `금지사항:\n${s.prohibitions}`,
    s.styleNotes && `그림체 메모: ${s.styleNotes}`,
    s.recurringExpressions.length ? `반복 표현: ${s.recurringExpressions.join(', ')}` : '',
    ref,
    '공통 원칙: 원문에 없는 사건·대사·이유·시점을 사실처럼 만들지 않는다. 창작한 대사나 시각적 장치는 adaptationNotes 등에 "각색 제안"으로 표시한다. 모르는 사실은 미정으로 둔다. 감정 해석은 제안일 뿐이다.',
    '원문에서 "이 대사 그대로"처럼 고정해 달라고 한 말은 글자 하나 바꾸지 않고 쓴다.',
    '소재의 결을 지킨다: 웃긴 얘기는 짧은 밈처럼, 잔잔한 얘기는 그 분위기를 살려서. 억지로 웃기게 만들지 않는다.',
  ]
    .filter(Boolean)
    .join('\n')
}

const JSON_ONLY = '\n\n출력은 아래 형식의 JSON 하나만. 설명 문장, 마크다운, HTML 없이.'

function sourceBlock(ep: Episode) {
  const facts = ep.facts.map((f) => `- [${f.status}] ${f.text}`).join('\n')
  return [
    `원문 메모(수정 금지):\n"""${ep.originalMemo}"""`,
    ep.notes && `추가 메모/정정:\n${ep.notes}`,
    facts && `정리된 사실:\n${facts}`,
    ep.unknowns.length ? `미정: ${ep.unknowns.join(', ')}` : '',
    hookBlock(ep.hookId),
  ]
    .filter(Boolean)
    .join('\n\n')
}

function storyBlock(st?: StoryVersion) {
  if (!st) return ''
  return `현재 이야기:\n한 줄 요약: ${st.summary}\n도입: ${st.opening}\n전개: ${st.development}\n웃음 지점: ${st.humor}\n마무리: ${st.ending}\n형식: ${FORMAT_GUIDE[st.format]}`
}

function panelLine(p: Panel, i: number) {
  return JSON.stringify({
    id: p.id,
    order: i + 1,
    scene: p.scene,
    ...(p.action ? { action: p.action } : {}),
    cast: (p.cast ?? []).map(({ position, name, action, dialogue, fixed }) => ({ position, name, action, dialogue, ...(fixed ? { fixed: true } : {}) })),
    direction: p.direction ?? '',
    ...(p.shot ? { shot: p.shot } : {}),
    dialogue: p.dialogue,
    narration: p.narration,
    productionNotes: p.productionNotes,
    adaptationNotes: p.adaptationNotes,
    ...(p.locked ? { locked: true } : {}),
  })
}

/* ───────── 콘티 형식 ───────── */

export const FORMAT_GUIDE: Record<Format, string> = {
  single: '한컷 — 한 장면으로 끝나는 밈. 첫 화면 문구를 그림 안 자막으로 써도 된다.',
  four: '4컷 — 상황 → 진행 → 반전 단서 → 결말의 짧은 스토리.',
  captions: '컷자막형 — 2~4장. 장마다 그림 한 장과 짧은 자막 한 줄로 잔잔하게 흘러가는 이야기.',
  info: '정보툰 — 4~6장. 앞 장들은 주인공이 일하며 실제로 겪은 상황(공감), 마지막 1~2장은 그 경험에서 나온 실무 팁을 정리한 "정리 장". 정리 장은 저장하고 싶게 — 팁 3~5개를 짧게, 한 줄에 하나.',
}

/** 정보툰 콘티 규칙 */
const INFO_RULES = `- 정보툰: 앞 장들(2~4장)은 평소 에피소드처럼 상황과 대사로. 설명하지 말고 겪은 일을 보여 줘.
- 마지막 1~2장은 정리 장. scene은 "정리 장 — (정리 제목)"으로 시작하고, narration에 팁을 한 줄에 하나씩 3~5개(각 25자 안팎, 앞에 1. 2. 3.). 주인공은 팁을 가리키거나 메모를 든 모습 정도로 단순하게.
- 팁은 원문·이야기에 근거한 것만. 법·세금·금액처럼 틀리면 곤란한 내용은 단정하지 말고 adaptationNotes에 "확인 필요"라고 적어.
- 정리 장 앞 장은 공감으로 끝나야 정리 장이 "그래서 이렇게 한다"로 읽힌다.`

export const POSITION_LABEL: Record<CastPosition, string> = { left: '왼쪽', center: '가운데', right: '오른쪽', '': '' }
export const RATIO_LABEL: Record<Ratio, string> = { '4:5': '4:5 세로', '1:1': '1:1 정사각형' }

export const IMAGE_MEMO_FIELDS: { k: Exclude<keyof ImageMemo, 'ratio'>; label: (s: CharacterSettings) => string; placeholder: string }[] = [
  { k: 'composition', label: () => '구도', placeholder: '두 캐릭터가 나란히 보이는 정면 구도' },
  { k: 'placement', label: () => '캐릭터 배치', placeholder: '왼쪽 동료 / 오른쪽 뚜구리' },
  { k: 'characterLook', label: (s) => `${s.characterName} 외형`, placeholder: '기본 디자인 유지' },
  { k: 'extras', label: () => '주변 인물', placeholder: '얼굴 없는 익명 실루엣' },
  { k: 'background', label: () => '배경', placeholder: '사무실 책상, 모니터, 천장 에어컨' },
  { k: 'direction', label: () => '연출', placeholder: '대비를 소품과 행동으로 표현' },
  { k: 'text', label: () => '텍스트', placeholder: '이미지에는 넣지 않고 Figma에서 작업' },
]

/** 인물 대사 + 기타 대사를 “이름: "대사"” 줄로 */
export function dialogueLines(p: Pick<Panel, 'cast' | 'dialogue'>) {
  const out = (p.cast ?? []).filter((c) => c.dialogue.trim()).map((c) => `${c.name || '인물'}: "${c.dialogue.trim()}"`)
  if (p.dialogue?.trim()) out.push(p.dialogue.trim())
  return out
}

const bullets = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim().replace(/^[-•·]\s*/, ''))
    .filter(Boolean)
    .map((l) => `- ${l}`)

const castHead = (c: CastItem) => [POSITION_LABEL[c.position], c.name || '인물'].filter(Boolean).join(' — ')

/** 붙여넣기·공유용 콘티 문서 (제목 → 장면 → 인물별 → 핵심 연출 → 이미지 제작 메모 → 최종 대사) */
export function kontiDocument(ep: Episode, panels: Panel[], s: CharacterSettings, memo: ImageMemo) {
  const single = panels.length === 1
  const lines: string[] = ['상단 제목', `「${ep.title}」`, '', `형식: ${FORMAT_LABEL[ep.format]}`, '']
  if (ep.hookText?.trim()) lines.push('첫 화면 문구', ep.hookText.trim(), '')
  const shotsK = shotPlan(panels)
  panels.forEach((p, i) => {
    lines.push(`${cutName(ep, panels.length, i)} 장면 · ${SHOT_LABEL[shotsK[i].shot]}`, p.scene || '(미정)')
    if (p.action) lines.push(...bullets(p.action))
    lines.push('')
    for (const c of p.cast ?? []) {
      lines.push(castHead(c), ...bullets(c.action))
      if (c.dialogue.trim()) lines.push(`- 대사: "${c.dialogue.trim()}"`)
      lines.push('')
    }
    if (p.dialogue.trim()) lines.push('기타 대사·효과음', ...bullets(p.dialogue), '')
    if (p.narration.trim()) lines.push(textLabel(ep.format), ...bullets(p.narration), '')
    if (p.direction?.trim()) lines.push('핵심 연출', ...p.direction.trim().split('\n').map((l) => l.trim()).filter(Boolean), '')
    if (p.productionNotes.trim()) lines.push('제작 메모', p.productionNotes.trim(), '')
    if (p.adaptationNotes.trim()) lines.push(`각색 표시: ${p.adaptationNotes.trim()}`, '')
  })
  lines.push('이미지 제작 메모', '항목\t제작 가이드', `화면 비율\t${RATIO_LABEL[memo.ratio] ?? memo.ratio}`)
  for (const f of IMAGE_MEMO_FIELDS) if (memo[f.k].trim()) lines.push(`${f.label(s)}\t${memo[f.k].trim().replace(/\n/g, ' ')}`)
  const confirmed = ep.confirmedPanelRevision !== undefined && !ep.needsReview
  lines.push('', confirmed ? '최종 확정 대사' : '대사 (미확정)', `제목: ${ep.title}`)
  panels.forEach((p, i) => {
    const d = dialogueLines(p)
    if (!single && d.length) lines.push(cutName(ep, panels.length, i))
    lines.push(...d)
  })
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

/** 한컷 / 컷 2 / 2장 */
export function cutName(ep: Pick<Episode, 'format'>, count: number, i: number) {
  if (count === 1) return '한컷'
  return byPage(ep.format) ? `${i + 1}장` : `컷 ${i + 1}`
}

/** narration 칸 이름: 컷자막형은 자막 */
export const textLabel = (f: Format) => (f === 'captions' ? '자막' : f === 'info' ? '자막·팁 정리' : '속마음·내레이션')

/** 피그마용 ① 그릴 것만: 컷별 장면·인물 행동·핵심 연출 + 이미지 제작 메모 */
export function sceneSheet(ep: Episode, panels: Panel[], s: CharacterSettings, memo: ImageMemo) {
  const lines: string[] = [`「${ep.title}」 장면 설명 · ${FORMAT_LABEL[ep.format]}`, '']
  const shotsS = shotPlan(panels)
  panels.forEach((p, i) => {
    lines.push(`[${cutName(ep, panels.length, i)}] 샷: ${SHOT_LABEL[shotsS[i].shot]}`, p.scene || '(미정)')
    if (p.action) lines.push(...bullets(p.action))
    for (const c of p.cast ?? []) lines.push(`${castHead(c)}: ${c.action.split('\n').map((l) => l.trim().replace(/^[-•·]\s*/, '')).filter(Boolean).join(' / ') || '(행동 미정)'}`)
    if (p.direction?.trim()) lines.push(`핵심 연출: ${p.direction.trim().replace(/\n/g, ' / ')}`)
    if (p.productionNotes?.trim()) lines.push(`제작 메모: ${p.productionNotes.trim().replace(/\n/g, ' / ')}`)
    if (p.adaptationNotes?.trim()) lines.push(`각색: ${p.adaptationNotes.trim().replace(/\n/g, ' / ')}`)
    lines.push('')
  })
  lines.push('이미지 제작 메모', `화면 비율\t${RATIO_LABEL[memo.ratio] ?? memo.ratio}`)
  for (const f of IMAGE_MEMO_FIELDS) if (memo[f.k].trim()) lines.push(`${f.label(s)}\t${memo[f.k].trim().replace(/\n/g, ' ')}`)
  return lines.join('\n').trim() + '\n'
}

/** 피그마용 ② 화면에 올릴 글자만: 첫 화면 문구·대사·자막 */
export function screenTextSheet(ep: Episode, panels: Panel[]) {
  const lines: string[] = [`「${ep.title}」 화면 문구`, '']
  const hook = ep.hookText?.trim() ?? ''
  // 한컷에서 첫 화면 문구를 그림 안 자막으로 쓰면 같은 줄이 두 번 나오지 않게 한 번만 적는다
  const hookInPicture = ep.format === 'single' && panels.length === 1 && hook !== '' && panels[0].narration.trim() === hook
  if (hook) lines.push(hookInPicture ? '[첫 화면 문구 = 그림 안 자막]' : '[첫 화면 문구]', hook, '')
  panels.forEach((p, i) => {
    lines.push(`[${cutName(ep, panels.length, i)}]`)
    const d = dialogueLines(p)
    const txt = hookInPicture ? '' : p.narration.trim()
    if (hookInPicture) lines.push('(자막: 위 첫 화면 문구)')
    else if (!d.length && !txt) lines.push('(글자 없음 — 그림으로만)')
    lines.push(...d)
    if (txt) lines.push(`${textLabel(ep.format)}: ${txt}`)
    lines.push('')
  })
  return lines.join('\n').trim() + '\n'
}

/** 컷마다 카메라를 다르게 — 같은 자세·같은 화면이 반복되면 재미가 떨어진다 */
const SHOT_RULES = `- shot에는 컷의 카메라를 하나 골라: ${SHOTS.map((k) => `${k}(${SHOT_LABEL[k]})`).join(', ')}.
  · 강약을 줘. 바로 앞 컷과 같은 shot 금지, 4컷 이상이면 3가지 이상 섞어.
  · 화면·물건 속 사건(알림, 커서, 메시지, 제품)은 detail, 반응·반전·멍한 순간은 closeup, 도입은 보통 wide.
  · 모든 컷을 같은 책상·같은 각도로 두지 마. closeup·detail 컷에서는 배경을 과감히 빼도 된다.`

function memoBlock(memo: ImageMemo, s: CharacterSettings) {
  return `이번 편 이미지 제작 메모(현재 값):\n화면 비율: ${memo.ratio}\n${IMAGE_MEMO_FIELDS.map((f) => `${f.label(s)}: ${memo[f.k] || '(비어 있음)'}`).join('\n')}`
}

const PANEL_SHAPE = `{"scene":"장소와 전체 상황 한두 문장","cast":[{"position":"left|center|right","name":"인물 이름(주변 인물은 역할로 — 예: 동료 직원)","action":"차림·행동·표정·소품 (한 줄에 하나)","dialogue":"이 인물의 대사(없으면 빈 문자열)","fixed":false}],"direction":"핵심 연출 — 대비·거리감 등 이 컷에서 강조할 것","shot":"wide|medium|closeup|detail|over","dialogue":"인물에 속하지 않는 대사·효과음(보통 빈 문자열)","narration":"속마음·내레이션","productionNotes":"제작 메모","adaptationNotes":"각색 표시"}`

const MEMO_FIELDS_SHAPE = `"composition":"구도","placement":"캐릭터 배치","characterLook":"주인공 외형 지시","extras":"주변 인물","background":"배경 소품","direction":"연출","text":"텍스트 처리"`

export function sourcePrompt(ep: Episode, s: CharacterSettings) {
  return `${buildSystem(s)}

[작업: 소재 정리]
${sourceBlock(ep)}

원문을 바꾸지 말고 정리만 해. facts의 status는 원문에 있는 내용만 confirmed, 추정은 proposed, 모르는 것은 unknown. 결말을 바꿀 만큼 중요한 확인 질문만 unknowns 앞쪽에 최대 2개 넣어. purpose는 discovery/exploration/relationship 중 하나 제안.${JSON_ONLY}
{"situation":"한 줄 상황","facts":[{"text":"","status":"confirmed|proposed|unknown"}],"emotions":["제안"],"humorPoint":"","unknowns":[""],"tags":[""],"purpose":"discovery"}`
}

export function storyPrompt(ep: Episode, s: CharacterSettings) {
  return `${buildSystem(s)}

[작업: 이야기 정리]
${sourceBlock(ep)}
${ep.situation ? `\n한 줄 상황: ${ep.situation}` : ''}${ep.humorPoint ? `\n웃음 포인트: ${ep.humorPoint}` : ''}

가장 적합한 방향 1개만 제안해. 형식은 아래 중 소재에 어울리는 하나:\n${(Object.keys(FORMAT_GUIDE) as Format[]).map((f) => `- ${f}: ${FORMAT_GUIDE[f]}`).join('\n')}\n 첫 장면과 마지막 한 줄이 연결되게. 억지 반전 대신 실제 상황의 모순을 살려. 한컷이면 development는 빈 문자열이어도 된다. 원문에 나눌 만한 실무 요령(일하는 방법·대처법·도구 사용법)이 있을 때만 info를 고르고, 그때 humor에는 정리 장에 넣을 팁을 요약하고 ending은 정리 장 제목으로. reason은 한 문장.${JSON_ONLY}
{"summary":"","opening":"","development":"","humor":"","ending":"","recommendedFormat":"single|four|captions|info","reason":""}`
}

export function panelsPrompt(ep: Episode, st: StoryVersion | undefined, format: Format | 'auto', s: CharacterSettings, locked: Panel[], memo: ImageMemo, fixedLines: string[] = []) {
  const auto = format === 'auto'
  const [a, b] = auto ? [1, 4] : countRange(format)
  const n = auto ? '고른 형식에 맞는 수(한컷 1개, 4컷 4개, 컷자막형 2~4개, 정보툰 4~6개)' : a === b ? `${a}개` : format === 'info' ? `${a}~${b}개(이야기에 맞게, 보통 5장)` : `${a}~${b}개(이야기에 맞게, 보통 3장)`
  const fmtHead = auto
    ? `[작업: 콘티 — 형식 자동 추천]
이야기의 결을 보고 아래 중 가장 어울리는 형식 하나를 골라 format에 적어. 한컷으로 충분한 이야기를 늘리지 마. 정보툰은 원문에 나눌 만한 실무 요령이 있을 때만.
${(Object.keys(FORMAT_GUIDE) as Format[]).map((f) => `- ${f}: ${FORMAT_GUIDE[f]}`).join('\n')}`
    : `[작업: ${FORMAT_LABEL[format]} 콘티]
형식: ${FORMAT_GUIDE[format]}`
  return `${buildSystem(s)}

${fmtHead}
${sourceBlock(ep)}

${storyBlock(st)}

${memoBlock(memo, s)}

컷 ${n}를 만들어. 컷마다 핵심 행동 하나. 그림으로 읽히는 상황은 대사를 줄이고${format === 'info' ? '.' : ', 마지막 컷은 표정·행동·소품으로 끝내도 된다.'}
- 컷에 나오는 인물마다 cast 항목을 하나씩 만들고, 화면 위치(left/center/right)와 차림·행동·표정·소품을 한 줄에 하나씩 적어.
- 대사는 그 인물의 dialogue에. 인물당 짧은 한 문장, 빈 대사도 가능.
- direction에는 웃음이 전달되는 핵심 연출(대비, 거리감, 소품)을 짧게.
${SHOT_RULES}${artKontiLines(s).length ? `\n- 그림 설정(연출):\n${artKontiLines(s).map((l) => `  · ${l}`).join('\n')}` : ''}
- ${auto ? 'narration은 컷자막형이면 그 장에 올릴 자막 한 줄, 정보툰 정리 장이면 팁 목록, 아니면 속마음·내레이션이 꼭 필요할 때만.' : format === 'captions' ? 'narration에는 그 장에 올릴 자막 한 줄.' : format === 'info' ? 'narration은 앞 장에서는 짧은 자막(필요할 때만), 정리 장에서는 팁 목록.' : 'narration은 속마음·내레이션이 꼭 필요할 때만.'}${auto || format === 'info' ? `\n${auto ? '(정보툰을 고른 경우)\n' : ''}${INFO_RULES}` : ''}
- 원문에 없는 대사나 시각적 장치는 adaptationNotes에 "각색 제안"이라고 적어.
- hook은 첫 화면(첫 장)에 올릴 짧은 문구.${format === 'single' || auto ? ' 한컷이면 그림 안 자막으로 쓰인다.' : ''}
- title은 짧은 상단 제목 제안. imageMemo는 이번 편에 맞게 채우되, 비어 있지 않은 현재 값은 그대로 두고 화면 비율은 넣지 마.${
    locked.length ? `\n다음 컷은 잠겨 있어 바뀌지 않으니 흐름만 맞춰:\n${locked.map(panelLine).join('\n')}` : ''
  }${fixedLines.length ? `\n다음 대사는 고정이야. 글자 그대로 넣고 그 cast의 fixed를 true로:\n${fixedLines.join('\n')}` : ''}${JSON_ONLY}
{"title":"상단 제목",${auto ? '"format":"single|four|captions|info",' : ''}"hook":"첫 화면 문구","panels":[${PANEL_SHAPE}],"imageMemo":{${MEMO_FIELDS_SHAPE}}}`
}

/** 다른 곳(ChatGPT 등)에서 만든 콘티 글을 앱 형식으로 옮긴다. 내용은 바꾸지 않는다. */
export function importKontiPrompt(text: string, s: CharacterSettings) {
  return `${buildSystem(s)}

[작업: 콘티 옮겨 적기]
아래 <콘티> 안의 글은 작업자가 다른 곳에서 이미 확정한 콘티다. 내용을 고치거나 다듬지 말고, 적힌 그대로 JSON 칸에 나눠 담아.
- 컷 수는 글에 적힌 대로(한컷이면 1개, 4컷이면 4개, 장마다 자막이 붙는 형식이면 그 장 수). format은 single(한컷)/four(4컷)/captions(2~4장 컷자막형)/info(4~6장, 마지막에 팁 정리 장이 있는 정보툰) 중 글에 맞는 것.
- 첫 화면 문구가 있으면 hook에. 장별 자막은 narration에.
- 인물별 블록(예: "왼쪽 — 동료 직원")은 cast 항목 하나로. 위치는 left/center/right, 없으면 빈 문자열. 블록 안의 줄은 action에 한 줄씩, "대사:" 줄은 dialogue로.
- 글에 없는 칸은 빈 문자열. 새 대사·연출을 지어내지 마. adaptationNotes도 글에 없으면 빈 문자열.
- "최종 확정 대사"가 따로 있으면 그 대사를 해당 인물의 dialogue로 쓴다.
- 이미지 제작 메모 표가 있으면 imageMemo에, 화면 비율은 ratio에 "1:1" 또는 "4:5"로.

<콘티>
${text.trim()}
</콘티>${JSON_ONLY}
{"title":"상단 제목","format":"single|four|captions|info","hook":"첫 화면 문구","panels":[${PANEL_SHAPE}],"imageMemo":{"ratio":"1:1|4:5",${MEMO_FIELDS_SHAPE}}}`
}

export type PanelOp = 'rewrite' | 'shorten' | 'expression' | 'ending'
export const PANEL_OP_LABEL: Record<PanelOp, string> = {
  rewrite: '이 컷만 수정',
  shorten: '대사 줄이기',
  expression: '표정으로 전달하기',
  ending: '마무리 다시 쓰기',
}

export function panelOpPrompt(op: PanelOp, target: Panel, all: Panel[], ep: Episode, st: StoryVersion | undefined, s: CharacterSettings, request: string) {
  const task = {
    rewrite: `이 컷만 다시 써. 요청: ${request || '(특별 요청 없음 — 더 간결하고 자연스럽게)'}`,
    shorten: '이 컷의 대사를 더 짧게 줄여. 의미가 그림으로 전달되면 대사를 비워도 된다.',
    expression: '대사·내레이션 대신 표정과 행동으로 전달되게 바꿔. 인물 대사는 최소화.',
    ending: `마지막 컷만 다시 써. 첫 장면과 연결되는 건조한 마무리로. 교훈·설명형 마무리 금지. ${request}`,
  }[op]
  return `${buildSystem(s)}

[작업: 부분 수정 — 대상 컷 id ${target.id}만]
${sourceBlock(ep)}

${storyBlock(st)}

전체 컷(참고용, 대상 외에는 바꾸지 말 것):
${all.map(panelLine).join('\n')}

${task}
인물별 위치·행동·대사는 cast에, 핵심 연출은 direction에, 카메라는 shot에 둬. 앞뒤 컷과 같은 shot은 피해.${JSON_ONLY}
{"panels":[${PANEL_SHAPE.replace('{', `{"id":"${target.id}",`)}]}`
}

export function publishPrompt(ep: Episode, st: StoryVersion | undefined, panels: Panel[], slides: Slide[], s: CharacterSettings) {
  return `${buildSystem(s)}

[작업: 게시 문구]
${storyBlock(st)}

컷:
${panels.map(panelLine).join('\n')}

슬라이드(id와 연결된 컷):
${slides.map((sl, i) => `${i + 1}. ${sl.id} (${sl.kind === 'cover' ? '표지' : '본문'}) 컷: ${sl.panelIds.join(', ') || '없음'}`).join('\n')}

짧은 캡션 1안(해시태그 제외), 자연스러운 댓글 유도 질문(선택, 억지스러우면 빈 문자열), 관련 해시태그 5~10개(# 없이), 슬라이드별 대체텍스트 초안(slides는 위 슬라이드 ${slides.length}개에 하나씩, 정확히 ${slides.length}개). 실명·회사명 노출 금지.${JSON_ONLY}
{"caption":"","question":"","hashtags":[""],"slides":[{"slideId":"","altText":""}]}`
}

export function sceneDescription(p: Panel, idx: number, s: CharacterSettings, memo: ImageMemo, shot?: Shot) {
  const ref = s.referenceAssetIds.length ? `캐릭터 레퍼런스 ${s.referenceAssetIds.length}장 첨부 기준` : '캐릭터 레퍼런스 미등록 — 외형 임의 확정 금지'
  const cast = (p.cast ?? []).map((c) => [castHead(c), ...bullets(c.action)].join('\n'))
  const memoLines = IMAGE_MEMO_FIELDS.filter((f) => memo[f.k].trim()).map((f) => `${f.label(s)}: ${memo[f.k].trim()}`)
  const d = dialogueLines(p)
  return [
    `[그림 설명 — ${s.seriesName} 컷 ${idx + 1}]`,
    `화면 비율: ${RATIO_LABEL[memo.ratio] ?? memo.ratio}`,
    shot && `샷: ${SHOT_LABEL[shot]} — ${SHOT_HINT[shot]}`,
    `장면: ${p.scene || '(미정)'}`,
    p.action && `행동·표정: ${p.action}`,
    cast.length ? `\n${cast.join('\n\n')}\n` : '',
    p.direction && `핵심 연출: ${p.direction}`,
    `캐릭터: ${s.characterName} (${ref})`,
    ...memoLines,
    s.styleNotes && `그림체: ${s.styleNotes}`,
    '※ 그림에는 글자·말풍선 넣지 않기 (대사는 별도 레이어)',
    '\n[올릴 텍스트 — 말풍선/내레이션 레이어]',
    `대사: ${d.length ? `\n${d.join('\n')}` : '(없음)'}`,
    `속마음·내레이션: ${p.narration || '(없음)'}`,
    p.productionNotes && `\n제작 메모: ${p.productionNotes}`,
  ]
    .filter((x): x is string => typeof x === 'string' && x !== '')
    .join('\n')
}

/* ───────── 결과 파싱·검증 ───────── */

export class ParseError extends Error {
  constructor(public errors: string[]) {
    super(errors.join('\n'))
  }
}

export function extractJSON(text: string): unknown {
  const t = text.trim()
  if (!t) throw new ParseError(['붙여넣은 내용이 비어 있어요.'])
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fence ? fence[1] : t.slice(Math.max(0, t.indexOf('{')), t.lastIndexOf('}') + 1)
  try {
    return JSON.parse(body)
  } catch (e) {
    throw new ParseError([`JSON 형식이 아니에요: ${(e as Error).message}`])
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function str(o: Record<string, unknown>, k: string, errs: string[], required = false, path = k) {
  const v = o[k]
  if (v === undefined || v === null) {
    if (required) errs.push(`${path}: 필수 항목이 없어요.`)
    return ''
  }
  if (typeof v !== 'string') {
    errs.push(`${path}: 문자열이어야 해요.`)
    return ''
  }
  if (required && !v.trim()) errs.push(`${path}: 비어 있어요.`)
  return v
}

function strArr(o: Record<string, unknown>, k: string, errs: string[]) {
  const v = o[k]
  if (v === undefined) return []
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    errs.push(`${k}: 문자열 배열이어야 해요.`)
    return []
  }
  return (v as string[]).map((x) => x.trim()).filter(Boolean)
}

export interface SourceOut {
  situation: string
  facts: { text: string; status: FactStatus }[]
  emotions: string[]
  humorPoint: string
  unknowns: string[]
  tags: string[]
  purpose?: Purpose
}

export function parseSource(raw: unknown): SourceOut {
  const errs: string[] = []
  if (!isObj(raw)) throw new ParseError(['최상위가 객체({})여야 해요.'])
  const situation = str(raw, 'situation', errs, true)
  const facts: SourceOut['facts'] = []
  if (raw.facts !== undefined) {
    if (!Array.isArray(raw.facts)) errs.push('facts: 배열이어야 해요.')
    else
      raw.facts.forEach((f, i) => {
        if (!isObj(f)) return errs.push(`facts[${i}]: 객체여야 해요.`)
        const text = str(f, 'text', errs, true, `facts[${i}].text`)
        const status = f.status
        if (status !== 'confirmed' && status !== 'proposed' && status !== 'unknown')
          errs.push(`facts[${i}].status: confirmed/proposed/unknown 중 하나여야 해요.`)
        else if (text) facts.push({ text, status })
      })
  }
  let purpose: Purpose | undefined
  if (raw.purpose !== undefined && raw.purpose !== '') {
    if (raw.purpose === 'discovery' || raw.purpose === 'exploration' || raw.purpose === 'relationship') purpose = raw.purpose
    else errs.push('purpose: discovery/exploration/relationship 중 하나여야 해요.')
  }
  const out = {
    situation,
    facts,
    emotions: strArr(raw, 'emotions', errs),
    humorPoint: str(raw, 'humorPoint', errs),
    unknowns: strArr(raw, 'unknowns', errs),
    tags: strArr(raw, 'tags', errs).map((t) => t.replace(/^#/, '')),
    purpose,
  }
  if (errs.length) throw new ParseError(errs)
  return out
}

export interface StoryOut {
  summary: string
  opening: string
  development: string
  humor: string
  ending: string
  recommendedFormat: Format
  reason: string
}

export function parseStory(raw: unknown): StoryOut {
  const errs: string[] = []
  if (!isObj(raw)) throw new ParseError(['최상위가 객체({})여야 해요.'])
  const f = raw.recommendedFormat
  if (f !== 'single' && f !== 'four' && f !== 'captions' && f !== 'info') errs.push('recommendedFormat: single, four, captions, info 중 하나여야 해요.')
  const out = {
    summary: str(raw, 'summary', errs, true),
    opening: str(raw, 'opening', errs),
    development: str(raw, 'development', errs),
    humor: str(raw, 'humor', errs),
    ending: str(raw, 'ending', errs, true),
    recommendedFormat: (f === 'single' || f === 'captions' || f === 'info' ? f : 'four') as Format,
    reason: str(raw, 'reason', errs),
  }
  if (errs.length) throw new ParseError(errs)
  return out
}

export function parsePanels(raw: unknown, expect?: { ids?: string[]; range?: [number, number] }): PanelDraftItem[] {
  const errs: string[] = []
  if (!isObj(raw)) throw new ParseError(['최상위가 객체({})여야 해요.'])
  if (!Array.isArray(raw.panels) || raw.panels.length === 0) throw new ParseError(['panels: 컷이 하나 이상 있는 배열이어야 해요.'])
  const items: PanelDraftItem[] = raw.panels.map((p, i) => {
    if (!isObj(p)) {
      errs.push(`panels[${i}]: 객체여야 해요.`)
      return { scene: '', action: '', cast: [], direction: '', dialogue: '', narration: '', productionNotes: '', adaptationNotes: '' }
    }
    const P = `panels[${i}]`
    const item: PanelDraftItem = {
      scene: str(p, 'scene', errs, true, `${P}.scene`),
      action: str(p, 'action', errs, false, `${P}.action`),
      cast: parseCast(p.cast, P, errs),
      direction: str(p, 'direction', errs, false, `${P}.direction`),
      ...(isShot(p.shot) ? { shot: p.shot } : {}),
      dialogue: str(p, 'dialogue', errs, false, `${P}.dialogue`),
      narration: str(p, 'narration', errs, false, `${P}.narration`),
      productionNotes: str(p, 'productionNotes', errs, false, `${P}.productionNotes`),
      adaptationNotes: str(p, 'adaptationNotes', errs, false, `${P}.adaptationNotes`),
    }
    if (typeof p.id === 'string') item.id = p.id
    return item
  })
  if (expect?.ids) {
    if (items.length !== expect.ids.length) errs.push(`panels: 대상 컷 ${expect.ids.length}개만 있어야 해요 (현재 ${items.length}개).`)
    items.forEach((it, i) => {
      if (it.id && !expect.ids!.includes(it.id)) errs.push(`panels[${i}].id: 대상이 아닌 컷 id예요 (${it.id}).`)
      if (!it.id) it.id = expect.ids![i]
    })
  }
  const r = expect?.range
  if (r && !expect.ids && (items.length < r[0] || items.length > r[1]))
    errs.push(`panels: ${r[0] === r[1] ? `${r[0]}컷` : `${r[0]}~${r[1]}컷`}이어야 해요 (현재 ${items.length}컷). 그래도 적용하려면 형식을 바꿔 주세요.`)
  if (errs.length) throw new ParseError(errs)
  return items
}

function parseCast(v: unknown, P: string, errs: string[]): CastItem[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) {
    errs.push(`${P}.cast: 배열이어야 해요.`)
    return []
  }
  return v.flatMap((c, j) => {
    const C = `${P}.cast[${j}]`
    if (!isObj(c)) {
      errs.push(`${C}: 객체여야 해요.`)
      return []
    }
    const pos = c.position ?? ''
    if (pos !== '' && pos !== 'left' && pos !== 'center' && pos !== 'right') errs.push(`${C}.position: left/center/right 중 하나여야 해요.`)
    // 줄 목록을 배열로 보내는 경우도 받아 준다
    const action = Array.isArray(c.action) && c.action.every((x) => typeof x === 'string') ? (c.action as string[]).join('\n') : str(c, 'action', errs, false, `${C}.action`)
    const item: CastItem = {
      id: Math.random().toString(36).slice(2, 10),
      position: pos === 'left' || pos === 'center' || pos === 'right' ? pos : '',
      name: str(c, 'name', errs, false, `${C}.name`),
      action,
      dialogue: str(c, 'dialogue', errs, false, `${C}.dialogue`),
      ...(c.fixed === true ? { fixed: true } : {}),
    }
    return [item]
  })
}

export interface PanelsDoc {
  title: string
  hook: string
  format?: Format
  imageMemo: Partial<ImageMemo>
  items: PanelDraftItem[]
}

/** 콘티 전체 초안: 제목·컷·이미지 제작 메모 */
export function parsePanelsDoc(raw: unknown, expect?: { range?: [number, number] }): PanelsDoc {
  const items = parsePanels(raw, expect)
  const o = raw as Record<string, unknown>
  const errs: string[] = []
  const title = typeof o.title === 'string' ? o.title.trim().replace(/^「|」$/g, '') : ''
  const imageMemo: Partial<ImageMemo> = {}
  if (o.imageMemo !== undefined) {
    if (!isObj(o.imageMemo)) errs.push('imageMemo: 객체여야 해요.')
    else {
      const m = o.imageMemo
      if (m.ratio !== undefined && m.ratio !== '') {
        const r = String(m.ratio).replace(/\s/g, '')
        if (r.startsWith('1:1')) imageMemo.ratio = '1:1'
        else if (r.startsWith('4:5')) imageMemo.ratio = '4:5'
        else errs.push('imageMemo.ratio: "1:1" 또는 "4:5"여야 해요.')
      }
      for (const f of IMAGE_MEMO_FIELDS) {
        const v = str(m, f.k, errs, false, `imageMemo.${f.k}`).trim()
        if (v) imageMemo[f.k] = v
      }
    }
  }
  const hook = typeof o.hook === 'string' ? o.hook.trim() : ''
  const format = o.format === 'single' || o.format === 'four' || o.format === 'captions' || o.format === 'info' ? o.format : undefined
  if (errs.length) throw new ParseError(errs)
  return { title, hook, format, imageMemo, items }
}

export interface PublishOut {
  caption: string
  question: string
  hashtags: string[]
  slides: { slideId: string; altText: string }[]
}

export function parsePublish(raw: unknown, slideIds: string[]): PublishOut {
  const errs: string[] = []
  if (!isObj(raw)) throw new ParseError(['최상위가 객체({})여야 해요.'])
  // 대체텍스트는 캡션보다 덜 중요하다. AI가 id를 잘못 옮겨 적거나(긴 id) 슬라이드가 아직 없어서
  // 번호를 지어내도 캡션까지 버리지 않는다: id가 안 맞으면 순서로 맞추고, 그래도 없으면 slideId를 비워 둔다.
  const slides: PublishOut['slides'] = []
  if (Array.isArray(raw.slides)) {
    const used = new Set<string>()
    raw.slides.forEach((s, i) => {
      if (!isObj(s)) return
      const altText = typeof s.altText === 'string' ? s.altText.trim() : ''
      if (!altText) return
      const given = typeof s.slideId === 'string' ? s.slideId.trim() : ''
      const num = /^\d+$/.test(given) ? slideIds[Number(given) - 1] : undefined
      let slideId = slideIds.includes(given) ? given : num ?? slideIds[i] ?? ''
      if (slideId && used.has(slideId)) slideId = ''
      if (slideId) used.add(slideId)
      slides.push({ slideId, altText })
    })
  }
  // 슬라이드가 있으면 그 수만큼만: 짝이 안 맞는 남는 대체텍스트(지운 장 몫 등)는 버린다.
  if (slideIds.length) {
    const kept = slides.filter((x) => x.slideId)
    slides.length = 0
    slides.push(...kept.slice(0, slideIds.length))
  }
  const out = {
    caption: str(raw, 'caption', errs, true),
    question: str(raw, 'question', errs),
    hashtags: strArr(raw, 'hashtags', errs).map((t) => t.replace(/^#/, '')),
    slides,
  }
  if (errs.length) throw new ParseError(errs)
  return out
}
