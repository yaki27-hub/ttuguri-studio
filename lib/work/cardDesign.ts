/*
 * 카드뉴스 디자인 템플릿
 *
 * 'mint'     = 어쩌다 발견 민트 (기본, 2026.12 새 콘셉트)
 *   모든 장: 4:5 꽉 찬 프리미엄 광고 사진풍 그림(민트 단색 배경) + 아래 35% 민트 여백에 연재 알약 · 제목(강조는 세이지 형광펜) · 본문 · 해시태그 / 쪽수
 *   조선 선비는 인사이트(끝에서 둘째)·마지막 장에만. 표지는 소재(동물)만 크게, 나머지는 정보 중심 사물 그림
 * 'cream'    = 크림 고양이 (2027.1 고양이 7 : 강아지 2 : 동물공감 1 판)
 *   배치는 민트와 같고 색만 다르다: 크림 바탕 #FAF6F0 · 갈색 글자 · 테라코타 강조. 선비 없음, 모든 장에 크림색 고양이
 *   사이트에서 PNG로 그린다 (피그마 플러그인에는 없다)
 * 'eojjeoda' = 어쩌다 발견 (어두운) 템플릿 (Downloads/eojjeoda-cards.html 을 옮김)
 *   표지: 위 그림(아래로 검게) + 청록 알약(연재 이름) + 큰 제목 + 부제
 *   본문·마무리: 그림 없이 #1A1A1A 배경 · 위아래 청록 선 · 가운데 알약 · 제목(강조 청록) · 문단 · 해시태그 / 쪽수
 * 'master'  = 사용자 피그마 파일의 ai_title · page 컴포넌트를 그대로 복제해 글자·그림만 채운다
 * 'seodang' = AI 서당 스타일 (어두운 먹색 배경 · 청록 강조 · Black Han Sans 제목)
 *   표지: 그림 위 + 가운데 정렬 큰 제목(둘째 줄 강조) + 부제 + @계정 / SWIPE →
 *   본문: 위 60% 그림(아래로 어둡게) + 번호 01 · 선 · 태그 알약 + 제목(강조 단어 청록) + 본문
 *   마무리: 그림 + 가운데 제목 + 문구 + 청록 알약 '@계정 팔로우'
 * 피그마 플러그인(public/figma-plugin/code.js)의 buildEojjeoda · buildMaster · buildSeodang 과 짝이다.
 */
import type { CardBrand, CardDesign, CardHost, CardNewsSettings } from './types'

/** 크림 고양이 판에서 AI 지시문에 넣을 시리즈 소개 (선비 문구가 든 계정 정보는 쓰지 않는다) */
export const CREAM_SERIES = '- 이 시리즈의 결대로 쓴다: 고양이와 사는 사람이 "우리 애도 그래" 하고 저장하고, 떠오르는 친구에게 보내게. 논문·공식 자료에서 확인한 사실에 우리 풀이와 집에서 해 볼 일을 붙인다.'

export const CARD_DESIGN_LABEL: Record<CardDesign, string> = {
  mint: '띵냥이 민트 (모든 장 그림 · 아래 글자 · 띵냥이는 끝 두 장)',
  cream: '크림 고양이 (모든 장 그림 · 아래 글자 · 크림 바탕 · 모든 장에 고양이)',
  eojjeoda: '어쩌다 발견 어두운 판 (표지만 그림 · 청록 선과 알약)',
  master: '내 피그마 마스터 (파일 안 ai_title · page 컴포넌트)',
  seodang: '먹색 서당 스타일 (어두운 배경 · 청록 강조)',
  plain: '기본 (그림 위에 글자만)',
  animal: '동물 미니 카드뉴스 (4:5 · 실제 사진 위 · 어두운 녹회색 · 흰 글씨)',
  animal_reel: '동물 사진 릴스 (9:16 · 사진 한 장 + 큰 제목)',
}

