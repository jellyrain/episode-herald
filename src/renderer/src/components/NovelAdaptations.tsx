import { useEffect, useRef, useState } from 'react'
import { Button, Dialog, Spinner } from '@radix-ui/themes'
import { ChevronRight, Clapperboard } from 'lucide-react'
import type { SeriesCard, SeriesDetails, WatchItem } from '../../../shared/types'
import { adaptationList, findAdaptations } from '../adaptations'
import { messageOf } from '../lib'
import { Cover } from './Common'
import styles from '../App.module.css'

interface Props {
  source: SeriesDetails
  watches: WatchItem[]
  onOpen(id: string, card?: SeriesCard): void
}

type SearchState = 'looking' | 'more' | 'done' | { error: string }

export function NovelAdaptations({ source, watches, onOpen }: Props): React.JSX.Element {
  const [matches, setMatches] = useState([source])
  const [state, setState] = useState<SearchState>('looking')
  const [attempt, setAttempt] = useState(0)
  const resume = useRef<() => void>(undefined)
  const novel = source.originalNovel
  useEffect(() => {
    if (!source.originalNovel?.bookId) return
    const controller = new AbortController()
    const { signal } = controller
    const search = findAdaptations(source, window.hongguo, signal, (match) => {
      setMatches((previous) => [
        ...previous.filter((item) => item.series.id !== match.series.id),
        match
      ])
    })
    async function load(): Promise<void> {
      try {
        const result = await search.next()
        if (signal.aborted) return
        if (!result.done) setState('more')
        else setState(result.value ? { error: result.value } : 'done')
      } catch (error) {
        if (!signal.aborted) setState({ error: messageOf(error) })
      }
    }
    resume.current = () => {
      setState('looking')
      void load()
    }
    void load()
    return () => controller.abort()
  }, [source, attempt])

  const items = adaptationList(matches, source.series.id, watches)
  const active = items.filter((item) => item.hasNews).length
  return (
    <>
      <section className={styles.adaptations}>
        <header>
          <h3>
            <Clapperboard size={16} aria-hidden="true" />
            同原著改编
          </h3>
          {novel?.bookId && (
            <span role="status">
              已确认 {items.length} 部{active > 0 && ` · ${active} 部有更新线索`}
            </span>
          )}
        </header>
        {!novel?.bookId ? (
          <p>红果未公开原著编号，暂时无法核对其他改编。</p>
        ) : (
          <>
            <p>
              {novel.title
                ? '按书籍编号核对，同一系列的多季合并计数。搜索结果可能不全。'
                : '原著书名未公开，仅显示最近查看过的同原著作品。'}
            </p>
            <div className={styles.adaptationList}>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.current}
                  aria-current={item.current || undefined}
                  className={styles.adaptationRow}
                  onClick={() => onOpen(item.id, matches.find(match => match.series.id === item.id)?.series)}
                >
                  <Cover title={item.title} url={item.coverUrl} />
                  <span className={styles.adaptationInfo}>
                    <strong>
                      {item.title}
                      {item.current && <span>当前作品</span>}
                    </strong>
                    <small>{item.description}</small>
                  </span>
                  <span className={styles.adaptationStatus} data-active={item.hasNews}>
                    {item.status}
                  </span>
                  {!item.current && <ChevronRight size={15} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <div className={styles.dialogActions}>
        <div className={styles.adaptationProgress}>
          {novel?.bookId && state === 'looking' && (
            <span className={styles.similarStatus}>
              <Spinner size="1" />
              正在核对其他改编…
            </span>
          )}
          {state === 'more' && (
            <Button variant="soft" onClick={() => resume.current?.()}>
              继续查找
            </Button>
          )}
          {typeof state === 'object' && (
            <>
              <span role="alert">部分作品未能核对。{state.error}</span>
              <Button
                size="1"
                variant="surface"
                onClick={() => {
                  setState('looking')
                  setAttempt((n) => n + 1)
                }}
              >
                重试
              </Button>
            </>
          )}
        </div>
        <Dialog.Close>
          <Button variant="surface">返回作品</Button>
        </Dialog.Close>
      </div>
    </>
  )
}
