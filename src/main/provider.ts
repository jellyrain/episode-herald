import { join } from 'node:path'
import type { Album, Client, Episode, Series, SeriesSummary } from 'openhongguo'
import type { BrowsePage, BrowseQuery, FilterRow, OriginalNovel, SeasonCard, SeriesCard, SeriesDetails, SimilarSeries } from '../shared/types'
import { matchingFacets, similarMatches, themes } from './similarity'
import { coverAddress } from '../shared/covers'
import { orderedSeasons, seasonNumber } from '../shared/seasons'
import { DisplayCache } from './display-cache'

export class UserFacingError extends Error {}

const errorMessages: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '这部作品需要登录后查询，目前匿名模式无法读取。',
  ANONYMOUS_LIMITED: '匿名查询暂时受到限制，请稍后再试。',
  RATE_LIMITED: '请求频率受到限制，请稍后再试。',
  TRANSPORT: '连接红果失败，请检查网络后重试。',
  SIGNATURE_REJECTED: '红果暂时拒绝了请求，需要等待数据源适配更新。',
  CHALLENGE_REQUIRED: '红果要求安全验证，当前查询无法继续。',
  DEVICE_REJECTED: '匿名设备暂时不可用，请稍后再试。',
  CONTENT_UNAVAILABLE: '作品暂不可用，已保留上次的记录。',
  ALBUM_UNAVAILABLE: '暂时无法获取关联季，已保留上次的记录。',
  SIGNER_UNAVAILABLE: '数据源未能初始化，请检查应用文件是否完整。',
  INVALID_OPTIONS: '查询条件无效，请调整后重试。',
  PARAM_INVALID: '查询条件暂不被红果接受，请调整后重试。'
}

export function toUserMessage(error: unknown): string {
  if (error instanceof UserFacingError) return error.message
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  return errorMessages[code] ?? '操作未完成，请稍后重试；已有记录不会被清空。'
}

export function validateId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !/^\d{5,30}$/.test(id)) {
    throw new UserFacingError('作品编号无效。')
  }
}

function text(value: unknown, maxLength = 200): value is string {
  return typeof value === 'string' && value.length <= maxLength
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && codes.includes(String(error.code))
}

function safeCover(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined
  try {
    const parsed = new URL(url.startsWith('//') ? 'https:' + url : url)
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:'
      return coverAddress(parsed.href)?.href
    }
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : undefined
  } catch {
    return undefined
  }
}

function publicationStatus(status?: number): NonNullable<SeriesCard['status']> {
  return status === 1 ? 'completed' : status === 0 || status === 3 ? 'ongoing' : 'unknown'
}

function card(row: SeriesSummary): SeriesCard {
  validateId(row.id)
  if (!row.title?.trim()) throw new UserFacingError('红果返回的作品信息不完整，请稍后重试。')
  const detail = row as Series
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    coverUrl: safeCover(row.cover_url),
    episodeCount: typeof row.episode_count === 'number' && row.episode_count >= 0 ? row.episode_count : undefined,
    status: publicationStatus(detail.status),
    tags: [...new Set([row.category, ...(detail.rows ?? []).filter((info) => [3, 9, 40].includes(info.kind)).map((info) => info.text)].filter((value): value is string => Boolean(value)))],
    note: detail.right_text
  }
}

function uniqueCards(rows: SeriesSummary[]): SeriesCard[] {
  return [...new Map(rows.filter((row) => row.id && row.title).map((row) => [row.id, card(row)])).values()]
}

function seasonTitle(title: string): string {
  return seasonNumber({ id: '', title }) ? title.slice(0, title.lastIndexOf('第')).trim() : title.trim()
}

function linkedBookId(raw: Series): string | undefined {
  const ids = [raw.novel?.book_id, raw.related_novel_book_id]
    .filter((id): id is string => typeof id === 'string' && /^[1-9]\d*$/.test(id))
  // Conflicting links cannot establish that two works share an original.
  return new Set(ids).size === 1 ? ids[0] : undefined
}

