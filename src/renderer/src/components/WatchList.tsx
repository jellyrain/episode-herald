import { useMemo, useState } from 'react'
import { AlertDialog, Button, DropdownMenu, Tooltip } from '@radix-ui/themes'
import { ArrowDownWideNarrow, CalendarCheck, Check, CheckCheck, ChevronDown, CircleAlert, CirclePause, Clock3, Ellipsis, Layers, LayoutGrid, Library, List, Pause, Play, Plus, Radio, RefreshCw, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Snapshot, UpdateEvent, WatchItem } from '../../../shared/types'
import { watchSummary, type WatchSummary } from '../../../shared/watch-summary'
import { seasonNumber } from '../../../shared/seasons'
import { dateTime, watchView } from '../lib'
import { Choices, PageHeader, PageToolbar, SearchField } from './PageControls'
import { Cover, EmptyState } from './Common'
import styles from '../App.module.css'
import ui from './WatchList.module.css'

interface Props {
  snapshot: Snapshot
  busy: boolean
  onDiscover(): void
  onOpen(id: string): void
  onRead(id: string): void
  onCheck(id: string): void
  onToggle(id: string, paused: boolean): void
  onRemove(id: string): void
}

const filters = [
  ['all', '全部'], ['updates', '有更新'], ['reservable', '可预约'], ['active', '追更中'], ['paused', '已暂停'], ['error', '需重试']
] as const
type Filter = typeof filters[number][0]
interface Row { item: WatchItem; summary: WatchSummary }
const sorts = ['最近更新', '最近添加', '收录集数', '作品名称'] as const
type Sort = typeof sorts[number]

function sortRows(a: Row, b: Row, sort: Sort): number {
  switch (sort) {
    case '最近更新': return Number(!!b.summary.unread) - Number(!!a.summary.unread) ||
      (b.summary.lastUpdateAt ?? '').localeCompare(a.summary.lastUpdateAt ?? '')
    case '最近添加': return b.item.addedAt.localeCompare(a.item.addedAt)
    case '收录集数': return (b.item.series.episodeCount ?? -1) - (a.item.series.episodeCount ?? -1)
    case '作品名称': return a.item.series.title.localeCompare(b.item.series.title, 'zh-CN')
  }
}

function matchesFilter(item: WatchItem, summary: WatchSummary, filter: Filter): boolean {
  switch (filter) {
    case 'updates': return summary.unread > 0
    case 'reservable': return Boolean(summary.reservation)
    case 'active': return !item.paused
    case 'paused': return item.paused
    case 'error': return Boolean(item.lastError)
    case 'all': return true
  }
}

function ToolButton({ label, icon: Icon, onClick, disabled, pressed }: {
  label: string
  icon: LucideIcon
  onClick(): void
  disabled?: boolean
  pressed?: boolean
}): React.JSX.Element {
  return <Tooltip content={label}>
    <button type="button" className={ui.iconButton} aria-label={label} aria-pressed={pressed}
      disabled={disabled} onClick={onClick}>
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
    </button>
  </Tooltip>
}

function updateInfo(item: WatchItem, event: UpdateEvent): {
  label: string
  detail: string
  reservation: boolean
} {
  const reservation = item.watchSeasons && item.reservationSeasons?.find(season => season.id === event.seriesId)
  const index = (reservation && reservation.index) || seasonNumber({ id: event.seriesId, title: event.title })
  const season = index ? '第 ' + index + ' 季' : event.seriesId !== item.id ? event.title : ''
  if (event.kind === 'season') {
    const hint = reservation ? '手机端可预约' : ''
    return { label: reservation ? '新季可预约' : '发现新季', detail: [season, hint].filter(Boolean).join(' · '), reservation: Boolean(reservation) }
  }
  // Persisted notifications contain the count for the *updated* season, which may differ from the followed one.
  const text = event.message.replace(/。$/, '')
  const counts = /^(新增 \d+ 集)，现有 (\d+ 集)$/.exec(text)
  const related = !season && item.seasonCount > 1 ? '关联 ' + item.seasonCount + ' 季' : ''
  const detail = counts ? [season, '已收录 ' + counts[2], related].filter(Boolean).join(' · ') : season
  return { label: counts?.[1] ?? text, detail, reservation: false }
}

