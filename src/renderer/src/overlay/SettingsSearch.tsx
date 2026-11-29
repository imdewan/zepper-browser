import { Children, createContext, isValidElement, useContext, useLayoutEffect, useMemo, type ReactNode, type RefObject } from 'react'

/**
 * Settings' search. While you search, every section's rows are on one page, each section's in a
 * SearchScope, and a row shows when every word you typed starts a word of its label, its hint, its
 * keywords, its choices (a menu's, a segmented control's) or its section's name: "dark" finds Theme,
 * "privacy" every row in Privacy, and "ads" Block ads, not Downloads.
 */
interface Search {
  words: string[]
  /** What you typed, as you typed it (shortcuts are found by their keys, "⌘T" say). */
  query: string
  /** The section's name (and its page's title). */
  section: string
}

const SearchContext = createContext<Search | null>(null)

/** The Mac's modifier keys, as shortcuts show them. */
const MODIFIER_KEYS = /[⌘⌥⌃⇧]/

/** "Pop-ups, fbclid and the like" → pop, ups, fbclid, and, the, like. */
export function searchWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

export function SearchScope({ query, section, children }: { query: string; section: string; children: ReactNode }): React.JSX.Element {
  const search = useMemo(() => ({ words: searchWords(query), query, section }), [query, section])
  return <SearchContext.Provider value={search}>{children}</SearchContext.Provider>
}

export interface SettingsSearch {
  /** Whether there's a search on (rows outside one always show). */
  searching: boolean
  query: string
  /** Whether the search finds a row described by these. */
  finds: (...texts: (string | undefined)[]) => boolean
}

export function useSettingsSearch(): SettingsSearch {
  const search = useContext(SearchContext)
  if (!search || search.words.length === 0) return { searching: false, query: '', finds: () => true }
  return {
    searching: true,
    query: search.query,
    finds: (...texts) => {
      // "⌘T" is a shortcut's keys: only shortcuts have those (their own search finds them).
      if (MODIFIER_KEYS.test(search.query)) return false
      const words = searchWords([search.section, ...texts].join(' '))
      return search.words.every((word) => words.some((w) => w.startsWith(word)))
    }
  }
}

/** A settings row: its label and hint, and its control on the right. Not there when a search doesn't find it. */
export function Row({
  label,
  hint,
  keywords,
  children
}: {
  label: string
  hint?: string
  /** Other words it's found by ("dark mode" for Theme). */
  keywords?: string
  children?: ReactNode
}): React.JSX.Element | null {
  const { finds } = useSettingsSearch()
  if (!finds(label, hint, keywords, ...choicesIn(children))) return null
  return (
    <div className="settings-row">
      <div className="settings-row-text">
        <div className="settings-row-label">{label}</div>
        {hint && <div className="settings-row-hint">{hint}</div>}
      </div>
      {children && <div className="settings-row-control">{children}</div>}
    </div>
  )
}

/** What a row's controls offer: a menu's options, a segmented control's choices, a button's text. */
function choicesIn(node: ReactNode): string[] {
  const found: string[] = []
  Children.forEach(node, (child) => {
    if (!isValidElement<{ children?: ReactNode; options?: unknown }>(child)) return
    const { children, options } = child.props
    if (Array.isArray(options)) {
      for (const option of options) if (Array.isArray(option) && typeof option[1] === 'string') found.push(option[1])
    }
    if (typeof child.type === 'string') {
      Children.forEach(children, (text) => {
        if (typeof text === 'string' || typeof text === 'number') found.push(String(text))
      })
      found.push(...choicesIn(children))
    }
  })
  return found
}

const HIGHLIGHT = 'settings-search'

/** Where what a search found is marked: the rows' labels and hints, the shortcuts' names, the sections'. */
const MARKED = '.settings-row-label, .settings-row-hint, .shortcut-label, .settings-result-title'

/**
 * Marks the words a search found in the results, as Chrome's settings search does: with CSS's
 * highlights, which leave the page's elements as they are.
 */
export function useSearchHighlight(root: RefObject<HTMLElement | null>, query: string): void {
  // After every render: rows come and go as you type, and as settings change.
  useLayoutEffect(() => {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined
    const container = root.current
    const words = searchWords(query)
    if (!registry || !container || words.length === 0) return
    const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})`, 'giu')
    const ranges: Range[] = []
    for (const element of container.querySelectorAll(MARKED)) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of (node.textContent ?? '').matchAll(pattern)) {
          const range = new Range()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          ranges.push(range)
        }
      }
    }
    registry.set(HIGHLIGHT, new Highlight(...ranges))
    return () => {
      registry.delete(HIGHLIGHT)
    }
  })
}
