export type PinnedCloseBehavior = 'reset-unload-switch' | 'unload-switch' | 'reset-switch' | 'switch' | 'reset' | 'close'

export type UserAgentChoice = 'chrome' | 'edge' | 'firefox' | 'safari' | 'custom'

export const USER_AGENT_LABELS: Record<UserAgentChoice, string> = {
  chrome: 'Chrome (recommended)',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
  safari: 'Safari',
  custom: 'Custom…'
}

export type PipSize = 'small' | 'medium' | 'large'

/**
 * Quick View: a link opens in a preview over the page you're on, which you can open as a tab. 'click':
 * links to other sites do, and any link you ⌥-click; 'modifier': only links you ⌥-click; 'off': none.
 */
export type QuickViewMode = 'click' | 'modifier' | 'off'

/**
 * How far the overlay reaches past the sidebar while it peeks in compact mode: room for the card's
 * 6px inset and its shadow to fade out (a shadow cut off at the overlay's edge shows as a hard line).
 */
export const PEEK_AREA_EXTRA = 40

/** The peek card's hover area runs this far past the sidebar: it leaves once the pointer is beyond. */
export const PEEK_HOVER_EXTRA = 12

/** Share of the screen's width the floating player starts at. */
export const PIP_WIDTH: Record<PipSize, number> = { small: 0.18, medium: 0.25, large: 0.33 }

export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'kagi' | 'ecosia' | 'perplexity'

export type SecureDns = 'off' | 'automatic' | 'cloudflare' | 'quad9' | 'google'

/** How an Air Traffic Control route picks links: by what the address contains, starts with or is, its site, or a pattern. */
export type LinkMatch = 'contains' | 'startsWith' | 'is' | 'domain' | 'regex'

export const LINK_MATCH_LABELS: Record<LinkMatch, string> = {
  contains: 'Contains',
  startsWith: 'Starts with',
  is: 'Is',
  domain: 'Site is',
  regex: 'Matches pattern'
}

/** Where a link from another app opens: the window you're using, a Little Window, or one of your spaces (by id). */
export type LinkTarget = 'window' | 'little' | `space:${string}`

/** Air Traffic Control: links from other apps that match go somewhere of their own (Settings › Links). */
export interface LinkRoute {
  id: string
  match: LinkMatch
  text: string
  to: LinkTarget
}

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//
/** An address without its scheme or www., for comparing: "https://www.example.com/a" → "example.com/a". */
const bare = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(SCHEME, '')
    .replace(/^www\./, '')