function CheckResult({ item, summary, info }: Row & { info?: ReturnType<typeof updateInfo> }): React.JSX.Element {
  const { highlight, unread, result, reservation } = summary
  if (unread && info) {
    return <span className={ui.state} data-state={info.reservation ? 'ready' : 'news'}>
      {highlight?.kind === 'season' ? <Layers size={15} /> : <Radio size={15} />}
      <span>{info.label}</span>{unread > 1 && <b>{unread} 条未读</b>}
    </span>
  }
  if (item.lastError) return <span className={ui.state} data-state="error"><CircleAlert size={15} />{result}</span>
  if (item.paused) return <span className={ui.state}><CirclePause size={15} />已暂停追更</span>
  if (reservation) return <span className={ui.state} data-state="ready"><CalendarCheck size={15} />{reservation}</span>
  return <span className={ui.state}>{item.baselineReady ? <CheckCheck size={15} /> : <Clock3 size={15} />}
    <span>{info ? info.label + ' · 已读' : result}</span>
  </span>
}

function CardBody({ item, summary, featured, onOpen }: Row & { featured: boolean; onOpen(id: string): void }): React.JSX.Element {
  const { series, paused, lastError, lastCheckedAt } = item
  const { highlight, unread, result } = summary
  const news = unread ? highlight : undefined
  const info = highlight && updateInfo(item, highlight)
  const mode = paused ? '已暂停追更' : item.watchSeasons ? '监控新季与新集' : '监控本季新集'
  const status = lastError ? '检查未完成' : paused ? '已暂停' : null
  const label = [series.title, mode, news && news.title + ' · ' + news.message,
    lastError || result, '上次检查 · ' + dateTime(lastCheckedAt)].filter(Boolean).join('\n')
  return <button type="button" className={ui.open} onClick={() => onOpen(item.id)}
    aria-label={'查看' + series.title} aria-description={label} title={label}>
    <span className={ui.poster}><Cover url={series.coverUrl} title={series.title} /></span>
    <span className={ui.identity}>
      <strong>{series.title}</strong>
      <span className={ui.metadata}>
        {featured && info?.detail ? info.detail : <>
          {series.episodeCount === undefined ? '集数待公布' : '已收录 ' + series.episodeCount + ' 集'}
          {item.seasonCount > 1 && ' · 关联 ' + item.seasonCount + ' 季'}
        </>}
      </span>
    </span>
    <CheckResult item={item} summary={summary} info={info} />
    <span className={ui.mode}>{mode}</span>
    {unread > 0 && status && <span className={ui.warning}>{status}</span>}
    {featured && news ? <time dateTime={news.createdAt}>{dateTime(news.createdAt)}</time>
      : <time dateTime={lastCheckedAt}>{dateTime(lastCheckedAt)}</time>}
  </button>
}

