/*
 * 매일 자동 카드뉴스: 하루 한 번, 정한 시간이 지나면 오늘 AI 소식에서 소재를 N개 골라
 * 대기 목록에 넣는다. 초안 만들기(기사 읽기 → 사실 정리 → 장 구성 → 이미지 → 캡션)는 대기 목록이 이어서 한다.
 * 작업물이 이 브라우저 저장소에 있으므로, 카드뉴스 작업 화면이 열려 있을 때 돈다.
 */
import { cardRecommendPrompt } from '@/app/studio/trends/actions'
import { aiDraft } from '@/app/studio/work/actions'
import { cardSettings, cardSystem } from './cards'
import { parsePicks, pickMemo, pickSources } from './cardTopics'
import { enqueue } from './queue'
import { getSettings, listEpisodes } from './repo'

export interface DailyAutoConfig {
  on: boolean
  /** 하루에 만들 편 수 */
  count: number
  /** 이 시각(한국 시간) 이후에 처음 화면이 열려 있을 때 돈다 */
  hour: number
}
export const DAILY_COUNTS = [3, 5, 7, 10]
export const DEFAULT_DAILY: DailyAutoConfig = { on: false, count: 5, hour: 7 }

/** 하루 기록: 오늘 넣은 편 수, 실패했으면 이유와 시각 (30분 뒤 다시 시도) */
export interface DailyAutoLog {
  date: string
  added?: number
  error?: string
  at: string
}

const CFG_KEY = 'card-daily-auto'
const LOG_KEY = 'card-daily-auto-log'
export const RETRY_MS = 30 * 60 * 1000

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? { ...fallback, ...JSON.parse(v) } : fallback
  } catch {
    return fallback
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* 저장 못 해도 이번 화면에서는 동작 */
  }
}

export const readDailyConfig = () => read<DailyAutoConfig>(CFG_KEY, DEFAULT_DAILY)
export const saveDailyConfig = (c: DailyAutoConfig) => write(CFG_KEY, c)
export const readDailyLog = (): DailyAutoLog | null => read<DailyAutoLog | null>(LOG_KEY, null)
const saveLog = (l: DailyAutoLog) => write(LOG_KEY, l)

/** 한국 날짜 (YYYY-MM-DD)와 시 */
export const todayKST = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
const hourKST = (d = new Date()) => Number(d.toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hourCycle: 'h23' }))

/** 지금 돌 차례인가: 켜져 있고, 정한 시각이 지났고, 오늘 아직 못 넣었고, 방금 실패하지 않았다 */
export function dailyDue(cfg: DailyAutoConfig, log: DailyAutoLog | null, now = new Date()) {
  if (!cfg.on || hourKST(now) < cfg.hour) return false
  if (!log || log.date !== todayKST(now)) return true
  if (log.added != null) return false
  return now.getTime() - new Date(log.at).getTime() > RETRY_MS
}

/**
 * 오늘 AI 소식에서 소재 count개를 골라 대기 목록에 넣는다. 넣은 편 수를 돌려준다.
 * 이미 만든 카드뉴스와 같은 기사만 근거로 든 소재는 건너뛴다.
 */
export async function addDailyTopics(count: number): Promise<number> {
  const date = todayKST()
  try {
    const s = await getSettings()
    const cards = (await listEpisodes()).filter((e) => e.contentType === 'cardnews')
    const usedUrls = new Set(cards.flatMap((e) => e.links.map((l) => l.url)))
    const recent = [...cards].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).map((e) => e.title)
    // 겹치는 소재를 걸러도 모자라지 않게 조금 더 받는다
    const r = await cardRecommendPrompt({ system: cardSystem(s), recent, topics: cardSettings(s).topics ?? [], count: Math.min(10, count + 2) })
    const ai = await aiDraft(r.prompt)
    if (ai.error) throw new Error(ai.error)
    const picks = parsePicks(ai.output, 10)
    let added = 0
    for (const t of picks) {
      if (added >= count) break
      const src = pickSources(t, r.news)
      if (src.length && src.every((n) => usedUrls.has(n.url))) continue
      await enqueue(
        pickMemo(t, r.news, { askFacts: false }),
        src.slice(0, 3).map((n) => n.url),
        { title: t.title.slice(0, 40), titleIsAuto: false, hookText: t.hook || undefined },
      )
      src.forEach((n) => usedUrls.add(n.url))
      added += 1
    }
    if (!added) throw new Error('오늘 소식에서 새 소재를 못 찾았어요 (이미 만든 것과 겹쳐요)')
    saveLog({ date, added, at: new Date().toISOString() })
    return added
  } catch (e) {
    saveLog({ date, error: e instanceof Error ? e.message : String(e), at: new Date().toISOString() })
    throw e
  }
}
