import { useMemo, useRef, useState } from 'react'
import { AlertDialog, Button, DropdownMenu, Tooltip } from '@radix-ui/themes'
import { ArrowDownWideNarrow, CalendarCheck, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert, CirclePause, Clock3, Ellipsis, Layers, LayoutGrid, Library, List, Pause, Play, Plus, Radio, RefreshCw, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Snapshot, UpdateEvent, WatchItem } from '../../../shared/types'
import { watchSummary, type WatchSummary } from '../../../shared/watch-summary'
import { seasonNumber } from '../../../shared/seasons'
import { dateTime, watchView } from '../lib'
import { groupHighlights, newestFirst, pageSize, type WatchRow as Row } from '../watch-highlights'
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
const sorts = ['最近更新', '最近添加', '收录集数', '作品名称'] as const
type Sort = typeof sorts[number]

function sortRows(a: Row, b: Row, sort: Sort): number {
  switch (sort) {
    case '最近更新': return Number(!!b.summary.unread) - Number(!!a.summary.unread) || newestFirst(a, b)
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

function CheckResult({ item, summary, info, featured }: Row & { info?: ReturnType<typeof updateInfo>; featured: boolean }): React.JSX.Element {
  const { highlight, unread, result, reservation } = summary
  if (unread && info) {
    return <span className={ui.state} data-state={info.reservation ? 'ready' : 'news'}>
      {highlight?.kind === 'season' ? <Layers size={15} /> : <Radio size={15} />}
      <span>{info.label}</span>{unread > 1 && <b>{unread} 条未读</b>}
    </span>
  }
  if (featured && info) {
    return <span className={ui.state} data-state="read">
      <CheckCheck size={15} /><span>{info.label}</span><b>已读</b>
    </span>
  }
  if (item.lastError) return <span className={ui.state} data-state="error"><CircleAlert size={15} />{result}</span>
  if (item.paused) return <span className={ui.state}><CirclePause size={15} />已暂停追更</span>
  if (reservation) return <span className={ui.state} data-state="ready"><CalendarCheck size={15} />{reservation}</span>
  return <span className={ui.state}>{item.baselineReady ? <CheckCheck size={15} /> : <Clock3 size={15} />}
    <span>{info ? info.label + ' · 已读' : result}</span>
  </span>
}

function CardBody({ item, summary, featured, priority, onOpen }: Row & { featured: boolean; priority: boolean; onOpen(id: string): void }): React.JSX.Element {
  const { series, paused, lastError, lastCheckedAt } = item
  const { unread, result } = summary
  const news = featured && !unread ? summary.latest : summary.highlight
  const info = news && updateInfo(item, news)
  const mode = paused ? '已暂停追更' : item.watchSeasons ? '监控新季与新集' : '监控本季新集'
  const status = lastError ? '检查未完成' : paused ? '已暂停' : null
  const label = [series.title, mode, news && news.title + ' · ' + news.message + (unread ? ' 未读' : ' 已读') + ' · ' + dateTime(news.createdAt),
    lastError || result, '上次检查 · ' + dateTime(lastCheckedAt)].filter(Boolean).join('\n')
  return <button type="button" className={ui.open} onClick={() => onOpen(item.id)}
    aria-label={'查看' + series.title} aria-description={label} title={label}>
    <span className={ui.poster}><Cover url={series.coverUrl} title={series.title} priority={priority} /></span>
    <span className={ui.identity}>
      <strong>{series.title}</strong>
      <span className={ui.metadata}>
        {featured && info?.detail ? info.detail : <>
          {series.episodeCount === undefined ? '集数待公布' : '已收录 ' + series.episodeCount + ' 集'}
          {item.seasonCount > 1 && ' · 关联 ' + item.seasonCount + ' 季'}
        </>}
      </span>
    </span>
    <CheckResult item={item} summary={summary} info={info} featured={featured} />
    <span className={ui.mode}>{mode}</span>
    {(unread > 0 || (featured && news)) && status && <span className={ui.warning}>{status}</span>}
    {featured ? news && <time dateTime={news.createdAt}>{dateTime(news.createdAt)}</time>
      : <time dateTime={lastCheckedAt}>{dateTime(lastCheckedAt)}</time>}
  </button>
}

function Highlights({ rows, unread, renderCard }: {
  rows: Row[]
  unread: number
  renderCard(row: Row, featured: boolean, priority: boolean): React.JSX.Element
}): React.JSX.Element {
  const track = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.min(page, pages - 1)
  const goTo = (index: number): void => {
    const rail = track.current
    if (!rail || index < 0 || index >= pages) return
    rail.scrollTo({ left: (rail.children[index] as HTMLElement).offsetLeft })
  }
  return <section className={ui.highlights} aria-labelledby="highlights-title">
    <div className={ui.heading}>
      <h2 id="highlights-title"><Radio size={18} aria-hidden="true" />{rows[0].summary.latest ? '最近更新' : '最近添加'}</h2>
      {pages > 1 && <span>{rows.length} 部</span>}
      {unread > 0 && <span className={ui.unread}>{unread} 部未读</span>}
      {pages > 1 && <div className={ui.controls}>
        {!expanded && <>
          <ToolButton label="上一页特写" icon={ChevronLeft} disabled={current === 0} onClick={() => goTo(current - 1)} />
          <span aria-live="polite">{current + 1} / {pages}</span>
          <ToolButton label="下一页特写" icon={ChevronRight} disabled={current === pages - 1} onClick={() => goTo(current + 1)} />
        </>}
        <button className={ui.expand} type="button" aria-expanded={expanded} aria-controls="highlights-track"
          onClick={() => setExpanded(!expanded)}>
          {expanded ? <>收起<ChevronUp size={14} /></> : <>展开全部<ChevronDown size={14} /></>}
        </button>
      </div>}
    </div>
    <div id="highlights-track" className={ui.track} ref={track} data-expanded={expanded}
      onScroll={event => {
        const rail = event.currentTarget
        if (!expanded && pages > 1) setPage(Math.round(rail.scrollLeft / (rail.children[1] as HTMLElement).offsetLeft))
      }}>
      {Array.from({ length: pages }, (_, i) => <div key={i} className={ui.grid}>
        {rows.slice(i * pageSize, (i + 1) * pageSize).map(row => renderCard(row, true, i === current))}
      </div>)}
    </div>
    {!expanded && pages > 1 && pages <= 9 && <div className={ui.dots}>
      {Array.from({ length: pages }, (_, i) => <button type="button" key={i} aria-current={current === i ? 'page' : undefined}
        aria-label={'第 ' + (i + 1) + ' 页特写'} onClick={() => goTo(i)} />)}
    </div>}
  </section>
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
  const [batch, setBatch] = useState<ReadonlySet<string>>(() => new Set())
  const groups = useMemo(() => groupHighlights(rows, batch), [rows, batch])
  if (batch.size !== groups.batch.size || [...batch].some(id => !groups.batch.has(id))) {
    setBatch(groups.batch)
  }
  const counts = (key: Filter): number => rows.filter(({item, summary}) => matchesFilter(item, summary, key)).length
  const search = query.trim().toLocaleLowerCase()
  const showHighlights = grid && sort === '最近更新' && filter === 'all' && !search && rows.length > 0
  const visible = showHighlights ? groups.remaining : rows.filter(({item, summary}) =>
    matchesFilter(item, summary, filter) && item.series.title.toLocaleLowerCase().includes(search)
  ).sort((a, b) => sortRows(a, b, sort))
  const clearFilter = (): void => { setQuery(''); setFilter('all') }

  const renderCard = ({ item, summary }: Row, featured: boolean, priority = false): React.JSX.Element =>
    <article key={item.id} className={ui.card} data-unread={summary.unread > 0} data-featured={featured}>
      <CardBody item={item} summary={summary} featured={featured} priority={priority} onOpen={onOpen} />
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
    </article>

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

    {showHighlights && <Highlights key={groups.featured.length > pageSize ? 'multiple' : 'single'}
      rows={groups.featured} unread={groups.unread} renderCard={renderCard} />}
    {showHighlights && visible.length > 0 && <div className={ui.heading}>
      <h2><Library size={18} aria-hidden="true" />其他追更</h2><span>{visible.length} 部</span>
    </div>}
    {!showHighlights && visible.length === 0 && <EmptyState
      title={!rows.length ? '还没有追更作品' : filter === 'reservable' && !query ? '暂无可预约作品' : filter === 'updates' && !query ? '没有未读更新' : '没有匹配的作品'}
      icon={<Library size={30} strokeWidth={1.5} />}
      action={<Button variant="soft" onClick={rows.length ? clearFilter : onDiscover}>
        {rows.length ? '查看全部作品' : '去发现作品'}
      </Button>}>
      {!rows.length ? '加入作品后，首次检查会记录已有的季和集。' : filter === 'reservable' && !query ? '检查到可预约的新季时，作品会出现在这里。' : filter === 'updates' && !query ? '新发现的季和分集会显示在这里。' : '可以调整上方筛选或搜索关键词。'}
    </EmptyState>}
    {visible.length > 0 && <div className={grid ? ui.grid : ui.list}>
      {visible.map((row, i) => renderCard(row, false, !showHighlights && i < pageSize))}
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
