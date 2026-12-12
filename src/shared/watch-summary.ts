import type { UpdateEvent, WatchItem } from './types'

export interface WatchSummary {
  result: string
  highlight?: UpdateEvent
  unread: number
  lastUpdateAt?: string
  reservation?: string
}

export function watchSummary(watch: WatchItem, history: UpdateEvent[]): WatchSummary {
  // Store.events() is newest first. A re-follow starts a new baseline.
  const events = history.filter(event => event.watchId === watch.id && event.createdAt >= watch.addedAt)
  const unread = events.filter(event => !event.read)
  const latestCheckEvent = events.find(event => event.createdAt === watch.lastCheckedAt)
  const highlight = unread[0] ?? latestCheckEvent
  const seasons = watch.watchSeasons ? watch.reservationSeasons : undefined
  const reservation = seasons?.length ? (seasons.length === 1 && seasons[0].index
    ? `第 ${seasons[0].index} 季可预约` : `${seasons.length} 季可预约`) : undefined
  let result = '本次无更新'
  if (watch.lastError) result = '检查未完成'
  else if (!watch.lastCheckedAt) result = '等待首次检查'
  else if (latestCheckEvent) result = '本次发现更新'
  else if (reservation) result = reservation
  else if (!watch.baselineReady) result = '等待完整进度'
  else if (watch.lastCheckWasBaseline) result = '已记录初始进度'
  return { result, highlight, unread: unread.length, lastUpdateAt: events[0]?.createdAt, reservation }
}