/** 설정에서 쓰는 디자인은 띵냥이 민트 하나. 나머지(크림 고양이·어두운 판·피그마 마스터·서당·기본)는 목록에서 뺐다. 그 디자인의 코드는 그대로 남아 있어 여기에 다시 넣으면 고를 수 있다 */
export const SETTING_DESIGNS: CardDesign[] = ['mint']

/** 편마다 고르는 템플릿 (사이트에서 PNG로 그린다. 피그마 플러그인 v10 계약에는 넣지 않는다) */
export const EPISODE_DESIGNS: CardDesign[] = ['animal', 'animal_reel']
export const isAnimal = (d: CardDesign) => d === 'animal' || d === 'animal_reel'

export const SEODANG_BRAND: CardBrand = {
  name: 'AI 서당',
  handle: '@ai.seodang',
  series: '어쩌다 발견',
  seriesTitle: '조선에서 왔더니, 세상에 별일이 다 있소',
  tagline: '조선의 선비가 발견한 신기한 현대 세상',
  about: '해외에서 발견한 신기한 이야기.\nAI · 과학 · 동물 · 세상의 비밀을 선비와 함께 알아가요.',
}

/** 진행자가 고양이인 계정의 시리즈 문구 (동물 뉴스) */
export const ANIMAL_NAME = '띵냥이'
export const ANIMAL_HANDLE = '@thingnyangi'
/** 잠깐 기본이던 이름. 저장된 값이 이것 그대로면 새 이름으로 본다 */
const OLD_ANIMAL_NAMES = ['냥이통신']
export const ANIMAL_SERIES: Pick<CardBrand, 'seriesTitle' | 'tagline' | 'about'> = {
  seriesTitle: '세상에 이런 동물이',
  tagline: '고양이가 물어다 준 오늘의 동물 소식',
  about: '해외에서 찾은 신기한 동물 이야기.\n고양이 · 강아지 · 야생동물 소식을 하나씩 알아가요.',
}

/** 예전 기본 문구 (AI 뉴스 채널 시절). 저장된 값이 이것 그대로면 새 기본으로 본다 */
const OLD_BRAND: Partial<CardBrand> = {
  seriesTitle: '조선 선비의 AI 뉴스 읽기',
  tagline: '세상은 바뀌어도, 궁금한 건 못 참지!',
  about: '어려운 AI 소식도 쉽고 재미있게.\n선비와 함께 하나씩 알아봐요.',
}

/** AI 지시문에 넣을 시리즈 소개 */
export function seriesBlock(b: CardBrand, noSeonbi = false, host: CardHost = 'seonbi') {
  // 진행자가 고양이인 계정: 선비 문구가 든 시리즈 소개는 빼고 이름과 동물 뉴스 결만 알려 준다
  if (host === 'cat')
    return [
      b.series?.trim() && `시리즈: ${b.series.trim()}`,
      '- 이 시리즈의 결대로 쓴다: 고양이를 비롯한 동물 소식과 신기한 사실을 발견하는 해외 지식 큐레이션. 동물을 좋아하는 20~40대가 "와, 진짜?" 하고 저장·공유하게, 궁금증을 따라가며 하나씩 풀어 준다.',
    ]
      .filter(Boolean)
      .join('\n')
  // 선비를 끈 편: 선비 문구가 든 시리즈 소개는 빼고 이름만 알려 준다
  if (noSeonbi)
    return [
      b.series?.trim() && `시리즈: ${b.series.trim()}`,
      '- 이 시리즈의 결대로 쓴다: 신기한 사실을 발견하는 해외 지식 큐레이션. 호기심 많은 20~40대가 "와, 진짜?" 하고 저장·공유하게, 궁금증을 따라가며 하나씩 풀어 준다.',
    ]
      .filter(Boolean)
      .join('\n')
  const head = [b.series, b.seriesTitle].filter((x) => x?.trim()).join(' · ')
  if (!head && !b.tagline?.trim() && !b.about?.trim()) return ''
  return [
    `시리즈: ${head || '(이름 없음)'}${b.tagline?.trim() ? ` — "${b.tagline.trim()}"` : ''}`,
    b.about?.trim() && `시리즈 소개: ${b.about.trim().replace(/\n+/g, ' ')}`,
    '- 이 시리즈의 결대로 쓴다: 조선의 선비가 현대 세상을 탐험하며 신기한 사실을 발견하는 해외 지식 큐레이션. 호기심 많은 20~40대가 "와, 진짜?" 하고 저장·공유하게, 궁금증을 따라가며 하나씩 풀어 준다.',
    '- 선비 콘셉트("~소", "~이오?" 같은 말투)는 표지 후킹과 선비의 한마디·마지막 장에만 살짝 쓴다. 본문은 지금 말투로, 사극체·고어 남발 금지. 사실을 콘셉트 때문에 비틀지 않는다.',
  ]
    .filter(Boolean)
    .join('\n')
}