function originalNovel(raw: Series): OriginalNovel | undefined {
  const novel = raw.novel
  const bookId = linkedBookId(raw)
  const shortTitle = novel?.short_title?.trim()
  const title = novel?.title?.trim() || shortTitle
  const statusLabels: Record<number, string> = { 0: '已完结', 1: '连载中', 3: '今日更新' }
  const result: OriginalNovel = {
    bookId, title, shortTitle: shortTitle !== title ? shortTitle : undefined,
    coverUrl: safeCover(novel?.cover_url),
    statusLabel: novel ? statusLabels[novel.status] : undefined,
    reads: typeof novel?.reads === 'number' && Number.isSafeInteger(novel.reads) && novel.reads >= 0 ? novel.reads : undefined,
    showAtEpisode: typeof novel?.show_at_episode === 'number' && Number.isSafeInteger(novel.show_at_episode) && novel.show_at_episode > 0 ? novel.show_at_episode : undefined,
    tags: [...new Set((novel?.tags ?? []).map(tag => tag.trim()).filter(Boolean))]
  }
  if (bookId || title || result.coverUrl || result.tags.length || result.statusLabel || result.reads !== undefined || result.showAtEpisode) return result
  return undefined
}

export interface Inspection extends SeriesDetails {
  seasonListAvailable: boolean
  isMultiSeason?: boolean
  genre?: string
}

/** The SDK can return a successful but incomplete album response. */
export function normalizeSeasonList(
  seasons: SeasonCard[],
  root: SeasonCard,
  expectedCount?: number,
  isMultiSeason = false
): Pick<Inspection, 'seasons' | 'seasonListAvailable' | 'seasonWarning' | 'directoryComplete'> {
  const byId = new Map(seasons.map(season => [season.id, season]))
  const albumRoot = byId.get(root.id)
  const directoryComplete = Boolean(albumRoot) && byId.size === expectedCount
  byId.set(root.id, {
    ...root,
    index: albumRoot?.index && albumRoot.index > 0 ? albumRoot.index : root.index,
    episodeCount: root.episodeCount ?? albumRoot?.episodeCount,
    status: root.status && root.status !== 'unknown' ? root.status : albumRoot?.status
  })
  const unique = orderedSeasons([...byId.values()])
  if (typeof expectedCount === 'number' && Number.isFinite(expectedCount) && expectedCount > unique.length) {
    return {
      seasons: unique,
      seasonListAvailable: false,
      seasonWarning: `关联季列表不完整：已取得 ${unique.length} 季，共 ${expectedCount} 季；已有记录会继续保留。`
    }
  }
  if (!seasons.length && isMultiSeason) {
    return { seasons: unique, seasonListAvailable: false, seasonWarning: '关联季列表暂时为空，已保留已有各季。' }
  }
  return { seasons: unique, seasonListAvailable: true, directoryComplete }
}

export class Provider {
  private queue: Promise<unknown> = Promise.resolve()
  private recommendations: Promise<unknown> = Promise.resolve()
  private markProfileReady!: () => void
  private readonly profileReady = new Promise<void>(resolve => { this.markProfileReady = resolve })
  private retryCoverBatchAt = 0
  private readonly pages = new DisplayCache<BrowsePage>(12, 45_000)
  private readonly titles = new DisplayCache<string>(300, 5 * 60_000)
  private readonly posters = new DisplayCache<string>(300, 5 * 60_000)
  private readonly seriesInfo = new DisplayCache<Series>(48)
  private readonly albums = new DisplayCache<Album>(96)
  private readonly heatCache = new Map<string, { value: number | null; checked: number }>()
  private readonly opened = new Map<string, { details: SeriesDetails; genre: string; checked: number }>()

  constructor(private readonly dataPath: string, private clientPromise?: Promise<Client>) {
    if (clientPromise) this.markProfileReady()
  }