/** Whether a route takes a link. Text is compared without case, and addresses without their scheme or www. */
export function linkMatches(url: string, route: Pick<LinkRoute, 'match' | 'text'>): boolean {
  const text = route.text.trim()
  if (!text) return false
  switch (route.match) {
    case 'contains':
      return url.toLowerCase().includes(text.toLowerCase())
    case 'startsWith':
      return bare(url).startsWith(bare(text))
    case 'is':
      return bare(url).replace(/\/$/, '') === bare(text).replace(/\/$/, '')
    case 'domain': {
      let host: string
      try {
        host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
      } catch {
        return false
      }
      const site = bare(text).replace(/[/?#].*$/, '')
      return host === site || host.endsWith(`.${site}`)
    }
    case 'regex':
      try {
        return new RegExp(text, 'i').test(url)
      } catch {
        return false
      }
  }
}

/** Where a link from another app goes: the first route that takes it, or where everything else goes. */
export function routeLink(url: string, routes: LinkRoute[] | undefined, otherwise: LinkTarget | undefined): LinkTarget {
  return (routes ?? []).find((route) => linkMatches(url, route))?.to ?? otherwise ?? 'window'
}

/** The space a target is, if it's one. */
export function spaceOfTarget(target: LinkTarget): string | null {
  return target.startsWith('space:') ? target.slice('space:'.length) : null
}

/** Protections that can be turned off for one site from the lock icon. */
export type MemorySaverMode = 'moderate' | 'balanced' | 'maximum'

/** Reader Mode's page colours. */
export type ReaderTheme = 'light' | 'sepia' | 'dark'

export type Protection = 'ads' | 'cookieBanners' | 'fingerprinting' | 'crossSiteCookies' | 'httpsUpgrade' | 'cleanLinks'

export const PROTECTIONS: { key: Protection; label: string; setting: keyof Settings }[] = [
  { key: 'ads', label: 'Ads and trackers', setting: 'adblock' },
  { key: 'cookieBanners', label: 'Cookie banners', setting: 'hideCookieBanners' },
  { key: 'fingerprinting', label: 'Fingerprinting', setting: 'blockFingerprinting' },
  { key: 'crossSiteCookies', label: 'Cross-site cookies', setting: 'blockCrossSiteCookies' },
  { key: 'httpsUpgrade', label: 'Upgrade to HTTPS', setting: 'httpsUpgrade' },
  { key: 'cleanLinks', label: 'Tracker-free links', setting: 'cleanLinks' }
]

/** DNS-over-HTTPS endpoints for the providers offered in Settings. */
export const SECURE_DNS_SERVERS = {
  cloudflare: 'https://chrome.cloudflare-dns.com/dns-query',
  quad9: 'https://dns.quad9.net/dns-query',
  google: 'https://dns.google/dns-query{?dns}'
} as const

export interface Settings {
  // Appearance
  colorScheme: 'system' | 'light' | 'dark'
  sidebarPosition: 'left' | 'right'
  /** Gap around the web content card, in px. */
  contentGap: number
  /** Corner radius of the web content card, in px. */
  cornerRadius: number
  density: 'comfortable' | 'compact'
  essentialsGlow: boolean
  reduceMotion: boolean
  appIcon: 'auto' | 'light' | 'dark'
  /** How much of the desktop shows through the window: 0 = solid, 1 = full vibrancy. */
  /**
   * How much the desktop shows through the window: 0 is solid, 0.5 (the default) lets the
   * system material show under the space's gradient, and beyond that the gradient fades too.
   */
  transparency: number
  /**
   * Linux: the desktop's own title bar and borders around the window, as Linux apps have. Off (the
   * default): no title bar, Zepper's window buttons in the sidebar and rounded corners. New windows.
   */
  systemTitleBar: boolean
  // Tabs
  newTabPosition: 'top' | 'bottom'
  /** Memory Saver: tabs you haven't looked at for a while give back their memory (they reload when opened). */
  memorySaver: boolean
  /** How soon tabs unload, as in Chrome and Brave: Moderate (after 6 hours unseen), Balanced (4) or Maximum (2). */
  memorySaverMode: MemorySaverMode
  pinnedCloseBehavior: PinnedCloseBehavior
  closeSelectsRecent: boolean
  /** Reopen last session's open (unpinned) tabs when Zepper starts. */
  restoreTabs: boolean
  /** Keep Essentials between launches. */
  keepEssentials: boolean
  /** Suggest closing tabs you haven't opened for this many days (0: never). */
  staleTabDays: number
  /** Auto archive, as in Arc (off unless you turn it on): unpinned tabs you haven't opened in a while go to Archived Tabs. */
  autoArchive: boolean
  /** After how many hours unopened (12, as in Arc, a day, a week or 30 days). */
  autoArchiveHours: number
  /** Air Traffic Control: where links from other apps go, by route, first match first. */
  linkRoutes: LinkRoute[]
  /** Where links from other apps that no route takes go. */
  otherLinksTo: LinkTarget
  /** Apple Intelligence features (summaries, answers, translation, history by meaning, AI Tidy). */
  aiFeatures: boolean
  /** Offer to translate pages that aren't in your language (on-device). */
  offerTranslation: boolean
  /** Translate pages into this language (a code like "en"); empty: your Mac's language. */
  translateTo: string
  /** Show the Tidy button beside Clear. */
  showTidy: boolean
  /** Which links open in Quick View (see QuickViewMode). */
  quickView: QuickViewMode
  // Media
  autoPictureInPicture: boolean
  /** Floating player width as a share of the screen. */
  pipSize: PipSize
  showMediaCard: boolean
  /** Google Widevine, for DRM-protected video (Netflix, Crunchyroll…). Off until you opt in, like Brave. */
  widevine: boolean
  /** Ask to turn Widevine on when a site needs it. */
  widevinePrompt: boolean
  /** When a tab starts playing while others already are. */
  otherMedia: 'nothing' | 'offer' | 'pause'
  // Search
  searchEngine: SearchEngineId
  searchSuggestions: boolean
  /** DuckDuckGo bangs (!yt, !gh…) go straight to the site. */
  bangs: boolean
  /** An empty command bar lists recently visited sites. */
  paletteRecents: boolean
  /** Reader Mode's text size (px) and colours, as you last left them. */
  readerTextSize: number
  readerTheme: ReaderTheme
  // Windows and downloads
  /** ⌘N opens on the current space or an empty window. */
  newWindowSpace: 'current' | 'empty'
  /** Also hide cookie banners and other annoyances. */
  hideCookieBanners: boolean
  /** Add per-site noise to canvas, WebGL and audio readouts, and limit what hardware details pages see. */
  blockFingerprinting: boolean
  /** Third-party requests don't send or receive cookies. */
  blockCrossSiteCookies: boolean
  /** Load plain-HTTP pages over HTTPS when the site supports it. */
  httpsUpgrade: boolean
  /** Remove click identifiers (fbclid, gclid…) and Google AMP wrappers from links you open. */
  cleanLinks: boolean
  /** Protections turned off for single sites (registrable domain → protections off there). */
  siteExceptions: Record<string, Protection[]>
  /** DNS over HTTPS: off, automatic (when your DNS provider supports it), or a provider. */
  secureDns: SecureDns
  /** The first-launch setup was finished (or skipped). */
  onboarded: boolean
  /**
   * Your own shortcuts (Settings › Shortcuts), by command (see SHORTCUT_COMMANDS): an accelerator,
   * or "" for none. Commands not here keep their own.
   */
  shortcuts: Record<string, string>
  /** Offer and save passwords in sign-in forms. */
  passwords: boolean
  /** Sites (registrable domains) where Zepper never offers to save passwords. */
  neverSavePasswords: string[]
  /**
   * Developer Mode: sites you're building get the developer bar (the full address, DevTools,
   * Portrait Mode). On for local sites (localhost, *.test…) and the hosts in developerSites.
   */
  developerMode: boolean
  /** Hosts you turned Developer Mode on for. */
  developerSites: string[]
  /** Local hosts you turned it off for. */
  notDeveloperSites: string[]
  /** DevTools have been opened before: from then on they open where you last put them (Electron remembers). */
  devtoolsPlaced: boolean
  /** Where downloads are saved ('' means the Downloads folder). */
  downloadPath: string
  /** Ask where to save each download. */
  downloadAsk: boolean
  // Spaces and gestures
  swipeBetweenSpaces: boolean
  swipeToNavigate: boolean
  /** Shift-right-click shows Zepper's menu, even on a page with its own (its right-click handlers don't see it). */
  shiftRightClick: boolean
  wrapSpaces: boolean
  compactRevealOnHover: boolean
  // Privacy
  adblock: boolean
  /** Sites (registrable domains, e.g. youtube.com) where ad blocking is turned off. */
  adblockAllowlist: string[]
  globalPrivacyControl: boolean
  /** Forget browsing history when Zepper quits. */
  clearHistoryOnQuit: boolean
  /** Pages open windows only right after you click or type (sites you allow are exempt). */
  blockPopups: boolean
  /** Look for and download new versions of Zepper in the background. */
  autoUpdate: boolean
  /** Which browser sites think you're using. */
  userAgent: UserAgentChoice
  customUserAgent: string
  // Extensions
  /** Extensions shown beside the extensions button (or in the extensions row); the rest live in its panel. */
  pinnedExtensions: string[]
  /** Pinned extensions get their own row under the address bar. */
  extensionsRow: boolean
  /** Installed extensions you've turned off (unloaded at startup). */
  disabledExtensions: { id: string; name: string; version: string; description: string; path: string; hasOptions: boolean }[]
  /** Make Google's sign-in page accept Zepper (see main/compat.ts). */
  googleSignInCompat: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  colorScheme: 'system',
  sidebarPosition: 'left',
  contentGap: 8,
  cornerRadius: 10,
  density: 'comfortable',
  essentialsGlow: true,
  reduceMotion: false,
  appIcon: 'auto',
  transparency: 0.5,
  systemTitleBar: false,
  newTabPosition: 'top',
  memorySaver: true,
  memorySaverMode: 'balanced',
  pinnedCloseBehavior: 'reset-unload-switch',
  closeSelectsRecent: true,
  restoreTabs: true,
  keepEssentials: true,
  staleTabDays: 3,
  autoArchive: false,
  autoArchiveHours: 12,
  linkRoutes: [],
  otherLinksTo: 'window',
  aiFeatures: true,
  offerTranslation: true,
  translateTo: '',
  showTidy: true,
  quickView: 'click',
  autoPictureInPicture: true,
  pipSize: 'medium',
  showMediaCard: true,
  widevine: false,
  widevinePrompt: true,
  otherMedia: 'offer',
  searchEngine: 'google',
  searchSuggestions: true,
  bangs: true,
  paletteRecents: true,
  readerTextSize: 20,
  readerTheme: 'light',
  newWindowSpace: 'current',
  secureDns: 'automatic',
  onboarded: false,
  shortcuts: {},
  passwords: true,
  neverSavePasswords: [],
  developerMode: true,
  developerSites: [],
  notDeveloperSites: [],
  devtoolsPlaced: false,
  hideCookieBanners: true,
  blockFingerprinting: true,
  blockCrossSiteCookies: true,
  httpsUpgrade: true,
  cleanLinks: true,
  siteExceptions: {},
  downloadPath: '',
  downloadAsk: false,
  swipeBetweenSpaces: true,
  swipeToNavigate: true,
  shiftRightClick: true,
  wrapSpaces: true,
  compactRevealOnHover: true,
  adblock: true,
  adblockAllowlist: [],
  globalPrivacyControl: true,
  clearHistoryOnQuit: false,
  blockPopups: true,
  autoUpdate: true,
  userAgent: 'chrome',
  customUserAgent: '',
  pinnedExtensions: [],
  extensionsRow: false,
  disabledExtensions: [],
  googleSignInCompat: true
}

export const SEARCH_ENGINES: Record<SearchEngineId, { name: string; search: string; suggest: string | null }> = {
  google: {
    name: 'Google',
    search: 'https://www.google.com/search?q=%s',
    suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s'
  },
  duckduckgo: { name: 'DuckDuckGo', search: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  bing: { name: 'Bing', search: 'https://www.bing.com/search?q=%s', suggest: 'https://api.bing.com/osjson.aspx?query=%s' },
  brave: { name: 'Brave Search', search: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' },
  kagi: { name: 'Kagi', search: 'https://kagi.com/search?q=%s', suggest: 'https://kagi.com/api/autosuggest?q=%s' },
  ecosia: { name: 'Ecosia', search: 'https://www.ecosia.org/search?q=%s', suggest: 'https://ac.ecosia.org/autocomplete?type=list&q=%s' },
  perplexity: { name: 'Perplexity', search: 'https://www.perplexity.ai/search?q=%s', suggest: null }
}

export const PINNED_CLOSE_LABELS: Record<PinnedCloseBehavior, string> = {
  'reset-unload-switch': 'Reset URL, unload and switch away',
  'unload-switch': 'Unload and switch away',
  'reset-switch': 'Reset URL and switch away',
  switch: 'Just switch to another tab',
  reset: 'Only reset the URL',
  close: 'Close the tab'
}

/**
 * The defaults on a platform. Linux: the sidebar on the right, so with no title bar the window's
 * buttons are in its top-right corner, where Linux puts them.
 */
export function defaultSettings(platform: string): Settings {
  return platform === 'linux' ? { ...DEFAULT_SETTINGS, sidebarPosition: 'right' } : DEFAULT_SETTINGS
}
