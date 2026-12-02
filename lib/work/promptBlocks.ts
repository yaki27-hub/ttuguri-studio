/*
 * 인스타툰 이미지 프롬프트 8블록 (개발 브리프 5장)
 *
 *   {출력형식} {장면} {캐릭터락} {화풍락} {드로잉규칙} {일관성규칙} {대사규칙} {출력계약}
 *
 * 사용자가 쓰는 건 장면(콘티)뿐이고 나머지는 설정·고정 문장에서 채운다.
 * 블록마다 한국어/영어를 골라 같은 컷을 두 언어로 비교할 수 있다 (설정 → 이미지 프롬프트 블록).
 * 장면 블록의 내용(콘티·카메라·배경 지시)은 언어 설정과 상관없이 한국어로 들어가고, 머리말만 바뀐다.
 */
import { RATIO_LABEL } from './prompts'
import { SHOT_CAMERA, SHOT_LABEL } from './shots'
import { ART_RULES, artPromptLines, bgStyleOf, densityBlock, ruleOn } from './artGuide'
import type { CharacterSettings, ImageMemo, Panel, PromptBlockId, PromptLang, Shot } from './types'

export const PROMPT_BLOCKS: { id: PromptBlockId; label: string; source: string }[] = [
  { id: 'format', label: '1. 출력 형식', source: '고정 — 컷 1장·비율·칸 나누기 금지' },
  { id: 'scene', label: '2. 장면·포즈', source: '콘티 — 카메라·배경·장면·인물 행동 (내용은 늘 한국어)' },
  { id: 'charLock', label: '3. 캐릭터 락', source: '설정 — 캐릭터 락 문장 + 레퍼런스 안내' },
  { id: 'styleLock', label: '4. 화풍 락', source: '설정 — 그림체 메모' },
  { id: 'drawing', label: '5. 드로잉 규칙', source: '고정 — 손그림 선, 매끈한 AI 느낌 금지' },
  { id: 'consistency', label: '6. 일관성 규칙', source: '고정 — 외형은 똑같이, 선만 느슨하게' },
  { id: 'dialogue', label: '7. 대사·말풍선', source: '고정 — 글자는 피그마에서 (그림엔 넣지 않음)' },
  { id: 'contract', label: '8. 출력 계약', source: '고정 — 마지막에 금지 사항 한 번 더' },
]

export const langOf = (s: Pick<CharacterSettings, 'promptLang'>, id: PromptBlockId): PromptLang => s.promptLang?.[id] ?? 'ko'

type Blocks = Record<PromptBlockId, string>
const ORDER = PROMPT_BLOCKS.map((b) => b.id)

/** 블록을 정해진 순서로 이어 붙인다 (빈 블록은 건너뜀) */
export function assemble(b: Blocks) {
  return ORDER.map((id) => b[id].trim())
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
}

const on = (s: CharacterSettings, id: string) => ruleOn(ART_RULES.find((r) => r.id === id)!, s)
const bullets = (xs: (string | false | undefined | null)[]) => xs.filter((x): x is string => !!x && !!x.trim()).map((x) => `- ${x.trim()}`).join('\n')

/** 캐릭터 락 문장: 설정의 캐릭터 락 → 없으면 편 이미지 메모의 외형 */
export function lockText(s: CharacterSettings, memo?: ImageMemo) {
  return [s.characterLock?.trim() || memo?.characterLook.trim() || '', on(s, 'idMarks') && ART_RULES.find((r) => r.id === 'idMarks')!.prompt]
    .filter(Boolean)
    .join(' ')
    .replace(/[.。\s]+$/, '')
}