  private client(): Promise<Client> {
    this.clientPromise ??= import('openhongguo').then(({ createClient, fileProfileStore }) => {
      const store = fileProfileStore(join(this.dataPath, 'anonymous.json'))
      return createClient({
        profile: {
          ...store,
          load: async () => {
            const profile = await store.load()
            if (profile) this.markProfileReady()
            return profile
          },
          save: async profile => {
            await store.save(profile)
            this.markProfileReady()
          }
        },
        timeoutMs: 20_000,
        retryAttempts: 1,
        deviceResets: 0
      })
    }).catch((error: unknown) => {
      this.clientPromise = undefined
      throw error
    })
    return this.clientPromise
  }

  /** Only the slow recommendation feed may overlap interactive work. Wait for
   * the shared profile to be loaded or saved before allowing that overlap. */
  private request<T>(operation: (client: Client) => Promise<T>, recommendation = false): Promise<T> {
    const start = recommendation ? Promise.all([this.queue, this.recommendations]) : this.queue
    const result = start.then(async () => operation(await this.client()))
    const done = result.catch(() => undefined)
    if (recommendation) {
      this.recommendations = done
      this.queue = Promise.all([this.queue, Promise.race([this.profileReady, done])])
    } else this.queue = done
    return result
  }

  async browse(query: BrowseQuery, refresh = false): Promise<BrowsePage> {
    if (!query || !['discover', 'search', 'rank', 'filter'].includes(query.mode)) {
      throw new UserFacingError('请选择有效的浏览方式。')
    }
    if (query.cursor !== undefined && !text(query.cursor, 65_536)) throw new UserFacingError('分页信息无效，请刷新列表。')
    if (query.genre !== undefined && !['short_play', 'comic_series', 'ai_series'].includes(query.genre)) throw new UserFacingError('作品类型无效。')
    if (query.content !== undefined && !text(query.content)) throw new UserFacingError('榜单条件无效。')
    if (query.board !== undefined && !text(query.board)) throw new UserFacingError('榜单条件无效。')
    if (query.mode === 'search' && (!text(query.query) || !query.query.trim())) throw new UserFacingError('请先输入作品名称。')
    if (query.selections !== undefined) {
      if (typeof query.selections !== 'object' || query.selections === null || Array.isArray(query.selections) || Object.keys(query.selections).length > 25) throw new UserFacingError('筛选条件无效。')
      for (const [key, values] of Object.entries(query.selections)) {
        if (!text(key) || !Array.isArray(values) || values.length > 40 || values.some((value) => !text(value))) throw new UserFacingError('筛选条件无效。')
      }
    }
    const key = JSON.stringify(query)
    if (refresh) this.pages.forget(key)
    const page = query.cursor ? await this.fetchPage(query) : await this.pages.load(key, () => this.fetchPage(query))
    const items = page.items.map(item => {
      if (refresh) {
        this.seriesInfo.forget(item.id)
        this.albums.forget(item.id)
        this.posters.forget(item.id)
      }
      if (query.mode === 'search') this.titles.set(item.id, item.title)
      if (item.coverUrl) this.posters.set(item.id, item.coverUrl)
      return { ...item, coverUrl: item.coverUrl ?? this.posters.get(item.id) }
    })
    return { ...page, items }
  }