export function WatchList({ snapshot, busy, onDiscover, onOpen, onRead, onCheck, onToggle, onRemove }: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('最近更新')
  const [grid, setGrid] = useState(() => watchView() === 'grid')
  const changeView = (next: boolean): void => {
    setGrid(next)
    localStorage.setItem('watch-view', next ? 'grid' : 'list')
  }
  const [removing, setRemoving] = useState<WatchItem | null>(null)
  const rows = useMemo(() => snapshot.watches.map(item => ({
    item, summary: watchSummary(item, snapshot.events)
  })), [snapshot.watches, snapshot.events])
  const counts = (key: Filter): number => rows.filter(({item, summary}) => matchesFilter(item, summary, key)).length
  const search = query.trim().toLocaleLowerCase()
  const visible = rows.filter(({item, summary}) => matchesFilter(item, summary, filter) &&
    item.series.title.toLocaleLowerCase().includes(search))
  visible.sort((a, b) => sortRows(a, b, sort))
  const featuredCount = grid && sort === '最近更新'
    ? visible.slice(0, 4).filter(row => row.summary.unread > 0).length : 0
  const clearFilter = (): void => { setQuery(''); setFilter('all') }

  return <>
    <PageHeader title="我的追更">
      <SearchField label="搜索已关注作品" value={query} onChange={setQuery} />
      <Button onClick={onDiscover}><Plus size={16} />添加作品</Button>
    </PageHeader>
    <PageToolbar>
      <Choices<Filter> label="筛选追更作品" value={filter} onChange={setFilter}
        options={filters.map(([value, label]) => ({ value, label, count: counts(value) }))} />
      <div className={ui.tools}>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <button type="button" className={ui.sort} aria-label={'排序方式：' + sort}>
              <ArrowDownWideNarrow size={16} />{sort}<ChevronDown size={14} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content size="2" align="end">
            {sorts.map(label => <DropdownMenu.Item key={label} onSelect={() => setSort(label)}>
              {sort === label && <Check size={15} />}{label}
            </DropdownMenu.Item>)}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
        <div className={ui.viewSwitch} role="group" aria-label="作品视图">
          <ToolButton label="卡片视图" icon={LayoutGrid} pressed={grid} onClick={() => changeView(true)} />
          <ToolButton label="列表视图" icon={List} pressed={!grid} onClick={() => changeView(false)} />
        </div>
      </div>
    </PageToolbar>

    {visible.length === 0 ? <EmptyState
      title={!rows.length ? '还没有追更作品' : filter === 'reservable' && !query ? '暂无可预约作品' : filter === 'updates' && !query ? '没有未读更新' : '没有匹配的作品'}
      icon={<Library size={30} strokeWidth={1.5} />}
      action={<Button variant="soft" onClick={rows.length ? clearFilter : onDiscover}>
        {rows.length ? '查看全部作品' : '去发现作品'}
      </Button>}>
      {!rows.length ? '加入作品后，首次检查会记录已有的季和集。' : filter === 'reservable' && !query ? '检查到可预约的新季时，作品会出现在这里。' : filter === 'updates' && !query ? '新发现的季和分集会显示在这里。' : '可以调整上方筛选或搜索关键词。'}
    </EmptyState> : <div className={grid ? ui.grid : ui.list} data-full-row={featuredCount === 4}>
      {visible.map(({ item, summary }, index) => <article key={item.id} className={ui.card}
        data-unread={summary.unread > 0} data-featured={index < featuredCount}>
        <CardBody item={item} summary={summary} featured={index < featuredCount} onOpen={onOpen} />
        <div className={ui.actions}>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <button type="button" className={ui.iconButton} aria-label={'管理' + item.series.title} title="管理作品">
                <Ellipsis size={18} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" size="2">
              {summary.unread > 0 && <DropdownMenu.Item disabled={busy} onSelect={() => onRead(item.id)}>
                <CheckCheck size={15} />标为已读
              </DropdownMenu.Item>}
              <DropdownMenu.Item disabled={busy} onSelect={() => onCheck(item.id)}><RefreshCw size={15} />立即检查</DropdownMenu.Item>
              <DropdownMenu.Item disabled={busy} onSelect={() => onToggle(item.id, !item.paused)}>
                {item.paused ? <Play size={15} /> : <Pause size={15} />}{item.paused ? '继续追更' : '暂停追更'}
              </DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Item color="red" disabled={busy} onSelect={() => setRemoving(item)}>
                <Trash2 size={15} />取消追更
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      </article>)}
    </div>}

    <AlertDialog.Root open={Boolean(removing)} onOpenChange={open => !open && setRemoving(null)}>
      <AlertDialog.Content maxWidth="420px">
        <AlertDialog.Title>取消追更这部作品？</AlertDialog.Title>
        <AlertDialog.Description size="2">将停止检查《{removing?.series.title}》。已有更新记录会保留。</AlertDialog.Description>
        <div className={styles.dialogActions}>
          <AlertDialog.Cancel><Button variant="soft" color="gray">继续追更</Button></AlertDialog.Cancel>
          <AlertDialog.Action><Button color="red" disabled={busy} onClick={() => removing && onRemove(removing.id)}>取消追更</Button></AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  </>
}