function charLockBlock(s: CharacterSettings, lang: PromptLang, refCount: number, memo?: ImageMemo, forSheet = false) {
  const name = s.characterName || '주인공'
  const lock = lockText(s, memo)
  const sheet = !!s.sheetAssetId && s.referenceAssetIds[0] === s.sheetAssetId
  if (lang === 'en')
    return [
      `CHARACTER LOCK: "${name}"${lock ? ` — ${lock}` : ''}.`,
      `ALWAYS keep this exact face, body shape, proportions, colors and line weight. NEVER redesign the character or add new features.`,
      refCount
        ? `The ${refCount} attached image(s) are the reference for "${name}"${sheet ? ' (the first one is the model sheet: full body + expressions)' : ''}. Copy the character's look EXACTLY, but do NOT copy the reference's background, pose, framing or camera distance — follow ${forSheet ? 'the sheet layout' : 'the scene'} above.`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
  return [
    `캐릭터 고정: 「${name}」${lock ? ` — ${lock}` : ''}.`,
    '이 캐릭터의 얼굴·몸 모양·등신 비율·색·선 굵기는 항상 똑같이. 절대 새 디자인으로 바꾸거나 특징을 더하지 마.',
    refCount
      ? `함께 보낸 이미지 ${refCount}장은 「${name}」의 레퍼런스야${sheet ? ' (첫 장은 전신·표정 모델 시트)' : ''}. 외형은 정확히 따르되, 레퍼런스 속 배경·포즈·구도·카메라 거리는 따라 하지 말고 ${forSheet ? '위 시트 구성' : '위 장면'}대로 새로 그려.`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
}

function styleLockBlock(s: CharacterSettings, lang: PromptLang, memo?: ImageMemo) {
  const style = s.styleNotes.trim().replace(/\n/g, ' ')
  const tone = memo && bgStyleOf(s) !== 'none' ? memo.background.trim() : ''
  if (!style && !tone) return ''
  if (lang === 'en') return [`STYLE LOCK (same in every panel): ${style || '(see reference)'}`, tone && `Background tone: ${tone}`].filter(Boolean).join('\n')
  return [`화풍 고정(모든 컷 같게): ${style || '레퍼런스 그림체'}`, tone && `배경 톤: ${tone}`].filter(Boolean).join('\n')
}

const DRAWING = {
  ko: '드로잉 규칙: 최소한의 선으로 1분 만에 쓱 그린 것처럼. 태블릿 손그림처럼 살짝 삐뚤빼뚤하고 굵기가 조금씩 다른 선으로. 깔끔한 벡터·3D·광택·그라데이션 렌더링은 절대 금지 — AI 특유의 매끈함이 보이면 손그림 인스타툰 느낌이 사라져. 색은 평평하게 칠하고 명암·입체 그림자는 넣지 마(발밑 옅은 그림자 하나만 괜찮아).',
  en: 'DRAWING RULES: draw it like a quick 1-minute doodle with minimal lines. Slightly wobbly, hand-drawn tablet lines with uneven weight. NEVER clean vector, 3D, glossy or gradient rendering — that AI smoothness kills the hand-drawn comic feel. Flat colors, NO shading or volume (one faint shadow under the feet is OK).',
}

const CONSISTENCY = {
  ko: '일관성 규칙: 얼굴·머리·몸 색·식별 요소·등신 비율은 모든 컷에서 레퍼런스와 정확히 똑같이. 컷마다 바뀌는 건 카메라·포즈·표정뿐이고, 선만 느슨하게 그려.',
  en: 'CONSISTENCY: face, head, body colors, identifying marks and proportions are EXACTLY the same as the reference in EVERY panel. Only the camera, pose and expression change — only the linework is loose.',
}

/* ───────── 인스타툰 컷 ───────── */

export function cutBlocks(p: Panel, i: number, s: CharacterSettings, memo: ImageMemo, refCount = 0, shot: Shot = 'medium', near: Shot[] = []): Blocks {
  const L = (id: PromptBlockId) => langOf(s, id)
  const top = on(s, 'top25')
  const none = bgStyleOf(s) === 'none'
  const others = [...new Set(near.filter((x) => x !== shot))].map((x) => SHOT_LABEL[x])
  const cast = (p.cast ?? []).map((c) => {
    const pos = { left: '왼쪽', center: '가운데', right: '오른쪽', '': '' }[c.position]
    const act = c.action.split('\n').map((l) => l.trim().replace(/^[-•·]\s*/, '')).filter(Boolean).join(', ')
    return `  · ${[pos, c.name || '인물'].filter(Boolean).join(' ')}: ${act || '(행동 미정)'}`
  })
  const ratio = RATIO_LABEL[memo.ratio] ?? memo.ratio

  const format =
    L('format') === 'en'
      ? `ONE single panel (cut ${i + 1}) of the Korean Instagram comic "${s.seriesName}". Aspect ratio ${memo.ratio}. Fill the whole canvas with ONE scene — NO panel borders, NO grid, NO multiple panels.`
      : `인스타툰 「${s.seriesName}」 컷 ${i + 1} 한 장. 비율 ${ratio}. 한 장면을 한 칸에 꽉 채워 그려 — 칸 나누기·테두리·여러 컷 배치 금지.`

  const scene = [
    L('scene') === 'en' ? 'SCENE & POSE (storyboard, written in Korean):' : '장면·포즈 (콘티):',
    `카메라(${SHOT_LABEL[shot]}): ${SHOT_CAMERA[shot]}`,
    ...densityBlock(s, shot),
    `이 편의 컷들은 카메라 거리·각도·포즈가 서로 달라야 해. 다른 컷처럼 '책상 앞에 앉아 모니터를 보는 같은 구도'를 반복하지 마.${others.length ? ` (앞뒤 컷은 ${others.join('·')}이야.)` : ''}`,
    `장면: ${p.scene || '(미정)'}`,
    p.action.trim() && `행동·표정: ${p.action.trim()}`,
    cast.length ? `인물:\n${cast.join('\n')}` : '',
    p.direction.trim() && `핵심 연출: ${p.direction.trim()}`,
    // 편 전체 메모는 모든 컷에 같이 들어가므로, 카메라 지시와 부딪히면 카메라가 우선
    memo.composition.trim() && `편 전체 구도 참고(위 카메라가 우선): ${memo.composition.trim()}`,
    memo.placement.trim() && shot !== 'detail' && `배치 참고: ${memo.placement.trim()}`,
    memo.direction.trim() && `연출: ${memo.direction.trim()}`,
    memo.extras.trim() && `주변 인물: ${memo.extras.trim()}`,
    `연출 규칙(그림 설정):\n${bullets(artPromptLines(s))}`,
  ]
    .filter(Boolean)
    .join('\n')

  const dialogue =
    L('dialogue') === 'en'
      ? `TEXT & SPEECH BUBBLES: put NO text at all in this image — dialogue and titles are added later in Figma. NO Korean, English, numbers, speech bubbles, signs or on-screen text; draw paper and screens with lines or blank shapes only. ${top ? 'Keep the top ~25% as simple empty space for the bubbles.' : 'Leave a little empty space at the top for the bubbles.'}`
      : `대사·말풍선: 이 그림에는 글자를 하나도 넣지 마 — 대사·제목은 나중에 피그마에서 올려. 한글·영어·숫자·말풍선·간판·화면 속 글씨 모두 금지, 종이나 화면은 선이나 빈칸으로만. ${top ? '위쪽 약 25%는 말풍선 자리로 단순하게 비워 둬.' : '말풍선 자리만 위쪽에 조금 비워 둬.'}`

  const contract =
    L('contract') === 'en'
      ? `OUTPUT CONTRACT: exactly ONE panel, camera = ${shot}. NO text, NO speech bubbles, NO borders, NO watermark. ${none ? 'NO background: pure white, only the characters and the key objects.' : 'Keep the background simple with plenty of empty space.'} The main character looks EXACTLY like the reference.`
      : `출력 계약: 한 칸짜리 그림 1장, 카메라는 ${SHOT_LABEL[shot]}. 글자·말풍선·테두리·워터마크 금지. ${none ? '배경 없이 순백 바탕, 인물과 핵심 물건만.' : '배경은 단순하게, 빈 면을 넉넉히.'} 주인공 외형은 레퍼런스와 똑같이.`

  return {
    format,
    scene,
    charLock: charLockBlock(s, L('charLock'), refCount, memo),
    styleLock: styleLockBlock(s, L('styleLock'), memo),
    drawing: DRAWING[L('drawing')],
    consistency: CONSISTENCY[L('consistency')],
    dialogue,
    contract,
  }
}

/* ───────── 캐릭터 시트 (왼쪽 전신 + 오른쪽 표정 7종) ───────── */

export const SHEET_RATIO = '3:2'
export const SHEET_EXPRESSIONS = ['기본(반쯤 감긴 무덤덤한 눈)', '기쁨', '화남', '슬픔(눈물 한 방울)', '깜짝 놀람', '당황(땀방울)', '허무·멍함']
const SHEET_EXPRESSIONS_EN = ['neutral (half-closed, deadpan eyes)', 'happy', 'angry', 'sad (one tear)', 'shocked', 'flustered (sweat drop)', 'blank / dazed']

export function sheetBlocks(s: CharacterSettings, refCount = 0): Blocks {
  const L = (id: PromptBlockId) => langOf(s, id)
  const name = s.characterName || '주인공'
  return {
    format:
      L('format') === 'en'
        ? `ONE character model sheet image, landscape ${SHEET_RATIO}. Left third: ONE full-body front view. Right two-thirds: EXACTLY 7 head-and-shoulders expressions of the SAME character — top row 4, bottom row 3 (NOT 8, NOT 9, NOT a 3×3 grid).`
        : `캐릭터 모델 시트 한 장, 가로 ${SHEET_RATIO}. 왼쪽 1/3에 정면 전신 하나, 오른쪽 2/3에 같은 캐릭터의 얼굴 표정 정확히 7개 — 위 줄 4개, 아래 줄 3개 (8개·9개·3×3 격자 금지).`,
    scene:
      L('scene') === 'en'
        ? `SHEET CONTENT: full body standing naturally (not stiff), from head to toe, facing front. Expressions in order: ${SHEET_EXPRESSIONS_EN.map((x, k) => `${k + 1}) ${x}`).join(', ')}. Keep the background and props EMPTY so the proportions are easy to read.`
        : `시트 내용: 왼쪽 전신은 정면으로 편하게 선 자세(차렷 금지), 머리부터 발끝까지. 오른쪽 표정은 순서대로 ${SHEET_EXPRESSIONS.map((x, k) => `${k + 1}) ${x}`).join(', ')}. 비율이 잘 보이도록 배경과 소품은 비워 둬.`,
    charLock: charLockBlock({ ...s, sheetAssetId: undefined }, L('charLock'), refCount, undefined, true),
    styleLock: styleLockBlock(s, L('styleLock')),
    drawing: DRAWING[L('drawing')],
    consistency:
      L('consistency') === 'en'
        ? 'CONSISTENCY: all 8 drawings are the EXACT same character — same head shape, body colors, identifying marks and proportions. Only the expression changes.'
        : '일관성 규칙: 8개 그림 모두 정확히 같은 캐릭터 — 머리 모양·몸 색·식별 요소·등신 비율이 같고, 표정만 달라.',
    dialogue: L('dialogue') === 'en' ? 'NO text, labels, numbers or speech bubbles anywhere.' : '글자·이름표·번호·말풍선은 어디에도 넣지 마.',
    contract:
      L('contract') === 'en'
        ? `OUTPUT CONTRACT: exactly ONE character ("${name}") drawn EXACTLY 8 times (1 full body + 7 expressions, rows of 4 and 3). Pure white background. NO frame lines, NO grid lines, NO labels, NO text, NO extra props (only the character's own signature items). The full body is NOT cropped from head to toe.`
        : `출력 계약: 캐릭터는 정확히 1명(「${name}」)을 정확히 8번(전신 1 + 표정 7, 표정은 위 4·아래 3). 순백 배경. 테두리·칸 선·이름표·글자·추가 소품 금지(캐릭터 고유 소품만). 전신은 머리부터 발끝까지 잘리지 않게.`,
  }
}

export const sheetPrompt = (s: CharacterSettings, refCount = 0) => assemble(sheetBlocks(s, refCount))
