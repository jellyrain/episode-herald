import { useState } from 'react'
import { Button } from '@radix-ui/themes'
import { Bell, CheckCheck, ChevronRight, Layers, Radio } from 'lucide-react'
import type { Snapshot } from '../../../shared/types'
import { dateTime } from '../lib'
import { Cover, EmptyState } from './Common'
import { Choices, PageHeader, PageToolbar, SearchField } from './PageControls'
import styles from '../App.module.css'

const tabs = [
  ['all', '全部'], ['unread', '未读'], ['episodes', '新集'], ['season', '新季']
] as const
type Filter = typeof tabs[number][0]

interface Props {
  snapshot: Snapshot
  onOpen(id: string): void
  busy: boolean
  onReadAll(): void
}

export function UpdatesPage({ snapshot, onOpen, busy, onReadAll }: Props): React.JSX.Element {
  const [tab, setTab] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const { events, watches } = snapshot
  const covers = new Map(watches.map(w => [w.id, w.series.coverUrl]))
  const filtered = (key: Filter): Snapshot['events'] => events.filter(event =>
    key === 'all' || (key === 'unread' ? !event.read : event.kind === key))
  const search = query.trim().toLocaleLowerCase()
  const visible = filtered(tab).filter(event => event.title.toLocaleLowerCase().includes(search))

  return <>
    <PageHeader title="更新记录">
      <SearchField label="搜索更新记录" value={query} onChange={setQuery} />
      <Button disabled={busy || !events.some(event => !event.read)} onClick={onReadAll}>
        <CheckCheck size={17} />全部已读
      </Button>
    </PageHeader>
    <PageToolbar>
      <Choices<Filter> label="筛选更新记录" value={tab} onChange={setTab}
        options={tabs.map(([value, label]) => ({ value, label, count: filtered(value).length }))} />
    </PageToolbar>
    {visible.length ? <div className={styles.eventList}>
      {visible.map(event => {
        const cover = covers.get(event.seriesId) ?? covers.get(event.watchId)
        return <article key={event.id} className={styles.event} data-unread={!event.read}>
          <button onClick={() => onOpen(event.seriesId)}>
            {cover ? <Cover url={cover} title={event.title} /> : <span className={styles.eventIcon}><Bell size={19} /></span>}
            <span className={styles.eventBody}>
              <strong>{event.title}</strong>
              <span>{event.message}</span>
            </span>
            <span className={styles.eventKind} data-kind={event.kind}>
              {event.kind === 'season' ? <><Layers size={15} />新季</> : <><Radio size={15} />新集</>}
            </span>
            <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
            {!event.read && <i className={styles.unreadDot} aria-label="未读" />}
            <ChevronRight size={16} />
          </button>
        </article>
      })}
    </div> : <EmptyState icon={<Bell size={26} />}
      title={!events.length ? '暂无更新记录' : tab === 'unread' && !search ? '没有未读更新' : '没有匹配的记录'}
      action={events.length ? <Button variant="soft" onClick={() => { setQuery(''); setTab('all') }}>查看全部记录</Button> : null}>
      {!events.length ? '加入追更后发现的新季和新集会保存在这里。' : '可以查看全部记录，或更换关键词。'}
    </EmptyState>}
  </>
}