/** 민트 콘셉트 색 (민트 · 세이지 그린 · 딥그린 · 아이보리) */
export const MINT = { bg: '#D9EEE6', sage: '#B8DDD0', mid: '#83B8A8', deep: '#244B43', ivory: '#F6F3EB' } as const

export const MINT_STYLE = {
  imageStyle:
    '고급 3D 애니메이션 스틸컷 느낌의 장면. 부드러운 소프트 비닐·클레이 질감의 둥글고 귀여운 3D 캐릭터와 소품, 표면은 매트하고 천은 리넨 결이 보일 만큼 섬세하게. 배경은 이음매 없는 파스텔 민트 단색 벽(#CDEBE3 안팎)과 연한 회베이지 나무 바닥 한 줄, 그 외 배경 요소 없음. 소품은 그 장 소재(동물과 그 동물이 쓰는 물건·먹이·사는 곳)를 1~3개만. 현대 기술은 민트빛으로 은은하게 빛나는 단순한 형태. 정면에서 살짝 낮은 눈높이, 85mm 렌즈 느낌의 얕은 심도, 위에서 비추는 넓고 부드러운 스튜디오 조명과 바닥의 옅은 접지 그림자. 색은 민트·아이보리·세이지 그린·먹색 검정·따뜻한 나무색 안에서. 귀엽고 유머러스하지만 깔끔하고 고급스러운 분위기.',
  imageRules:
    '글자·숫자·로고·워터마크 넣지 않기 (화면·종이·책 표지도 비워 두기)\n배경은 민트 단색 벽 + 나무 바닥만, 창문·가구·풍경 금지\n주인공과 소품은 화면 위쪽~가운데에, 아래 35%는 빈 민트 벽·바닥으로 남기기 (글자 자리)\n사실적인 사람 얼굴 금지, 모든 생명체는 같은 3D 장난감 질감으로\n과한 네온·반짝이·렌즈 플레어 금지, 빛나는 효과는 작은 민트빛 하나만\n실제 회사 로고·제품 그대로 재현 금지 (개념적인 형태로)',
}

/** 선비가 진행자이던 때의 민트 그림체 (조선 소품을 곁들인다). 저장된 값이 이것 그대로이고 진행자가 고양이면 새 기본으로 본다 */
export const MINT_STYLE_SEONBI = {
  imageStyle:
    '고급 3D 애니메이션 스틸컷 느낌의 장면. 부드러운 소프트 비닐·클레이 질감의 둥글고 귀여운 3D 캐릭터와 소품, 표면은 매트하고 천은 리넨 결이 보일 만큼 섬세하게. 배경은 이음매 없는 파스텔 민트 단색 벽(#CDEBE3 안팎)과 연한 회베이지 나무 바닥 한 줄, 그 외 배경 요소 없음. 소품은 그 장 소재(동물·과학·기술·세계의 물건)를 1~3개만, 필요하면 한지로 묶은 옛 책·두루마리 같은 조선 물건을 곁들인다. 현대 기술은 민트빛으로 은은하게 빛나는 단순한 형태. 정면에서 살짝 낮은 눈높이, 85mm 렌즈 느낌의 얕은 심도, 위에서 비추는 넓고 부드러운 스튜디오 조명과 바닥의 옅은 접지 그림자. 색은 민트·아이보리·세이지 그린·먹색 검정·따뜻한 나무색 안에서. 귀엽고 유머러스하지만 깔끔하고 고급스러운 분위기.',
  imageRules: MINT_STYLE.imageRules,
}

