import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconButton, Spinner, Theme, Tooltip } from '@radix-ui/themes'
import { Bell, CalendarClock, CheckCheck, Clock3, Compass, LibraryBig, Minus, Moon, RefreshCw, Send, Settings as SettingsIcon, Square, Sun, X } from 'lucide-react'
import { productName } from '../../../package.json'
import newsboy from './assets/newsboy.png'
import type { Result, SeasonCard, SeriesCard, Snapshot } from '../../shared/types'
import { dateTime, messageOf, unwrap } from './lib'
import { EmptyState, ErrorBanner } from './components/Common'
import { WatchList } from './components/WatchList'
import { UpdatesPage } from './components/UpdatesPage'
import { Discover } from './components/Discover'
import { SettingsPage } from './components/SettingsPage'
import { PushPage } from './components/PushPage'
import { SchedulePage } from './components/SchedulePage'
import { SeriesDialog } from './components/SeriesDialog'
import styles from './App.module.css'

type Page = 'watches' | 'discover' | 'updates' | 'push' | 'schedule' | 'settings'
const pages = [
  { id: 'watches', label: '我的追更', icon: LibraryBig },
  { id: 'discover', label: '发现作品', icon: Compass },
  { id: 'updates', label: '更新记录', icon: Bell },
  { id: 'push', label: '推送', icon: Send },
  { id: 'schedule', label: '调度任务', icon: CalendarClock }
] as const

