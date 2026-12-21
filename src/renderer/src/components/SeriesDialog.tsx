import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Dialog, Spinner, Switch } from '@radix-ui/themes'
import { BellRing, Check, CheckCheck, ChevronLeft, Clock3, Plus, X } from 'lucide-react'
import type { SeasonCard, SeriesCard, SeriesDetails, UpdateEvent, WatchItem } from '../../../shared/types'
import { orderedSeasons, releasedSeasonFor } from '../../../shared/seasons'
import { Tags } from './PageControls'
import { Cover, ErrorBanner } from './Common'
import { SeasonRows, SimilarShows, SourceNovel } from './DetailExtras'
import { watchSummary } from '../../../shared/watch-summary'
import { dateTime, messageOf, unwrap } from '../lib'
import styles from '../App.module.css'

interface SeriesDialogProps {
  id: string
  preview?: SeriesCard
  knownSeasons?: SeasonCard[]
  watches: WatchItem[]
  events: UpdateEvent[]
  onRead(id: string): void
  busy: boolean
  mutationError: string
  previousTitle?: string
  showNovel?: boolean
  onClose(): void
  onRelated(id: string, previousTitle: string, returnToNovel?: boolean, preview?: SeriesCard): void
  onSeason(id: string, seasons: SeasonCard[]): void
  onBack?(): void
  onFollow(id: string): Promise<boolean>
  onWatchSeasons(id: string, value: boolean): void
}

