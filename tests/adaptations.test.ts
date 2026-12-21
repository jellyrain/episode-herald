import assert from 'node:assert/strict'
import test from 'node:test'
import type { Client, Series } from 'openhongguo'
import { Provider } from '../src/main/provider'
import { adaptationList, findAdaptations } from '../src/renderer/src/adaptations'
import type { Result, SeriesDetails, WatchItem } from '../src/shared/types'

type Lookup = Parameters<typeof findAdaptations>[1]

const bookId = '7365330458483117080'
const novel = { book_id: bookId, title: '原作', status: 0 }
const source: SeriesDetails = {
  originalNovel: { bookId, title: novel.title, tags: [], statusLabel: '已完结' },
  series: { id: '10001', title: '改编甲', tags: [], status: 'completed' },
  albumId: '90001',
  format: '漫剧',
  seasons: [
    { id: '10001', title: '改编甲', index: 1, episodeCount: 204, status: 'completed' },
    { id: '10002', title: '改编甲第二季', index: 2, episodeCount: 159 },
    { id: '10003', title: '改编甲第三季', index: 3 }
  ]
}

function version(id: string): SeriesDetails {
  const series = { id, title: '同名剧', tags: [], episodeCount: 81, status: 'completed' as const }
  return { originalNovel: source.originalNovel, series, seasons: [series] }
}
function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

test('match only exact public book IDs, never a similar name, a rounded ID or conflicting links', async () => {
  const neighbor = '7365330458483117081'
  const rows: Record<string, Series> = {
    '20001': { id: '20001', title: '原作', related_novel_book_id: neighbor },
    '20002': { id: '20002', title: '原作' },
    '20003': { id: '20003', title: '原作', novel, related_novel_book_id: neighbor },
    '20004': {
      id: '20004',
      title: '完全改名',
      novel,
      content_type: 1,
      episode_count: 81,
      status: 1
    },
    '20005': {
      id: '20005',
      title: '另一部',
      related_novel_book_id: bookId,
      content_type: 1004,
      related_album_id: '90002'
    }
  }
  const albums: string[] = []
  const provider = new Provider(
    '',
    Promise.resolve({
      getSeries: async (id: string) => rows[id] ?? rows['20001'],
      seasons: async (id: string) => {
        albums.push(id)
        return {
          id: '90002',
          season_count: 2,
          seasons: [
            { series_id: id, title: '另一部', index: 1, episode_count: 317 },
            { series_id: '20006', title: '另一部第二季', index: 2, episode_count: 20, status: 0 }
          ]
        }
      }
    } as Client)
  )
  for (const id of ['20001', '20002', '20003'])
    assert.equal(await provider.matchAdaptation(bookId, id), null)
  assert.equal((await provider.matchAdaptation(bookId, '20004'))?.format, '真人剧')
  const multi = await provider.matchAdaptation(bookId, '20005')
  assert.equal(multi?.albumId, '90002')
  assert.equal(multi?.format, '漫剧')
  assert.equal(multi?.seasons[1].status, 'ongoing')
  assert.deepEqual(albums, ['20005'])
  assert.deepEqual(
    provider.knownAdaptations(bookId).map((d) => d.series.id),
    ['20004', '20005']
  )
  assert.deepEqual(provider.knownAdaptations(neighbor), [])
  await assert.rejects(provider.matchAdaptation(bookId, '20009'), /不一致/)
  await assert.rejects(provider.matchAdaptation('invalid', '20005'), /编号/)
})

test('merge seasons by directory or album, keep separate same-name adaptations and rank continuation clues first', () => {
  const otherSeason = { ...version('10002'), seasons: [source.seasons[1]] }
  const first = {
    ...version('30001'),
    albumId: '90002',
    seasons: [{ id: '30001', title: '同名剧', index: 1, episodeCount: 20 }]
  }
  const second = {
    ...version('30002'),
    albumId: '90002',
    seasons: [
      { id: '30002', title: '同名剧第二季', index: 2, episodeCount: 36, status: 'ongoing' as const }
    ]
  }
  const matches = [version('20001'), source, otherSeason, first, second, version('20002')]
  const list = adaptationList(matches, '10002', [])
  assert.deepEqual(
    list.map((row) => [row.id, row.seasonCount, row.hasNews]),
    [
      ['10001', 3, true],
      ['30001', 2, true],
      ['20001', 1, false],
      ['20002', 1, false]
    ]
  )
  assert.equal(list[0].current, true)
  assert.equal(list[0].description, '漫剧 · 3 季 · 第 2 季 159 集')
  assert.equal(list[0].status, '第 3 季集数待公布')
  assert.equal(list[1].status, '更新中')
  assert.equal(list[2].status, '已完结')
  const watch = { watchSeasons: true, reservationSeasons: [{ id: '10003' }] } as WatchItem
  assert.equal(adaptationList([source], '10001', [watch])[0].status, '第 3 季可预约')
  const partial = adaptationList([{ ...source, seasonWarning: 'missing' }], '10001', [])[0]
  assert.equal(partial.hasNews, false)
  assert.match(partial.description, /不完整/)
  assert.equal(
    adaptationList([{ ...source, seasons: [source.seasons[2]] }], '10003', [])[0].hasNews,
    false
  )
})