  private fetchPage(query: BrowseQuery): Promise<BrowsePage> {
    return this.request(async (client) => {
      if (query.mode === 'rank') {
        const page = await client.shortRank({ content: query.content, board: query.board, cursor: query.cursor })
        const items = page.items.filter((row) => row.series_id && row.title).map((row) => ({
          ...card({ id: row.series_id!, title: row.title!, cover_url: row.cover_url, episode_count: row.episode_count }),
          note: row.score
        }))
        return {
          items: [...new Map(items.map((item) => [item.id, item])).values()],
          hasMore: page.has_more && Boolean(page.cursor),
          cursor: page.cursor,
          contents: page.contents.filter((content) => !content.name.includes('演员')).map((content) => ({
            id: content.id,
            name: content.name,
            boards: content.boards.map((board) => ({ id: board.id, name: board.name }))
          })),
          content: page.content,
          board: page.board
        }
      }
      const filters: Record<string, string> = {
        short_play: 'content_type_short_play',
        comic_series: 'content_type_dynamic_comic',
        ai_series: 'content_type_ai_dynamic_comic'
      }
      const page = query.mode === 'search'
        ? await client.search(query.query!.trim(), { cursor: query.cursor, pageSize: 20, filters: query.genre ? [filters[query.genre]] : Object.values(filters) })
        : query.mode === 'filter'
          ? await client.shortFilter({ cursor: query.cursor, selections: { ...query.selections, ...(query.genre ? { genre: [query.genre] } : {}) } })
          : await client.discover({ cursor: query.cursor })
      return { items: uniqueCards(page.items), cursor: page.cursor, hasMore: page.has_more && Boolean(page.cursor) }
    }, query.mode === 'discover')
  }

  async filters(genre: string): Promise<FilterRow[]> {
    if (!['short_play', 'comic_series', 'ai_series'].includes(genre)) throw new UserFacingError('作品类型无效。')
    return this.request(async (client) => (await client.shortFilterPanel(genre)).map((row) => ({
      key: row.key, name: row.name, options: row.options.map((option) => ({ name: option.name, value: option.value }))
    })))
  }

  /** Resolve the first missing poster and any requested siblings together. The
   * renderer can display each group and stop requesting more after a new search. */
  async searchCovers(ids: string[]): Promise<Record<string, string>> {
    if (!Array.isArray(ids) || ids.length > 10) throw new UserFacingError('封面查询数量无效。')
    ids.forEach(validateId)
    const requested = new Set(ids)
    const covers: Record<string, string> = {}
    if (!requested.size) return covers
    const add = (id: string, address?: string): void => {
      if (!requested.has(id) || covers[id]) return
      const url = safeCover(address)
      if (url) {
        this.posters.set(id, url)
        covers[id] = url
      }
    }
    for (const id of requested) {
      const poster = this.posters.get(id)
      if (poster) covers[id] = poster
    }
    const first = ids[0]
    if (covers[first]) return covers
    // Titles only select the cheaper lookup. Covers are always keyed by the SDK's exact ID.
    const title = this.titles.get(first)
    const grouped = title && ids.slice(1).some(id => {
      const other = this.titles.get(id)
      return other && other !== title && seasonTitle(other) === seasonTitle(title)
    })
    if (!grouped && requested.size > 1 && Date.now() >= this.retryCoverBatchAt) {
      try {
        const rows = await this.request(client => client.getSeriesBatch([...requested].filter(id => !covers[id])))
        for (const { series } of rows) {
          if (series) add(series.id, series.cover_url)
        }
      } catch (error) {
        if (!hasCode(error, 'ANONYMOUS_LIMITED', 'CONTENT_UNAVAILABLE')) throw error
      }
      // An empty anonymous batch is common even when each directory is public.
      if (!Object.keys(covers).length) this.retryCoverBatchAt = Date.now() + 5 * 60_000
    }
    if (covers[first]) return covers
    const tryDetail = async (): Promise<void> => {
      try {
        const series = await this.displaySeries(first)
        add(first, series.cover_url)
      } catch (error) {
        if (!(error instanceof UserFacingError) && !hasCode(error, 'CONTENT_UNAVAILABLE', 'ANONYMOUS_LIMITED', 'AUTHENTICATION_REQUIRED')) throw error
      }
    }
    if (title && !grouped) {
      await tryDetail()
      if (covers[first]) return covers
    }
    try {
      const album = await this.displayAlbum(first)
      for (const season of album.seasons ?? []) add(season.series_id, season.cover_url)
    } catch (error) {
      if (!hasCode(error, 'ALBUM_UNAVAILABLE', 'CONTENT_UNAVAILABLE', 'ANONYMOUS_LIMITED')) throw error
    }
    if (!covers[first] && (!title || grouped)) await tryDetail()
    return covers
  }