export function SeriesDialog({ id, preview, knownSeasons, watches, events, onRead, busy, mutationError, previousTitle, showNovel, onClose, onRelated, onSeason, onBack, onFollow, onWatchSeasons }: SeriesDialogProps): React.JSX.Element {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [info, setInfo] = useState<SeriesCard>()
  const [details, setDetails] = useState<SeriesDetails | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let alive = true
    // Both calls share one in-flight series request. The directory can arrive later.
    void window.hongguo.seriesCard(id).then(result => {
      if (alive && result.ok) setInfo(result.value)
    }).catch(() => { /* The full query owns error handling and retry. */ })
    void window.hongguo.details(id).then(unwrap).then(value => { if (alive) setDetails(value) }).catch(e => { if (alive) setError(messageOf(e)) }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [id, retry])
  const seasons = useMemo(() => {
    if (!knownSeasons) return details?.seasons ?? []
    if (!details) return knownSeasons
    if (details.directoryComplete) return details.seasons
    const byId = new Map(details.seasons.map(season => [season.id, season]))
    for (const season of knownSeasons) {
      const current = byId.get(season.id)
      if (current) byId.set(season.id, { ...current, index: current.index ?? season.index })
      else if (details.seasonWarning || !releasedSeasonFor(season, details.seasons)) byId.set(season.id, season)
    }
    return orderedSeasons([...byId.values()])
  }, [details, knownSeasons])
  const watch = watches.find(item => item.id === id)
  const summary = watch && watchSummary(watch, events)
  const update = summary?.highlight ?? summary?.latest
  const seriesWatch = watches.find(item => item.watchSeasons && seasons.some(season => season.id === item.id))
  const season = knownSeasons?.find(row => row.id === id)
  const initial: SeriesCard | undefined = watch?.series ?? preview ?? (season && { ...season, tags: [] })
  const series = details?.series ?? info ?? initial
  const description = series?.description || initial?.description
  const title = series?.title
  const backLabel = previousTitle ? `返回《${previousTitle}》` : '返回上一部'
  return <Dialog.Root open onOpenChange={open => !open && onClose()}><Dialog.Content maxWidth="736px" className={styles.detailDialog}
    onOpenAutoFocus={event => {
      if (onBack && headingRef.current) {
        event.preventDefault()
        headingRef.current.focus({ preventScroll: true })
      }
    }}>
    <header className={styles.detailHeader}>
      <Dialog.Title mb="0" className={styles.detailTitle} ref={headingRef} tabIndex={-1}>{title ?? '作品详情'}</Dialog.Title>
      {onBack && <button type="button" className={styles.detailBack} onClick={onBack} title={backLabel} aria-label={backLabel}>
        <ChevronLeft size={14} aria-hidden="true" />返回
      </button>}
      <Dialog.Close><button type="button" className={styles.closeDetail} aria-label="关闭详情"><X size={18} /></button></Dialog.Close>
    </header>
    <Dialog.Description className={styles.detailId}>{'作品编号 ' + id}</Dialog.Description>
    {mutationError && <ErrorBanner>{mutationError}</ErrorBanner>}
    {error && <><ErrorBanner>{error}</ErrorBanner><Button variant="soft" onClick={() => { setError(''); setLoading(true); setRetry(n => n + 1) }}>重试查询</Button></>}
    {series && <div className={styles.detailIntro}>
      <Cover url={series.coverUrl ?? initial?.coverUrl} title={series.title} pending={loading} large />
      <div>
        <Tags items={[...(series.episodeCount === undefined ? [] : [series.episodeCount + ' 集']), ...series.tags]} />
        {description ? <p>{description}</p> : loading ? <div className={styles.descriptionSkeleton} aria-hidden="true"><i /><i /><i /></div> : <p>暂无作品简介。</p>}
      </div>
    </div>}
    {loading && <div className={styles.loadingLine} role="status"><Spinner />{info ? '正在加载关联季…' : '正在查询作品…'}</div>}
    {watch && summary && <div className={styles.checkSummary}>
      {update && <div data-unread={!!summary.unread}>
        <BellRing size={16} /><span>
          {update.seriesId !== id && <button className={styles.textButton} onClick={() => onRelated(update.seriesId, title ?? '')}>
            {update.title}
          </button>}
          {update.message.replace(/。$/, '')} · {dateTime(update.createdAt)}{summary.unread ? ' · ' + summary.unread + ' 条未读' : ' · 已读'}
        </span>
        {summary.unread > 0 && <Button size="1" variant="soft" disabled={busy} onClick={() => onRead(id)}>
          <CheckCheck size={14} />标为已读
        </Button>}
      </div>}
      <div><Clock3 size={15} />{watch.paused ? '已暂停追更' : watch.watchSeasons ? '监控新季与新集' : '监控本季新集'}
        <span>{summary.result}{watch.lastCheckedAt && ' · ' + dateTime(watch.lastCheckedAt)}</span>
      </div>
      {watch.lastError && <ErrorBanner>{watch.lastError}</ErrorBanner>}
    </div>}
    {details?.seasonWarning && <ErrorBanner>{details.seasonWarning}</ErrorBanner>}
    {seasons.length > 0 && <SeasonRows seasons={seasons} currentId={id} onSelect={next => onSeason(next, seasons)} />}
    {watch && <div className={styles.settingRow}><div><strong id="watch-seasons-label">同时留意新季</strong><p>自动发现关联的新一季，并继续检查其新集。</p></div><Switch checked={watch.watchSeasons} onCheckedChange={value => onWatchSeasons(id, value)} disabled={busy} aria-labelledby="watch-seasons-label" /></div>}
    {details && <>
      <SourceNovel details={details} watches={watches} initiallyOpen={showNovel}
        onOpen={(next, card) => onRelated(next, details.originalNovel?.title || '原著详情', true, card)} />
      <SimilarShows id={id} onOpen={card => onRelated(card.id, details.series.title, false, card)} />
    </>}
    <div className={styles.dialogActions}><Dialog.Close><Button variant="soft" color="gray">关闭</Button></Dialog.Close><Button disabled={busy || Boolean(watch || seriesWatch) || !details} onClick={() => void onFollow(id)}>{watch || seriesWatch ? <><Check size={16} />{watch ? '已在追更清单' : seriesWatch?.paused ? '系列追更已暂停' : '已随系列追更'}</> : <><Plus size={16} />加入追更</>}</Button></div>
  </Dialog.Content></Dialog.Root>
}