test('a complete listing joins two partial results and removes a stale directory warning', () => {
  const one = { ...version('10001'), seasonWarning: '不完整', seasons: [source.seasons[0]] }
  const three = { ...version('10003'), seasonWarning: '不完整', seasons: [source.seasons[2]] }
  const list = adaptationList([one, three, { ...source, directoryComplete: true }], '10003', [])
  assert.equal(list.length, 1)
  assert.equal(list[0].current, true)
  assert.equal(list[0].seasonCount, 3)
  assert.equal(list[0].status, '第 3 季集数待公布')
})

test('search book titles across pages, skip known seasons, and retain verified results after partial failures', async () => {
  const queries: string[] = []
  const checks: string[] = []
  const matches: string[] = []
  const api: Lookup = {
    seasonStatus: async () => assert.fail('never request a preview'),
    knownAdaptations: async () => ok([source, version('20001')]),
    browse: async ({ query, cursor }) => {
      queries.push(query + (cursor ?? ''))
      const ids =
        query === '别名'
          ? ['50001']
          : cursor
            ? ['30001', '40001']
            : ['10002', '20001', '30001', '30001']
      return ok({
        items: ids.map((id) => version(id).series),
        hasMore: query !== '别名',
        cursor: 'next'
      })
    },
    matchAdaptation: async (book, id) => {
      assert.equal(book, bookId)
      checks.push(id)
      if (id === '40001') return { ok: false, error: '读取失败' }
      return ok(id === '30001' ? null : version(id))
    }
  }
  const search = findAdaptations(
    { ...source, originalNovel: { ...source.originalNovel!, shortTitle: '别名' } },
    api,
    new AbortController().signal,
    (item) => matches.push(item.series.id)
  )
  assert.deepEqual(await search.next(), { done: true, value: '读取失败' })
  assert.deepEqual(matches, ['20001', '50001'])
  assert.deepEqual(queries, ['原作', '原作next', '别名'])
  assert.deepEqual(checks, ['30001', '40001', '50001'])
})

test('lookup pauses before more requests, stops on close and makes no search without book metadata', async () => {
  let searches = 0
  let checks = 0
  const controller = new AbortController()
  const api: Lookup = {
    seasonStatus: async () => assert.fail('never request a preview'),
    knownAdaptations: async () => ok([]),
    browse: async () => {
      searches++
      return ok({
        items: Array.from({ length: 15 }, (_, i) => version(String(40000 + i)).series),
        hasMore: false
      })
    },
    matchAdaptation: async (_, id) => {
      if (++checks === 11) controller.abort()
      return ok(version(id))
    }
  }
  let displayed = 0
  const start = (details: SeriesDetails): ReturnType<typeof findAdaptations> =>
    findAdaptations(details, api, controller.signal, () => displayed++)
  await start({ ...source, originalNovel: { title: '书名', tags: [] } }).next()
  await start({ ...source, originalNovel: { bookId, tags: [] } }).next()
  assert.equal(searches, 0)
  const lookup = start(source)
  assert.equal((await lookup.next()).done, false)
  assert.equal(checks, 10)
  assert.equal((await lookup.next()).done, true)
  assert.equal(checks, 11)
  assert.equal(displayed, 10)
})

test('the latest published season can still be updating after the selected season finished', async () => {
  const requested: string[] = []
  const api: Lookup = {
    knownAdaptations: async () => ok([source]),
    browse: async () => ok({ items: [], hasMore: false }),
    matchAdaptation: async () => assert.fail('unexpected candidate lookup'),
    seasonStatus: async (id) => {
      requested.push(id)
      return ok('ongoing')
    }
  }
  let current = { ...source, seasons: source.seasons.slice(0, 2) }
  await findAdaptations(current, api, new AbortController().signal, (result) => {
    current = result
  }).next()
  assert.deepEqual(requested, ['10002'])
  assert.equal(adaptationList([current], '10001', [])[0].status, '更新中')
  await findAdaptations(source, api, new AbortController().signal, () => {}).next()
  assert.deepEqual(requested, ['10002'])
})
