/*
 * 이미지 생성 프롬프트 (Gemini 나노바나나용, 복사해서 다른 곳에 써도 됨)
 *
 * 테스트에서 배운 것: 장 문구를 그대로 넣으면 모델이 그 글자를 그림 안에 써 넣고,
 * 한 장을 두 칸 만화로 나누기도 했다. 그래서
 * - 문구는 "뜻 참고용"으로만 주고, 글자·숫자·말풍선·간판·UI 글씨를 모두 금지한다.
 * - 한 장면, 한 칸, 테두리·칸 나누기 금지를 맨 앞과 맨 뒤에 두 번 적는다.
 */
import { HOST_CAT, SEONBI, type HostOff, coverOnlyImage, designOf, hostOf, isDark, seonbiPage } from './cardDesign'
import { CARD_ROLE_LABEL, cardRole, cardSettings } from './cards'
import { RATIO_LABEL } from './prompts'
import { SHOT_CAMERA, SHOT_LABEL } from './shots'
import { bgStyleOf, densityBlock, ruleOn, ART_RULES } from './artGuide'
import { assemble, cutBlocks } from './promptBlocks'
import type { CharacterSettings, ImageMemo, Panel, Shot } from './types'

const NO_TEXT =
  '이미지 안에 어떤 글자도 넣지 마: 한글·영어·숫자·말풍선·간판·화면 속 글씨·종이 위 글씨 모두 금지. 종이나 화면이 나오면 선이나 빈칸으로만 표현해.'
const ONE_FRAME = '한 장면을 한 칸에 꽉 채워 그려. 칸 나누기·테두리·여러 컷 배치 금지.'

/** 예전 장 구성의 이미지 메모에 남은 캐릭터 이름을 일반 사람으로 바꾼다 */
const noMascot = (t: string, s: CharacterSettings) => (s.characterName ? t.split(s.characterName).join('사람') : t)