/** 크림 고양이 색 (바탕 하나 · 본문 하나 · 강조 하나) */
export const CREAM = { bg: '#FAF6F0', deep: '#4A3428', accent: '#C9704F', dim: '#8A6F60', ivory: '#FAF6F0' } as const

/** 민트 배치를 쓰는 디자인 (민트 · 크림 고양이) */
export const mintLike = (d: CardDesign) => d === 'mint' || d === 'cream'

/** 민트 배치에 칠할 색. rgb = 아래 글 자리를 덮는 바탕색 */
export const mintPalette = (d: CardDesign) =>
  d === 'cream' ? { bg: CREAM.bg, rgb: '250,246,240', pill: CREAM.deep, pillInk: CREAM.ivory } : { bg: MINT.bg, rgb: '217,238,230', pill: MINT.deep, pillInk: MINT.ivory }

/** 크림 고양이 그림 틀 (docs/카드뉴스-규칙집.md 의 그림 틀. 글자 자리는 이 배치에 맞춰 아래쪽으로 바꿨다) */
export const CREAM_STYLE = {
  imageStyle:
    'warm minimal flat editorial illustration style, cute round cream-colored Korean shorthair cat character, soft pastel cream background #FAF6F0, cozy muted brown and terracotta accent colors, clean uncluttered negative space in the bottom third for Korean text, gentle natural warmth, no text, no watermark, 4:5 vertical aspect ratio',
  imageRules:
    '글자·숫자·로고·워터마크 넣지 않기 (종이·화면·그릇도 비워 두기)\n바탕은 크림색(#FAF6F0) 하나로, 방·가구·풍경을 빽빽하게 그리지 않기\n색은 크림 바탕, 갈색 선, 테라코타 강조 셋 안에서\n고양이는 모든 장에서 같은 생김새(둥근 얼굴·크림색 털·짧은 다리)로\n주인공과 소품은 화면 위쪽~가운데에, 아래 35%는 빈 크림 바탕으로 남기기 (글자 자리)\n사실적인 사람 얼굴 금지, 사람은 손이나 뒷모습 정도로 단순하게\n실제 상표·제품을 그대로 그리지 않기',
}

/** 크림 고양이 판 계정 소개 (docs/카드뉴스-규칙집.md 2판) */
export const CREAM_INTRO =
  '고양이의 속마음부터 우리를 닮은 동물들의 작은 순간까지. 고양이 7, 강아지 비교 2, 동물공감 1의 비율로 올린다. 보는 사람은 고양이와 사는 20~40대. 말투는 다정하고 짧게, 한 장에 할 말 하나. 건강·숫자는 원문에서 확인한 것만 쓰고 모르면 [공식 출처 확인 필요]라고 적는다. "좋아요·댓글 눌러 주세요" 같은 부탁은 쓰지 않는다. 해외 게시물을 번역해 옮기지 않고 우리 풀이·비교·점검표가 절반을 넘게 한다.'

