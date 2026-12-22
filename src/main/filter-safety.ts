import { FiltersEngine, Request } from '@ghostery/adblocker'

/**
 * uBlock Origin's options that take a pattern (`header=`, `ipaddress=`). Ghostery's engine can't apply
 * them, and misreads a rule that has one: the `$` and `|` in its pattern end up in the address it
 * matches. In December 2026 that turned one of uBlock Origin's rules into one that blocked almost any
 * address with "de" in it (YouTube's own scripts and videos, fast.com, public libraries).
 */
const UNREADABLE_OPTION = /[$,](?:header|ipaddress)=/

/** The lists without the network rules Ghostery's engine can't read (a rule it can't apply is better left out). */
export function withoutUnreadableRules(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.startsWith('!') || /#[@?$%]*#/.test(line) || !UNREADABLE_OPTION.test(line))
    .join('\n')
}

/**
 * Requests no list blocks: sites' own scripts and videos, public libraries, fonts and pictures. An engine
 * that blocks one has a rule that went wrong (misread, or a list's mistake), and isn't used as it is.
 */
export const MUST_LOAD: { url: string; sourceUrl: string; type: 'script' | 'xhr' | 'image' | 'font' | 'stylesheet' }[] = [
  {
    url: 'https://www.youtube.com/s/desktop/17af9725/jsbin/spf.vflset/spf.js',
    sourceUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    type: 'script'
  },
  { url: 'https://www.youtube.com/s/desktop/17af9725/cssbin/www-onepick.css', sourceUrl: 'https://www.youtube.com/', type: 'stylesheet' },
  {
    url: 'https://rr3---sn-h5576nsz.googlevideo.com/videoplayback?expire=1797987519&itag=18&source=youtube',
    sourceUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    type: 'xhr'
  },
  { url: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', sourceUrl: 'https://www.youtube.com/', type: 'image' },
  {
    url: 'https://ipv6-c002-gau001-isp.1.oca.nflxvideo.net/speedtest/range/0-2048?c=in&n=24560',
    sourceUrl: 'https://fast.com/',
    type: 'xhr'
  },
  { url: 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js', sourceUrl: 'https://example.org/', type: 'script' },
  { url: 'https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js', sourceUrl: 'https://example.org/', type: 'script' },
  {
    url: 'https://fonts.gstatic.com/s/inter/v13/UcC73FwrK3iLTeHuS_fvQtMwCp50KnMa1ZL7.woff2',
    sourceUrl: 'https://example.org/',
    type: 'font'
  },
  {
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg',
    sourceUrl: 'https://en.wikipedia.org/wiki/Example',
    type: 'image'
  },
  { url: 'https://github.githubassets.com/assets/environment-8b3e1b3c.js', sourceUrl: 'https://github.com/', type: 'script' }
]

/** The requests in MUST_LOAD an engine blocks. */
export function blockedByMistake(engine: FiltersEngine): string[] {
  return MUST_LOAD.filter((request) => engine.match(Request.fromRawDetails(request)).match).map((request) => request.url)
}

/**
 * An engine from the lists that blocks none of MUST_LOAD: the rules that would are found (in an engine
 * that keeps each rule's own text) and left out. Null if they can't be told apart, so the engine
 * already in use is kept. `parse` makes the engine (ElectronBlocker's, in the app).
 */
export function parseSafely<T extends FiltersEngine>(
  text: string,
  parse: (text: string) => T,
  warn: (message: string) => void = console.warn
): T | null {
  let lists = withoutUnreadableRules(text)
  for (let round = 0; round < 3; round++) {
    const engine = parse(lists)
    if (blockedByMistake(engine).length === 0) return engine
    const plain = FiltersEngine.parse(lists, { debug: true, enableOptimizations: false, loadCosmeticFilters: false })
    const wrong = new Set<string>()
    for (const request of MUST_LOAD) {
      const { match, filter } = plain.match(Request.fromRawDetails(request))
      if (match && filter?.rawLine) wrong.add(filter.rawLine.trim())
    }
    if (wrong.size === 0) break
    warn(`[adblock] left out rules that blocked ordinary requests: ${[...wrong].join(' · ')}`)
    lists = lists
      .split('\n')
      .filter((line) => !wrong.has(line.trim()))
      .join('\n')
  }
  warn('[adblock] the new lists block ordinary requests; keeping the engine in use')
  return null
}

/**
 * The filter fixes: rules and lists to leave out, or ad blocking paused, for every Zepper at once
 * (filter-fixes.json in Zepper's repository, which each one checks every hour). They can only take
 * blocking away, never add it.
 */
export interface FilterFixes {
  /** Rules containing any of these are left out. */
  dropRules: string[]
  /** Lists to leave out: a Ghostery CDN list's name ("ublock-badware"), or part of a list's address ("filters-general.txt"). */
  dropLists: string[]
  /** Ad blocking off everywhere until this is false again. */
  paused: boolean
}

export const NO_FIXES: FilterFixes = { dropRules: [], dropLists: [], paused: false }

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter((v) => v.length >= 3 && v.length <= 2000)
        .slice(0, 500)
    : []

/** The fixes in a file, read strictly: anything not as expected counts as no fix. */
export function readFixes(json: unknown): FilterFixes {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return NO_FIXES
  const fixes = json as Record<string, unknown>
  return { dropRules: strings(fixes['dropRules']), dropLists: strings(fixes['dropLists']), paused: fixes['paused'] === true }
}

/** The lists without the rules the fixes leave out (comments stay). */
export function applyFixes(text: string, fixes: FilterFixes): string {
  if (fixes.dropRules.length === 0) return text
  return text
    .split('\n')
    .filter((line) => line.startsWith('!') || !fixes.dropRules.some((rule) => line.includes(rule)))
    .join('\n')
}

/** Whether the fixes leave a list out (by its Ghostery CDN name, or part of its address). */
export function listDropped(fixes: FilterFixes, source: { cdn: string } | { url: string }): boolean {
  return fixes.dropLists.some((drop) => ('cdn' in source ? source.cdn === drop : source.url.includes(drop)))
}
