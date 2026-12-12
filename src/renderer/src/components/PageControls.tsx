import { useEffect, useRef, useState, type ReactNode } from 'react'
import { TextField } from '@radix-ui/themes'
import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import styles from '../App.module.css'

export function PageHeader({ title, detail, children }: {
  title: string
  detail?: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <header className={styles.pageHeading}>
      <div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>
      {children}
    </header>
  )
}

export interface Choice<T extends string = string> {
  value: T
  label: string
  count?: number
}

export function PageToolbar({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className={styles.toolbar} onClick={event => {
    if ((event.target as Element).closest('button, [role="menuitem"]')) {
      event.currentTarget.closest('main')?.scrollTo(0, 0)
    }
  }}>{children}</div>
}

export function SearchField({ label, value, onChange, placeholder = '搜索作品' }: {
  label: string
  value: string
  onChange(value: string): void
  placeholder?: string
}): React.JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function focus(event: KeyboardEvent): void {
      const input = ref.current
      if (!input?.getClientRects().length || event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey ||
        event.isComposing || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') ||
        document.activeElement?.matches('input, textarea, [contenteditable="true"]')) return
      event.preventDefault()
      input.focus()
      input.select()
    }
    document.addEventListener('keydown', focus)
    return () => document.removeEventListener('keydown', focus)
  }, [])
  return <TextField.Root ref={ref} type="search" className={styles.search} aria-label={label} placeholder={placeholder}
    value={value} onChange={e => {
      if (!e.currentTarget.form) e.currentTarget.closest('main')?.scrollTo(0, 0)
      onChange(e.target.value)
    }}>
    <TextField.Slot><Search size={16} /></TextField.Slot>
    {!value && <TextField.Slot><kbd>/</kbd></TextField.Slot>}
  </TextField.Root>
}

export function Choices<T extends string>({ label, options, value, onChange, disabled, limit }: {
  label: string
  options: Choice<T>[]
  value: T
  onChange(value: T): void
  disabled?: boolean
  limit?: number
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const overflow = limit !== undefined && options.length > limit
  const visible = expanded || !overflow ? options : options.filter((option, index) =>
    index < limit || option.value === value)
  return (
    <div className={styles.choices} role="group" aria-label={label}>
      {visible.map(option => (
        <button key={option.value} type="button" disabled={disabled} aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}>
          {option.label}{option.count !== undefined && <small>{option.count}</small>}
        </button>
      ))}
      {overflow && <button type="button" className={styles.moreChoices} aria-expanded={expanded}
        aria-label={(expanded ? '收起' : '展开') + label} onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起' : '更多'}{expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>}
    </div>
  )
}

export function Tags({ items }: { items: string[] }): React.JSX.Element | null {
  if (!items.length) return null
  return <div className={styles.tagRow}>{items.map(tag => <span key={tag} title={tag}>{tag}</span>)}</div>
}