/** 예전(2026.12 초) 민트 광고 사진 그림체. 저장된 값이 이것 그대로면 새 3D 그림체로 옮긴다 */
export const MINT_STYLE_V3 = {
  imageStyle:
    '프리미엄 광고 사진. 부드러운 파스텔 민트 단색 배경(#D9EEE6), 세이지 그린(#B8DDD0)·#83B8A8·딥그린(#244B43)·아이보리(#F6F3EB) 톤. 사실적인 3D 오브젝트와 실사 피사체. Canon EOS R5 Mark II + RF 50mm F1.8 STM으로 찍은 듯한 얕은 심도. 부드러운 스튜디오 조명과 자연스러운 그림자. 유머러스하지만 유치하지 않은, 깔끔하고 고급스러운 분위기.',
  imageRules:
    '텍스트·숫자·로고·워터마크 넣지 않기 (화면·달력·종이도 비워 두기)\n불필요한 장식, 과도한 네온 효과 금지\n배경은 민트 단색 하나로, 복잡한 배경 금지\n실존 인물 얼굴·실제 회사 제품 그대로 재현 금지 (개념적인 장치로)',
}

/** 민트 디자인의 진행자. 저장된 값이 없으면 고양이 */
export const hostOf = (c: Pick<CardNewsSettings, 'host'>): CardHost => c.host ?? 'cat'
/** 고양이 진행자의 이름 (진행자가 고양이일 때만). 비워 두면 글에서 이름을 부르지 않는다 */
export const hostNameOf = (c: Pick<CardNewsSettings, 'host' | 'hostName'>) => (hostOf(c) === 'cat' ? (c.hostName ?? ANIMAL_NAME).trim() : '')
export const HOST_LABEL: Record<CardHost, string> = { cat: '고양이', seonbi: '조선 선비' }

/** 고양이 진행자 (민트 디자인의 사실적인 3D 질감에 맞춘다) */
export const HOST_CAT =
  '이 계정의 진행자 고양이(그림체와 질감은 아래 스타일과 레퍼런스를 따른다): 턱시도 고양이(검은 털에 흰 가슴·흰 주둥이·흰 발), 둥근 얼굴, 호박색 큰 눈, 분홍 코, 짧은 다리, 목에 세이지 그린 스카프 하나. 그 장의 소재를 신기하게 들여다보거나 앞발로 가리킨다.'

/** 진행자(고양이·선비)가 나오는 장: 인사이트(끝에서 둘째) · 마지막 (4장 미만이면 마지막만). 표지에는 소재만 크게, 진행자는 넣지 않는다. off = 이 편은 진행자 끄기 */
export const seonbiPage = (i: number, n: number, off: HostOff = false) => off === 'all' || (!off && i > 0 && (i === n - 1 || (n >= 4 && i === n - 2)))
/** 편의 진행자 스위치: false = 끝 두 장에만 (기본), true = 이 편은 끄기, 'all' = 모든 장에 */
export type HostOff = boolean | 'all'
export const hostOff = (ep: { noSeonbi?: boolean; hostAll?: boolean }): HostOff => (ep.hostAll ? 'all' : !!ep.noSeonbi)

export const SEONBI =
  '조선 시대 선비(2.5등신 3D 캐릭터): 반투명 망사 모자에 챙이 넓은 검은 갓과 검은 끈, 상투, 아이보리색 한복 저고리에 세이지 그린 배자와 검은 고름, 수염 없는 동그란 얼굴·발그레한 볼·커다란 타원형 눈. 현대 세상에 떨어져 신기한 기술·동물·과학·세계 곳곳의 일을 탐험하고 놀라워한다.'

export const SEODANG_STYLE = {
  imageStyle:
    '어두운 먹색 배경(거의 검정, #090B0E 계열) 위의 한국 전통 수묵화풍 디지털 일러스트. 조선의 서당·도화서 같은 전통 공간과 소품(붓, 먹, 벼루, 두루마리, 한지, 촛불, 갓 쓴 선비·화원)에 그 장의 AI 소재를 은유로 녹인다. 먹선과 회색 톤이 중심이고, 핵심 사물이나 선에만 청록 네온빛(#5CE1E6)이 은은하게 빛난다. 낮은 조명, 영화 같은 깊이감, 차분하고 고급스러운 분위기.',
  imageRules:
    '실제 회사 로고·상표를 그리지 않기\n실존 인물 얼굴 금지\n화면·종이·현판 속 글씨는 선이나 빈칸으로만 (한자·한글 글자 금지)\n밝은 배경·파스텔 색 금지, 청록 외 강한 원색 금지',
}