export default function App(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [page, setPage] = useState<Page>('watches')
  const [discoveryOpened, setDiscoveryOpened] = useState(false)
  const [pushOpened, setPushOpened] = useState(false)
  const [scheduleOpened, setScheduleOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [detailHistory, setDetailHistory] = useState<{ id: string; preview?: SeriesCard; title?: string; seasons?: SeasonCard[]; showNovel?: boolean }[]>([])
  const selected = detailHistory.at(-1)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { mainRef.current?.scrollTo(0, 0) }, [page])
  const navigate = (next: Page): void => {
    if (next === 'discover') setDiscoveryOpened(true)
    if (next === 'push') setPushOpened(true)
    if (next === 'schedule') setScheduleOpened(true)
    setPage(next)
  }
  const openSeries = (id: string, preview?: SeriesCard): void => { setError(''); setDetailHistory([{ id, preview }]) }
  const openRelated = (id: string, previousTitle: string, returnToNovel = false, preview?: SeriesCard): void => {
    setError('')
    setDetailHistory(history => {
      const previous = history.at(-1)
      if (!previous) return [{ id, preview }]
      return [...history.slice(0, -1), { ...previous, title: previousTitle, showNovel: returnToNovel }, { id, preview }]
    })
  }
  const switchSeason = (id: string, seasons: SeasonCard[]): void => {
    setError('')
    setDetailHistory(history => [...history.slice(0, -1), { id, seasons }])
  }
  const refresh = useCallback((): Promise<void> => {
    const pending = window.hongguo?.snapshot() ?? Promise.reject(new Error('桌面连接未建立，请通过应用启动。'))
    return pending.then(unwrap).then(value => {
      setSnapshot(value)
      setError('')
    }).catch(e => setError(messageOf(e)))
  }, [])

  useEffect(() => {
    void refresh()
    return window.hongguo?.onChanged(() => { void refresh() })
  }, [refresh])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const mutate = async (operation: () => Promise<Result<Snapshot>>, success?: string): Promise<boolean> => {
    setBusy(true)
    setError('')
    try {
      setSnapshot(unwrap(await operation()))
      if (success) setNotice(success)
      return true
    } catch (e) { setError(messageOf(e)); return false }
    finally { setBusy(false) }
  }
  const follow = async (id: string): Promise<boolean> => mutate(() => window.hongguo.follow(id), '已加入追更，首次检查用于记录当前进度。')
  const unread = snapshot?.events.filter(event => !event.read).length ?? 0
  const checking = busy || Boolean(snapshot?.checking)
  const appearance = snapshot?.settings.theme ?? 'dark'

  const automatic = snapshot?.tasks.some(task => task.enabled)
  const nextCheck = snapshot?.nextCheckAt ? '下次检查 · ' + dateTime(snapshot.nextCheckAt)
    : automatic ? '等待追更作品' : '可在调度任务中开启'
  const markRead = (id?: string): void => {
    void mutate(() => window.hongguo.markRead(id), id ? '已将这部作品的更新标为已读。' : '已标记全部已读。')
  }

  return <Theme appearance={appearance} accentColor="gold" grayColor="slate" radius="large" scaling="100%" className={styles.theme}>
    <div className={styles.app} data-appearance={appearance}>
      <header className={styles.titlebar}>
        <div className={styles.windowControls}>
          <button aria-label="最小化" onClick={() => window.hongguo?.windowAction('minimize')}><Minus size={15} /></button>
          <button aria-label="最大化或还原" onClick={() => window.hongguo?.windowAction('maximize')}><Square size={12} /></button>
          <button aria-label={snapshot?.settings.closeToTray ? '关闭到托盘' : '退出应用'} className={styles.closeWindow} onClick={() => window.hongguo?.windowAction('close')}><X size={16} /></button>
        </div>
      </header>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <img src={newsboy} alt="" draggable={false} />
          <div>{productName}<small>EPISODE HERALD</small></div>
        </div>
        <nav className={styles.navigation} aria-label="主导航">
          {pages.map(({ id, label, icon: Icon }) => (
            <Tooltip key={id} content={label} side="right">
              <button className={styles.navItem} aria-label={label} aria-current={page === id ? 'page' : undefined}
                onClick={() => navigate(id)}>
                <Icon size={19} /><span>{label}</span>
                {id === 'updates' && unread > 0 && <b>{unread}</b>}
              </button>
            </Tooltip>
          ))}
        </nav>
        <div className={styles.landscape} aria-hidden="true" />
        <div className={styles.sidebarBottom}>
          {snapshot && <div className={styles.automation}>
            <strong><i data-active={automatic} />{automatic ? '自动检查已开启' : '自动检查已暂停'}</strong>
            <span>{nextCheck}</span>
          </div>}
          <Tooltip content="检查所有追更中的作品" side="right">
            <button className={styles.checkButton} aria-label="检查更新"
              disabled={checking || !snapshot?.watches.some(watch => !watch.paused)}
              onClick={() => void mutate(() => window.hongguo.checkNow())}>
              <RefreshCw size={17} className={snapshot?.checking ? styles.spin : undefined} />
              <span>{snapshot?.checking ? '正在检查…' : '检查更新'}</span>
            </button>
          </Tooltip>
          <div className={styles.preferences}>
            <Tooltip content="软件设置" side="right">
              <button className={styles.navItem} aria-label="软件设置" aria-current={page === 'settings' ? 'page' : undefined}
                onClick={() => navigate('settings')}>
                <SettingsIcon size={18} /><span>软件设置</span>
              </button>
            </Tooltip>
            <Tooltip content={appearance === 'dark' ? '切换浅色' : '切换深色'}>
              <IconButton variant="ghost" color="gray" aria-label="切换主题" disabled={!snapshot || busy}
                onClick={() => snapshot && void mutate(() => window.hongguo.saveSettings({
                  ...snapshot.settings, theme: appearance === 'dark' ? 'light' : 'dark'
                }))}>
                {appearance === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </IconButton>
            </Tooltip>
          </div>
        </div>
      </aside>
      <div className={styles.mainShell}>
        <main ref={mainRef} className={styles.main}>
          {error && <ErrorBanner>{error}</ErrorBanner>}
          {!snapshot ? <EmptyState title={error ? '暂时无法读取追更空间' : '正在打开追更空间'} action={error ? <Button variant="soft" onClick={() => void refresh()}>重新加载</Button> : <Spinner />}>你的作品和检查记录保存在本机。</EmptyState> : <>
            {page === 'watches' && <section><WatchList snapshot={snapshot} busy={checking} onRead={markRead} onDiscover={() => navigate('discover')} onOpen={openSeries} onCheck={id => void mutate(() => window.hongguo.checkNow(id))} onToggle={(id, paused) => void mutate(() => window.hongguo.updateWatch(id, { paused }))} onRemove={id => void mutate(() => window.hongguo.removeWatch(id), '已取消追更。')} /></section>}
            {discoveryOpened && <section hidden={page !== 'discover'}><Discover watches={snapshot.watches} busy={checking} onOpen={openSeries} onFollow={follow} /></section>}
            {page === 'updates' && <section>
              <UpdatesPage snapshot={snapshot} onOpen={openSeries} busy={busy} onReadAll={() => markRead()} />
            </section>}
            {pushOpened && <section hidden={page !== 'push'}><PushPage desktop={snapshot.settings.desktopNotifications} busy={busy}
              setDesktop={value => void mutate(() => window.hongguo.saveSettings({ ...snapshot.settings, desktopNotifications: value }), '桌面通知设置已保存。')} /></section>}
            {scheduleOpened && <section hidden={page !== 'schedule'}><SchedulePage tasks={snapshot.tasks} busy={checking}
              saveTask={(task, id) => mutate(() => window.hongguo.saveTask(task, id), '调度任务已保存。')}
              removeTask={id => mutate(() => window.hongguo.removeTask(id), '调度任务已删除。')} /></section>}
            <section hidden={page !== 'settings'}><SettingsPage onSchedule={() => navigate('schedule')} visible={page === 'settings'} settings={snapshot.settings} dataPath={snapshot.dataPath} busy={busy}
              onRestored={() => { setPushOpened(false); setScheduleOpened(false); setDiscoveryOpened(false); void refresh() }}
              onSave={settings => mutate(() => window.hongguo.saveSettings(settings), '设置已保存。')} /></section>
          </>}

        </main>
      </div>
      {snapshot && <footer className={styles.statusbar}>
        <span><Clock3 size={14} />{snapshot.checking ? '正在检查更新…' : snapshot.lastCheckAt
          ? '上次检查 ' + dateTime(snapshot.lastCheckAt) : '尚未检查'}</span>
        <span title={snapshot.lastCheckSummary}>{snapshot.lastCheckSummary}</span>
        <span className={styles.compactSchedule}><i data-active={automatic} />{automatic ? nextCheck : '自动检查已暂停'}</span>
      </footer>}
      {notice && <div className={styles.toast} role="status"><CheckCheck size={17} />{notice}<button aria-label="关闭提示" onClick={() => setNotice('')}><X size={14} /></button></div>}
      {selected && snapshot && <SeriesDialog key={selected.id} id={selected.id} preview={selected.preview} knownSeasons={selected.seasons} watches={snapshot.watches} events={snapshot.events} onRead={markRead} busy={checking} mutationError={error}
        onClose={() => setDetailHistory([])} onRelated={openRelated} onSeason={switchSeason} previousTitle={detailHistory.at(-2)?.title} showNovel={selected.showNovel}
        onBack={detailHistory.length > 1 ? () => { setError(''); setDetailHistory(history => history.slice(0, -1)) } : undefined}
        onFollow={follow} onWatchSeasons={(id, watchSeasons) => void mutate(() => window.hongguo.updateWatch(id, { watchSeasons }))} />}
    </div>
  </Theme>
}