/** 카드뉴스 한 장 — 뚜구리 캐릭터·그림체는 쓰지 않고 카드뉴스 설정만 쓴다. refCount = 그림체 참고 이미지 수 */
export function cardGenPrompt(p: Panel, i: number, count: number, s: CharacterSettings, memo: ImageMemo, refCount = 0, charCount = 0, noSeonbi: HostOff = false) {
  const c = cardSettings(s)
  if (designOf(c) === 'mint') return mintGenPrompt(p, i, count, s, refCount, charCount, noSeonbi)
  if (designOf(c) === 'cream') return creamGenPrompt(p, i, count, s, refCount)
  const role = cardRole(i, count)
  const space =
    coverOnlyImage(c)
      ? '그림의 주제는 위쪽 45% 안에 두고, 가운데부터 아래로 갈수록 완전한 검정(#000000)으로 자연스럽게 어두워지게 해(아래 절반에 제목·부제가 올라가).'
      : isDark(c)
      ? '그림의 주제는 위쪽 60% 안에 두고, 아래쪽 40%는 거의 검은 배경으로 자연스럽게 어두워지게 비워 둬(글이 올라가). 위쪽 가장자리도 살짝 어둡게.'
      : role === 'cover'
        ? '위쪽 40%는 제목이 올라갈 빈 여백으로 비워 둬.'
        : '위쪽 1/3은 글이 올라갈 빈 여백으로 비워 둬.'
  return [
    `인스타그램 정보 카드뉴스 ${i + 1}장(${CARD_ROLE_LABEL[role]})의 배경 그림. 비율 ${RATIO_LABEL[memo.ratio] ?? '4:5 세로'}.`,
    ONE_FRAME,
    NO_TEXT,
    space,
    '',
    `그릴 것: ${noMascot(p.productionNotes.trim(), s) || '아래 내용의 핵심을 한눈에 보여주는 장면이나 사물 하나'}`,
    `(뜻 참고용 — 이 문장을 그림에 쓰지 말 것) 이 장의 내용: ${[p.scene, p.narration].filter((x) => x.trim()).join(' / ') || '(미정)'}`,
    c.imageStyle.trim() && `그림체·톤: ${c.imageStyle.trim().replace(/\n/g, ' ')}`,
    c.imageRules.trim() && `지킬 것:\n${c.imageRules.trim().split('\n').map((l) => `- ${l.trim().replace(/^[-•·]\s*/, '')}`).join('\n')}`,
    refCount ? `함께 보낸 이미지 ${refCount}장은 그림체·색감 참고용이야. 색·선·질감만 따르고, 그 안의 내용·인물·글자·구도는 따라 하지 마.` : '',
    '특정 캐릭터나 마스코트를 넣지 마.',
    '',
    `다시 한 번: ${ONE_FRAME} 글자 금지.`,
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * '어쩌다 발견 민트': 4:5 꽉 찬 프리미엄 광고 사진. 피사체는 위쪽, 아래 35%는 글이 올라갈 민트 여백.
 * 선비는 인사이트(끝에서 둘째)·마지막 장에만, 표지는 소재만 크게, 나머지는 정보 중심 사물.
 * noSeonbi = 이 편은 선비 없이 (편의 '선비 넣기' 스위치)
 */
function mintGenPrompt(p: Panel, i: number, count: number, s: CharacterSettings, refCount: number, charCount: number, noSeonbi: HostOff) {
  const c = cardSettings(s)
  const role = cardRole(i, count)
  const seonbi = seonbiPage(i, count, noSeonbi)
  const styleCount = refCount - charCount
  return [
    `인스타그램 카드뉴스 ${i + 1}장(${CARD_ROLE_LABEL[role]})의 배경 사진. 비율 4:5 세로 (1080×1350).`,
    ONE_FRAME,
    NO_TEXT,
    '구도: 피사체는 위쪽 60% 안에 두고, 아래쪽 35%는 부드러운 파스텔 민트 단색(#D9EEE6) 바닥·배경만 이어지게 깨끗이 비워 둬(제목·본문이 올라가). 아래 여백에 사물·그림자 끝자락이 걸치지 않게.',
    '',
    `찍을 것: ${noMascot(p.productionNotes.trim(), s) || '아래 내용의 핵심을 한눈에 보여주는 사물이나 장면 하나'}`,
    `(뜻 참고용 — 이 문장을 그림에 쓰지 말 것) 이 장의 내용: ${[p.scene, p.narration].filter((x) => x.trim()).join(' / ') || '(미정)'}`,
    seonbi && hostOf(c) === 'cat'
      ? `진행자: ${HOST_CAT} ${noSeonbi === 'all' ? '이 편은 모든 장에 이 고양이가 주인공으로 나와. 다른 고양이는 그리지 마(같은 고양이를 여러 번 그리라는 지시가 있으면 모두 이 고양이로). 사람이 필요한 장은 손·뒷모습·실루엣 정도로만 단순하게 그리고 얼굴은 그리지 마.' : '정확히 1마리. 사람은 등장시키지 마(선비 포함). 이 장의 소재가 고양이여도 진행자와 헷갈리지 않게, 스카프를 맨 쪽이 진행자야.'}${charCount ? ` 함께 보낸 이미지 중 앞 ${charCount}장이 이 고양이 레퍼런스야 — 얼굴·털빛·무늬·스카프를 그대로 유지해.` : ''}`
      : seonbi
      ? `등장인물: ${SEONBI} 정확히 1명. 실사 광고 모델처럼 사실적으로.${charCount ? ` 함께 보낸 이미지 중 앞 ${charCount}장이 이 선비 레퍼런스야 — 얼굴·갓·한복을 그대로 유지해.` : ''}`
      : '사람은 등장시키지 마(선비 포함). 정보를 보여주는 사물·장치·동물 중심의 사실적인 3D 오브젝트 사진.',
    c.imageStyle.trim() && `스타일·톤: ${c.imageStyle.trim().replace(/\n/g, ' ')}`,
    c.imageRules.trim() && `지킬 것:\n${c.imageRules.trim().split('\n').map((l) => `- ${l.trim().replace(/^[-•·]\s*/, '')}`).join('\n')}`,
    styleCount > 0 ? `${charCount ? `나머지 ${styleCount}장은` : `함께 보낸 이미지 ${styleCount}장은`} 색감·조명 참고용이야. 색·빛·질감만 따르고, 그 안의 내용·인물·글자·구도는 따라 하지 마.` : '',
    '',
    `다시 한 번: 4:5 세로, 아래 35%는 빈 민트 여백, 글자 금지.`,
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * '크림 고양이': 4:5 꽉 찬 플랫 일러스트. 주인공은 위쪽, 아래 35%는 글이 올라갈 크림 바탕.
 * 선비는 없다. 모든 장에 같은 크림색 고양이가 나오고, 강아지 비교 장은 같은 그림체의 강아지를 곁에 둔다.
 */
function creamGenPrompt(p: Panel, i: number, count: number, s: CharacterSettings, refCount: number) {
  const c = cardSettings(s)
  const role = cardRole(i, count)
  return [
    `인스타그램 카드뉴스 ${i + 1}장(${CARD_ROLE_LABEL[role]})의 배경 그림. 비율 4:5 세로 (1080×1350).`,
    ONE_FRAME,
    NO_TEXT,
    '구도: 주인공은 위쪽 60% 안에 두고, 아래쪽 35%는 크림색(#FAF6F0) 바탕만 이어지게 깨끗이 비워 둬(제목·본문이 올라가). 아래 여백에 사물·그림자 끝자락이 걸치지 않게.',
    '',
    `그릴 것: ${noMascot(p.productionNotes.trim(), s) || '아래 내용을 몸짓으로 보여 주는 크림색 고양이 한 마리'}`,
    `(뜻 참고용 — 이 문장을 그림에 쓰지 말 것) 이 장의 내용: ${[p.scene, p.narration].filter((x) => x.trim()).join(' / ') || '(미정)'}`,
    '주인공: 둥글고 귀여운 크림색 코리안 숏헤어 고양이. 모든 장에서 같은 생김새(둥근 얼굴, 크림색 털, 짧은 다리). 강아지나 사람이 필요한 장은 같은 그림체로 곁에 두되 사람은 손이나 뒷모습 정도로 단순하게. 조선 선비는 넣지 마.',
    c.imageStyle.trim() && `Style lock: ${c.imageStyle.trim().replace(/\n/g, ' ')}`,
    c.imageRules.trim() && `지킬 것:\n${c.imageRules.trim().split('\n').map((l) => `- ${l.trim().replace(/^[-•·]\s*/, '')}`).join('\n')}`,
    refCount ? `함께 보낸 이미지 ${refCount}장은 그림체·색감 참고용이야. 색·선·질감만 따르고, 그 안의 내용·인물·글자·구도는 따라 하지 마.` : '',
    '',
    '다시 한 번: 4:5 세로, 아래 35%는 빈 크림 바탕, 글자 금지.',
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 인스타툰 한 컷 — 8블록 조립 (lib/work/promptBlocks). 대사는 피그마에서 올리므로 그림에는 넣지 않는다.
 *  shot = 이 컷의 카메라, near = 앞뒤 컷의 카메라 (같은 그림이 반복되지 않게) */
export function cutGenPrompt(p: Panel, i: number, s: CharacterSettings, memo: ImageMemo, refCount = 0, shot: Shot = 'medium', near: Shot[] = []) {
  return assemble(cutBlocks(p, i, s, memo, refCount, shot, near))
}

const topSpace = (s: CharacterSettings) => ruleOn(ART_RULES.find((r) => r.id === 'top25')!, s)

/** 그림 설정 7번의 Higgsfield 프롬프트 틀 (한국어, 카메라가 첫 줄) */
export function higgsfieldPrompt(p: Panel, i: number, s: CharacterSettings, memo: ImageMemo, shot: Shot = 'medium') {
  const on = (id: string) => ruleOn(ART_RULES.find((r) => r.id === id)!, s)
  const cast = (p.cast ?? []).filter((c) => c.name && c.name !== s.characterName)
  const lead = (p.cast ?? []).find((c) => !c.name || c.name === s.characterName)
  const pose = [lead?.action, p.action].map((x) => (x ?? '').split('\n').map((l) => l.trim().replace(/^[-•·]\s*/, '')).filter(Boolean).join(', ')).filter(Boolean).join(', ')
  const bg = [
    bgStyleOf(s) !== 'none' && memo.background.trim(),
    densityBlock(s, shot).slice(1).map((l) => l.replace(/^- /, '')).join(' '),
  ].filter(Boolean).join(' / ')
  const comp = [`${RATIO_LABEL[memo.ratio] ?? memo.ratio} 비율`, `${s.characterName}는 화면 중심보다 약간 아래`, on('top25') && '위쪽 25%는 비워 둠'].filter(Boolean).join(', ')
  return [
    `[카메라] ${SHOT_LABEL[shot]} — ${SHOT_CAMERA[shot]}`,
    `[장면] ${[p.scene, p.direction].map((x) => x.trim()).filter(Boolean).join(' / ') || '(미정)'}`,
    `[표정·포즈] ${pose || '(콘티에서 정하기)'}`,
    `[배경] ${bg || '단순하게'}`,
    `[주변 인물] ${cast.length ? `${cast.map((c) => c.name).join(', ')} — 얼굴 없는${on('monoSil') ? ' 단색' : ''} 실루엣` : '없음 (있다면 얼굴 없는 단색 실루엣)'}`,
    `[구도] ${comp}`,
    `[금지] 글자, 말풍선, 워터마크 넣지 않기, 캐릭터 외형 바꾸지 않기`,
    `(컷 ${i + 1}, 확정된 ${s.characterName} 캐릭터 레퍼런스를 같이 넣어 주세요)`,
  ].join('\n')
}