/** 이 템플릿으로 설정 채우기 (계정 소개·참고 이미지는 그대로) */
export function applySeodang(c: CardNewsSettings): CardNewsSettings {
  return { ...c, ...SEODANG_STYLE, design: c.design === 'plain' || !c.design ? 'eojjeoda' : c.design, brand: { ...SEODANG_BRAND, ...c.brand } }
}

export const designOf = (c: Pick<CardNewsSettings, 'design'>): CardDesign => c.design ?? 'mint'
/** 표지에만 그림을 쓰는 디자인 (본문 장은 글만) */
export const coverOnlyImage = (c: Pick<CardNewsSettings, 'design'>) => designOf(c) === 'eojjeoda'
/** 어두운 배경 + 제목 강조색 디자인 (마스터·AI 서당·어쩌다 발견 어두운 판) */
export const isDark = (c: Pick<CardNewsSettings, 'design'>) => !['plain', 'mint', 'cream'].includes(designOf(c))
/** 계정·시리즈 정보를 쓰는 디자인 */
export const usesBrand = (c: Pick<CardNewsSettings, 'design'>) => designOf(c) !== 'plain'
export const brandOf = (c: Pick<CardNewsSettings, 'brand' | 'host'>): CardBrand => {
  const cat = (c.host ?? 'cat') === 'cat'
  const base: CardBrand = cat ? { ...SEODANG_BRAND, name: ANIMAL_NAME, handle: ANIMAL_HANDLE, series: ANIMAL_NAME, ...ANIMAL_SERIES } : SEODANG_BRAND
  const b: CardBrand = { ...base, ...c.brand }
  // 계정 이름이 예전 기본(AI 서당) 그대로이고 진행자가 고양이면 새 이름으로
  if (cat && c.brand?.name !== undefined && [SEODANG_BRAND.name, ...OLD_ANIMAL_NAMES].includes(c.brand.name)) b.name = ANIMAL_NAME
  if (cat && c.brand?.handle === SEODANG_BRAND.handle) b.handle = ANIMAL_HANDLE
  // 연재 이름(표지 알약)이 예전 기본(어쩌다 발견) 그대로면 새 이름으로
  if (cat && c.brand?.series === SEODANG_BRAND.series) b.series = ANIMAL_NAME
  // 예전 기본 문구 그대로 저장돼 있으면 새 콘셉트 문구로 (직접 고친 글은 그대로). 진행자가 고양이면 선비 시절 기본 문구도 예전 것으로 본다
  for (const k of ['seriesTitle', 'tagline', 'about'] as const) if (c.brand?.[k] === OLD_BRAND[k] || (cat && c.brand?.[k] === SEODANG_BRAND[k])) b[k] = base[k]
  return b
}

/** 이 장 그림에 같이 보낼 참고 이미지: 민트 디자인의 진행자 장이면 그 진행자(고양이·선비) 레퍼런스를 앞에 (최대 4장) */
export function cardRefIds(c: Pick<CardNewsSettings, 'design' | 'styleRefIds' | 'charRefIds' | 'host' | 'catRefIds'>, i: number, n: number, noSeonbi: HostOff = false) {
  const char = designOf(c) === 'mint' && seonbiPage(i, n, noSeonbi) ? ((hostOf(c) === 'cat' ? c.catRefIds : c.charRefIds) ?? []).slice(0, 3) : []
  return { ids: [...char, ...(c.styleRefIds ?? [])].slice(0, 4), charCount: char.length }
}
