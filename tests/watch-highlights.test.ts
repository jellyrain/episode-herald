import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { UpdateEvent, WatchItem } from '../src/shared/types'
import { watchSummary } from '../src/shared/watch-summary'
import { groupHighlights, pageSize, type WatchRow } from '../src/renderer/src/watch-highlights'

function watch(id: string, addedAt = '2026-12-01'): WatchItem {
  return {
    id, series: { id, title: id, tags: [] }, addedAt, lastCheckedAt: '2026-12-13',
    paused: false, watchSeasons: true, baselineReady: true, seasonCount: 1, knownEpisodeCount: 8
  }
}

function update(id: string, createdAt: string, read = false): UpdateEvent {
  return {
    id: id + createdAt, watchId: id, seriesId: id, title: id, kind: 'episodes',
    message: '新增 1 集，现有 8 集。', createdAt, read
  }
}

function rows(items: WatchItem[], events: UpdateEvent[]): WatchRow[] {
  return items.map(item => ({ item, summary: watchSummary(item, events) }))
}

const ids = (group: WatchRow[]): string[] => group.map(row => row.item.id)

test('ten simultaneous updates keep three stable pages until the last work is read', () => {
  const items = Array.from({ length: 12 }, (_, i) => watch(String(i)))
  const events = items.slice(0, 10).map(item => update(item.id, '2026-12-12'))
  events.push(update('5', '2026-12-10'))
  const first = groupHighlights(rows(items, events), new Set())
  assert.equal(first.unread, 10)
  assert.equal(pageSize, 4)
  assert.deepEqual(ids(first.featured), items.slice(0, 10).map(item => item.id))
  assert.deepEqual(ids(first.remaining), ['10', '11'])

  for (const event of events) event.read = event.watchId !== '9'
  const partial = groupHighlights(rows(items, events), first.batch)
  assert.equal(partial.unread, 1)
  assert.deepEqual(ids(partial.featured), ids(first.featured))
  assert.equal(partial.featured[5].summary.latest?.createdAt, '2026-12-12')
  assert.equal(partial.featured[5].summary.result, '本次无更新')

  events[9].read = true
  const done = groupHighlights(rows(items, events), partial.batch)
  assert.equal(done.batch.size, 0)
  assert.deepEqual(ids(done.featured), ['0', '1', '2', '3'])
  assert.deepEqual(ids([...done.featured, ...done.remaining]), items.map(item => item.id))
})

test('older unread works remain visible, then the most recent updates take priority', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => watch(id))
  const events = ['f', 'e', 'd', 'c', 'b', 'a'].map((id, i) => update(id, '2026-12-0' + (9 - i), i !== 5))
  const initial = groupHighlights(rows(items, events), new Set())
  assert.deepEqual(ids(initial.featured), ['f', 'e', 'd', 'a'])
  events[5].read = true
  const done = groupHighlights(rows(items, events), initial.batch)
  assert.deepEqual(ids(done.featured), ['f', 'e', 'd', 'c'])
  events.unshift(update('b', '2026-12-12'))
  const next = groupHighlights(rows(items, events), done.batch)
  assert.deepEqual(ids(next.featured), ['b', 'f', 'e', 'd'])
})

test('short lists use real follow dates and ignore history before a new follow', () => {
  const items = [watch('a', '2026-12-10'), watch('b', '2026-12-11'), watch('c')]
  const events = [update('a', '2026-12-09'), update('c', '2026-12-05', true)]
  const group = groupHighlights(rows(items, events), new Set())
  assert.equal(group.unread, 0)
  assert.deepEqual(ids(group.featured), ['c', 'b', 'a'])
  assert.equal(group.featured[2].summary.latest, undefined)
  assert.deepEqual(group.remaining, [])
  assert.deepEqual(groupHighlights([], group.batch).featured, [])
})