  private async displaySeries(id: string): Promise<Series> {
    const raw = await this.seriesInfo.load(id, () => this.readSeries(id), row => Boolean(row.title?.trim()))
    const poster = safeCover(raw.cover_url)
    if (poster) this.posters.set(id, poster)
    return raw
  }

  private async displayAlbum(id: string): Promise<Album> {
    const album = await this.albums.load(id, () => this.request(client => client.seasons(id)), value => {
      const rows = value.seasons ?? []
      // A later request can fill a missing index, reservation or incomplete directory.
      if (!rows.some(row => row.series_id === id) || rows.length !== value.season_count ||
        new Set(rows.map(row => row.series_id)).size !== rows.length ||
        rows.some(row => !/^\d{5,30}$/.test(row.series_id) || (rows.length > 1 && !(row.index && row.index > 0)))) return false
      for (const row of rows) this.albums.set(row.series_id, value)
      return true
    })
    for (const row of album.seasons ?? []) {
      const url = safeCover(row.cover_url)
      if (url) this.posters.set(row.series_id, url)
    }
    return album
  }

  async seasonDirectory(id: string): Promise<{ seasons: SeasonCard[]; expectedCount?: number; coverUrl?: string; albumId?: string }> {
    validateId(id)
    const album = await this.request(client => client.seasons(id))
    for (const seriesId of [id, ...(album.seasons ?? []).map(row => row.series_id)]) {
      this.albums.forget(seriesId)
      this.seriesInfo.forget(seriesId)
    }
    return this.directory(id, album)
  }

  private directory(id: string, album: Album): { seasons: SeasonCard[]; expectedCount?: number; coverUrl?: string; albumId?: string } {
    const rows = album.seasons ?? []
    const seasons = rows.map((row): SeasonCard => {
      validateId(row.series_id)
      return { id: row.series_id, title: row.title || (row.index && row.index > 0 ? `第 ${row.index} 季` : '未命名作品'), index: row.index, status: publicationStatus(row.status),
        episodeCount: typeof row.episode_count === 'number' && Number.isSafeInteger(row.episode_count) && row.episode_count >= 0 ? row.episode_count : undefined }
    })
    return { seasons, expectedCount: album.season_count, albumId: album.id && album.id !== '0' ? album.id : undefined, coverUrl: safeCover(rows.find(row => row.series_id === id)?.cover_url) }
  }

  private async readSeries(id: string): Promise<Series> {
    validateId(id)
    const raw = await this.request((client) => client.getSeries(id))
    if (raw.id !== id) throw new UserFacingError('返回的作品编号不一致，已保留原有记录。')
    return raw
  }

  async inspect(id: string, includeSeasons = true): Promise<Inspection> {
    const raw = await this.readSeries(id)
    this.seriesInfo.forget(id)
    return this.inspectSeries(raw, includeSeasons ? 'detail' : 'single')
  }

  private async inspectSeries(raw: Series, mode: 'detail' | 'single' | 'adaptation' | 'display'): Promise<Inspection> {
    const id = raw.id
    const series = card(raw)
    const heat = this.rememberHeat(raw)
    const root: SeasonCard = { id, title: series.title, index: raw.season_index, episodeCount: series.episodeCount, heat: heat ?? undefined, status: series.status }
    const genre = series.tags.some(tag => /AI漫剧|AI剧/i.test(tag)) ? 'ai_series'
      : raw.content_type === 1004 || series.tags.some(tag => /漫剧|动态漫/.test(tag)) ? 'comic_series' : 'short_play'
    const albumId = raw.related_album_id && /^[1-9]\d*$/.test(raw.related_album_id) ? raw.related_album_id : undefined
    const isMultiSeason = Boolean(raw.is_multi_season || albumId)
    if (mode === 'single') return { series, seasons: [root], seasonListAvailable: false, isMultiSeason }
    const format = genre === 'ai_series' ? 'AI 剧' : genre === 'comic_series' ? '漫剧' : raw.content_type === 1 ? '真人剧' : undefined
    const metadata = { series, genre, format, albumId, originalNovel: originalNovel(raw) }
    if (mode === 'adaptation' && !isMultiSeason && !seasonNumber(root)) {
      return { ...metadata, seasons: [root], seasonListAvailable: true }
    }
    try {
      const directory = mode === 'detail' ? await this.seasonDirectory(id) : this.directory(id, await this.displayAlbum(id))
      series.coverUrl ??= directory.coverUrl
      return { ...metadata, albumId: albumId ?? directory.albumId, ...normalizeSeasonList(directory.seasons, root, directory.expectedCount, isMultiSeason) }
    } catch (error) {
      const isSingle = !isMultiSeason
      const unavailable = hasCode(error, 'ALBUM_UNAVAILABLE')
      return { ...metadata, seasons: orderedSeasons([root]), seasonListAvailable: isSingle && unavailable, seasonWarning: isSingle && unavailable ? undefined : toUserMessage(error) }
    }
  }

