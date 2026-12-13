import type { WatchItem } from '../../shared/types'
import type { WatchSummary } from '../../shared/watch-summary'

export interface WatchRow { item: WatchItem; summary: WatchSummary }
export const pageSize = 4

export function newestFirst(a: WatchRow, b: WatchRow): number {
  return (b.summary.latest?.createdAt ?? '').localeCompare(a.summary.latest?.createdAt ?? '') ||
    b.item.addedAt.localeCompare(a.item.addedAt)
}

// Keep the current batch in place while individual works are marked read.
// Event IDs also distinguish a new follow of the same work from its old history.
export function groupHighlights(rows: WatchRow[], previous: ReadonlySet<string>): {
  batch: ReadonlySet<string>
  featured: WatchRow[]
  remaining: WatchRow[]
  unread: number
} {
  const recent = [...rows].sort(newestFirst)
  const unread = recent.filter(row => row.summary.unread > 0).length
  const batch = new Set<string>()
  if (unread) {
    for (const { summary } of recent) {
      if (summary.latest && (summary.unread || previous.has(summary.latest.id))) {
        batch.add(summary.latest.id)
      }
    }
  }
  // Fill any free slots with recent updates, then newly added works without history.
  let free = pageSize - batch.size
  const featured: WatchRow[] = []
  const remaining: WatchRow[] = []
  for (const row of recent) {
    if (row.summary.latest && batch.has(row.summary.latest.id)) featured.push(row)
    else if (free > 0) {
      featured.push(row)
      free--
    } else remaining.push(row)
  }
  return { batch, featured, remaining, unread }
}
