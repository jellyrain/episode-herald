export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
export type ThemeMode = 'dark' | 'light'
export type WatchView = 'list' | 'grid'
export interface ImportSummary { watches: number; events: number; view: WatchView }
export type BrowseMode = 'discover' | 'search' | 'rank' | 'filter'

export interface SeriesCard {
  id: string
  title: string
  description?: string
  coverUrl?: string
  episodeCount?: number
  status?: 'ongoing' | 'completed' | 'unknown'
  tags: string[]
  note?: string
}

export interface SeasonCard {
  id: string
  title: string
  index?: number
  episodeCount?: number
  heat?: number
  status?: SeriesCard['status']
}

export interface SimilarSeries {
  series: SeriesCard
  matchedTags: string[]
}

export interface OriginalNovel {
  bookId?: string
  title?: string
  shortTitle?: string
  coverUrl?: string
  statusLabel?: string
  reads?: number
  showAtEpisode?: number
  tags: string[]
}

export interface SeriesDetails {
  series: SeriesCard
  seasons: SeasonCard[]
  albumId?: string
  format?: string
  /** The catalogue returned its declared number of distinct rows, including the selected work. */
  directoryComplete?: boolean
  seasonWarning?: string
  originalNovel?: OriginalNovel
}

export interface FilterRow {
  key: string
  name: string
  options: { name: string; value: string }[]
}

export interface RankContent {
  id: string
  name: string
  boards: { id: string; name: string }[]
}

export interface BrowseQuery {
  mode: BrowseMode
  query?: string
  cursor?: string
  genre?: string
  selections?: Record<string, string[]>
  content?: string
  board?: string
}

export interface BrowsePage {
  items: SeriesCard[]
  cursor?: string
  hasMore: boolean
  contents?: RankContent[]
  content?: string
  board?: string
}

export interface WatchItem {
  id: string
  series: SeriesCard
  paused: boolean
  watchSeasons: boolean
  addedAt: string
  lastCheckedAt?: string
  lastCheckWasBaseline?: boolean
  lastError?: string
  baselineReady: boolean
  seasonCount: number
  knownEpisodeCount: number
  reservationSeasons?: Pick<SeasonCard, 'id' | 'index'>[]
}

export interface UpdateEvent {
  id: string
  watchId: string
  seriesId: string
  title: string
  kind: 'episodes' | 'season'
  message: string
  createdAt: string
  read: boolean
}

export interface Settings {
  theme: ThemeMode
  autoCheck: boolean
  checkTime: string
  desktopNotifications: boolean
  closeToTray: boolean
}

export type TaskFrequency =
  | { kind: 'daily' }
  | { kind: 'weekly'; days: number[] }
  | { kind: 'interval'; minutes: number }

export interface TaskDraft {
  name: string
  enabled: boolean
  mode: 'changes' | 'full'
  time: string
  frequency: TaskFrequency
}

export interface ScheduledTask extends TaskDraft {
  id: string
  startAt: number
  lastRunAt?: number
}

export interface QqPushConfig {
  enabled: boolean
  endpoint: string
  targetType: 'private' | 'group'
  targetId: string
}
export interface QqPushDraft extends QqPushConfig {
  /** Omitted keeps the saved token; an empty string clears it. */
  token?: string
}
export type OfficialQqConfig = Omit<QqPushConfig, 'endpoint'> & { appId: string }
export type OfficialQqDraft = OfficialQqConfig & { secret?: string }
export type OfficialQqBindingDraft = Pick<OfficialQqDraft, 'appId' | 'secret' | 'targetType'>
export type DeliveryStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'unknown' | 'skipped'
export interface PushDelivery {
  id: string
  title: string
  body: string
  recipient: string
  createdAt: string
  status: DeliveryStatus
  detail: string
}
export interface PushPanel {
  official: OfficialQqConfig & { hasSecret: boolean }
  qq: QqPushConfig & { hasToken: boolean }
  deliveries: PushDelivery[]
}

export interface Snapshot {
  tasks: (ScheduledTask & { nextAt?: number })[]
  watches: WatchItem[]
  events: UpdateEvent[]
  settings: Settings
  checking: boolean
  lastCheckAt?: string
  nextCheckAt?: string
  lastCheckSummary?: string
  dataPath: string
}

export interface AppUpdate {
  phase: 'development' | 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'installing' | 'error'
  portable: boolean
  currentVersion: string
  version?: string
  percent?: number
}

export interface CacheUsage {
  updates: number
  covers: number
  web: number
  updatesBusy: boolean
  skipped: number
}

export interface CacheCleanup {
  freed: number
  skipped: number
  usage: CacheUsage
}

export interface HongguoAPI {
  exportBackup(password: string, view: WatchView): Promise<Result<string | null>>
  importBackup(password: string): Promise<Result<ImportSummary | null>>
  cacheUsage(): Promise<Result<CacheUsage>>
  clearCache(): Promise<Result<CacheCleanup>>
  pushPanel(): Promise<Result<PushPanel>>
  saveQqPush(config: QqPushDraft): Promise<Result<PushPanel>>
  saveOfficialQq(config: OfficialQqDraft): Promise<Result<PushPanel>>
  bindOfficialQq(config: OfficialQqBindingDraft, onReady: (code: string) => void): Promise<Result<string | null>>
  cancelOfficialQqBinding(): Promise<Result<void>>
  checkQqConnection(channel?: 'official'): Promise<Result<string>>
  testQqPush(channel?: 'official'): Promise<Result<PushPanel>>
  retryQqPush(id: string): Promise<Result<PushPanel>>
  onPushChanged(listener: () => void): () => void
  appUpdateStatus(): Promise<Result<AppUpdate>>
  checkAppUpdate(): Promise<Result<AppUpdate>>
  installAppUpdate(): Promise<Result<void>>
  onAppUpdate(listener: (update: AppUpdate) => void): () => void
  snapshot(): Promise<Result<Snapshot>>
  browse(query: BrowseQuery, refresh?: boolean): Promise<Result<BrowsePage>>
  searchCovers(ids: string[]): Promise<Result<Record<string, string>>>
  filters(genre: string): Promise<Result<FilterRow[]>>
  seriesCard(id: string): Promise<Result<SeriesCard>>
  details(id: string): Promise<Result<SeriesDetails>>
  knownAdaptations(bookId: string): Promise<Result<SeriesDetails[]>>
  matchAdaptation(bookId: string, id: string): Promise<Result<SeriesDetails | null>>
  seasonStatus(id: string): Promise<Result<SeriesCard['status']>>
  similarSeries(id: string): Promise<Result<SimilarSeries[]>>
  seasonHeat(id: string): Promise<Result<number | null>>
  follow(id: string): Promise<Result<Snapshot>>
  updateWatch(id: string, changes: { paused?: boolean; watchSeasons?: boolean }): Promise<Result<Snapshot>>
  removeWatch(id: string): Promise<Result<Snapshot>>
  checkNow(id?: string): Promise<Result<Snapshot>>
  markRead(watchId?: string): Promise<Result<Snapshot>>
  saveSettings(settings: Settings): Promise<Result<Snapshot>>
  saveTask(task: TaskDraft, id?: string): Promise<Result<Snapshot>>
  removeTask(id: string): Promise<Result<Snapshot>>
  onChanged(listener: () => void): () => void
  windowAction(action: 'minimize' | 'maximize' | 'close'): void
}
