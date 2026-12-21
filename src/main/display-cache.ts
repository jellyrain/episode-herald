/** Short-lived, bounded results for interactive reads only. Evict rejected
 * requests immediately and let a refresh supersede an older pending read. */
export class DisplayCache<T> {
  private readonly values = new Map<string, { value: T; expires: number }>()
  private readonly pending = new Map<string, Promise<T>>()

  constructor(private readonly capacity: number, private readonly lifetime = 60_000) {}

  get(key: string): T | undefined {
    const entry = this.values.get(key)
    if (entry && entry.expires > Date.now()) return entry.value
    this.values.delete(key)
    return undefined
  }

  forget(key: string): void {
    this.values.delete(key)
    this.pending.delete(key)
  }

  set(key: string, value: T): void {
    this.values.delete(key)
    this.values.set(key, { value, expires: Date.now() + this.lifetime })
    if (this.values.size > this.capacity) this.values.delete(this.values.keys().next().value!)
  }

  async load(key: string, fetch: () => Promise<T>, accept: (value: T) => boolean = () => true): Promise<T> {
    const cached = this.get(key)
    if (cached !== undefined) return cached
    const current = this.pending.get(key)
    if (current) return current
    const request = fetch()
    this.pending.set(key, request)
    try {
      const result = await request
      if (this.pending.get(key) === request && accept(result)) this.set(key, result)
      return result
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key)
    }
  }
}