  async seriesCard(id: string): Promise<SeriesCard> {
    validateId(id)
    return card(await this.displaySeries(id))
  }

  async details(id: string): Promise<SeriesDetails> {
    validateId(id)
    return this.rememberDetails(await this.inspectSeries(await this.displaySeries(id), 'display'))
  }

  private rememberDetails(result: Inspection): SeriesDetails {
    const id = result.series.id
    const details = { series: result.series, albumId: result.albumId, format: result.format, originalNovel: result.originalNovel, seasons: result.seasons.map(season => ({
      ...season, heat: season.heat ?? this.cachedHeat(season.id) ?? undefined
    })), seasonWarning: result.seasonWarning, directoryComplete: result.directoryComplete }
    this.opened.delete(id)
    this.opened.set(id, { details, genre: result.genre ?? 'short_play', checked: Date.now() })
    if (this.opened.size > 16) this.opened.delete(this.opened.keys().next().value!)
    return details
  }

  knownAdaptations(bookId: string): SeriesDetails[] {
    validateId(bookId)
    return [...this.opened.values()]
      .filter(({ details, checked }) => details.originalNovel?.bookId === bookId && Date.now() - checked < 5 * 60_000)
      .map(({ details }) => details)
  }

  async matchAdaptation(bookId: string, id: string): Promise<SeriesDetails | null> {
    validateId(bookId)
    validateId(id)
    const raw = await this.displaySeries(id)
    if (linkedBookId(raw) !== bookId) return null
    return this.rememberDetails(await this.inspectSeries(raw, 'adaptation'))
  }

  async seasonStatus(id: string): Promise<SeriesCard['status']> {
    validateId(id)
    const raw = await this.displaySeries(id)
    this.rememberHeat(raw)
    return publicationStatus(raw.status)
  }

  private rememberHeat(raw: Series): number | null {
    const value = typeof raw.heat === 'number' && Number.isFinite(raw.heat) && raw.heat >= 0 ? raw.heat : null
    return this.cacheHeat(raw.id, value)
  }

  private cacheHeat(id: string, value: number | null): number | null {
    this.heatCache.delete(id)
    this.heatCache.set(id, { value, checked: Date.now() })
    if (this.heatCache.size > 256) this.heatCache.delete(this.heatCache.keys().next().value!)
    return value
  }

  private cachedHeat(id: string): number | null | undefined {
    const item = this.heatCache.get(id)
    if (item && Date.now() - item.checked < 5 * 60_000) return item.value
    return undefined
  }

  async seasonHeat(id: string): Promise<number | null> {
    validateId(id)
    const cached = this.cachedHeat(id)
    if (cached !== undefined) return cached
    let raw: Series
    try { raw = await this.request(client => client.getSeries(id)) }
    catch (error) {
      if (hasCode(error, 'ANONYMOUS_LIMITED', 'CONTENT_UNAVAILABLE', 'AUTHENTICATION_REQUIRED')) return this.cacheHeat(id, null)
      throw error
    }
    if (raw.id !== id) throw new UserFacingError('热度所属作品不一致。')
    return this.rememberHeat(raw)
  }

