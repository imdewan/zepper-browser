import type { ArchivedTab } from '@shared/types'
import { JsonFile } from './persist'

/** How long an archived tab is kept, and at most how many. */
const KEEP_MS = 30 * 86_400_000
const KEEP_AT_MOST = 1000

/**
 * Archived tabs: unpinned tabs auto archive closed because you hadn't opened them in a while (Settings ›
 * Tabs), newest first, for 30 days. Opening one brings it back where it was. Private windows keep none.
 */
export class Archive {
  private readonly file = new JsonFile<ArchivedTab[]>('archive.json')
  private entries: ArchivedTab[]

  constructor() {
    const saved = this.file.read()
    this.entries = Array.isArray(saved) ? saved.filter((entry) => typeof entry?.id === 'string' && typeof entry.url === 'string') : []
    this.prune()
  }

  add(tabs: ArchivedTab[]): void {
    if (tabs.length === 0) return
    this.entries = [...tabs, ...this.entries]
    this.prune()
    this.save()
  }

  /** The archive, newest first; with a query, those whose title or address has every word of it. */
  list(query: string): ArchivedTab[] {
    this.prune()
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return this.entries
    return this.entries.filter((entry) => {
      const text = `${entry.title} ${entry.url}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })
  }

  /** Takes a tab out of the archive (to open it again). */
  take(id: string): ArchivedTab | undefined {
    const entry = this.entries.find((e) => e.id === id)
    if (entry) this.remove(id)
    return entry
  }

  remove(id: string): void {
    this.entries = this.entries.filter((e) => e.id !== id)
    this.save()
  }

  clear(): void {
    this.entries = []
    this.save()
  }

  flush(): void {
    this.file.flush()
  }

  private prune(): void {
    const since = Date.now() - KEEP_MS
    const kept = this.entries.filter((entry) => entry.archivedAt > since).slice(0, KEEP_AT_MOST)
    if (kept.length !== this.entries.length) {
      this.entries = kept
      this.save()
    }
  }

  private save(): void {
    this.file.schedule(this.entries)
  }
}
