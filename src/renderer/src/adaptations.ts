import type { HongguoAPI, SeasonCard, SeriesDetails, WatchItem } from '../../shared/types'
import { orderedSeasons } from '../../shared/seasons'
import { messageOf, unwrap } from './lib'

type Lookup = Pick<HongguoAPI, 'knownAdaptations' | 'browse' | 'matchAdaptation' | 'seasonStatus'>

/** Verify each candidate before showing it. A search page can repeat earlier pages,
 * include other books, or list several seasons of a single production. */
export async function* findAdaptations(
  source: SeriesDetails,
  api: Lookup,
  signal: AbortSignal,
  onMatch: (match: SeriesDetails) => void
): AsyncGenerator<void, string | undefined> {
  const novel = source.originalNovel
  const bookId = novel?.bookId
  if (!bookId) return
  const seen = new Set<string>()
  async function accept(match: SeriesDetails): Promise<void> {
    if (match.originalNovel?.bookId !== bookId || signal.aborted) return
    for (const row of match.seasons) seen.add(row.id)
    if (match !== source) onMatch(match)
    // The directory frequently omits the status of every season except the
    // selected one. Only look up a published latest season, never a preview.
    const latest = match.seasons.at(-1)
    if (
      !latest?.episodeCount ||
      latest.id === match.series.id ||
      match.seasonWarning ||
      (latest.status && latest.status !== 'unknown')
    )
      return
    try {
      const status = unwrap(await api.seasonStatus(latest.id))
      if (!signal.aborted && status && status !== 'unknown') {
        onMatch({ ...match, seasons: [...match.seasons.slice(0, -1), { ...latest, status }] })
      }
    } catch {
      /* A missing status should leave the confirmed adaptation visible. */
    }
  }
  const known = unwrap(await api.knownAdaptations(bookId))
  await accept(source)
  for (const match of known) {
    if (!seen.has(match.series.id)) await accept(match)
  }

  let failure: string | undefined
  let checked = 0
  let consecutiveErrors = 0
  const titles = new Set([novel.title, novel.shortTitle])
  for (const query of titles) {
    if (!query) continue
    const cursors = new Set<string>()
    let cursor: string | undefined
    for (let pageIndex = 0; ; pageIndex++) {
      if (signal.aborted) return
      const page = unwrap(await api.browse({ mode: 'search', query, cursor }))
      let newResults = false
      for (const { id } of page.items) {
        if (seen.has(id)) continue
        // Give the user control before looking up another batch of details.
        if (checked === 10) {
          yield
          checked = 0
        }
        if (signal.aborted) return
        seen.add(id)
        checked++
        newResults = true
        try {
          const match = unwrap(await api.matchAdaptation(bookId, id))
          consecutiveErrors = 0
          if (match) await accept(match)
        } catch (error) {
          failure = messageOf(error)
          if (signal.aborted || ++consecutiveErrors >= 2) return failure
        }
      }
      if (
        !page.hasMore ||
        !page.cursor ||
        cursors.has(page.cursor) ||
        (pageIndex > 0 && !newResults)
      )
        break
      cursor = page.cursor
      cursors.add(cursor)
      if (cursors.size % 3 === 0) {
        yield
        checked = 0
      }
    }
  }
  return failure
}

export interface Adaptation {
  id: string
  title: string
  coverUrl?: string
  current: boolean
  hasNews: boolean
  status: string
  description: string
  seasonCount: number
}

function summarize(details: SeriesDetails, currentId: string, watches: WatchItem[]): Adaptation {
  const { series, seasons, format, seasonWarning } = details
  const current = seasons.some((row) => row.id === currentId)
  const latest = seasons.at(-1)!
  const released = [...seasons].reverse().find((row) => (row.episodeCount ?? 0) > 0)
  const reserved = watches.some(
    (watch) => watch.watchSeasons && watch.reservationSeasons?.some((row) => row.id === latest.id)
  )
  const nextSeason =
    !seasonWarning && latest.index && released?.index && latest.index > released.index
  const upcoming = !latest.episodeCount && (reserved || nextSeason)
  const ongoing = latest.status === 'ongoing'
  const multi = seasons.length > 1 || (latest.index ?? 0) > 1
  const season = latest.index ? `第 ${latest.index} 季` : '新季'
  const status = upcoming
    ? season + (reserved ? '可预约' : '集数待公布')
    : ongoing
      ? '更新中'
      : latest.status === 'completed'
        ? multi
          ? '本季已完结'
          : '已完结'
        : '状态待确认'
  const count =
    seasonWarning || (latest.index ?? 0) > seasons.length
      ? `已查到 ${seasons.length} 季，目录不完整`
      : `${seasons.length} 季`
  const episodes =
    released &&
    (multi && released.index
      ? `第 ${released.index} 季 ${released.episodeCount} 集`
      : `${released.episodeCount} 集`)
  return {
    id: series.id,
    title: seasons.find((row) => row.index === 1)?.title ?? series.title,
    coverUrl: series.coverUrl,
    current,
    hasNews: Boolean(upcoming || ongoing),
    status,
    seasonCount: seasons.length,
    description: [format, count, episodes].filter(Boolean).join(' · ')
  }
}

export function adaptationList(
  matches: SeriesDetails[],
  currentId: string,
  watches: WatchItem[]
): Adaptation[] {
  const groups: SeriesDetails[] = []
  for (const match of matches) {
    const ids = new Set(match.seasons.map((row) => row.id))
    const [group, ...overlap] = groups.filter(
      (item) =>
        (match.albumId && item.albumId === match.albumId) ||
        item.seasons.some((row) => ids.has(row.id))
    )
    if (!group) {
      groups.push({ ...match })
      continue
    }
    // A more complete directory can join two earlier, disjoint season lists.
    const rows = new Map<string, SeasonCard>()
    for (const item of [match, ...overlap, group]) {
      group.albumId ??= item.albumId
      if (item.directoryComplete) group.seasonWarning = undefined
      for (const row of item.seasons) rows.set(row.id, row)
    }
    for (const item of overlap) groups.splice(groups.indexOf(item), 1)
    group.seasons = orderedSeasons([...rows.values()])
  }
  return groups
    .map((group) => summarize(group, currentId, watches))
    .sort((a, b) => Number(b.hasNews) - Number(a.hasNews) || b.seasonCount - a.seasonCount)
}