  async similarSeries(id: string): Promise<SimilarSeries[]> {
    validateId(id)
    if (!this.opened.has(id)) await this.details(id)
    const context = this.opened.get(id)!
    const tags = themes(context.details.series.tags)
    if (!tags.length) return []
    const groups: { items: SeriesCard[]; tag?: string }[] = []
    let filterError: unknown
    try {
      const rows = await this.filters(context.genre)
      const pages = await Promise.allSettled(matchingFacets(tags, rows).map(async facet => {
        const page = await this.browse({ mode: 'filter', genre: context.genre, selections: { [facet.key]: [facet.value] } })
        return { items: page.items, tag: facet.tag }
      }))
      for (const page of pages) {
        if (page.status === 'fulfilled') groups.push(page.value)
        else filterError = page.reason
      }
    } catch (error) {
      filterError = error
    }
    const matches = similarMatches(context.details, groups)
    if (matches.length) return matches
    // Anonymous recommendations are generic. Use only items with a matching subject.
    const page = await this.request(client => client.seriesRecommend(id))
    const fallback = similarMatches(context.details, [{ items: uniqueCards(page.items) }])
    if (!fallback.length && filterError) throw filterError
    return fallback
  }

  async episodeIds(id: string, allowEmpty: boolean): Promise<string[]> {
    const episodes = await this.episodeListing(id)
    if (!episodes.length && !allowEmpty) throw new UserFacingError('分集列表暂时为空，已保留上次结果。')
    return [...new Set(episodes.map(episode => episode.id))]
  }

  private async episodeListing(id: string): Promise<Pick<Episode, 'id' | 'series_id' | 'number'>[]> {
    validateId(id)
    const episodes: Pick<Episode, 'id' | 'series_id' | 'number'>[] = []
    const cursors = new Set<string>()
    let cursor: string | undefined
    for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
      const page = await this.request((client) => client.listEpisodes(id, { cursor, pageSize: 1000 }))
      if (!Array.isArray(page.items)) throw new UserFacingError('分集列表不完整，已保留上次结果。')
      for (const episode of page.items) {
        validateId(episode.id)
        if (episode.series_id !== id) throw new UserFacingError('分集所属作品不一致，已保留上次结果。')
        episodes.push({ id: episode.id, series_id: episode.series_id, number: episode.number })
      }
      if (!page.has_more) return episodes
      if (!page.cursor || cursors.has(page.cursor)) throw new UserFacingError('分集列表分页不完整，已保留上次结果。')
      cursors.add(page.cursor)
      cursor = page.cursor
    }
    throw new UserFacingError('分集列表超过本次检查上限，已保留上次结果。')
  }

  /** Cross-check a changed listing against the numbered episodes and total in the series detail. */
  async confirmedEpisodeOrder(id: string, listed: Set<string>): Promise<string[] | undefined> {
    validateId(id)
    if (!listed.size) return undefined
    const [detail] = await this.request(client => client.getSeriesBatch([id])).catch(error => {
      if (hasCode(error, 'ANONYMOUS_LIMITED')) return []
      throw error
    })
    // Some anonymous batches are empty even for published seasons. Require the
    // single-series total and a fresh, complete listing to agree before retiring IDs.
    const series = detail ? detail.series : await this.readSeries(id)
    if (series?.id !== id || series.episode_count !== listed.size) return undefined
    const episodes = detail ? detail.episodes : await this.episodeListing(id)
    if (!Array.isArray(episodes) || episodes.length !== listed.size) return undefined

    const ordered = [...episodes].sort((a, b) => a.number - b.number)
    const remaining = new Set(listed)
    if (!ordered.every((episode, i) => episode.series_id === id && episode.number === i + 1 && remaining.delete(episode.id))) return undefined
    return ordered.map(episode => episode.id)
  }
}
