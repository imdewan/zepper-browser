import {
  BrowserWindow,
  ClipboardItem,
  Menu,
  WebContentsView,
  app,
  clipboard,
  dialog,
  nativeImage,
  nativeTheme,
  powerMonitor,
  screen,
  session,
  desktopCapturer,
  shell,
  systemPreferences,
  type AuthInfo,
  type DesktopCapturerSource,
  type DisplayMediaRequestHandlerHandlerRequest,
  type NativeImage,
  type Streams,
  type WebFrameMain,
  type Certificate,
  type ContextMenuParams,
  type DownloadItem,
  type IpcMainEvent,
  type PermissionCheckHandlerHandlerDetails,
  type Session,
  type HandlerDetails,
  type NavigationEntry,
  type MenuItemConstructorOptions,
  type Rectangle,
  type WebContents,
  type WebPreferences,
  type WindowOpenHandlerResponse
} from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import {
  PEEK_AREA_EXTRA,
  PEEK_HOVER_EXTRA,
  PIP_WIDTH,
  PROTECTIONS,
  type LinkRoute,
  type LinkTarget,
  type MemorySaverMode,
  type Protection,
  type Settings
} from '@shared/settings'
import { acceleratorFor, acceleratorLabel, linuxAccelerator } from '@shared/shortcuts'
import { DEFAULT_THEME, themeAccent } from '@shared/theme'
import {
  EASEL_URL,
  IPC,
  LITTLE_BAR,
  easelIdOf,
  type CaptureSource,
  type EaselItem,
  type Command,
  type OverlayMode,
  type PermissionPrompt,
  type PermissionState,
  type Rect,
  type Pane,
  type DevToolsPanel,
  type CaptureState,
  type ShareSource,
  type SiteInfo,
  type Snapshot,
  type Space,
  type SpaceTheme,
  type AuthSpec,
  type DropTarget,
  type Folder,
  type IntelligenceStatus,
  type JsDialogSpec,
  type PopoverSpec,
  type ProfileChoice,
  type Split,
  type SplitLayout,
  type Suggestion,
  type Tab,
  type TabKind,
  type ToastSpec,
  type UiEvent
} from '@shared/types'
import type { Hub } from './hub'
import { ERROR_TITLES, crashError, describeError, errorPage } from './error-pages'
import { FIND_IN_SHADOWS } from './page-media'
import { PipPlayer } from './pip'
import { PrintPreview, type PrintHost } from './print-preview'
import { QUICK_VIEW_RADIUS, opensInQuickView } from './quick-view'

/** Quick View: how long its page's picture may take (for the card to shrink back with), and to show. */
const QUICK_VIEW_PICTURE_MS = 150
const QUICK_VIEW_COVER_MS = 250
/** How long the page takes to grow to a tab's size when it's opened as one. */
const QUICK_VIEW_EXPAND_MS = 240
import { CallWindow, type CallWindowHost } from './call-window'
import { AutofillController, type PageMessage } from './autofill'
import { startDebugServer } from './devtools-server'
import { JsonFile } from './persist'
import { parse as parseDomain } from 'tldts-experimental'
import { SitePermissions, appNameFor, originOf, promptLabel, settingKeys } from './site'
import { appLinkScheme } from '@shared/app-links'
import { DEFAULT_PROFILE, type ProfileData } from './profiles'
import { developerHost, isDeveloping, toggleDeveloperHost } from './developer'
import { fillReader, readArticle, readerPage, type Article } from './reader'
import { disguiseFor, guardTab, type Disguise } from './fingerprint'
import { fingerprintSeed } from './shields'
import { isFolder, readArcRouting, type ImportedItem, type ImportedSession } from './session-import'
import type { ArcDestination } from './arc-routes'
import { fetchPageMeta } from './page-meta'
import { searchSuggestions, suggest } from './suggest'
import { BROWSING_PARTITION } from './extensions'
import { tidyGroups } from './tidy'
import { AiError, intelligence } from './ai'
import { resolveInput, searchEngineName, searchUrl, setSearchEngine, stripHash, stripTracking } from './url'
import { looksLikeUrl, textFragmentUrl } from './url-input'
import { nextZoom } from './zoom'
import { watchLoadProgress } from './load-progress'
import { applyChanges, toRecords, type Change, type SharedRecord } from './sync-model'
import type { DeviceRecord, SpaceRecord } from '@shared/sync-protocol'
import { desktopPicture, fileTypeIcon, requestLocationAccess } from './native'
import { CAPTURE_TARGETS_SCRIPT, captureArea, captureFullPage, pngWithDensity, type CaptureTargets } from './capture'

/** Developer Mode's bar, along the top of the page: its full address and developer tools. */
const DEV_BAR_HEIGHT = 40
/** Where the traffic lights sit in the sidebar's top row. */
const TRAFFIC_LIGHTS = { x: 17, y: 17 }
/** An Easel's tab icon: an easel, in Zepper blue. */
const EASEL_ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#5f86f5"/><path d="M9 8h14v10H9z" fill="#fff"/><path d="M16 18v6M12 25l2-7M20 25l-2-7" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M12 14l3-3 2 2 3-3" stroke="#5f86f5" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
)}`

/** A Little Window's traffic lights, in its bar (LITTLE_BAR). */
const LITTLE_LIGHTS = { x: 16, y: 16 }
/** The compact-mode peek card's inset from the window edge (overlay.css .peek-card). */
const PEEK_INSET = 6
const MIN_SIDEBAR = 190
const MAX_SIDEBAR = 500
const DEFAULT_SIDEBAR = 250
const MAX_ESSENTIALS = 12
/** Top-right overlay region for toasts and the find bar. */
const CORNER_REGION = { width: 440, height: 240 }

/** A tab's back and forward pages (with each page's scroll position and form contents), as Chrome keeps them. */
interface TabHistory {
  entries: NavigationEntry[]
  index: number
}

type PersistedTab = Pick<Tab, 'id' | 'kind' | 'spaceId' | 'url' | 'title' | 'favicon' | 'pinned' | 'lastActiveAt'> & {
  history?: TabHistory
}

/** Where windows other than the main one keep their state (one file each), in the profile. */
export const WINDOWS_DIR = 'windows'

/** A tab on its way to another window: its page (if loaded) moves with it, still running. */
export interface MovingTab {
  tab: Tab
  view: WebContentsView | null
  history: TabHistory | null
}

/** Pages kept on each side of a tab's current page when its history is saved (Chrome keeps six). */
const HISTORY_BACK = 10
const HISTORY_FORWARD = 5
/** A page's saved state (scroll position, form contents) larger than this is left out. */
const MAX_PAGE_STATE = 64 * 1024

export interface PersistedState {
  version: 1
  spaces: Space[]
  tabs: PersistedTab[]
  activeSpaceId: string
  activeTabId: string | null
  sidebarWidth: number
  compact: boolean
  adblockEnabled: boolean
  splits?: Split[]
  folders?: Folder[]
  /** The main window's size and place (its normal, un-maximized bounds). */
  window?: { bounds: Rectangle; maximized: boolean }
  /** You closed the main window with others still open (see Hub.replaceClosedMain). */
  closedWithOthersOpen?: boolean
}

const MAX_SPLIT_PANES = 4
/** How long a click or key press lets a page open a tab or popup (Chrome's user activation). */
const USER_ACTIVATION_MS = 5000
/** Pop-up floods: a page may open this many windows on its own (no click) within POPUP_BURST_MS; more are blocked. */
const POPUP_BURST_LIMIT = 2
const POPUP_BURST_MS = 10_000
const USER_INPUT = new Set(['mouseDown', 'mouseUp', 'keyDown', 'rawKeyDown', 'char', 'gestureTap', 'touchStart'])

interface PendingPrompt extends PermissionPrompt {
  keys: string[]
  /** Where the answer is remembered: the asking page's profile's permissions. */
  permissions: SitePermissions
  tabId: string | undefined
  /** The page that asked; its prompts go when it does. */
  webContentsId: number
  callback: (granted: boolean) => void
}

/** macOS's Share menu (Messages, Mail, AirDrop, Notes…) for what was right-clicked; nothing elsewhere. */
function shareItems(sharingItem: Electron.SharingItem): MenuItemConstructorOptions[] {
  return process.platform === 'darwin' ? [{ role: 'shareMenu', sharingItem }] : []
}

/** macOS's Speech menu, to have text read aloud. */
function speechItems(): MenuItemConstructorOptions[] {
  return process.platform === 'darwin' ? [{ label: 'Speech', submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }] }] : []
}

/**
 * Loop, Show Controls and Picture in Picture on the player you right-clicked (at x, y in the page, or
 * the frame's only player when x is -1), as Chrome has them.
 */
function mediaActionScript(action: 'loop' | 'controls' | 'pip', x: number, y: number): string {
  return `(() => {
  const all = [...document.querySelectorAll('video, audio')]
  const media = (${x} >= 0 && document.elementsFromPoint(${x}, ${y}).find((el) => el instanceof HTMLMediaElement)) || (all.length === 1 ? all[0] : all.find((el) => !el.paused))
  if (!media) return false
  if (${JSON.stringify(action)} === 'loop') media.loop = !media.loop
  else if (${JSON.stringify(action)} === 'controls') media.controls = !media.controls
  else if (document.pictureInPictureElement === media) void document.exitPictureInPicture()
  else void media.requestPictureInPicture?.()
  return true
})()`
}

/** Why a link to another app went nowhere. */
function noAppFor(url: string): string {
  return `Nothing on this ${process.platform === 'darwin' ? 'Mac' : 'computer'} opens “${appLinkScheme(url)}:” links. The app may need installing.`
}

/** A getDisplayMedia request waiting on the picker. */
interface PendingShare {
  id: number
  /** The page asked for audio too. */
  audio: boolean
  /** Picker ids → the tab or the window/screen they stand for. */
  tabs: Map<string, WebContents>
  sources: Map<string, DesktopCapturerSource>
  /** null: cancelled. */
  answer: (streams: Streams | null) => void
  /** The page that asked. */
  webContentsId: number
}

interface ClosedTab {
  url: string
  title: string
  favicon: string | null
  spaceId: string | null
  batch: number
}

/** The page open in Quick View (see Browser.openQuickView). */
interface QuickView {
  id: number
  /** Its tab, which isn't in the sidebar unless you open it as one. */
  tab: Tab
  view: WebContentsView
  /** The tab it opened from, which it's shown over. */
  openerId: string
  /** Where the page goes, once the card has arrived (null: off screen). */
  area: Rect | null
  attached: boolean
  /** Stops the listeners it has only while it's in Quick View. */
  stop: () => void
  /** Shrinking back to its link: the card has (or is getting) a picture of the page to do it with. */
  closing: boolean
  /** The card shows that picture now, so the page can go. */
  covered: (() => void) | null
}

function makeTab(fields: Partial<Tab> & Pick<Tab, 'kind' | 'url'>): Tab {
  return {
    id: randomUUID(),
    spaceId: null,
    title: fields.url,
    favicon: null,
    pinned: null,
    loaded: false,
    loading: false,
    audible: false,
    muted: false,
    canGoBack: false,
    canGoForward: false,
    lastActiveAt: Date.now(),
    blockedCount: 0,
    media: null,
    audibleAt: 0,
    language: null,
    translation: null,
    reader: false,
    capture: null,
    emoji: null,
    ...fields
  }
}

/** Reads the page's Media Session metadata (title, artist, artwork) if it publishes any. */
const MEDIA_REFRESH_MS = 3000
/** Closed tabs remembered for Reopen Closed Tab. */
const MAX_CLOSED = 50
/** How long a tab has to keep making sound before it counts as playing media (a notification ping is over by then). */
const MEDIA_SETTLE_MS = 2500
/**
 * How long a tab's sound indicator stays on after its sound stops, so a pause for breath or a quiet
 * moment doesn't turn it off and on: Chrome's 2 seconds (Firefox holds it for 3).
 */
const AUDIBLE_HOLD_MS = 2000
/** Sound that stops this soon after the page pauses its player stopped because of the pause. */
const PAUSED_SOUND_MS = 1000

/**
 * Whether a frame is playing real media, and its Media Session details: the page publishes what's
 * playing (Spotify, YouTube…), or a video or audio element of some length (or a live stream) is
 * playing with sound. Pings, ringtones and call audio are neither. null: no media here.
 */
const MEDIA_METADATA_SCRIPT = `(() => {
  ${FIND_IN_SHADOWS}
  const m = navigator.mediaSession && navigator.mediaSession.metadata
  // A call's streams (camera, screen, other people) aren't media.
  const playing = zepperFind('video, audio').some(
    (el) => !el.srcObject && !el.paused && !el.ended && !el.muted && el.volume > 0 && el.readyState >= 2 && (!isFinite(el.duration) || el.duration >= 20)
  )
  if (!(m && m.title) && !playing) return null
  const art = m ? (m.artwork || []).slice().sort((a, b) => parseInt(b.sizes || '0') - parseInt(a.sizes || '0'))[0] : null
  return { title: (m && m.title) || '', artist: m ? m.artist || m.album || '' : '', artwork: art ? new URL(art.src, location.href).href : null }
})()`

/** Pops a playing, audible video into picture-in-picture. Needs a user gesture, which executeJavaScript can grant. */
const AUTO_PIP_SCRIPT = `(async () => {
  if (document.pictureInPictureElement) return 'already'
  const video = Array.from(document.querySelectorAll('video')).find(
    (v) => !v.srcObject && !v.paused && !v.ended && !v.muted && v.volume > 0 && v.readyState >= 2 && v.videoWidth >= 160 && !v.disablePictureInPicture
  )
  if (!video) return 'none'
  await video.requestPictureInPicture()
  window.__zepperAutoPip = true
  return 'pip'
})()`

/** Brings an auto-started picture-in-picture video back into the page. */
const EXIT_AUTO_PIP_SCRIPT = `(() => {
  if (!window.__zepperAutoPip || !document.pictureInPictureElement) return false
  window.__zepperAutoPip = false
  document.exitPictureInPicture()
  return true
})()`

/** Closes auto-started picture-in-picture if its video has paused. */
const EXIT_PAUSED_PIP_SCRIPT = `(() => {
  const video = document.pictureInPictureElement
  if (!window.__zepperAutoPip || !video || !video.paused) return false
  window.__zepperAutoPip = false
  document.exitPictureInPicture()
  return true
})()`

/** Finger travel (trackpad px, momentum excluded) that navigates back or forward. */
const SWIPE_DISTANCE = 170
/** A quick flick navigates with less travel. */
const FLICK_DISTANCE = 70
const FLICK_SPEED = 24
/** The arrow's view at the page's edge during a swipe (room for its shadow and pop). */
const SWIPE_ARROW_SIZE = 112
/** How long the arrow takes to finish (navigating, or sliding away) before its view is hidden. */
const SWIPE_ARROW_EXIT_MS = 280
/** The hints view (swipe arrow, link address) is let go once unused this long; it comes back when needed. */
const HINTS_RELEASE_MS = 2 * 60_000
/** The link address bubble sits this far in from the page's bottom corner… */
const LINK_STATUS_INSET = 6
/** …in a view with this much room around it for its shadow. */
const LINK_STATUS_PAD = 4
/** How close the pointer comes before the bubble moves to the other corner, out of its way. */
const LINK_STATUS_AVOID = 24
/** Pointing at the same link this long shows its whole address, as in Chrome. */
const LINK_STATUS_EXPAND_MS = 1600
/** Between two links the page briefly points at none; the bubble waits that out rather than flicker. */
const LINK_STATUS_LINGER_MS = 80
/** How long the bubble takes to fade before its view is hidden. */
const LINK_STATUS_FADE_MS = 160

/** macOS natural scrolling (on unless explicitly turned off); re-read at most every 30s. */
let naturalScrolling = true
let naturalScrollingReadAt = 0
function readNaturalScrolling(): void {
  if (process.platform !== 'darwin' || Date.now() - naturalScrollingReadAt < 30_000) return
  naturalScrollingReadAt = Date.now()
  execFile('defaults', ['read', '-g', 'com.apple.swipescrolldirection'], (error, stdout) => {
    naturalScrolling = error ? true : stdout.trim() !== '0'
  })
}

/** Narrowest strip compact mode leaves at the sidebar's edge, so hovering there can reveal it. */
const MIN_REVEAL_EDGE = 4

/** How long a playing tab must stay out of view before its video floats. */
const PIP_DELAY_MS = 250
/** A video that pauses within this long of floating was paused by its site, for leaving its tab. */
const PIP_SITE_PAUSE_MS = 1000
/** How often Memory Saver looks for tabs to unload. */
const MEMORY_SAVER_CHECK_MS = 60_000
/**
 * Chrome's Memory Saver modes (Brave's too): how long a tab stays out of sight before it unloads, and
 * how many times you can come back to a tab before it counts as one you use and always stays.
 */
const MEMORY_SAVER_MODES: Record<MemorySaverMode, { afterMs: number; maxRevisits: number }> = {
  moderate: { afterMs: 6 * 3_600_000, maxRevisits: 5 },
  balanced: { afterMs: 4 * 3_600_000, maxRevisits: 15 },
  maximum: { afterMs: 2 * 3_600_000, maxRevisits: 15 }
}
/** A tab that played sound this recently stays (Chrome's minute). */
const RECENTLY_AUDIBLE_MS = 60_000
/** Even when memory runs short, a tab seen this recently stays (Chrome's ten minutes). */
const RECENTLY_SEEN_MS = 10 * 60_000
/** How long a closing page gets to run its closing code before it's closed regardless (hung pages). */
const CLOSE_PAGE_TIMEOUT_MS = 1500
/** …and all of a window's pages together, at most this long. */
const CLOSE_PAGES_DEADLINE_MS = 4000
/** A page counts as settled (done loading, not just finishing its title) this long after it stops loading. */
const SETTLED_AFTER_MS = 5000
/** macOS's memory pressure level when it's critical (kern.memorystatus_vm_pressure_level: 1, 2 or 4). */
const CRITICAL_MEMORY_PRESSURE = 4
/** Title-and-icon fetches for unopened tabs at once. */
const META_FETCHES = 3
/** window.open's name for a page's floating call window (see documentPipShim in the page preload). */
const DOCUMENT_PIP_FRAME = 'zepper-document-pip'
/** Calls the page's "enterpictureinpicture" handler (Meet's own floating call window), as Chrome does on leaving a call. */
const ENTER_PIP_SCRIPT = `(() => { const enter = window[Symbol.for('zepper.enterPictureInPicture')]; return enter ? enter() : false })()`

/** Skips a frame's playing video or audio element by some seconds, or with `anyMedia` its first one; true when it found one. */
function mediaSeekScript(seconds: number, anyMedia: boolean): string {
  return `(() => {
  ${FIND_IN_SHADOWS}
  const media = zepperFind('video, audio')
  const el = media.find((m) => !m.paused) || (${anyMedia} ? media[0] : null)
  if (!el) return false
  const end = Number.isFinite(el.duration) ? el.duration - 0.25 : Infinity
  el.currentTime = Math.max(0, Math.min(end, el.currentTime + ${seconds}))
  return true
})()`
}

/** An isolated JavaScript world for Zepper's own reads of a page (the page can't see or change it). */
const ZEPPER_WORLD = 1001

/** The readable text of a page: its article or main content when it marks one, else the whole body. */
const PAGE_TEXT_SCRIPT = `(() => {
  const root = document.querySelector('article') || document.querySelector('main, [role="main"]') || document.body
  const text = (root ? root.innerText : '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 60000)
  const description = document.querySelector('meta[name="description"], meta[property="og:description"]')?.content || ''
  return { title: document.title, text: description && !text.includes(description) ? description + '\\n\\n' + text : text }
})()`

/**
 * In-page translation (in Zepper's isolated world). Text is translated a paragraph at a time
 * (headings, list items, cells…), each text node a tagged segment, so links and formatting
 * survive: in place when the translation keeps the word order, else the paragraph's inline
 * markup is rebuilt in the new order. Visible paragraphs go first; text added later joins the
 * queue; the original comes back exactly.
 */
const TRANSLATOR_SCRIPT = `(() => {
  if (window.__zepperTranslator) return true
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'KBD', 'SAMP', 'VAR', 'SVG', 'MATH', 'INPUT', 'SELECT', 'OPTION', 'TEMPLATE'])
  const BLOCK = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TD', 'TH', 'DT', 'DD', 'BLOCKQUOTE', 'FIGCAPTION', 'CAPTION', 'LEGEND', 'SUMMARY', 'BUTTON', 'LABEL', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'MAIN', 'FORM', 'TABLE', 'TR', 'UL', 'OL', 'DL', 'BODY'])
  const INLINE = new Set(['A', 'ABBR', 'B', 'BDI', 'BDO', 'BR', 'CITE', 'DATA', 'DFN', 'EM', 'FONT', 'I', 'IMG', 'INS', 'DEL', 'MARK', 'Q', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U', 'WBR'])
  const units = []
  const unitOf = new Map()
  const seen = new WeakSet()
  let added = []
  let observer = null
  const accept = (node) => {
    if (seen.has(node) || !/\\p{L}/u.test(node.nodeValue || '')) return false
    for (let el = node.parentElement; el; el = el.parentElement) {
      if (SKIP.has(el.tagName) || el.isContentEditable || el.getAttribute('translate') === 'no' || el.classList.contains('notranslate')) return false
    }
    return true
  }
  const blockOf = (node) => {
    let el = node.parentElement
    while (el && !BLOCK.has(el.tagName)) el = el.parentElement
    return el || document.body
  }
  const take = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node && units.length < 12000; node = walker.nextNode()) {
      if (!accept(node)) continue
      seen.add(node)
      const block = blockOf(node)
      let unit = unitOf.get(block)
      if (!unit || unit.state !== 0) {
        unit = { block, nodes: [], original: [], state: 0, saved: null, shared: !!unit }
        unitOf.set(block, unit)
        units.push(unit)
      }
      unit.nodes.push(node)
      unit.original.push(node.nodeValue)
    }
  }
  const plain = (unit) => {
    if (unit.shared) return false
    for (const el of unit.block.querySelectorAll('*')) if (!INLINE.has(el.tagName)) return false
    return true
  }
  window.__zepperTranslator = {
    collect: () => (take(document.body), units.length),
    next: (maxUnits, maxChars) => {
      const height = innerHeight
      const waiting = []
      units.forEach((unit, u) => {
        if (unit.state !== 0 || !unit.block.isConnected) return
        const box = unit.block.getBoundingClientRect()
        if (box.width === 0 && box.height === 0) return
        const size = unit.nodes.reduce((n, node) => n + node.nodeValue.length, 0)
        waiting.push([u, box.bottom < 0 ? -box.bottom + height : box.top > height ? box.top - height : 0, size])
      })
      // On screen, the longest paragraphs first (that's the reading, not the menus); off screen, nearest first.
      waiting.sort((a, b) => a[1] - b[1] || b[2] - a[2])
      const batch = []
      let chars = 0
      for (const [u] of waiting) {
        const segments = units[u].nodes.map((node) => node.nodeValue)
        const size = segments.join('').length
        if (batch.length >= maxUnits || (batch.length > 0 && chars + size > maxChars)) break
        units[u].state = 1
        chars += size
        batch.push({ u, segments })
      }
      return batch
    },
    apply: (results) => {
      for (const [u, runs] of results) {
        const unit = units[u]
        if (!unit) continue
        unit.state = 2
        const pieces = []
        for (const [k, text] of runs) {
          const segment = k >= 0 && k < unit.nodes.length ? k : pieces.length ? pieces[pieces.length - 1][0] : 0
          if (pieces.length && pieces[pieces.length - 1][0] === segment) pieces[pieces.length - 1][1] += text
          else pieces.push([segment, text])
        }
        const inOrder = pieces.every((piece, i) => i === 0 || piece[0] > pieces[i - 1][0])
        if (inOrder) {
          // Same order: each text node gets its piece (with the translation's own spacing).
          const texts = unit.nodes.map(() => '')
          for (const [k, text] of pieces) texts[k] = text
          unit.nodes.forEach((node, k) => node.isConnected && (node.nodeValue = texts[k]))
          continue
        }
        if (!plain(unit)) {
          // Reordered, with more than links and formatting inside: the whole sentence goes in the
          // first text node, so it reads right (links in it lose their text).
          unit.nodes.forEach((node, k) => node.isConnected && (node.nodeValue = k === 0 ? pieces.map((piece) => piece[1]).join('') : ''))
          continue
        }
        unit.saved = [...unit.block.childNodes]
        const fragment = document.createDocumentFragment()
        for (const [k, text] of pieces) {
          let piece = document.createTextNode(text)
          for (let el = unit.nodes[k].parentElement; el && el !== unit.block; el = el.parentElement) {
            const wrapper = el.cloneNode(false)
            wrapper.appendChild(piece)
            piece = wrapper
          }
          fragment.appendChild(piece)
        }
        unit.block.replaceChildren(fragment)
      }
    },
    watch: () => {
      observer = observer || new MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) added.push(node)
      })
      observer.observe(document.body, { childList: true, subtree: true })
    },
    collectAdded: () => {
      const roots = added.filter((node) => node.isConnected)
      added = []
      for (const root of roots) if (root.nodeType === 1) take(root)
      else if (root.nodeType === 3 && root.parentElement) take(root.parentElement)
    },
    restore: () => {
      observer?.disconnect()
      observer = null
      added = []
      for (const unit of units) {
        if (unit.saved) unit.block.replaceChildren(...unit.saved)
        else if (unit.state === 2) unit.nodes.forEach((node, k) => node.isConnected && (node.nodeValue = unit.original[k]))
        unit.saved = null
        unit.state = 0
      }
    }
  }
  return true
})()`

/** The page's declared language, and a sample of its text to check. */
const LANGUAGE_SCRIPT = `({ lang: document.documentElement.lang || '', sample: (document.body ? document.body.innerText : '').slice(0, 800) })`

/** Pauses every playing video and audio element. */
const MEDIA_PAUSE_SCRIPT = `(() => {
  ${FIND_IN_SHADOWS}
  zepperFind('video, audio').forEach((el) => { if (!el.paused) el.pause() })
})()`

/** Pauses whatever is playing in a frame (remembering it); 'paused' if anything was. */
const MEDIA_PAUSE_PLAYING_SCRIPT = `(() => {
  ${FIND_IN_SHADOWS}
  const playing = zepperFind('video, audio').filter((el) => !el.paused)
  if (!playing.length) return 'idle'
  playing.forEach((el) => el.pause())
  window.__zepperPaused = playing
  return 'paused'
})()`

/** Resumes what we paused last time in a frame (or its first media element); 'playing' if it did. */
const MEDIA_RESUME_SCRIPT = `(() => {
  ${FIND_IN_SHADOWS}
  const media = zepperFind('video, audio')
  const resume = (window.__zepperPaused || media).filter((el) => el.isConnected)
  if (!resume[0]) return 'none'
  resume[0].play()
  return 'playing'
})()`

/** A view whose page is gone: Electron leaves it without one. */
function isDeadView(view: WebContentsView | undefined): boolean {
  const page = view?.webContents as WebContents | undefined
  return !!view && (!page || page.isDestroyed())
}

/** Takes a view out of the window (one whose page is gone included). */
/** A rect the overlay sent: numbers, on screen-sized scales. */
function validRect(rect: Rect): boolean {
  const { x, y, width, height } = rect
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100_000) && width > 0 && height > 0
}

function roundedRect({ x, y, width, height }: Rect): Rect {
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

function removeView(win: BrowserWindow, view: WebContentsView): void {
  try {
    win.contentView.removeChildView(view)
  } catch {
    // Already out.
  }
}

/** New spaces get their own profile: separate cookies, storage and cache, history, passwords, downloads and site permissions. */
function makeSpace(name: string, icon: string, theme: SpaceTheme = DEFAULT_THEME, profile: string = randomUUID()): Space {
  return { id: randomUUID(), name, icon, theme, collapsedPins: false, lastTabId: null, profile, pinnedItems: [] }
}

/**
 * Owns all browser state for the window: spaces, tabs (Essentials, pinned and
 * normal), the web views behind them, and the overlay used for the command
 * palette, toasts and popovers. Renderers only display snapshots of this
 * state and send commands back.
 */
/**
 * main: the persistent window; blank: temporary tabs, shared sign-ins; private: throwaway session;
 * little: a Little Window, one page with a slim bar over it (links from other apps, ⌥⌘N), as Arc's
 * Little Arc. Its "Open in" button moves the page, still running, into the main window.
 */
export type BrowserKind = 'main' | 'blank' | 'private' | 'little'

/**
 * What a new window starts from: the size and sidebar of the window you were in and,
 * optionally, its current space (name, look and sign-ins) with no tabs.
 */
export interface WindowSeed {
  bounds: Rectangle
  sidebarWidth: number
  compact: boolean
  /** Copies of your spaces (and their Essentials), starting on the one you were in. */
  spaces?: Space[]
  activeSpaceId?: string
  essentials?: Tab[]
  /** Each of your spaces' copy in the new window, by the original's id. */
  spaceIds?: Record<string, string>
}

export class Browser {
  private win!: BrowserWindow
  private overlay!: WebContentsView
  private readonly views = new Map<string, WebContentsView>()
  private readonly tabByWebContents = new Map<number, string>()
  private readonly openers = new Map<string, string>()
  private readonly stateFile: JsonFile<PersistedState> | null
  /** Names this window's saved state (windows other than the main one). */
  private readonly windowId: string

  private spaces: Space[]
  private tabs: Tab[]
  private activeSpaceId: string
  private activeTabId: string | null = null
  private sidebarWidth: number
  private compact: boolean
  private closed: ClosedTab[] = []
  private closeBatch = 0
  private overlayMode: OverlayMode = 'hidden'
  private paletteOpen = false
  private htmlFullscreen = false
  /** Linux, with the desktop's title bar (Settings › Appearance, systemTitleBar; set when the window opens). */
  private systemFrame = false
  private broadcastTimer: NodeJS.Timeout | null = null
  private blockedTimer: NodeJS.Timeout | null = null
  private restoreTabId: string | null = null
  private savedWindow: PersistedState['window'] = undefined
  /** A private window's site permissions, kept in memory only (other windows use each profile's). */
  private readonly privatePermissions: SitePermissions | null
  private prompts: PendingPrompt[] = []
  private promptSeq = 0
  /** The screen-share picker that's open, waiting for your choice. */
  private share: PendingShare | null = null
  private shareSeq = 0
  private showingPrompt: number | null = null
  /** Popup windows asking, in a sheet, to open another app. */
  private readonly askingPopups = new Set<BrowserWindow>()
  private lastFindText = ''
  private peeking = false
  /** Whether the traffic lights are showing (placeTrafficLights moves them with the sidebar). */
  private lightsShown = false
  /** The corner region's size: just what the overlay shows there (it would swallow clicks on the page). */
  private cornerSize = { ...CORNER_REGION }
  /** The mode the overlay itself last asked for (it knows what it's showing). */
  private overlayReported: OverlayMode = 'hidden'
  /** Checking that a popover just opened made it onto the overlay (checkPopoverShown). */
  private popoverCheck: NodeJS.Timeout | null = null
  private peekCheck: NodeJS.Timeout | null = null
  /** Following the pointer while it's over the peek card where the card can't see it. */
  private peekWatch: NodeJS.Timeout | null = null
  /** After a swipe navigates, another from the same gesture's momentum is ignored. */
  private swipeCooldown: { tabId: string; until: number } | null = null
  /** The tab whose swipe is in progress. */
  private swipeTabId: string | null = null
  /**
   * Zepper's own small view above the page: the back/forward arrow at its edge while you swipe, or the
   * address of the link you're pointing at in its bottom corner. One view (and renderer) for both.
   */
  /** The small view over the page for the swipe arrow and a link's address: made when first needed (see hintsView). */
  private pageHints: WebContentsView | null = null
  /** Lets the hints view go once it's been unused a while. */
  private hintsRelease: NodeJS.Timeout | null = null
  /** The swipe arrow's last state, for a hints view that's still loading. */
  private lastSwipe: [string, 'back' | 'forward', number, 'move' | 'commit' | 'cancel'] | null = null
  /** Zepper's own views' preferences (the hints view is made later). */
  private uiPrefs!: WebPreferences
  private hintsShowing: 'swipe' | 'link' | null = null
  private swipeArrowTimer: NodeJS.Timeout | null = null
  /** The link you're pointing at, shown in the page's bottom corner as in Chrome. */
  private linkStatus: {
    tabId: string
    url: string
    expanded: boolean
    side: 'left' | 'right'
    /** The bubble's size as drawn (its view's size), once the hints renderer has measured it. */
    size: { width: number; height: number } | null
  } | null = null
  private linkStatusTimers: { expand?: NodeJS.Timeout; linger?: NodeJS.Timeout; fade?: NodeJS.Timeout; watch?: NodeJS.Timeout } = {}
  private layoutAnimation: NodeJS.Timeout | null = null
  private pip!: PipPlayer
  /** What a page's floating call window needs from this window: Zepper's UI pages for its title bar. */
  private callHost!: CallWindowHost
  private autofill!: AutofillController
  private readonly disposers: (() => void)[] = []
  /** Tabs we already offered to pause other media for, so the tip never nags. */
  private readonly mediaTipShown = new Set<string>()
  /** Folders in spaces' pinned areas (the tree itself is space.pinnedItems and folder.items). */
  private folders: Folder[] = []
  /** Capture mode's frozen frame of the page (see startCapture). */
  private captureFrame: { tabId: string; image: Electron.NativeImage; page: Rect; zoom: number; scroll: [number, number] } | null = null
  /** Tabs with DevTools open, and the panel the developer bar last asked for (for its buttons). */
  private readonly devtools = new Map<string, DevToolsPanel>()
  /** The pane layout last put on screen, so a change (a page becoming a site you're building, say) lays out again. */
  private panesKey = ''
  /** The last capture, for Save, Show in Finder and dragging out. */
  private lastCapture: {
    png: Buffer
    /** Its pixels per CSS pixel (2 on Retina). */
    scale: number
    /** Where it's from, so an easel can take it again (not for a whole page, or Portrait Mode). */
    source: CaptureSource | null
    temp: string
    saved: string | null
    name: string
    thumbnail: string
    size: [number, number]
  } | null = null
  /** Tabs showing a translation (each run has its own token, so a stopped one ends). */
  private readonly translating = new Map<string, symbol>()
  /** Typed addresses tried over HTTPS first (see did-fail-load). */
  private readonly httpsFirst = new Set<string>()
  /** Tabs with a "not responding" question open. */
  private readonly hungTabs = new Set<string>()
  /** Tabs whose video went into Chromium's own picture-in-picture (iframes). */
  private readonly nativePipTabs = new Set<string>()
  /** Memory Saver: how long each loaded tab has been out of sight while you were at the Mac. */
  private readonly unseenFor = new Map<string, number>()
  /** Memory Saver: how many times you've come back to each tab this session. */
  private readonly revisits = new Map<string, number>()
  /** Tabs with typing that hasn't been sent (the frames it's in), which Memory Saver leaves alone. */
  private readonly typedIn = new Map<string, Set<string>>()
  /** Tabs that changed their title or icon out of sight, once loaded (an unread count: still in use). */
  private readonly updatedInBackground = new Set<string>()
  /** When each tab's page last finished loading. */
  private readonly settledAt = new Map<string, number>()
  /** When Memory Saver last looked, on a clock that stops while the Mac sleeps. */
  private memoryCheckedAt = performance.now()
  /** Pages closing gently (see closeGently), by web contents: whether "Leave site?" is answered Leave. */
  private readonly closingGently = new Map<number, { leave: boolean; stayed: () => void }>()
  /** Stops a window listening to a tab's page (it's moving to another window), by tab. */
  private readonly unwire = new Map<string, () => void>()
  /** Tabs Memory Saver is closing. */
  private readonly freeing = new Set<string>()
  /** Addresses you chose Save Image/Link/Video As… for: their download asks where to save, as in Chrome. */
  private readonly saveAsUrls = new Set<string>()
  /** The back/forward history of tabs that aren't loaded (saved last time, or kept as they unloaded). */
  private readonly savedHistory = new Map<string, TabHistory>()
  /**
   * Pages Zepper closed itself (unloading a tab, closing the window, quitting): the tab stays. Only a
   * page closing itself (window.close()) or an extension closing it removes its tab.
   */
  private readonly closedHere = new WeakSet<WebContents>()
  /** Every page has closed itself (the window is closing or Zepper is quitting). */
  private pagesClosed = false
  /** When each tab's media metadata was last read. */
  private readonly mediaReadAt = new Map<string, number>()
  /** Pages whose permission prompts are dropped when they go away. */
  private readonly promptWatched = new WeakSet<WebContents>()
  /** Pages showing the system print dialog (they're waiting on it, not hung). */
  private readonly printing = new Set<number>()
  /** Print preview, for the page printing (one at a time). */
  private printPreview: PrintPreview | null = null
  private quickView: QuickView | null = null
  private quickViews = 0
  /** Tabs closing once their page agrees (a "Leave site?" question may be open). */
  private readonly closingTabs = new Set<string>()
  private readonly askingToLeave = new Set<string>()
  /** Popup windows opened by this window's tabs, with the tab that opened each. */
  private readonly popups = new Map<BrowserWindow, string>()
  /** When each tab's page last had a click or key press (for pop-up blocking). */
  private readonly lastInput = new Map<number, number>()
  /** Tabs waiting for their title and icon (never opened, so they'd show an address), and how many are being fetched. */
  private readonly metaQueue: string[] = []
  private metaFetching = 0
  private readonly metaTried = new Set<string>()
  /** Pages' floating call windows (Document Picture-in-Picture), by the tab that opened each. */
  private readonly docPips = new Map<string, CallWindow>()
  /** Tabs whose floating call window Zepper asked for when you left them: it closes when you come back. */
  private readonly autoDocPips = new Set<string>()
  /** What each tab's frames are capturing (camera, microphone, screen), by frame. */
  private readonly captureFrames = new Map<string, Map<string, CaptureState>>()
  /** When each page last opened a window on its own (no click), for spotting pop-up floods. */
  private readonly popupTimes = new Map<number, number[]>()
  /** Error pages shown for failed loads, and the address each stands in for. */
  private readonly errorPages = new Map<string, string>()
  /** Reader Mode pages Zepper made, by address: the page they stand in for, and its article. */
  private readonly readerPages = new Map<string, { url: string; article: Article }>()
  private tidying = false
  private tidySeq = 0
  /** The last Tidy, so Undo can put things back. */
  private lastTidy: { token: number; spaceId: string; folders: string[]; tabs: string[]; before: string[] } | null = null
  /** Page dialogs (alert/confirm/prompt) and sign-in requests waiting for an answer, oldest first. */
  private pendingDialogs: { id: number; tabId: string | undefined; popover: PopoverSpec; answer: (ok: boolean, value: string) => void }[] =
    []
  private showingDialog: number | null = null
  private dialogSeq = 0
  /** Per tab, per page: how many dialogs it has shown, and whether you've blocked more. */
  private readonly dialogGuard = new Map<string, { count: number; suppressed: boolean }>()
  /** Tabs that wanted Widevine while it was off; reloaded once it's ready. */
  private readonly widevineTabs = new Set<string>()
  /** Sites already asked about Widevine this session. */
  private readonly widevineAsked = new Set<string>()
  /** Set once the window has closed; late events from dying pages are ignored. */
  private windowClosed = false
  private closedWithOthersOpen = false
  private splits: Split[] = []
  /** Tabs whose views are currently attached to the window (one, or a split's panes). */
  private readonly attached = new Set<string>()
  /** Ctrl+Tab most-recently-used cycling: the order captured when cycling began. */
  private recentCycle: { order: string[]; index: number; timer: NodeJS.Timeout | null } | null = null
  /** Settings is recording a shortcut (see watchShortcutRecording). */
  private recordingShortcut = false

  constructor(
    private readonly hub: Hub,
    readonly kind: BrowserKind,
    private readonly ses: Session,
    private readonly seed?: WindowSeed,
    /** A window from last time to bring back (its saved state's id). */
    restoreId?: string
  ) {
    // Every window but a private one keeps its state, so it comes back after a restart, as in Chrome:
    // the main window in zepper-state.json, others in windows/ (forgotten when you close them).
    this.windowId = restoreId ?? randomUUID()
    this.stateFile =
      kind === 'main'
        ? new JsonFile<PersistedState>('zepper-state.json', 800)
        : kind === 'blank'
          ? new JsonFile<PersistedState>(`${WINDOWS_DIR}/${this.windowId}.json`, 800)
          : null
    this.privatePermissions = kind === 'private' ? new SitePermissions(null) : null
    if (this.privatePermissions) this.disposers.push(this.privatePermissions.onChange(() => this.refresh()))
    const saved = kind === 'main' || restoreId ? this.stateFile?.read() : null
    if (saved?.version === 1 && saved.spaces.length > 0) {
      // Spaces from before profiles keep sharing the existing sign-ins (as they did); you can
      // separate any of them from its context menu (Sign-ins).
      this.spaces = saved.spaces.map((space) => ({ ...space, profile: space.profile ?? DEFAULT_PROFILE }))
      // Settings › Tabs decides whether last session's open tabs and Essentials come back.
      const { restoreTabs, keepEssentials } = hub.services.settings.get()
      const restored = saved.tabs.filter((t) => (t.kind !== 'normal' || restoreTabs) && (t.kind !== 'essential' || keepEssentials))
      for (const { id, history } of restored) {
        if (history && Array.isArray(history.entries) && Number.isInteger(history.index)) this.savedHistory.set(id, history)
      }
      this.tabs = restored.map(({ history: _history, ...t }) => makeTab({ ...t, language: null, translation: null }))
      // Tabs saved with an error page's title ("This page crashed", from before error pages kept the
      // tab's own): the page's title from history, or none, so it's fetched (fillTabMeta).
      for (const tab of this.tabs) {
        if (!ERROR_TITLES.has(tab.title)) continue
        const profile = this.spaces.find((space) => space.id === tab.spaceId)?.profile ?? DEFAULT_PROFILE
        tab.title = hub.services.profiles.get(profile).history.get(tab.url)?.title || ''
      }
      // Essentials used to be shared by every space; now each space has its own, starting with a copy.
      const shared = this.tabs.filter((t) => t.kind === 'essential' && !t.spaceId)
      if (shared.length > 0) {
        this.tabs = this.tabs.filter((t) => !shared.includes(t))
        this.spaces.forEach((space, i) => {
          for (const tab of shared) {
            this.tabs.push(
              i === 0
                ? { ...tab, spaceId: space.id }
                : makeTab({ ...tab, id: randomUUID(), spaceId: space.id, loaded: false, loading: false, audible: false, media: null })
            )
          }
        })
      }
      this.activeSpaceId = saved.spaces.some((s) => s.id === saved.activeSpaceId) ? saved.activeSpaceId : saved.spaces[0].id
      this.restoreTabId = saved.activeTabId
      const ids = new Set(this.tabs.map((t) => t.id))
      this.splits = (saved.splits ?? [])
        .map((split) => ({ ...split, tabIds: split.tabIds.filter((id) => ids.has(id)) }))
        .filter((split) => split.tabIds.length >= 2)
      this.sidebarWidth = Math.min(MAX_SIDEBAR, Math.max(MIN_SIDEBAR, saved.sidebarWidth ?? DEFAULT_SIDEBAR))
      this.folders = (saved.folders ?? []).filter((f) => this.space(f.spaceId))
      this.savedWindow = saved.window
      this.compact = saved.compact ?? false
      // Pinned areas from before folders: the pinned tabs in their saved order.
      for (const space of this.spaces)
        space.pinnedItems ??= this.tabs.filter((t) => t.kind === 'pinned' && t.spaceId === space.id).map((t) => t.id)
      this.normalizePinned()
    } else if (kind === 'private') {
      const space = makeSpace(
        'Private',
        '🕶️',
        { colors: ['#3b2a6b', '#1b1934'], opacity: 0.7, texture: 0.15, scheme: 'dark' },
        DEFAULT_PROFILE
      )
      this.spaces = [space]
      this.tabs = []
      this.activeSpaceId = space.id
      this.sidebarWidth = DEFAULT_SIDEBAR
      this.compact = false
    } else if ((kind === 'blank' || kind === 'little') && seed?.spaces?.length) {
      this.spaces = seed.spaces
      // A Little Window has its one page, not Essentials.
      this.tabs = kind === 'little' ? [] : (seed.essentials ?? [])
      this.activeSpaceId = seed.activeSpaceId ?? seed.spaces[0].id
      this.sidebarWidth = seed.sidebarWidth
      this.compact = kind === 'little' ? false : seed.compact
    } else if (kind === 'blank' || kind === 'little') {
      const space = makeSpace('New Window', '🪟', DEFAULT_THEME, DEFAULT_PROFILE)
      this.spaces = [space]
      this.tabs = []
      this.activeSpaceId = space.id
      this.sidebarWidth = DEFAULT_SIDEBAR
      this.compact = false
    } else {
      const space = makeSpace('Personal', '😀', DEFAULT_THEME, DEFAULT_PROFILE)
      this.spaces = [space]
      this.tabs = []
      this.activeSpaceId = space.id
      this.sidebarWidth = DEFAULT_SIDEBAR
      this.compact = false
    }
    // Spaces with their own profile from before each profile had its own data start with the shared passwords.
    if (kind === 'main') void hub.services.profiles.separate(this.spaces.map((space) => space.profile))
  }

  /**
   * The data of the profile you're in, the active space's: its history (for the command bar and the
   * history page), passwords and passkeys, and site permissions (for Settings and the site panel).
   * A private window's history isn't kept, and its passwords are the default profile's.
   */
  profileData(): ProfileData {
    return this.hub.services.profiles.get(this.profileId())
  }

  /** The active space's profile. */
  private profileId(): string {
    if (this.kind === 'private') return DEFAULT_PROFILE
    return this.space(this.activeSpaceId)?.profile ?? DEFAULT_PROFILE
  }

  /** The data of the profile a page is in (its session's). */
  private dataFor(wc: WebContents): ProfileData {
    return this.hub.services.profiles.get(this.hub.profileOf(wc.session))
  }

  /** Site permissions for pages in a session: its profile's (a private window has its own, in memory). */
  private permissionsOf(ses: Session): SitePermissions {
    return this.privatePermissions ?? this.hub.services.profiles.get(this.hub.profileOf(ses)).permissions
  }

  /** The spaces sharing the active space's profile, when the window's spaces don't all share one (see Snapshot). */
  private profileScope(): string[] | null {
    if (this.kind === 'private') return null
    const profile = this.profileId()
    if (this.spaces.every((space) => space.profile === profile)) return null
    return this.spaces.filter((space) => space.profile === profile).map((space) => space.name)
  }

  /** A tab's site permissions: its space's profile's. */
  private permissionsFor(tab: Tab): SitePermissions {
    return this.permissionsOf(this.sessionFor(tab))
  }

  /** The site permissions Settings and the site panel show: the active space's. */
  private currentPermissions(): SitePermissions {
    return this.privatePermissions ?? this.profileData().permissions
  }

  private get adblock() {
    return this.hub.services.adblock
  }

  private get settingsStore() {
    return this.hub.services.settings
  }

  private get certificates() {
    return this.hub.services.certificates
  }

  /** Chrome extensions only run in the shared session, never in private windows. */
  private get extensions() {
    return this.kind === 'private' ? null : this.hub.services.extensions
  }

  // ---------------------------------------------------------------------------
  // Window lifecycle

  start(initialUrl?: string): void {
    const { rendererUrl, rendererDir } = this.hub.services
    readNaturalScrolling()
    const preload = join(__dirname, '../preload/index.js')
    const uiPrefs = { preload, contextIsolation: true, sandbox: true, partition: 'zepper-ui' }

    this.systemFrame = process.platform !== 'darwin' && this.settings.systemTitleBar
    const little = this.kind === 'little'
    this.win = new BrowserWindow({
      ...this.initialBounds(),
      minWidth: little ? 400 : 640,
      minHeight: little ? 320 : 495,
      show: false,
      ...(process.platform === 'darwin'
        ? {
            titleBarStyle: 'hidden',
            // Let the first click on an inactive window hit the button under it.
            acceptFirstMouse: true,
            trafficLightPosition: little ? LITTLE_LIGHTS : TRAFFIC_LIGHTS,
            vibrancy: 'sidebar',
            visualEffectState: 'followWindow',
            backgroundColor: '#00000000'
          }
        : {
            // Linux: the desktop's title bar and borders, with the menu bar out of sight (Alt shows it,
            // as in Firefox); or none, and the sidebar's top row has the window's buttons (WindowButtons).
            // Solid either way: there's no system material to see through.
            ...(this.systemFrame
              ? { autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e21' : '#eaeaed' }
              : // See-through outside the corners the sidebar rounds (.window[data-rounded]).
                { frame: false, transparent: true, backgroundColor: '#00000000' }),
            icon: join(__dirname, '../../resources/icon.png')
          }),
      webPreferences: uiPrefs
    })

    this.overlay = new WebContentsView({ webPreferences: uiPrefs })
    this.overlay.setBackgroundColor('#00000000')
    this.overlay.setVisible(false)
    this.win.contentView.addChildView(this.overlay)

    this.uiPrefs = uiPrefs
    this.watchShortcutRecording(this.overlay.webContents)
    for (const wc of [this.win.webContents, this.overlay.webContents]) {
      this.watchControlKey(wc)
      wc.on('will-navigate', (event) => event.preventDefault())
      wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    }

    const load = (wc: WebContents, page: string): void => {
      if (rendererUrl) return void wc.loadURL(`${rendererUrl}/${page}`)
      // Packaged: loadFile takes the query separately (in the path, "?tab=…" would be part of the file name).
      const [file, search] = page.split('?')
      void wc.loadFile(join(rendererDir, file), search ? { search } : undefined)
    }
    load(this.win.webContents, 'chrome.html')
    load(this.overlay.webContents, 'overlay.html')

    this.win.once('ready-to-show', () => this.win.show())
    this.win.on('resize', () => {
      this.layout()
      this.broadcast()
    })
    // Remember where the window is, like other Mac apps (saved with the rest of the state).
    this.win.on('moved', () => this.broadcast())
    this.win.on('close', (event) => {
      this.savedWindow = { bounds: this.win.getNormalBounds(), maximized: this.win.isMaximized() }
      // Its pages close themselves first, as in Chrome: some save what they need then (a login, a draft).
      if (this.pagesClosed) return
      event.preventDefault()
      void this.closePagesGently().then(() => {
        if (!this.win.isDestroyed()) this.win.close()
      })
    })
    if (this.savedWindow?.maximized) this.win.maximize()
    this.win.on('focus', () => {
      this.hub.noteFocused(this)
      this.broadcast()
    })
    // macOS puts the traffic lights back at their default spot after full screen.
    this.win.on('enter-full-screen', () => {
      this.showTrafficLights(true)
      this.broadcast()
    })
    this.win.on('leave-full-screen', () => {
      this.showTrafficLights(!this.compact || this.peeking)
      this.broadcast()
    })
    this.win.on('blur', () => this.broadcast())
    // Linux's title bar shows the page you're on (updateWindowTitle), not the sidebar's own title.
    this.win.on('page-title-updated', (event) => {
      if (this.systemFrame) event.preventDefault()
    })
    // The maximise button's look (Linux draws the window's buttons itself).
    this.win.on('maximize', () => this.broadcast())
    this.win.on('unmaximize', () => this.broadcast())
    this.win.on('closed', () => this.destroy())
    const onTheme = (): void => this.broadcast()
    nativeTheme.on('updated', onTheme)
    this.disposers.push(() => nativeTheme.off('updated', onTheme))

    this.callHost = { preload, load }
    this.pip = new PipPlayer({
      preload,
      load,
      widthFraction: () => PIP_WIDTH[this.settings.pipSize] ?? PIP_WIDTH.medium,
      onBack: (tabId) => this.pipBack(tabId),
      onClosed: () => this.broadcast()
    })

    this.autofill = new AutofillController(
      {
        win: this.win,
        uiPreferences: uiPrefs,
        load,
        settings: () => this.settings,
        updateSettings: (patch) => this.settingsStore.update(patch),
        pageBounds: (wc) => {
          const id = this.tabByWebContents.get(wc.id)
          return id && this.attached.has(id) ? this.pageRect(id) : null
        },
        ownsVisiblePage: (wc) => {
          const id = this.tabByWebContents.get(wc.id)
          return Boolean(id && this.attached.has(id) && this.win.isVisible() && this.overlayMode !== 'full')
        },
        openPasswordSettings: () => this.handle({ type: 'ui.openSettings', section: 'passwords' })
      },
      // Each page signs in with its own profile's passwords and passkeys.
      (wc) => this.dataFor(wc).vault
    )

    this.overlay.webContents.once('did-finish-load', () => {
      const restore = this.restoreTabId && this.tab(this.restoreTabId)
      if (initialUrl) this.openTab(initialUrl)
      else if (restore) this.activateTab(restore.id)
      // A Little Window opened on its own (⌥⌘N): where to?
      else if (this.kind === 'little') this.openPalette('current')
      // First launch: the welcome and setup, once the window has settled.
      if (this.kind === 'main' && !this.settings.onboarded) setTimeout(() => this.handle({ type: 'ui.openOnboarding' }), 600)
      // Reloaded later (or after a crash), the overlay starts empty: nothing of it may stay over the window.
      this.overlay.webContents.on('did-finish-load', () => this.resetOverlay())
    })
    this.overlay.webContents.on('render-process-gone', () => this.resetOverlay())

    this.applySettings(this.settings, null)
    this.disposers.push(this.settingsStore.onChange((next, prev) => this.applySettings(next, prev)))
    const memorySaver = setInterval(() => {
      this.saveMemory()
      this.autoArchive()
    }, MEMORY_SAVER_CHECK_MS)
    this.disposers.push(() => clearInterval(memorySaver))
    // Tabs that were never opened (last time) still show their name and icon.
    for (const tab of this.tabs) this.fillTabMeta(tab)
    this.showTrafficLights(!this.compact)
    this.layout()

    if (this.kind !== 'main') return
    startDebugServer({
      layers: () => {
        const layers = [{ name: 'chrome', webContents: this.win.webContents, bounds: this.windowBounds() }]
        for (const id of this.attached) {
          const view = this.views.get(id)
          if (view)
            layers.push({ name: `tab-${layers.length}`, webContents: view.webContents, bounds: this.pageRect(id) ?? view.getBounds() })
        }
        if (this.overlayMode !== 'hidden') {
          layers.push({ name: 'overlay', webContents: this.overlay.webContents, bounds: this.overlay.getBounds() })
        }
        const autofill = this.autofill.visible()
        if (autofill) layers.push({ name: 'autofill', webContents: autofill.webContents, bounds: autofill.bounds })
        return layers
      },
      handle: (command) => this.handle(command),
      snapshotJson: () => this.snapshot(),
      evaluate: async (code) => this.activeWebContents()?.executeJavaScript(code, true) ?? null,
      move: (layer, x, y) => {
        const wc = layer === 'chrome' ? this.win.webContents : layer === 'tab' ? this.activeWebContents() : this.overlay.webContents
        wc?.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) })
      },
      state: () => ({
        activeTabId: this.activeTabId,
        overlayMode: this.overlayMode,
        showingDialog: this.showingDialog,
        showingPrompt: this.showingPrompt,
        pendingDialogs: this.pendingDialogs.map((d) => ({ id: d.id, tabId: d.tabId, kind: d.popover.kind })),
        lastInput: Object.fromEntries([...this.lastInput].map(([id, at]) => [id, Date.now() - at])),
        popups: this.popups.size,
        history: (() => {
          const history = this.activeWebContents()?.navigationHistory
          return history && { active: history.getActiveIndex(), entries: history.getAllEntries().map((e) => e.url.slice(0, 50)) }
        })(),
        windows: BrowserWindow.getAllWindows().map((w) => ({
          title: w.getTitle(),
          url: w.webContents.getURL().slice(0, 80),
          visible: w.isVisible()
        })),
        browsers: [...this.hub.browsers].map((b) => b.debugSummary())
      }),
      drag: (layer, from, to) => {
        const target = layer === 'chrome' ? this.win.webContents : layer === 'tab' ? this.activeWebContents() : this.overlay.webContents
        const origin = layer === 'overlay' ? this.overlay.getBounds() : layer === 'tab' ? this.contentBounds() : { x: 0, y: 0 }
        if (!target) return
        const at = (p: [number, number]) => ({ x: Math.round(p[0] - origin.x), y: Math.round(p[1] - origin.y) })
        target.sendInputEvent({ type: 'mouseDown', ...at(from), button: 'left', clickCount: 1 })
        const steps = 12
        for (let i = 1; i <= steps; i++) {
          setTimeout(() => {
            const p: [number, number] = [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]
            target.sendInputEvent({ type: 'mouseMove', ...at(p), button: 'left' })
            if (i === steps) target.sendInputEvent({ type: 'mouseUp', ...at(to), button: 'left', clickCount: 1 })
          }, i * 16)
        }
      },
      wheel: (dx, steps, layer, at) => {
        const wc = layer === 'chrome' ? this.win.webContents : this.activeWebContents()
        if (!wc) return
        const { width, height } = this.contentBounds()
        const [x, y] = at ?? [width / 2, height / 2]
        for (let i = 0; i < steps; i++) {
          setTimeout(() => {
            wc.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: dx, deltaY: 0, hasPreciseScrollingDeltas: true, canScroll: true })
          }, i * 16)
        }
      }
    })
  }

  /** A page asked for a permission (routed here by the hub): allow, block, or ask. */
  requestPermission(
    wc: WebContents,
    permission: string,
    callback: (granted: boolean) => void,
    details: Electron.PermissionRequest | Electron.MediaAccessPermissionRequest | Electron.OpenExternalPermissionRequest
  ): void {
    const permissions = this.permissionsOf(wc.session)
    if (permissions.isAlwaysAllowed(permission)) return callback(true)
    if (permission === 'openExternal') {
      // Zepper asks and opens the app itself (requestAppLink).
      callback(false)
      const url = 'externalURL' in details ? details.externalURL : undefined
      if (url) this.requestAppLink(wc, url, details.requestingUrl)
      return
    }
    // A prompt for a popup would show in the window behind it; popups don't get permissions.
    if (this.popupWindow(wc.id) || this.callWindow(wc.id)?.page === wc) return callback(false)
    // Sharing your screen asks here first (since Electron 45). As in Chrome, Zepper's picker, which comes
    // next, is where you agree to it; only a site you've blocked from it is turned away here.
    if (permission === 'display-capture') {
      return callback(permissions.get(originOf(details.requestingUrl ?? wc.getURL()), 'display-capture') !== 'block')
    }
    const mediaTypes = 'mediaTypes' in details ? (details.mediaTypes as string[] | undefined) : undefined
    const keys = settingKeys(permission, mediaTypes)
    if (!keys) return callback(false)
    const origin = originOf(details.requestingUrl ?? wc.getURL())
    const states = keys.map((k) => permissions.get(origin, k))
    if (states.includes('block')) return callback(false)
    if (states.every((s) => s === 'allow')) return this.grant(keys, callback)
    this.ask(wc, { origin, label: promptLabel(permission, keys), keys, permissions, callback })
  }

  /** Queues a permission prompt for a page, shown when its tab is the one you're on. */
  private ask(wc: WebContents, prompt: Pick<PendingPrompt, 'origin' | 'label' | 'app' | 'keys' | 'permissions' | 'callback'>): void {
    this.prompts.push({
      ...prompt,
      id: ++this.promptSeq,
      host: safeHost(prompt.origin) || prompt.origin,
      tabId: this.tabByWebContents.get(wc.id),
      webContentsId: wc.id
    })
    // Once per page (not per round of prompts, which would pile listeners up on sites that keep asking).
    if (!this.promptWatched.has(wc)) {
      this.promptWatched.add(wc)
      const id = wc.id
      wc.once('destroyed', () => this.dropPrompts((p) => p.webContentsId === id))
    }
    this.showNextPrompt()
  }

  /**
   * A page sends you to another app (a claude:, zoommtg: or mailto: link): asks first, unless you've
   * decided for this site and that app. Once allowed, Zepper opens the app itself instead of answering
   * Chromium's request, which ends with the page: sign-in pages often move on as they hand over.
   */
  private requestAppLink(asking: WebContents, url: string, requestingUrl?: string): void {
    const keys = settingKeys('openExternal', undefined, url)
    if (!keys) return
    let wc = asking
    let from = requestingUrl || asking.getURL()
    // A tab opened only to get to the app has nothing to show: it goes, and the page that opened it asks.
    const blank = this.tab(this.tabByWebContents.get(asking.id))
    const closeBlank = (): void => {
      if (blank && this.tabs.includes(blank) && !asking.isDestroyed() && !asking.getURL()) this.removeTab(blank)
    }
    const opener = blank && !asking.getURL() ? this.views.get(this.openers.get(blank.id) ?? '')?.webContents : undefined
    if (opener && !opener.isDestroyed()) {
      wc = opener
      from = opener.getURL()
      setImmediate(closeBlank)
    } else if (blank && !from) from = blank.url
    const popup = this.popupWindow(wc.id)
    if (popup && !wc.getURL()) from = this.views.get(this.popups.get(popup) ?? '')?.webContents.getURL() ?? from
    const origin = originOf(from)
    const host = safeHost(origin) || origin
    const permissions = this.permissionsOf(wc.session)
    const name = appNameFor(url)
    const open = (granted: boolean): void => {
      if (!granted) return
      this.openApp(url, name)
      // A tab another app opened for a page that only sent you on has done its work too.
      closeBlank()
    }
    const state = permissions.get(origin, keys[0])
    if (state === 'allow') return open(true)
    const tabId = this.tabByWebContents.get(wc.id)
    const inView = !!popup || (!!tabId && (tabId === this.activeTabId || this.attached.has(tabId)))
    if (state === 'block') {
      // Said out loud, or the link would look broken.
      if (!inView) return
      return this.toast({
        id: 'app-link',
        message: name ? `Blocked from opening ${name}` : 'Blocked from opening an app',
        description: `You chose Block for ${host}. Allow it, then try the link again.`,
        action: { label: 'Allow', command: { type: 'site.setPermission', origin, permission: keys[0], state: 'allow' } },
        timeout: 8000
      })
    }
    if (process.platform === 'darwin' && !name) {
      if (inView) this.toast({ id: 'app-link', message: 'No app for this link', description: noAppFor(url), timeout: 6000 })
      return
    }
    // A prompt would show in the window behind a popup, so the popup asks itself, in a sheet.
    if (popup) {
      if (this.askingPopups.has(popup)) return
      this.askingPopups.add(popup)
      void dialog
        .showMessageBox(popup, {
          message: `${host} wants to ${name ? `open ${name}` : `open “${appLinkScheme(url)}:” links in another app`}`,
          buttons: ['Allow', 'Not Now'],
          defaultId: 0,
          cancelId: 1
        })
        .then(({ response }) => {
          if (response !== 0) return
          permissions.set(origin, keys[0], 'allow')
          open(true)
        })
        .finally(() => this.askingPopups.delete(popup))
      return
    }
    if (this.callWindow(wc.id)) return
    // The same page asking again (clicked twice, or a page that retries): one prompt, for its latest link.
    const waiting = this.prompts.find((p) => p.app && p.webContentsId === wc.id && p.origin === origin && p.keys[0] === keys[0])
    if (waiting) {
      waiting.callback = open
      return this.showNextPrompt()
    }
    this.ask(wc, { origin, label: promptLabel('openExternal', keys, url), app: true, keys, permissions, callback: open })
  }

  private openApp(url: string, name: string): void {
    shell.openExternal(url).catch(() => {
      this.toast({
        id: 'app-link',
        message: name ? `Couldn’t open ${name}` : 'No app for this link',
        description: noAppFor(url),
        timeout: 6000
      })
    })
  }

  /**
   * Allows a request. The camera and microphone also need macOS's permission: it's asked for here,
   * so its prompt comes straight after ours, and if it was refused before you're told where to turn it on.
   */
  private grant(keys: string[], callback: (granted: boolean) => void): void {
    const media = (['camera', 'microphone'] as const).filter((kind) => keys.includes(kind))
    const location = keys.includes('geolocation')
    if (process.platform !== 'darwin' || (media.length === 0 && !location)) return callback(true)
    void (async () => {
      // Location: macOS asks (its own prompt) the first time; Chromium reads it once Zepper's allowed.
      if (location) {
        const access = await requestLocationAccess()
        this.hub.refreshSystemAccess()
        if (access === 'denied') {
          this.toast({
            id: 'system-location',
            message: 'macOS is blocking Zepper’s location',
            description: 'Turn on Zepper in Location Services, then reload the page.',
            action: { label: 'Open Settings', command: { type: 'app.openMediaPrivacySettings', kind: 'location' } },
            timeout: 8000
          })
        }
      }
      for (const kind of media) {
        const status = systemPreferences.getMediaAccessStatus(kind)
        if (status === 'not-determined') {
          await systemPreferences.askForMediaAccess(kind).catch(() => false)
          this.hub.refreshSystemAccess()
        } else if (status === 'denied' || status === 'restricted') {
          this.toast({
            id: `system-${kind}`,
            message: `macOS is blocking Zepper’s ${kind}`,
            description: 'Turn on Zepper in Privacy & Security, then reload the page.',
            action: { label: 'Open Settings', command: { type: 'app.openMediaPrivacySettings', kind } },
            timeout: 8000
          })
        }
      }
      callback(true)
    })()
  }

  /** Permissions the site was refused, for the page's own view of its permissions. */
  blockedPermissions(page: WebContents, origin: string): string[] {
    return this.permissionsOf(page.session).blocked(origin)
  }

  checkPermission(ses: Session, permission: string, requestingOrigin: string, details: PermissionCheckHandlerHandlerDetails): boolean {
    const permissions = this.permissionsOf(ses)
    if (permissions.isAlwaysAllowed(permission)) return true
    if (permission === 'display-capture') return permissions.get(originOf(requestingOrigin), 'display-capture') !== 'block'
    const mediaType = 'mediaType' in details ? (details.mediaType as string | undefined) : undefined
    const keys = settingKeys(permission, mediaType && mediaType !== 'unknown' ? [mediaType] : undefined)
    if (!keys) return true
    return keys.every((k) => permissions.get(originOf(requestingOrigin), k) === 'allow')
  }

  /** Save Image/Link/Video As…: downloads it, asking where to save it (see handleDownload). */
  private saveAs(wc: WebContents, url: string): void {
    if (!url) return
    this.saveAsUrls.add(url)
    // A download that never starts (a dead link) doesn't leave it waiting.
    setTimeout(() => this.saveAsUrls.delete(url), 30_000)
    wc.downloadURL(url)
  }

  handleDownload(item: DownloadItem, source?: WebContents | null): void {
    const { downloadAsk, downloadPath } = this.settings
    const folder = downloadPath && existsSync(downloadPath) ? downloadPath : app.getPath('downloads')
    const path = uniquePath(join(folder, item.getFilename()))
    // Save … As always asks where; other downloads follow Settings. Without a save path, Electron asks.
    const chosen = [item.getURL(), ...item.getURLChain()].some((url) => this.saveAsUrls.delete(url))
    if (downloadAsk || chosen) item.setSaveDialogOptions({ defaultPath: path })
    else item.setSavePath(path)
    const name = basename(path)
    // The site you were on (a download link often points at a CDN with an unhelpful name).
    const site = safeHost(source && !source.isDestroyed() ? source.getURL() : '') || safeHost(item.getURL())
    // The downloads button shows progress; the list lives in the downloads panel.
    // It's listed in the profile it was downloaded in (the page's).
    const profile = source && !source.isDestroyed() ? this.hub.profileOf(source.session) : this.profileId()
    this.hub.downloads.track(item, path, this.kind === 'private', profile, site)
    // Once it's really under way (after the save dialog, if Zepper asks where): say what and from where.
    // The "complete" toast replaces it, as they share an id.
    let announced = false
    item.on('updated', (_event, state) => {
      const total = item.getTotalBytes()
      if (total > 0 && !this.win.isDestroyed()) this.win.setProgressBar(item.getReceivedBytes() / total)
      if (announced || state !== 'progressing') return
      announced = true
      const file = basename(item.getSavePath() || path)
      this.toast({
        id: `download-${name}`,
        message: 'Downloading…',
        description: site ? `${file} from ${site}` : file,
        action: { label: 'Show', command: { type: 'ui.downloads' } },
        timeout: 4000
      })
    })
    item.once('done', (_e, state) => {
      if (!this.win.isDestroyed()) this.win.setProgressBar(-1)
      // Where it actually went (you may have picked another place).
      const saved = item.getSavePath() || path
      const savedName = basename(saved)
      if (state === 'completed') {
        app.dock?.downloadFinished(saved)
        this.toast({
          id: `download-${name}`,
          message: 'Download complete',
          description: savedName,
          action: { label: 'Show', command: { type: 'download.show', path: saved } },
          timeout: 5000
        })
      } else if (state === 'interrupted') {
        this.toast({ id: `download-${name}`, message: 'Download failed', description: savedName, timeout: 4000 })
      }
    })
  }

  // ---------------------------------------------------------------------------
  // Hub routing

  owns(wc: WebContents): boolean {
    return this.ownsWebContentsId(wc.id)
  }

  ownsWebContentsId(id: number): boolean {
    if (!this.win || this.win.isDestroyed()) return false
    return (
      id === this.win.webContents.id ||
      id === this.overlay.webContents.id ||
      id === this.pageHints?.webContents.id ||
      id === this.pip?.controlsWebContents()?.id ||
      id === this.autofill?.webContents()?.id ||
      this.tabByWebContents.has(id) ||
      this.popupWindow(id) !== undefined ||
      this.callWindow(id) !== undefined
    )
  }

  /** A popup window (OAuth, payments) belongs to the window whose tab opened it, and closes with it. */
  private adoptPopup(win: BrowserWindow, openerId: string): void {
    const wc = win.webContents
    if (this.tabByWebContents.has(wc.id)) return
    this.popups.set(win, openerId)
    win.once('closed', () => this.popups.delete(win))
    // Popups have no address bar, so the title says which site you're on (sign-in, payment…). A blank
    // one the page fills itself (a call's floating window) is the opener's site.
    const retitle = (): void => {
      if (win.isDestroyed()) return
      const host = safeHost(wc.getURL()) || safeHost(this.views.get(openerId)?.webContents.getURL() ?? '') || 'Pop-up'
      const title = wc.getTitle()
      win.setTitle(title && title !== wc.getURL() ? `${host} — ${title}` : host)
    }
    retitle()
    wc.on('page-title-updated', (event) => {
      event.preventDefault()
      retitle()
    })
    wc.on('did-navigate', retitle)
    this.watchPopupPage(wc, openerId)
  }

  /** A popup's page (or a call window's): its clicks count for pop-up blocking, and what it opens goes here too. */
  private watchPopupPage(wc: WebContents, openerId: string): void {
    const wcId = wc.id
    wc.on('input-event', (_event, input) => {
      if (USER_INPUT.has(input.type)) this.lastInput.set(wcId, Date.now())
    })
    wc.once('destroyed', () => {
      this.lastInput.delete(wcId)
      this.popupTimes.delete(wcId)
    })
    wc.on('did-create-window', (child) => this.adoptPopup(child, openerId))
    wc.setWindowOpenHandler((details) => {
      if (this.blocksPopup(wc)) return { action: 'deny' }
      if (appLinkScheme(details.url)) {
        this.requestAppLink(wc, details.url)
        return { action: 'deny' }
      }
      if (details.disposition === 'new-window' && details.features) {
        return {
          action: 'allow',
          outlivesOpener: true,
          overrideBrowserWindowOptions: {
            width: 520,
            height: 700,
            webPreferences: { sandbox: true, contextIsolation: true, nodeIntegrationInSubFrames: true, safeDialogs: true, plugins: true }
          }
        }
      }
      // Links a popup opens in a new tab go to a tab in this window.
      this.openTab(details.url, { background: details.disposition === 'background-tab' })
      return { action: 'deny' }
    })
  }

  private popupWindow(webContentsId: number): BrowserWindow | undefined {
    for (const win of this.popups.keys()) if (!win.isDestroyed() && win.webContents.id === webContentsId) return win
    return undefined
  }

  /** The floating call window whose page or title bar `webContentsId` is. */
  private callWindow(webContentsId: number): CallWindow | undefined {
    for (const call of this.docPips.values()) {
      if ((!call.page.isDestroyed() && call.page.id === webContentsId) || call.bar?.id === webContentsId) return call
    }
    return undefined
  }

  publicSnapshot(): Snapshot {
    return this.snapshot()
  }

  suggestions(text: string): Suggestion[] {
    // A space's results are its own: its tabs, and the history of its sign-ins (spaces that share
    // sign-ins share history). Private windows don't draw on (or show) browsing history.
    const tabs = this.tabs.filter((t) => t.spaceId === this.activeSpaceId)
    return suggest(text, tabs, this.profileData().history, this.kind === 'private', this.settings.paletteRecents)
  }

  /** The search engine's suggestions, if they're on (Settings › Search). */
  async searchSuggestions(text: string): Promise<Suggestion[]> {
    return this.settings.searchSuggestions ? searchSuggestions(text) : []
  }

  /** Commands from this window's own UI (chrome, overlay, player controls) only, never from web pages. */
  handleFromUi(sender: WebContents, command: Command): void {
    if (!this.isUi(sender)) return
    if (command.type === 'download.drag') return void this.dragDownload(sender, command.id)
    this.handle(command)
  }

  /** A finished download dragged out of the panel as the file itself; the panel gets out of the way. */
  private async dragDownload(sender: WebContents, id: string): Promise<void> {
    const path = this.hub.downloads.pathOf(id)
    if (!path) return
    if (sender.isDestroyed()) return
    // The dragged file's own kind of icon (Electron's app.getFileIcon crashes on this build).
    const typeIcon = fileTypeIcon(extname(path).slice(1).toLowerCase(), 64)
    const icon = typeIcon
      ? nativeImage.createFromDataURL(typeIcon)
      : nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'icon.png')).resize({ width: 64 })
    this.setOverlayMode('hidden')
    sender.startDrag({ file: path, icon })
  }

  /** The window's own UI (sidebar, overlay, picture-in-picture controls), as opposed to web pages. */
  isUi(wc: WebContents): boolean {
    return [
      this.win.webContents.id,
      this.overlay.webContents.id,
      this.pageHints?.webContents.id,
      this.pip.controlsWebContents()?.id,
      this.autofill.webContents()?.id,
      ...[...this.docPips.values()].map((call) => call.bar?.id)
    ].includes(wc.id)
  }

  /** A page's passkey request (navigator.credentials), answered by Zepper's password manager. */
  async onWebAuthn(wc: WebContents, frame: Electron.WebFrameMain | null, kind: 'create' | 'get', options: string): Promise<string> {
    if (!frame || !this.tabByWebContents.has(wc.id) || this.win.isDestroyed()) {
      return JSON.stringify({ ok: false, name: 'NotAllowedError', message: 'The document is not focused.' })
    }
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(options) as Record<string, unknown>
    } catch {
      return JSON.stringify({ ok: false, name: 'TypeError', message: 'Bad request.' })
    }
    return this.autofill.requestPasskey(wc, frame, kind, parsed)
  }

  /** The page aborted its passkey request. */
  cancelWebAuthn(wc: WebContents): void {
    this.autofill.cancelPasskey(wc)
  }

  /** Sign-in fields in this window's pages report here (see AutofillController). */
  onPasswordsMessage(wc: WebContents, frame: Electron.WebFrameMain | null, message: PageMessage): void {
    if (this.tabByWebContents.has(wc.id)) this.autofill.onPageMessage(wc, frame, message)
  }

  activateByWebContents(wc: WebContents): void {
    const id = this.tabByWebContents.get(wc.id)
    if (id) this.activateTab(id)
  }

  /**
   * The extensions layer reports every tab page that goes away, including the
   * ones torn down because this window is closing; those must not touch the
   * saved tabs (or the destroyed window).
   */
  removeByWebContents(wc: WebContents): void {
    if (this.windowClosed || this.win.isDestroyed() || this.closedHere.has(wc)) return
    const tab = this.tab(this.tabByWebContents.get(wc.id))
    if (tab) this.removeTab(tab)
  }

  openTabForExtension(url: string, active: boolean): WebContents {
    const tab = this.openTab(url, { background: !active })
    return this.ensureView(tab).webContents
  }

  /** "Back to tab" from Chromium's own picture-in-picture window (iframe videos). */
  onNativePipBack(webContentsId: number): void {
    const id = this.tabByWebContents.get(webContentsId)
    if (id && id !== this.activeTabId) this.pipBack(id)
  }

  focusWindow(): void {
    if (this.win.isMinimized()) this.win.restore()
    this.win.show()
    this.win.focus()
  }

  /** Window closed: release every page, and for private windows wipe the session. */
  private destroy(): void {
    this.windowClosed = true
    this.printPreview?.close()
    this.closeQuickView()
    // A window you close is forgotten (as in Chrome); one closing because Zepper quits comes back, and
    // so does the last one you close, which Zepper quits with.
    const others = !this.hub.quitting && this.hub.hasOtherWindows(this)
    if (this.kind === 'blank' && others) this.stateFile?.remove()
    else {
      this.closedWithOthersOpen = this.kind === 'main' && others
      this.persistNow()
      if (this.kind === 'blank' && !this.hub.quitting) this.hub.lastClosedWindow = this.stateFile
    }
    this.pip?.exit()
    this.autofill?.destroy()
    this.clearLinkStatusTimers()
    for (const dispose of this.disposers) dispose()
    // Pages that closed themselves first (quitting, closing the window) are already gone.
    const close = (wc: WebContents | undefined): void => {
      if (wc && !wc.isDestroyed()) wc.close()
    }
    for (const view of this.views.values()) close(view.webContents)
    this.views.clear()
    this.devtools.clear()
    this.tabByWebContents.clear()
    for (const popup of this.popups.keys()) if (!popup.isDestroyed()) popup.destroy()
    this.popups.clear()
    for (const call of this.docPips.values()) call.close()
    // Child views' pages outlive their window unless closed.
    close(this.overlay.webContents)
    if (this.swipeArrowTimer) clearTimeout(this.swipeArrowTimer)
    close(this.pageHints?.webContents)
    this.hub.windowClosed(this)
  }

  /**
   * Where a new window opens: the main window where you left it (if that's still on a
   * screen), otherwise a comfortable default; other windows cascade from the default.
   */
  private initialBounds(): Partial<Rectangle> {
    // A Little Window: small, in the middle of the screen you're on.
    if (this.kind === 'little') {
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
      return { width: Math.min(760, area.width - 40), height: Math.min(820, area.height - 40) }
    }
    // Where it was last time (a window coming back), or cascaded from the window it came from.
    const saved = this.savedWindow?.bounds ?? (this.seed && { ...this.seed.bounds, x: this.seed.bounds.x + 24, y: this.seed.bounds.y + 24 })
    if (saved && saved.width >= 640 && saved.height >= 495) {
      const area = screen.getDisplayMatching(saved).workArea
      const visibleX = Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x)
      const visibleY = Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y)
      if (visibleX >= 200 && visibleY >= 120) return saved
    }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const width = Math.min(this.kind === 'main' ? 1440 : 1280, area.width - 40)
    const height = Math.min(this.kind === 'main' ? 900 : 820, area.height - 40)
    return { width, height }
  }

  /** Development: what this window holds, for /state. */
  debugSummary(): unknown {
    const space = this.space(this.activeSpaceId)
    const count = (kind: TabKind): number => this.tabs.filter((t) => t.kind === kind).length
    return {
      kind: this.kind,
      bounds: this.win.isDestroyed() ? null : this.win.getBounds(),
      space: space && `${space.icon} ${space.name} (${space.profile.slice(0, 8)})`,
      essentials: count('essential'),
      pinned: count('pinned'),
      normal: count('normal'),
      folders: this.folders.map((f) => f.name)
    }
  }

  /** What a new window opened from this one starts with (see WindowSeed). */
  /** The space in the window this one's spaces were copied from (a Little Window's), or the same one. */
  originalSpaceId(spaceId: string): string {
    const copied = Object.entries(this.seed?.spaceIds ?? {}).find(([, copy]) => copy === spaceId)
    return copied?.[0] ?? spaceId
  }

  /**
   * A Little Window's page goes to your main window, still running, into a space there (the one this
   * window's sign-ins come from, unless you chose another), and the Little Window closes.
   */
  private openLittleInWindow(spaceId?: string): void {
    const tab = this.tab(this.activeTabId)
    if (this.kind !== 'little' || !tab) return
    this.hub.moveLittleTab(this, tab.id, spaceId ?? this.originalSpaceId(tab.spaceId ?? this.activeSpaceId))
  }

  /** The spaces a Little Window's page can go to: your main window's. */
  private littleSpaceMenu(anchor: Rect): void {
    const spaces = this.hub.routeSpaces()
    const current = this.originalSpaceId(this.activeSpaceId)
    this.popup(
      spaces.map((space) => ({
        label: `${space.icon}  ${space.name}`,
        type: 'checkbox' as const,
        checked: space.id === current,
        click: () => this.openLittleInWindow(space.id)
      })),
      anchor
    )
  }

  hasSpace(spaceId: string): boolean {
    return !!this.space(spaceId)
  }

  /** The spaces you have, for routes and Little Windows: id, name and icon. */
  spaceList(): { id: string; name: string; icon: string }[] {
    return this.spaces.map(({ id, name, icon }) => ({ id, name, icon }))
  }

  seedForNewWindow(includeSpaces: boolean, spaceId?: string): WindowSeed {
    const bounds = this.win.getNormalBounds()
    const base = { bounds, sidebarWidth: this.sidebarWidth, compact: this.compact }
    if (!includeSpaces || this.spaces.length === 0) return base
    // Every space, with its look, sign-ins and Essentials, but not its pinned or open tabs (those
    // belong to this window, the one Zepper keeps); the new window starts on the space you're in.
    const ids = new Map(this.spaces.map((s) => [s.id, randomUUID()]))
    const spaces = this.spaces.map((s) => ({ ...s, id: ids.get(s.id)!, lastTabId: null, pinnedItems: [], collapsedPins: false }))
    const essentials = this.tabs
      .filter((t) => t.kind === 'essential' && t.spaceId && ids.has(t.spaceId))
      .map((t) =>
        makeTab({
          kind: 'essential',
          url: t.pinned?.url ?? t.url,
          title: t.pinned?.title ?? t.title,
          favicon: t.pinned?.favicon ?? t.favicon,
          pinned: t.pinned ?? { url: t.url, title: t.title, favicon: t.favicon },
          spaceId: ids.get(t.spaceId!)!,
          emoji: t.emoji
        })
      )
    const active = ids.get(spaceId ?? this.activeSpaceId) ?? ids.get(this.activeSpaceId) ?? spaces[0].id
    return { ...base, spaces, activeSpaceId: active, essentials, spaceIds: Object.fromEntries(ids) }
  }

  session(): Session {
    return this.ses
  }

  window(): BrowserWindow {
    return this.win
  }

  persistNow(): void {
    if (!this.stateFile) return
    this.stateFile.schedule(this.persistedState())
    this.stateFile.flush()
  }

  // ---------------------------------------------------------------------------
  // Commands

  handle(command: Command): void {
    // The passwords dropdown handles all of its own commands.
    if (command.type.startsWith('autofill.')) return this.autofill.handle(command)
    switch (command.type) {
      case 'tab.activate':
        return this.activateTab(command.tabId)
      case 'tab.close':
        return this.closeTab(command.tabId)
      case 'tab.middleClick':
        return this.middleClick(command.tabId)
      case 'tab.open':
        return this.openInput(command.input, command.where)
      case 'tab.pin':
        return this.pin(command.tabId)
      case 'tab.unpin':
        return this.unpin(command.tabId)
      case 'tab.addEssential':
        return this.addEssential(command.tabId)
      case 'tab.removeEssential':
        return this.removeEssential(command.tabId)
      case 'tab.resetPinned':
        return this.resetPinned(command.tabId, command.separate ?? false)
      case 'tab.unload':
        return this.unload(command.tabId)
      case 'tab.toggleMute':
        return this.toggleMute(command.tabId)
      case 'tab.contextMenu':
        return this.tabContextMenu(command.tabId)
      case 'tab.reopenClosed':
        return this.reopenClosed()
      case 'nav.back':
        return this.pageInFront()?.navigationHistory.goBack()
      case 'nav.forward':
        return this.pageInFront()?.navigationHistory.goForward()
      case 'nav.reload':
        return this.reloadPage(this.pageInFront())
      case 'space.switch':
        return this.switchSpace(command.spaceId)
      case 'space.switchRelative':
        return this.switchSpaceRelative(command.delta)
      case 'space.create':
        return void this.createSpace(command.name, command.icon, command.theme, command.profile ?? { mode: 'new' })
      case 'item.drop':
        return this.dropItem(command.item, command.target)
      case 'tab.tearOff':
        if (!app.isPackaged) console.info('[tabs] tear-off requested at', screen.getCursorScreenPoint())
        return this.hub.tearOffTab(this, command.tabId)
      case 'tab.openDropped':
        return this.openDropped(command.urls, command.target, command.ontoTabId)
      case 'folder.create':
        return this.createFolder(command.spaceId, command.parentId, command.tabIds)
      case 'folder.update':
        return this.updateFolder(command.folderId, command.patch)
      case 'tabs.closeStale':
        return this.closeStale(command.spaceId, command.tabIds)
      case 'tabs.folderStale':
        return this.folderStale(command.spaceId, command.tabIds)
      case 'space.dismissStale': {
        const space = this.space(command.spaceId)
        if (space) space.staleDismissedAt = Date.now()
        return this.broadcast()
      }
      case 'space.tidy':
        return void this.tidySpace(command.spaceId)
      case 'space.untidy':
        return this.untidy(command.token)
      case 'folder.contextMenu':
        return this.folderContextMenu(command.folderId)
      case 'space.setProfile':
        return void this.setSpaceProfile(command.spaceId, command.profile)
      case 'space.update':
        return this.updateSpace(command.spaceId, command.patch)
      case 'sync.start':
        return void this.hub.sync.start()
      case 'sync.join':
        return void this.hub.sync.join(command.code).then((ok) => {
          if (!ok)
            this.toast({
              id: 'sync-code',
              message: 'That isn’t a sync code',
              description: 'Check it against the one on your other device.'
            })
        })
      case 'sync.showCode':
        return this.hub.sync.showCode(command.show)
      case 'sync.leave':
        return void this.hub.sync.leave()
      case 'sync.rename':
        return this.hub.sync.rename(command.name)
      case 'sync.sendTab': {
        const tab = this.tab(command.tabId ?? this.activeTabId)
        if (!tab) return
        return void this.hub.sync.sendTab(command.deviceId, tab.url, tab.title).then(() => {
          const device = this.hub.sync.snapshot().devices.find((d) => d.id === command.deviceId)
          this.toast({
            id: 'sync-sent',
            message: `Sent to ${device?.name ?? 'your device'}`,
            description: tab.title || tab.url,
            timeout: 2500
          })
        })
      }
      case 'space.contextMenu':
        return this.spaceContextMenu(command.spaceId, command.anchor)
      case 'space.clearTabs':
        return this.clearTabs(command.spaceId)
      case 'space.clearMenu':
        return this.clearMenu(command.spaceId, command.anchor)
      case 'ui.setSidebarWidth':
        this.sidebarWidth = Math.round(Math.min(MAX_SIDEBAR, Math.max(MIN_SIDEBAR, command.width)))
        this.layout()
        return this.broadcast()
      case 'ui.openPalette':
        return this.openPalette(command.mode)
      case 'ui.closePalette':
        return this.closePalette(command.refocus, command.heard)
      case 'ui.overlayCorner':
        this.cornerSize = {
          width: Math.max(1, Math.min(CORNER_REGION.width, Math.round(command.width))),
          height: Math.max(1, Math.min(2000, Math.round(command.height)))
        }
        return this.overlayMode === 'corner' ? this.layoutOverlay() : undefined
      case 'ui.overlayMode':
        this.overlayReported = command.mode
        // The overlay isn't showing the peek card (it may never have heard about it): stop peeking,
        // or an invisible overlay would keep covering the sidebar's edge.
        if (this.peeking && command.mode !== 'peek' && command.mode !== 'full') this.endPeek()
        return this.setOverlayMode(command.mode)
      case 'ui.openPopover':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        this.emit({ type: 'popover.open', popover: command.popover }, 'overlay')
        return this.checkPopoverShown()
      case 'ui.copyUrl':
        if (this.quickView) return this.copyQuickViewUrl(command.markdown ?? false)
        return this.copyUrl(command.markdown ?? false)
      case 'developer.toggle':
        return this.toggleDeveloper(command.tabId ?? this.activeTabId ?? '')
      case 'developer.copyUrl': {
        const tab = this.tab(command.tabId)
        if (!tab) return
        clipboard.writeText(tab.url)
        return this.toast({ id: 'copy-url', message: 'Copied the address', description: tab.url, timeout: 2500 })
      }
      case 'developer.capture':
        if (this.tab(command.tabId)) this.activateTab(command.tabId)
        return void this.startCapture()
      case 'developer.portrait':
        return void this.openPortrait(command.tabId, command.anchor)
      case 'developer.portraitDone':
        return void this.portraitDone(command.png, command.scale)
      case 'devtools.show':
        return this.showDevTools(command.tabId, command.panel)
      case 'devtools.close':
        return this.closeDevTools(command.tabId)

      case 'ui.toggleCompact':
        return this.toggleCompact()
      case 'ui.siteInfo':
        return void this.openSiteInfo(command.anchor)
      case 'site.clearDomain':
        return void this.clearDomain(command.domain)
      case 'site.exportCertificate':
        return void this.exportCertificate(command.index)
      case 'clipboard.write':
        return void clipboard.writeText(command.text)
      case 'media.toggle':
        return void this.toggleMedia(command.tabId)
      case 'dialog.respond':
        return this.respondToDialog(command.id, command.ok, command.value, command.suppress)
      case 'auth.respond':
        return this.respondToDialog(
          command.id,
          command.username !== null,
          JSON.stringify({ username: command.username ?? '', password: command.password })
        )
      case 'widevine.respond':
        return this.respondToWidevine(command.choice)
      case 'app.relaunch':
        return this.hub.relaunch()
      case 'app.makeDefaultBrowser':
        return this.hub.makeDefaultBrowser()
      case 'capture.take':
      case 'capture.cancel':
      case 'capture.portrait':
      case 'capture.save':
      case 'capture.reveal':
      case 'capture.retake':
      case 'capture.drag':
      case 'capture.dismiss':
        return this.captureCommand(command)
      case 'page.translate':
        return void this.translatePage(command.tabId)
      case 'page.menu':
        return this.pageMenu(command.anchor)
      case 'page.reader':
        return void this.toggleReader(command.tabId ?? this.activeTabId)
      case 'app.openTranslationSettings':
        return void shell.openExternal('x-apple.systempreferences:com.apple.Localization-Settings.extension')
      case 'app.openMediaPrivacySettings': {
        const pane = { camera: 'Camera', microphone: 'Microphone', screen: 'ScreenCapture', location: 'LocationServices' }[command.kind]
        return void shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${pane}`)
      }
      case 'app.checkForUpdates':
        return void this.hub.updater.check(true)
      case 'app.restartToUpdate':
        return this.hub.restartToUpdate()
      case 'app.openChromiumCredits':
        return void this.openChromiumCredits()
      case 'share.choose':
        return this.answerShare(command.id, command.sourceId, command.audio)
      case 'print.update':
        return this.printPreview?.id === command.id ? this.printPreview.update(command.settings) : undefined
      case 'print.previewArea':
        return this.printPreview?.id === command.id ? this.printPreview.setArea(command.rect) : undefined
      case 'print.submit':
        return this.printPreview?.id === command.id ? void this.printPreview.submit(command.settings) : undefined
      case 'print.cancel':
        return this.printPreview?.id === command.id ? this.printPreview.cancel(true) : undefined
      case 'print.systemDialog':
        return this.printPreview?.id === command.id ? this.printPreview.systemDialog() : undefined
      case 'quickView.area':
        if (this.quickView?.id !== command.id) return
        this.quickView.area = command.rect && validRect(command.rect) ? roundedRect(command.rect) : null
        return this.placeQuickView()
      case 'quickView.close':
        if (this.quickView?.id === command.id) return this.closeQuickView(command.animate)
        // Gone already: the card goes too.
        return this.emit({ type: 'quickView.close', id: command.id, expanded: false }, 'overlay')
      case 'quickView.covered':
        return this.quickView?.id === command.id ? this.quickView.covered?.() : undefined
      case 'quickView.expand':
        return this.quickView?.id === command.id ? this.expandQuickView(false) : undefined
      case 'quickView.split':
        return this.quickView?.id === command.id ? this.expandQuickView(true) : undefined
      case 'ui.openAssistant':
        return this.openAssistant(command.anchor)
      case 'assistant.run':
        return void this.runAssistant(command.requestId, command.question, command.history ?? [])
      case 'site.setProtection':
        return this.setSiteProtection(command.domain, command.key, command.enabled)
      case 'site.resetProtections': {
        const exceptions = { ...this.settings.siteExceptions }
        delete exceptions[command.domain]
        this.settingsStore.update({
          siteExceptions: exceptions,
          adblockAllowlist: this.settings.adblockAllowlist.filter((d) => d !== command.domain)
        })
        return this.reloadSite(command.domain)
      }
      case 'data.clear': {
        const { type: _type, ...what } = command
        return void this.hub.clearBrowsingData(what).then(() => {
          const cleared = [
            what.history && 'history',
            what.cookies && 'cookies and site data',
            what.cache && 'cached files',
            what.downloads && 'downloads list'
          ]
            .filter(Boolean)
            .join(', ')
          this.toast({ id: 'data-cleared', message: 'Browsing data cleared', description: cleared, timeout: 3500 })
        })
      }
      case 'window.open':
        return void this.hub.openWindow(command.kind)
      // Linux's window buttons (macOS has its own).
      case 'window.minimize':
        return this.win.minimize()
      case 'window.maximize':
        return this.win.isMaximized() ? this.win.unmaximize() : this.win.maximize()
      case 'window.close':
        return this.win.close()
      case 'site.setAdblock':
        return this.setSiteAdblock(command.domain, command.enabled)
      case 'media.seek': {
        const wc = this.views.get(command.tabId)?.webContents
        const seconds = Math.max(-600, Math.min(600, Number(command.seconds) || 0))
        if (wc && seconds) void this.seekMedia(command.tabId, wc, seconds)
        return
      }
      case 'media.pauseOthers':
        return this.pauseOthers(command.keepTabId)
      case 'pip.back': {
        const id = this.pip.activeTabId
        if (id) this.pipBack(id)
        return
      }
      case 'call.back': {
        // As in Chrome: the call comes back into its tab, and the floating window closes.
        const call = this.docPips.get(command.tabId)
        if (!call) return
        this.pipBack(command.tabId)
        return call.close()
      }
      case 'pip.seekTo':
        return void this.pip.seekVideoTo(command.time)
      case 'pip.track':
        if (command.action === 'previoustrack' || command.action === 'nexttrack') void this.pip.track(command.action)
        return
      case 'pip.close':
        // The video goes back to its tab and keeps playing there.
        this.pip.exit()
        return this.broadcast()
      case 'media.dismiss': {
        const tab = this.tab(command.tabId)
        if (tab) tab.media = null
        return this.broadcast()
      }
      case 'site.setPermission':
        this.currentPermissions().set(command.origin, command.permission, command.state)
        return
      case 'site.resetPermissions':
        return this.currentPermissions().reset(command.origin)
      case 'tab.setEmoji':
        return this.setEmoji(command.tabId, command.emoji)
      case 'site.clearData':
        return void this.clearSiteData(command.origin)
      case 'permission.respond':
        return this.respondToPrompt(command.id, command.allow)
      case 'page.zoom':
        return this.zoomActive(command.direction)
      case 'find.query':
        return this.find(command.text, command.forward, command.findNext)
      case 'find.stop':
        this.activeWebContents()?.stopFindInPage('clearSelection')
        return
      case 'settings.chooseDownloadFolder':
        return void this.chooseDownloadFolder()
      case 'download.action':
        return void this.hub.downloads[command.action](command.id)
      case 'downloads.clear':
        return this.hub.downloads.clear(this.profileId())
      case 'downloads.openFolder': {
        const { downloadPath } = this.settings
        return void shell.openPath(downloadPath && existsSync(downloadPath) ? downloadPath : app.getPath('downloads'))
      }
      case 'extension.setEnabled':
        return void this.extensions?.setEnabled(command.id, command.enabled)
      case 'extension.remove':
        return void this.removeExtension(command.id)
      case 'extension.options': {
        const url = this.extensions?.optionsUrl(command.id)
        if (url) this.openTab(url)
        return
      }
      case 'ui.openAbout':
        return void this.openAbout()
      case 'ui.openHistory':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'history.open' }, 'overlay')
      case 'links.importArc':
        return this.importArcRoutesNow()
      case 'easel.new':
        return void this.newEasel()
      case 'easel.delete':
        return void this.deleteEasel(command.tabId)
      case 'little.open':
        return void this.hub.openLittleWindow(undefined, this.originalSpaceId(this.activeSpaceId))
      case 'little.openInWindow':
        return this.openLittleInWindow(command.spaceId)
      case 'little.spaceMenu':
        return this.littleSpaceMenu(command.anchor)
      case 'ui.openArchive':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'history.open', view: 'archive' }, 'overlay')
      case 'archive.restore':
        return this.restoreArchived(command.id)
      case 'archive.remove':
        return this.hub.archive.remove(command.id)
      case 'archive.clear':
        return this.hub.archive.clear()
      case 'history.remove':
        return this.profileData().history.remove(command.url)
      case 'history.clear':
        return this.profileData().history.clearSince(command.since)
      case 'ui.downloads':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'downloads.open' }, 'overlay')
      case 'download.show':
        return shell.showItemInFolder(command.path)
      case 'settings.update':
        return this.settingsStore.update(command.patch)
      case 'shortcuts.record':
        this.recordingShortcut = command.on
        return
      case 'ui.openSettings':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'settings.open', section: command.section }, 'overlay')
      case 'ui.openOnboarding':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'onboarding.open', step: command.step }, 'overlay')
      case 'ui.peekSidebar':
        return this.setPeek(command.show)
      case 'ui.linkStatusSize':
        return this.onLinkStatusSize(command.width, command.height)
      case 'ui.peekLeft':
        return this.holdPeekWhilePointerOnCard()
      case 'ui.peekLights':
        if (!this.compact || !this.peeking) return
        return this.showTrafficLights(command.visible)
      case 'ui.dismissOverlay':
        return this.emit({ type: 'overlay.dismiss' }, 'overlay')
      case 'split.add':
        return this.addToSplit(command.tabId)
      case 'split.remove':
        return this.removeFromSplit(command.tabId)
      case 'split.dissolve':
        return this.dissolveSplit(command.splitId)
      case 'split.layout': {
        const split = this.splits.find((x) => x.id === command.splitId)
        if (split) {
          split.layout = command.layout
          split.sizes = evenSizes(command.layout === 'grid' ? 1 : split.tabIds.length)
        }
        this.layout()
        return this.broadcast()
      }
      case 'split.resize': {
        const split = this.splits.find((x) => x.id === command.splitId)
        if (split) split.sizes = command.sizes
        this.layout()
        return this.broadcast()
      }
      case 'ui.createSpace':
        this.setOverlayMode('full')
        this.overlay.webContents.focus()
        return this.emit({ type: 'space.startCreate' }, 'overlay')
    }
  }

  private get settings(): Settings {
    return this.settingsStore.get()
  }

  private applySettings(next: Settings, prev: Settings | null): void {
    if (prev && prev.blockFingerprinting !== next.blockFingerprinting) {
      for (const view of this.views.values()) {
        view.webContents.setWebRTCIPHandlingPolicy(next.blockFingerprinting ? 'default_public_interface_only' : 'default')
      }
    }
    // Setting these again makes macOS and the ad blocker redo work, so only when they changed.
    if (nativeTheme.themeSource !== next.colorScheme) nativeTheme.themeSource = next.colorScheme
    setSearchEngine(next.searchEngine)
    if (!prev || prev.adblock !== next.adblock) this.adblock.setEnabled(next.adblock)
    const layoutChanged =
      !prev ||
      prev.contentGap !== next.contentGap ||
      prev.cornerRadius !== next.cornerRadius ||
      prev.sidebarPosition !== next.sidebarPosition ||
      prev.developerMode !== next.developerMode ||
      prev.developerSites !== next.developerSites ||
      prev.notDeveloperSites !== next.notDeveloperSites
    if (layoutChanged && prev) this.animateLayout()
    else if (layoutChanged) this.layout()
    this.broadcast()
  }

  // ---------------------------------------------------------------------------
  // Tabs

  private tab(id: string | null | undefined): Tab | undefined {
    return id ? this.tabs.find((t) => t.id === id) : undefined
  }

  private space(id: string): Space | undefined {
    return this.spaces.find((s) => s.id === id)
  }

  /** Tabs in sidebar order for the active space: Essentials, pinned, then normal. */
  visibleTabs(): Tab[] {
    const inSpace = (kind: TabKind): Tab[] => this.tabs.filter((t) => t.kind === kind && t.spaceId === this.activeSpaceId)
    return [...inSpace('essential'), ...inSpace('pinned'), ...inSpace('normal')]
  }

  private activeWebContents(): WebContents | undefined {
    return this.activeTabId ? this.views.get(this.activeTabId)?.webContents : undefined
  }

  /** Opens a URL in a new normal tab at the top of a space's list (newest first). */
  openTab(url: string, options: { spaceId?: string; background?: boolean; afterTabId?: string } = {}): Tab {
    // A Little Window has one page: others it opens (a link to a new tab, say) go to your main window.
    if (this.kind === 'little' && this.tabs.length > 0) {
      this.hub.openInMainWindow(url, this.originalSpaceId(this.activeSpaceId), options.background ?? false)
      return makeTab({ kind: 'normal', url, spaceId: this.activeSpaceId })
    }
    const tab = makeTab({ kind: 'normal', url, spaceId: options.spaceId ?? this.activeSpaceId })
    this.insertNormalTab(tab, options.afterTabId)
    if (options.background) {
      this.fillTabMeta(tab)
      this.broadcast()
    } else {
      this.activateTab(tab.id)
    }
    return tab
  }

  private insertNormalTab(tab: Tab, afterTabId?: string): void {
    const after = this.tab(afterTabId)
    if (after && after.kind === 'normal' && after.spaceId === tab.spaceId) {
      this.tabs.splice(this.tabs.indexOf(after) + 1, 0, tab)
    } else if (this.settings.newTabPosition === 'bottom') {
      this.tabs.push(tab)
    } else {
      this.tabs.unshift(tab)
    }
  }

  private openInput(input: string, where: 'new' | 'current' | 'split' | 'background' | 'window'): void {
    const url = resolveInput(input)
    // Typed without a scheme and sent to HTTPS: fall back to HTTP if the site has no HTTPS.
    if (/^https:/.test(url) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(input.trim()) && !/\s/.test(input.trim())) {
      this.httpsFirst.add(normalizedUrl(url))
      if (this.httpsFirst.size > 50) this.httpsFirst.delete(this.httpsFirst.values().next().value!)
    }
    if (where === 'window') return void this.hub.openWindow(this.kind === 'private' ? 'private' : 'blank', url)
    if (where === 'background') return void this.openTab(url, { background: true })
    const current = this.tab(this.activeTabId)
    if (where === 'split') {
      const tab = makeTab({ kind: 'normal', url, spaceId: this.activeSpaceId })
      this.insertNormalTab(tab, current?.kind === 'normal' ? current.id : undefined)
      if (current) this.addToSplit(tab.id)
      else this.activateTab(tab.id)
      return
    }
    // Navigating a pinned tab or Essential away from its site opens a new tab instead; so does going
    // somewhere from an Easel (its page is Zepper's own).
    const leavesPin =
      where === 'current' && !!current && ((!!current.pinned && safeHost(url) !== safeHost(current.pinned.url)) || !!easelIdOf(current.url))
    if (where === 'new' || !current || leavesPin) {
      this.openTab(url)
      return
    }
    const view = this.ensureView(current)
    // A failed or aborted load shows in the page itself.
    view.webContents.loadURL(url).catch(() => {})
    this.activateTab(current.id)
  }

  activateTab(id: string, options: { keepRecency?: boolean } = {}): void {
    const tab = this.tab(id)
    if (!tab) return
    const previousId = this.activeTabId
    const sameSplit = !!previousId && this.splitOf(previousId) !== undefined && this.splitOf(previousId) === this.splitOf(id)
    if (tab.spaceId && tab.spaceId !== this.activeSpaceId) {
      this.activeSpaceId = tab.spaceId
    }
    if (previousId !== id) {
      this.unseenFor.delete(id)
      if (!options.keepRecency) this.revisits.set(id, (this.revisits.get(id) ?? 0) + 1)
    }
    if (this.pip.activeTabId === id) this.pip.exit()
    if (this.autoDocPips.has(id)) {
      this.autoDocPips.delete(id)
      this.docPips.get(id)?.close()
    }
    this.activeTabId = id
    if (previousId !== id) {
      this.autofill?.hide()
      this.hideSwipeArrow()
    }
    const view = this.ensureView(tab)
    this.syncAttachedViews()
    // Only once the old tab is off screen can its video float.
    if (previousId && previousId !== id && !sameSplit) void this.autoPictureInPicture(previousId)

    if (!options.keepRecency) tab.lastActiveAt = Date.now()
    const space = this.space(this.activeSpaceId)
    if (space) space.lastTabId = id
    this.layout()
    if (!this.paletteOpen && this.overlayMode !== 'full') view.webContents.focus()
    this.extensions?.apiFor(view.webContents.session)?.selectTab(view.webContents)
    this.broadcast()
    this.keepPromptWithItsTab()
    this.showNextPrompt()
    this.showNextDialog()
    // Back on a tab whose video Chromium's picture-in-picture took: bring it back into the page.
    if (this.nativePipTabs.delete(id)) this.runInFrames(view.webContents, EXIT_AUTO_PIP_SCRIPT, false)
  }

  /** Arc-style auto picture-in-picture: a playing video floats when you leave its tab. */
  private async autoPictureInPicture(tabId: string): Promise<void> {
    if (!this.settings.autoPictureInPicture) return
    const tab = this.tab(tabId)
    const wc = this.views.get(tabId)?.webContents
    const view = this.views.get(tabId)
    // A call (camera or microphone on): the site's own floating call window, as Chrome opens it, not
    // Zepper's player (which would show your screen-share preview or one participant).
    if (tab?.capture && wc) {
      if (!tab.capture.camera && !tab.capture.microphone) return
      await new Promise((resolve) => setTimeout(resolve, PIP_DELAY_MS))
      if (this.windowClosed || wc.isDestroyed() || this.activeTabId === tabId || this.attached.has(tabId) || this.docPips.has(tabId)) return
      this.autoDocPips.add(tabId)
      const opened = await wc.executeJavaScript(ENTER_PIP_SCRIPT, true).catch(() => false)
      if (!opened) this.autoDocPips.delete(tabId)
      return
    }
    if (!tab?.audible || tab.muted || !wc || !view) return
    if (this.attached.has(tabId)) return
    // Give quick tab flicks (⌃Tab cycling, a glance at another tab) a moment, so the player only
    // opens once you've really moved on.
    await new Promise((resolve) => setTimeout(resolve, PIP_DELAY_MS))
    if (this.windowClosed || this.attached.has(tabId) || this.activeTabId === tabId || !tab.audible || tab.muted) return
    if (this.views.get(tabId) !== view || this.pip.activeTabId === tabId) return
    // Our floating player takes the video wherever it plays: in the page, an embedded player or a web
    // component. Chromium's takes one it can't reach (in a web component that's closed to the page).
    let entered = await this.pip.enter(tabId, view)
    if (entered && (this.activeTabId === tabId || this.attached.has(tabId))) {
      this.pip.exit()
      this.syncAttachedViews()
      return
    }
    if (!entered) {
      entered = await this.runInFrames(wc, AUTO_PIP_SCRIPT, true, 'pip')
      if (entered) this.nativePipTabs.add(tabId)
    }
    if (!app.isPackaged) console.info(`[pip] picture-in-picture for ${tab.title}: ${entered ? 'entered' : 'no playing video'}`)
    if (!entered) return
    // A site that pauses its video when its tab is hidden, but later than PIP_DELAY_MS, meant it to
    // stop, so nothing should stay floating.
    await new Promise((resolve) => setTimeout(resolve, PIP_SITE_PAUSE_MS))
    if (this.windowClosed || wc.isDestroyed()) return
    if (this.nativePipTabs.has(tabId)) {
      if (await this.runInFrames(wc, EXIT_PAUSED_PIP_SCRIPT, false, true)) this.nativePipTabs.delete(tabId)
    } else if (this.pip.activeTabId === tabId) {
      const paused = await this.pip.videoPaused()
      if (paused && this.pip.activeTabId === tabId) {
        this.pip.exit()
        this.broadcast()
      }
    }
  }

  /** "Back to tab" from the floating player: show the tab and bring the window forward. */
  private pipBack(tabId: string): void {
    this.activateTab(tabId)
    this.focusWindow()
  }

  /** Skips the floating video, else what's playing in whichever frame it's in, else the first media there is. */
  private async seekMedia(tabId: string, wc: WebContents, seconds: number): Promise<void> {
    if (this.pip.activeTabId === tabId && (await this.pip.seekVideo(seconds))) return
    if (await this.runInFrames(wc, mediaSeekScript(seconds, false), true, true)) return
    await this.runInFrames(wc, mediaSeekScript(seconds, true), true, true)
  }

  private pauseTab(tabId: string): void {
    const wc = this.views.get(tabId)?.webContents
    if (wc) void this.runInFrames(wc, MEDIA_PAUSE_SCRIPT, false)
  }

  private pauseOthers(keepTabId: string): void {
    for (const tab of this.tabs) if (tab.audible && tab.media && !tab.muted && tab.id !== keepTabId) this.pauseTab(tab.id)
  }

  /**
   * Started something while another tab is still playing? Offer to pause the
   * rest, once per tab, so old videos don't keep talking over the new one.
   */
  private offerToPauseOthers(tabId: string): void {
    const behavior = this.settings.otherMedia
    if (this.tab(tabId)?.muted) return
    const others = this.tabs.filter((t) => t.audible && t.media && t.id !== tabId && !t.muted)
    if (behavior === 'nothing' || others.length === 0) return
    const names = others
      .map((t) => t.media?.title || t.title)
      .slice(0, 2)
      .join(', ')
    if (behavior === 'pause') {
      this.pauseOthers(tabId)
      this.toast({
        id: 'media-others',
        message: others.length === 1 ? 'Paused the other tab' : `Paused ${others.length} other tabs`,
        description: names,
        timeout: 3000
      })
      return
    }
    if (this.mediaTipShown.has(tabId)) return
    this.mediaTipShown.add(tabId)
    this.toast({
      id: 'media-others',
      message: others.length === 1 ? 'Another tab is still playing' : `${others.length} other tabs are playing`,
      description: names,
      action: { label: others.length === 1 ? 'Pause it' : 'Pause others', command: { type: 'media.pauseOthers', keepTabId: tabId } },
      timeout: 4000
    })
  }

  /** Whether any frame of a tab currently shows picture-in-picture (dev checks). */
  async isInPictureInPicture(tabId: string): Promise<boolean> {
    const wc = this.views.get(tabId)?.webContents
    if (!wc) return false
    for (const frame of wc.mainFrame.framesInSubtree) {
      try {
        if (await frame.executeJavaScript('!!document.pictureInPictureElement')) return true
      } catch {
        // ignore
      }
    }
    return false
  }

  /** Runs a script in every frame (videos are often in iframes), stopping at the first frame returning `stopOn`. */
  /** Play/pause from the media card or player: pauses what's playing in any frame (embedded players too), or resumes. */
  private async toggleMedia(tabId: string): Promise<void> {
    const wc = this.views.get(tabId)?.webContents
    if (!wc || wc.isDestroyed()) return
    if (this.pip.activeTabId === tabId && (await this.pip.toggleVideo())) return
    let paused = false
    for (const frame of wc.mainFrame.framesInSubtree) {
      try {
        if ((await frame.executeJavaScript(MEDIA_PAUSE_PLAYING_SCRIPT, true)) === 'paused') paused = true
      } catch {
        // Cross-origin or detached frames can refuse.
      }
    }
    if (!paused) await this.runInFrames(wc, MEDIA_RESUME_SCRIPT, true, 'playing')
  }

  private async runInFrames(wc: WebContents, script: string, userGesture: boolean, stopOn?: unknown): Promise<boolean> {
    if (wc.isDestroyed()) return false
    for (const frame of wc.mainFrame.framesInSubtree) {
      try {
        const result = await frame.executeJavaScript(script, userGesture)
        if (stopOn !== undefined && result === stopOn) return true
      } catch {
        // Cross-origin or detached frames can refuse; try the next one.
      }
    }
    return false
  }

  private clearActiveTab(): void {
    const previousId = this.activeTabId
    this.activeTabId = null
    this.syncAttachedViews()
    if (previousId) void this.autoPictureInPicture(previousId)
    const space = this.space(this.activeSpaceId)
    if (space) space.lastTabId = null
    this.broadcast()
    this.keepPromptWithItsTab()
  }

  /** Next tab after closing or unloading the active one: opener, then most recently used. */
  private pickNextTab(leaving: Tab): Tab | undefined {
    const candidates = this.visibleTabs().filter((t) => t.id !== leaving.id && (t.kind === 'normal' || t.loaded))
    const opener = this.tab(this.openers.get(leaving.id))
    if (opener && candidates.includes(opener)) return opener
    if (!this.settings.closeSelectsRecent) {
      const visible = this.visibleTabs()
      const index = visible.indexOf(leaving)
      const below = visible.slice(index + 1).find((t) => candidates.includes(t))
      const above = visible
        .slice(0, index)
        .reverse()
        .find((t) => candidates.includes(t))
      return below ?? above
    }
    return candidates.sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0]
  }

  private closeTab(id: string): void {
    const tab = this.tab(id)
    if (!tab) return
    if (tab.kind !== 'normal') {
      this.closePinned(tab)
      return
    }
    const wc = this.views.get(id)?.webContents
    if (!wc || wc.isDestroyed() || wc.isCrashed()) {
      this.closed.push({ ...tab, batch: ++this.closeBatch })
      return this.removeTab(tab)
    }
    // The page gets to run its beforeunload handler (and ask "Leave site?") before it closes.
    if (this.closingTabs.has(id)) return
    this.closingTabs.add(id)
    const finish = (): void => {
      clearTimeout(timer)
      if (!this.closingTabs.delete(id)) return
      const current = this.tab(id)
      if (!current) return
      this.closed.push({ ...current, batch: ++this.closeBatch })
      this.removeTab(current)
    }
    // 'close' is when the page agreed to close (Electron doesn't reliably run 'destroyed' listeners here).
    ;(wc as NodeJS.EventEmitter).once('close', finish)
    wc.once('destroyed', finish)
    // A page that doesn't answer (hung) closes anyway.
    const timer = setTimeout(() => {
      if (!this.closingTabs.has(id) || this.askingToLeave.has(id)) return
      finish()
    }, 1500)
    wc.close({ waitForBeforeUnload: true })
  }

  /** ⌘W on a pinned tab or Essential, following the "pinned close behaviour" setting. */
  private closePinned(tab: Tab): void {
    const behavior = this.settings.pinnedCloseBehavior
    const resetUrl = behavior.startsWith('reset') || behavior === 'reset'
    if (behavior === 'close' && tab.kind === 'pinned') return this.removeTab(tab)
    if (behavior === 'reset-unload-switch' || behavior === 'unload-switch') return this.unloadPinned(tab, resetUrl)
    if (behavior === 'reset') return this.resetPinned(tab.id, false)
    // reset-switch / switch: keep the page loaded but move away from it.
    if (resetUrl && tab.pinned) {
      Object.assign(tab, tab.pinned)
      void this.views
        .get(tab.id)
        ?.webContents.loadURL(tab.pinned.url)
        .catch(() => {})
    }
    if (this.activeTabId === tab.id) {
      const next = this.pickNextTab(tab)
      if (next) this.activateTab(next.id)
      else this.clearActiveTab()
    }
    this.broadcast()
  }

  private middleClick(id: string): void {
    const tab = this.tab(id)
    if (!tab) return
    if (tab.kind === 'normal') return this.closeTab(id)
    if (tab.kind === 'pinned' && !tab.loaded) {
      // Removes it, but ⇧⌘T brings it back.
      this.closed.push({ ...tab, batch: ++this.closeBatch })
      return this.removeTab(tab)
    }
    this.unloadPinned(tab, true)
  }

  hasTab(id: string): boolean {
    return !!this.tab(id)
  }

  /** Where the sidebar is on screen (docked, or peeking out in compact mode); null when hidden. */
  sidebarScreenRect(): Rectangle | null {
    if (this.win.isDestroyed()) return null
    const bounds = this.win.getContentBounds()
    const width = this.compact ? (this.peeking ? this.sidebarWidth + PEEK_AREA_EXTRA : 0) : this.sidebarWidth
    if (width === 0) return null
    const right = this.settings.sidebarPosition === 'right'
    return { x: right ? bounds.x + bounds.width - width : bounds.x, y: bounds.y, width, height: bounds.height }
  }

  /** The space this window is showing. */
  currentSpaceId(): string {
    return this.activeSpaceId
  }

  /** The space a tab is in (null for none). */
  spaceOfTab(id: string): string | null {
    return this.tab(id)?.spaceId ?? null
  }

  /**
   * Lets a tab go to another window (see adoptTab), as Chrome moves a dragged tab: its page keeps
   * running. This window stops listening to it and tracking it. Only normal tabs, not from private
   * windows (pinned tabs and Essentials belong to their space here).
   */
  releaseTab(id: string): MovingTab | null {
    const tab = this.tab(id)
    if (!tab || tab.kind !== 'normal' || this.kind === 'private') return null
    const view = this.views.get(id) ?? null
    if (this.pip?.activeTabId === id) this.pip.exit()
    this.docPips.get(id)?.close()
    // The page takes its DevTools along; this window stops keeping track of them.
    this.devtools.delete(id)
    const wasActive = this.activeTabId === id
    const splitSibling = this.splitOf(id)?.tabIds.find((other) => other !== id)
    this.leaveSplit(id)
    const next = wasActive ? (this.tab(splitSibling) ?? this.pickNextTab(tab)) : undefined
    const history = view ? null : (this.savedHistory.get(id) ?? null)
    this.unwire.get(id)?.()
    this.unwire.delete(id)
    if (view) {
      if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view)
      this.attached.delete(id)
      this.views.delete(id)
      this.tabByWebContents.delete(view.webContents.id)
      // The extensions layer tracks the page with this window; the new one adds it with its own.
      this.extensions?.apiFor(view.webContents.session)?.removeTab(view.webContents)
    }
    this.detachPinned(id)
    this.tabs = this.tabs.filter((t) => t !== tab)
    for (const map of [
      this.savedHistory,
      this.openers,
      this.mediaReadAt,
      this.unseenFor,
      this.revisits,
      this.typedIn,
      this.settledAt,
      this.captureFrames
    ])
      map.delete(id)
    for (const set of [this.mediaTipShown, this.nativePipTabs, this.updatedInBackground, this.hungTabs, this.autoDocPips, this.metaTried])
      set.delete(id)
    for (const space of this.spaces) if (space.lastTabId === id) space.lastTabId = null
    if (wasActive) {
      if (next) this.activateTab(next.id)
      else this.clearActiveTab()
    }
    this.syncAttachedViews()
    this.broadcast()
    return { tab, view, history }
  }

  /**
   * Takes a tab another window let go (see releaseTab) into a space here, at a drop target if there
   * is one, and shows it. Its page keeps running when the space has the same sign-ins; otherwise it
   * reloads in this space's (a page can't change sign-ins), keeping its back and forward pages.
   */
  adoptTab({ tab, view, history }: MovingTab, spaceId: string, target: DropTarget | null): void {
    tab.kind = 'normal'
    tab.pinned = null
    tab.spaceId = spaceId
    tab.discarded = false
    this.insertNormalTab(tab)
    if (history) this.savedHistory.set(tab.id, history)
    if (view && !isDeadView(view)) {
      const wc = view.webContents
      if (wc.session === this.sessionFor(tab)) {
        this.views.set(tab.id, view)
        this.tabByWebContents.set(wc.id, tab.id)
        view.setBorderRadius(this.settings.cornerRadius)
        this.wire(tab.id, wc)
        this.extensions?.apiFor(wc.session)?.addTab(wc, this.win)
        tab.loaded = true
      } else {
        const moved = this.historyOfPage(wc)
        if (moved) this.savedHistory.set(tab.id, moved)
        this.closedHere.add(wc)
        wc.close()
        tab.loaded = false
      }
    } else {
      tab.loaded = false
    }
    if (target && target.zone !== 'space') this.dropTab(tab.id, target)
    this.activateTab(tab.id)
    this.focusWindow()
    this.broadcast()
  }

  /** Files or links dropped on the sidebar: tabs where they were dropped, or in the tab they were dropped on. */
  private openDropped(urls: string[], target: DropTarget | null, ontoTabId?: string): void {
    const usable = urls.filter((url) => /^(https?|file):/i.test(url)).slice(0, 20)
    if (usable.length === 0) return
    // Not into an Easel (its page is Zepper's own): beside it, as new tabs.
    const onto = easelIdOf(this.tab(ontoTabId)?.url) ? undefined : this.tab(ontoTabId)
    let rest = usable
    if (onto) {
      void this.ensureView(onto)
        .webContents.loadURL(usable[0])
        .catch(() => {})
      this.activateTab(onto.id)
      rest = usable.slice(1)
    }
    let index = target && 'index' in target ? target.index : null
    for (const url of rest) {
      const tab = this.openTab(url, { background: true, spaceId: target?.spaceId })
      if (target && target.zone !== 'space') {
        this.dropTab(tab.id, index === null ? target : ({ ...target, index } as DropTarget))
        if (index !== null) index++
      }
    }
    if (!onto && rest.length > 0) {
      const first = this.tabs.find((t) => t.url === rest[0] && t.spaceId === (target?.spaceId ?? this.activeSpaceId))
      if (first) this.activateTab(first.id)
    }
    this.syncPinnedOrder()
    this.broadcast()
  }

  private removeTab(tab: Tab): void {
    const wasActive = this.activeTabId === tab.id
    // Closing a pane keeps the rest of its split on screen.
    const splitSibling = this.splitOf(tab.id)?.tabIds.find((id) => id !== tab.id)
    this.leaveSplit(tab.id)
    const next = wasActive ? (this.tab(splitSibling) ?? this.pickNextTab(tab)) : undefined
    this.destroyView(tab)
    this.savedHistory.delete(tab.id)
    this.detachPinned(tab.id)
    this.tabs = this.tabs.filter((t) => t !== tab)
    this.openers.delete(tab.id)
    this.mediaReadAt.delete(tab.id)
    this.mediaTipShown.delete(tab.id)
    this.nativePipTabs.delete(tab.id)
    // Reopen Closed Tab remembers the last batches, not every tab ever closed.
    if (this.closed.length > MAX_CLOSED) this.closed.splice(0, this.closed.length - MAX_CLOSED)
    for (const space of this.spaces) if (space.lastTabId === tab.id) space.lastTabId = null
    if (wasActive) {
      if (next) this.activateTab(next.id)
      else this.clearActiveTab()
    }
    this.broadcast()
    // A Little Window goes with its page.
    if (this.kind === 'little' && this.tabs.length === 0 && !this.win.isDestroyed()) this.win.close()
  }

  private unloadPinned(tab: Tab, reset: boolean): void {
    const wasActive = this.activeTabId === tab.id
    const next = wasActive ? this.pickNextTab(tab) : undefined
    this.destroyView(tab)
    tab.discarded = true
    if (reset && tab.pinned) Object.assign(tab, tab.pinned)
    if (wasActive) {
      if (next) this.activateTab(next.id)
      else this.clearActiveTab()
    }
    this.broadcast()
  }

  private unload(id: string): void {
    const tab = this.tab(id)
    if (!tab || !tab.loaded) return
    this.unloadPinned(tab, false)
  }

  private resetPinned(id: string, separate: boolean): void {
    const tab = this.tab(id)
    if (!tab?.pinned) return
    if (separate && stripHash(tab.url) !== stripHash(tab.pinned.url)) {
      this.openTab(tab.url, { spaceId: this.activeSpaceId, background: true })
    }
    Object.assign(tab, tab.pinned)
    const view = this.views.get(id)
    if (view) {
      view.webContents
        .loadURL(tab.pinned.url)
        .then(() => view.webContents.navigationHistory.clear())
        .catch(() => {})
    }
    this.activateTab(id)
  }

  private pin(id: string): void {
    const tab = this.tab(id)
    if (!tab || tab.kind !== 'normal') return
    tab.kind = 'pinned'
    tab.pinned = { url: tab.url, title: tab.title, favicon: tab.favicon }
    const space = this.space(tab.spaceId ?? '')
    if (space) {
      space.pinnedItems.push(tab.id)
      space.collapsedPins = false
    }
    this.syncPinnedOrder()
    this.broadcast()
  }

  private unpin(id: string): void {
    const tab = this.tab(id)
    if (!tab || tab.kind !== 'pinned') return
    tab.kind = 'normal'
    tab.pinned = null
    this.detachPinned(tab.id)
    this.moveToFront(tab)
    this.broadcast()
  }

  /** A space's Essentials, in order. */
  private essentialsOf(spaceId: string | null): Tab[] {
    return this.tabs.filter((t) => t.kind === 'essential' && t.spaceId === spaceId)
  }

  /**
   * Tabs brought over from another browser. Each window (or Arc space) becomes a space here: an Arc
   * space joins one with the same name, the first fills the space you're in when that's empty (a
   * fresh start) or is a window, and the rest get spaces of their own (sharing your sign-ins).
   * Pinned tabs and folders stay pinned, and Arc's favourites become this space's Essentials.
   * Tabs load when you open them.
   */
  importSession(session: ImportedSession, browserName: string): { tabs: number; spaces: number; routes?: number } {
    const current = this.space(this.activeSpaceId) ?? this.spaces[0]
    const empty = (space: Space): boolean => space.pinnedItems.length === 0 && !this.tabs.some((t) => t.spaceId === space.id)
    const startedEmpty = empty(current)
    let tabs = 0
    let spaces = 0
    session.groups.forEach((group, i) => {
      if (group.pinned.length + group.tabs.length === 0) return
      let space = group.name ? this.spaces.find((s) => s.name.toLowerCase() === group.name!.toLowerCase()) : undefined
      if (!space && i === 0 && (startedEmpty || !group.name)) {
        space = current
        if (group.name && startedEmpty) {
          current.name = group.name
          if (group.icon) current.icon = group.icon
        }
      }
      if (!space) {
        space = makeSpace(group.name ?? `${browserName} ${i + 1}`, group.icon ?? '🪟', DEFAULT_THEME, DEFAULT_PROFILE)
        this.spaces.push(space)
        spaces++
      }
      tabs += this.addImportedPinned(space, null, group.pinned)
      for (const page of group.tabs) {
        const tab = makeTab({ kind: 'normal', url: page.url, title: page.title, spaceId: space.id })
        this.tabs.push(tab)
        this.fillTabMeta(tab)
        tabs++
      }
    })
    const essentials = this.essentialsOf(current.id)
    for (const page of session.essentials) {
      if (essentials.length >= MAX_ESSENTIALS) break
      if (essentials.some((e) => (e.pinned?.url ?? e.url) === page.url)) continue
      const tab = makeTab({
        kind: 'essential',
        url: page.url,
        title: page.title,
        spaceId: current.id,
        pinned: { url: page.url, title: page.title, favicon: null }
      })
      this.tabs.push(tab)
      essentials.push(tab)
      tabs++
    }
    this.syncPinnedOrder()
    this.broadcast()
    // Arc's Air Traffic Control comes along, to the spaces its tabs just went to.
    const routes = browserName === 'Arc' ? this.importArcRoutes() : null
    return { tabs, spaces, ...(routes?.added ? { routes: routes.added } : {}) }
  }

  /**
   * Arc's Air Traffic Control routes, as Zepper's (Settings › Links): a route to one of Arc's spaces goes
   * to your space of the same name (as importing Arc's tabs names them). Routes Zepper already has, to
   * spaces you don't have, or by the app a link comes from are left out. Arc's "everything else" comes
   * too, unless you've chosen your own. null: Arc has no routes here.
   */
  importArcRoutes(): { added: number; left: number } | null {
    let arc: ReturnType<typeof readArcRouting>
    try {
      arc = readArcRouting()
    } catch {
      return null
    }
    if (!arc) return null
    const { routing, spaceNames } = arc
    const target = (to: ArcDestination): LinkTarget | null => {
      if (to.kind === 'little') return 'little'
      if (to.kind === 'recent') return 'window'
      const name = spaceNames.get(to.arcSpaceId)?.toLowerCase()
      const space = name ? this.spaces.find((s) => s.name.toLowerCase() === name) : undefined
      return space ? `space:${space.id}` : null
    }
    const have = this.settings.linkRoutes ?? []
    const known = new Set(have.map((r) => `${r.match}\n${r.text.toLowerCase()}`))
    const added: LinkRoute[] = []
    let left = routing.skipped
    for (const route of routing.routes) {
      const to = target(route.to)
      const key = `${route.match}\n${route.text.toLowerCase()}`
      if (!to || known.has(key)) {
        if (!to) left++
        continue
      }
      known.add(key)
      added.push({ id: randomUUID(), match: route.match, text: route.text, to })
    }
    const otherwise = routing.otherwise && target(routing.otherwise)
    const patch: Partial<Settings> = {}
    if (added.length) patch.linkRoutes = [...have, ...added]
    if (otherwise && (this.settings.otherLinksTo ?? 'window') === 'window') patch.otherLinksTo = otherwise
    if (Object.keys(patch).length) this.settingsStore.update(patch)
    return { added: added.length, left }
  }

  /** Settings › Links › Import from Arc: its routes, and what came of it. */
  private importArcRoutesNow(): void {
    const result = this.importArcRoutes()
    const message = !result
      ? 'Arc’s Air Traffic Control wasn’t found'
      : result.added
        ? `Brought over ${result.added} ${result.added === 1 ? 'route' : 'routes'} from Arc`
        : 'No new routes to bring over from Arc'
    const description = result?.left
      ? `${result.left} of Arc’s went to spaces you don’t have here, or by the app a link came from, which Zepper isn’t told.`
      : undefined
    this.toast({ id: 'arc-routes', message, ...(description ? { description } : {}), timeout: 6000 })
  }

  private addImportedPinned(space: Space, parent: Folder | null, items: ImportedItem[]): number {
    let count = 0
    for (const item of items) {
      if (isFolder(item)) {
        const folder: Folder = { id: randomUUID(), spaceId: space.id, name: item.title, collapsed: true, items: [] }
        this.folders.push(folder)
        ;(parent ? parent.items : space.pinnedItems).push(folder.id)
        count += this.addImportedPinned(space, folder, item.items)
      } else {
        const tab = makeTab({
          kind: 'pinned',
          url: item.url,
          title: item.title,
          spaceId: space.id,
          pinned: { url: item.url, title: item.title, favicon: null }
        })
        this.tabs.push(tab)
        ;(parent ? parent.items : space.pinnedItems).push(tab.id)
        count++
      }
    }
    return count
  }

  /**
   * Memory Saver, as Chrome and Brave do it: a tab out of sight for the mode's time (6, 4 or 2 hours)
   * gives back its memory, keeping its place, title and icon (with Chrome's inactive ring), and reloads
   * when you open it. That time only counts while you're at the Mac: the clock stops while it sleeps,
   * and time with the screen locked is left out, so coming back finds your tabs as you left them.
   * When the Mac runs short of memory, the tab you used least recently goes sooner.
   */
  private saveMemory(): void {
    const now = performance.now()
    const elapsed = now - this.memoryCheckedAt
    this.memoryCheckedAt = now
    if (!this.settings.memorySaver || this.windowClosed) return
    const counting = powerMonitor.getSystemIdleState(60) !== 'locked'
    const mode = MEMORY_SAVER_MODES[this.settings.memorySaverMode] ?? MEMORY_SAVER_MODES.balanced
    const present = new Set<string>()
    for (const tab of this.tabs) {
      present.add(tab.id)
      if (!tab.loaded || tab.id === this.activeTabId || this.attached.has(tab.id)) {
        this.unseenFor.delete(tab.id)
        continue
      }
      const unseen = (this.unseenFor.get(tab.id) ?? 0) + (counting ? elapsed : 0)
      this.unseenFor.set(tab.id, unseen)
      if (unseen >= mode.afterMs && !this.keepsLoaded(tab, mode.maxRevisits)) this.freeMemory(tab)
    }
    for (const map of [this.unseenFor, this.revisits, this.typedIn, this.settledAt, this.updatedInBackground]) {
      for (const id of map.keys()) if (!present.has(id)) map.delete(id)
    }
    void this.relieveMemoryPressure()
  }

  /**
   * Auto archive (Settings › Tabs; off unless you turn it on), as in Arc: unpinned tabs you haven't
   * opened for the time you chose close, into History's Archived Tabs, where opening one brings it back
   * where it was. Tabs you're looking at, playing (or lately), in a call or floating, capturing, with
   * DevTools open or holding typing that hasn't been sent stay. Private windows keep no archive.
   */
  private autoArchive(): void {
    if (!this.settings.autoArchive || this.kind === 'private' || this.windowClosed) return
    const hours = this.settings.autoArchiveHours > 0 ? this.settings.autoArchiveHours : 12
    const before = Date.now() - hours * 3_600_000
    const archiving = this.tabs.filter(
      (tab) =>
        tab.kind === 'normal' &&
        tab.lastActiveAt < before &&
        tab.id !== this.activeTabId &&
        !this.attached.has(tab.id) &&
        !this.splitOf(tab.id) &&
        !(tab.loaded && this.keepsLoaded(tab, Infinity, true))
    )
    if (archiving.length === 0) return
    const archivedAt = Date.now()
    this.hub.archive.add(
      archiving.map((tab) => ({ id: tab.id, url: tab.url, title: tab.title, favicon: tab.favicon, spaceId: tab.spaceId, archivedAt }))
    )
    for (const tab of archiving) this.removeTab(tab)
    this.broadcast()
    const span =
      hours === 12 ? '12 hours' : hours === 24 ? 'a day' : hours === 168 ? 'a week' : hours === 720 ? '30 days' : `${hours} hours`
    this.toast({
      id: 'archived',
      message: `Archived ${archiving.length} ${archiving.length === 1 ? 'tab' : 'tabs'}`,
      description: `Not opened in ${span}`,
      action: { label: 'Show', command: { type: 'ui.openArchive' } },
      timeout: 6000
    })
  }

  /** Opens an archived tab again, in its space if this window has it, and takes it out of the archive. */
  private restoreArchived(id: string): void {
    const entry = this.hub.archive.take(id)
    if (!entry) return
    const spaceId = entry.spaceId && this.space(entry.spaceId) ? entry.spaceId : this.activeSpaceId
    const tab = makeTab({ kind: 'normal', url: entry.url, title: entry.title, favicon: entry.favicon, spaceId })
    this.insertNormalTab(tab)
    this.activateTab(tab.id)
  }

  /**
   * Tabs Memory Saver leaves alone, as Chrome does: pinned ones, ones playing (or lately), in a call or
   * floating, capturing, with DevTools open, or holding typing that hasn't been sent. On a timer (not
   * when memory is short, `urgent`), also ones you keep coming back to, ones allowed to send you
   * notifications, and ones that changed their title or icon out of sight.
   */
  private keepsLoaded(tab: Tab, maxRevisits: number, urgent = false): boolean {
    const wc = this.views.get(tab.id)?.webContents
    if (!wc || wc.isDestroyed()) return true
    const url = wc.getURL()
    const notifies = /^https?:/.test(url) && this.permissionsOf(wc.session).get(originOf(url), 'notifications') === 'allow'
    return (
      (!urgent && ((this.revisits.get(tab.id) ?? 0) > maxRevisits || notifies || this.updatedInBackground.has(tab.id))) ||
      tab.pinned !== null ||
      tab.audible ||
      Date.now() - tab.audibleAt < RECENTLY_AUDIBLE_MS ||
      !!tab.capture ||
      this.pip.activeTabId === tab.id ||
      this.docPips.has(tab.id) ||
      this.nativePipTabs.has(tab.id) ||
      this.typedIn.has(tab.id) ||
      wc.isDevToolsOpened()
    )
  }

  /**
   * Unloads a tab for Memory Saver. Its page closes itself first, running its closing code like a tab
   * you close (sites save a login or a draft then); one that asks to stay ("Leave site?") stays loaded.
   */
  private freeMemory(tab: Tab): void {
    const view = this.views.get(tab.id)
    if (!view || this.freeing.has(tab.id)) return
    this.freeing.add(tab.id)
    this.rememberHistory(tab.id)
    void this.closeGently(view.webContents, false).then((closed) => {
      this.freeing.delete(tab.id)
      if (!closed || this.views.get(tab.id) !== view) return
      this.destroyView(tab)
      tab.discarded = true
      this.unseenFor.delete(tab.id)
      this.updatedInBackground.delete(tab.id)
      // Opened again while it was closing: load it again.
      if (tab.id === this.activeTabId || this.attached.has(tab.id)) this.activateTab(tab.id, { keepRecency: true })
      this.broadcast()
    })
  }

  /**
   * Closes a page the way Chrome closes a tab: it runs its own closing code (beforeunload, pagehide,
   * unload) before it goes, which is where some sites save what they need for next time. Resolves
   * true once it has closed. A page asking "Leave site?" is left when `leaveIfAsked` (closing the
   * window, quitting) and otherwise stays (false); a page that doesn't answer is closed regardless
   * when leaving.
   */
  private closeGently(wc: WebContents | undefined, leaveIfAsked: boolean): Promise<boolean> {
    // (A view whose page is gone has none.)
    if (!wc || wc.isDestroyed()) return Promise.resolve(true)
    return new Promise((resolve) => {
      let done = false
      const finish = (closed: boolean): void => {
        if (done) return
        done = true
        clearTimeout(timer)
        this.closingGently.delete(wc.id)
        resolve(closed)
      }
      this.closingGently.set(wc.id, { leave: leaveIfAsked, stayed: () => finish(false) })
      this.closedHere.add(wc)
      // 'close' is when the page agreed to close (Electron doesn't reliably run 'destroyed' listeners then).
      ;(wc as NodeJS.EventEmitter).once('close', () => finish(true))
      wc.once('destroyed', () => finish(true))
      const timer = setTimeout(() => {
        if (leaveIfAsked && !wc.isDestroyed()) wc.close()
        finish(leaveIfAsked)
      }, CLOSE_PAGE_TIMEOUT_MS)
      wc.close({ waitForBeforeUnload: true })
    })
  }

  /** The window is closing or Zepper is quitting: every page closes itself first (see closeGently). */
  async closePagesGently(): Promise<void> {
    if (this.pagesClosed) return
    // However that goes, the window (or Zepper) closes afterwards, and doesn't wait more than a few seconds.
    try {
      for (const id of this.views.keys()) this.rememberHistory(id)
      this.persistNow()
      const closing = Promise.all([...this.views.values()].map((view) => this.closeGently(view.webContents, true)))
      await Promise.race([closing, new Promise((resolve) => setTimeout(resolve, CLOSE_PAGES_DEADLINE_MS))])
    } catch (error) {
      console.warn('[close] pages did not close gently', error)
    } finally {
      this.pagesClosed = true
    }
  }

  /** The Mac is short of memory: the tab you used least recently (out of sight a while) unloads now. */
  private async relieveMemoryPressure(): Promise<void> {
    if ((await memoryPressure()) < CRITICAL_MEMORY_PRESSURE || this.windowClosed) return
    const tab = this.tabs
      .filter(
        (t) =>
          t.loaded &&
          t.id !== this.activeTabId &&
          !this.attached.has(t.id) &&
          (this.unseenFor.get(t.id) ?? 0) >= RECENTLY_SEEN_MS &&
          !this.keepsLoaded(t, Infinity, true)
      )
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt)[0]
    if (tab) this.freeMemory(tab)
  }

  /**
   * A tab that hasn't been opened shows its address and a globe; this fetches just its title and icon
   * (the start of the page, with the tab's sign-ins), without loading it, so nothing plays.
   */
  private fillTabMeta(tab: Tab): void {
    const needs = !tab.loaded && /^https?:/.test(tab.url) && (!tab.title || tab.title === tab.url || !tab.favicon)
    if (!needs || this.metaTried.has(tab.id)) return
    this.metaTried.add(tab.id)
    this.metaQueue.push(tab.id)
    this.nextTabMeta()
  }

  private nextTabMeta(): void {
    while (this.metaFetching < META_FETCHES && this.metaQueue.length > 0) {
      const tab = this.tab(this.metaQueue.shift())
      if (!tab || tab.loaded) continue
      this.metaFetching++
      const url = tab.url
      void fetchPageMeta(this.sessionFor(tab), url).then((meta) => {
        this.metaFetching--
        // Opened (or gone somewhere else) meanwhile: the page itself says.
        if (meta && !tab.loaded && tab.url === url && this.tab(tab.id)) {
          if (meta.title && (!tab.title || tab.title === tab.url)) tab.title = meta.title
          if (meta.favicon && !tab.favicon) tab.favicon = meta.favicon
          this.broadcast()
        }
        this.nextTabMeta()
      })
    }
  }

  /** An Essential's own icon (only Essentials have one). */
  private setEmoji(id: string, emoji: string | null): void {
    const tab = this.tab(id)
    if (!tab || tab.kind !== 'essential') return
    tab.emoji = emoji?.trim() || null
    this.broadcast()
  }

  private addEssential(id: string): void {
    const tab = this.tab(id)
    if (!tab || tab.kind === 'essential') return
    const spaceId = tab.spaceId ?? this.activeSpaceId
    if (this.essentialsOf(spaceId).length >= MAX_ESSENTIALS) {
      this.toast({ id: 'essentials-full', message: 'Essentials are full', description: `A space can keep up to ${MAX_ESSENTIALS}.` })
      return
    }
    this.detachPinned(tab.id)
    tab.kind = 'essential'
    tab.spaceId = spaceId
    tab.pinned ??= { url: tab.url, title: tab.title, favicon: tab.favicon }
    this.moveToEnd(tab)
    this.rehome(tab)
    this.broadcast()
  }

  private removeEssential(id: string): void {
    const tab = this.tab(id)
    if (!tab || tab.kind !== 'essential') return
    tab.kind = 'normal'
    tab.spaceId ??= this.activeSpaceId
    tab.pinned = null
    this.moveToFront(tab)
    this.rehome(tab)
    this.broadcast()
  }

  private moveTabToSpace(id: string, spaceId: string): void {
    const tab = this.tab(id)
    if (!tab || !this.canMoveTo(tab, spaceId)) return
    this.setTabSpace(tab, spaceId)
    this.rehome(tab)
    this.activateTab(tab.id)
  }

  // ---------------------------------------------------------------------------
  // Pinned area tree (folders) and drag and drop
  //
  // A space's pinned area is a tree: space.pinnedItems and each folder's items hold tab and
  // folder ids in order. this.tabs keeps pinned tabs in the same (flattened) order, so code
  // that walks tabs in sidebar order works unchanged.

  private folder(id: string | null | undefined): Folder | undefined {
    return id ? this.folders.find((f) => f.id === id) : undefined
  }

  /** The list holding an item in a pinned tree, and where. */
  private containerOf(id: string): { list: string[]; index: number } | undefined {
    for (const list of [...this.spaces.map((s) => s.pinnedItems), ...this.folders.map((f) => f.items)]) {
      const index = list.indexOf(id)
      if (index >= 0) return { list, index }
    }
    return undefined
  }

  private detachPinned(id: string): void {
    const at = this.containerOf(id)
    if (at) at.list.splice(at.index, 1)
  }

  /** Folder ids inside a folder, at any depth. */
  private subfolders(folderId: string): string[] {
    const folder = this.folder(folderId)
    if (!folder) return []
    return folder.items.filter((id) => this.folder(id)).flatMap((id) => [id, ...this.subfolders(id)])
  }

  /** Pinned tab ids under a list, in order (folders expanded). */
  private flattenPinned(items: string[]): string[] {
    return items.flatMap((id) => (this.folder(id) ? this.flattenPinned(this.folder(id)!.items) : [id]))
  }

  /** Keeps this.tabs' pinned tabs in tree order. */
  private syncPinnedOrder(): void {
    const order = new Map(this.spaces.flatMap((s) => this.flattenPinned(s.pinnedItems)).map((id, i) => [id, i]))
    const pinned = this.tabs.filter((t) => t.kind === 'pinned').sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9))
    let next = 0
    this.tabs = this.tabs.map((t) => (t.kind === 'pinned' ? pinned[next++] : t))
  }

  /** Repairs the trees: every pinned tab listed once in its own space, nothing else listed. */
  private normalizePinned(): void {
    const seen = new Set<string>()
    const clean = (items: string[], spaceId: string): string[] =>
      items.filter((id) => {
        if (seen.has(id)) return false
        const tab = this.tab(id)
        const folder = this.folder(id)
        const ok = (tab?.kind === 'pinned' && tab.spaceId === spaceId) || folder?.spaceId === spaceId
        if (ok) seen.add(id)
        return ok
      })
    for (const space of this.spaces) space.pinnedItems = clean(space.pinnedItems ?? [], space.id)
    for (const folder of this.folders) folder.items = clean(folder.items, folder.spaceId)
    // Folders nobody contains go back to their space's top level.
    for (const folder of this.folders) {
      if (!seen.has(folder.id)) {
        this.space(folder.spaceId)?.pinnedItems.push(folder.id)
        seen.add(folder.id)
      }
    }
    for (const tab of this.tabs) {
      if (tab.kind === 'pinned' && !seen.has(tab.id)) this.space(tab.spaceId ?? '')?.pinnedItems.push(tab.id)
    }
    this.syncPinnedOrder()
  }

  /** Moves a tab to another space, keeping it pinned (at the end of that space's pinned area) or normal. */
  /** An Essential can move to another space only if that space's Essentials have room. */
  private canMoveTo(tab: Tab, spaceId: string): boolean {
    if (tab.kind !== 'essential' || this.essentialsOf(spaceId).length < MAX_ESSENTIALS) return true
    this.toast({ id: 'essentials-full', message: 'Essentials are full there', description: `A space can keep up to ${MAX_ESSENTIALS}.` })
    return false
  }

  private setTabSpace(tab: Tab, spaceId: string): void {
    if (tab.spaceId === spaceId) return
    tab.spaceId = spaceId
    if (tab.kind === 'pinned') {
      this.detachPinned(tab.id)
      this.space(spaceId)?.pinnedItems.push(tab.id)
      this.syncPinnedOrder()
    } else {
      this.moveToFront(tab)
    }
  }

  /** A tab or folder dropped somewhere in the sidebar (drag and drop). */
  private dropItem(item: { kind: 'tab' | 'folder'; id: string }, target: DropTarget): void {
    // A tab from another window's sidebar moves here, still running.
    if (item.kind === 'tab' && !this.tab(item.id)) return this.hub.moveTab(item.id, this, target)
    if (item.kind === 'folder') this.dropFolder(item.id, target)
    else this.dropTab(item.id, target)
    this.syncPinnedOrder()
    this.broadcast()
  }

  private dropTab(id: string, target: DropTarget): void {
    const tab = this.tab(id)
    if (!tab) return
    if (target.zone === 'space') {
      if (tab.spaceId === target.spaceId || !this.canMoveTo(tab, target.spaceId)) return
      // The tab you're on leaves this space, so another of its tabs takes its place.
      if (this.activeTabId === tab.id) {
        const next = this.pickNextTab(tab)
        if (next && next.spaceId === tab.spaceId) this.activateTab(next.id)
        else this.clearActiveTab()
      }
      this.setTabSpace(tab, target.spaceId)
      this.rehome(tab)
      const space = this.space(target.spaceId)
      if (space)
        this.toast({
          id: 'moved-to-space',
          message: `Moved to ${space.name}`,
          description: tab.title,
          action: { label: 'Switch', command: { type: 'space.switch', spaceId: space.id } }
        })
      return
    }
    if (target.zone === 'essentials') {
      const essentials = this.essentialsOf(target.spaceId)
      if (!essentials.includes(tab) && essentials.length >= MAX_ESSENTIALS) {
        this.toast({ id: 'essentials-full', message: 'Essentials are full', description: `A space can keep up to ${MAX_ESSENTIALS}.` })
        return
      }
      this.detachPinned(id)
      tab.kind = 'essential'
      tab.spaceId = target.spaceId
      tab.pinned ??= { url: tab.url, title: tab.title, favicon: tab.favicon }
      this.placeInList(tab, essentials, target.index)
      this.rehome(tab)
      return
    }
    if (target.zone === 'pinned') {
      if (!this.space(target.spaceId) || (target.parentId && this.folder(target.parentId)?.spaceId !== target.spaceId)) return
      const list = target.parentId ? this.folder(target.parentId)!.items : this.space(target.spaceId)!.pinnedItems
      const was = this.containerOf(id)
      let index = target.index
      if (was && was.list === list && was.index < index) index--
      this.detachPinned(id)
      tab.kind = 'pinned'
      tab.pinned ??= { url: tab.url, title: tab.title, favicon: tab.favicon }
      tab.spaceId = target.spaceId
      list.splice(Math.max(0, Math.min(index, list.length)), 0, id)
      this.rehome(tab)
      return
    }
    // A space's normal tabs, at a position.
    const normals = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === target.spaceId)
    this.detachPinned(id)
    tab.kind = 'normal'
    tab.pinned = null
    tab.spaceId = target.spaceId
    this.placeInList(tab, normals, target.index)
    this.rehome(tab)
  }

  /** Puts a tab at a position among a group of tabs (Essentials, or a space's normal tabs) in this.tabs. */
  private placeInList(tab: Tab, group: Tab[], index: number): void {
    const others = group.filter((t) => t !== tab)
    const wasAt = group.indexOf(tab)
    const at = Math.max(0, Math.min(wasAt >= 0 && wasAt < index ? index - 1 : index, others.length))
    const rest = this.tabs.filter((t) => t !== tab)
    const before = others[at]
    if (before) rest.splice(rest.indexOf(before), 0, tab)
    else if (others.length > 0) rest.splice(rest.indexOf(others[others.length - 1]) + 1, 0, tab)
    else rest.push(tab)
    this.tabs = rest
  }

  private dropFolder(id: string, target: DropTarget): void {
    const folder = this.folder(id)
    if (!folder || target.zone === 'essentials' || target.zone === 'normal') return
    const spaceId = target.spaceId
    const parentId = target.zone === 'pinned' ? target.parentId : null
    // A folder can't go inside itself.
    if (parentId && (parentId === id || this.subfolders(id).includes(parentId))) return
    const space = this.space(spaceId)
    const parent = this.folder(parentId)
    if (!space || (parentId && parent?.spaceId !== spaceId)) return
    const list = parent ? parent.items : space.pinnedItems
    const was = this.containerOf(id)
    let index = target.zone === 'pinned' ? target.index : list.length
    if (was && was.list === list && was.index < index) index--
    this.detachPinned(id)
    list.splice(Math.max(0, Math.min(index, list.length)), 0, id)
    if (folder.spaceId !== spaceId) {
      // Everything inside moves to the new space (and its sign-ins) too.
      for (const fid of [id, ...this.subfolders(id)]) this.folder(fid)!.spaceId = spaceId
      for (const tabId of this.flattenPinned(folder.items)) {
        const tab = this.tab(tabId)
        if (!tab) continue
        tab.spaceId = spaceId
        this.rehome(tab)
      }
    }
  }

  /** The space's normal tabs among `ids` (they may have moved or closed since the suggestion). */
  private staleTabs(spaceId: string, ids: string[]): Tab[] {
    return ids.flatMap((id) => {
      const tab = this.tab(id)
      return tab && tab.kind === 'normal' && tab.spaceId === spaceId && tab.id !== this.activeTabId ? [tab] : []
    })
  }

  /** Closes tabs you haven't opened lately, as one batch: a single ⇧⌘T brings them all back. */
  private closeStale(spaceId: string, ids: string[]): void {
    const tabs = this.staleTabs(spaceId, ids)
    if (tabs.length === 0) return
    const batch = ++this.closeBatch
    for (const tab of tabs) {
      this.closed.push({ ...tab, batch })
      this.removeTab(tab)
    }
    this.toast({
      id: 'stale',
      message: `Closed ${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}`,
      action: { label: 'Undo', command: { type: 'tab.reopenClosed' } },
      timeout: 6000
    })
  }

  /** Sets tabs you haven't opened lately aside in a dated folder in the pinned area. */
  private folderStale(spaceId: string, ids: string[]): void {
    const space = this.space(spaceId)
    const tabs = this.staleTabs(spaceId, ids)
    if (!space || tabs.length === 0) return
    const name = `Set aside ${new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date())}`
    const folder: Folder = { id: randomUUID(), spaceId, name, collapsed: true, items: [] }
    this.folders.push(folder)
    space.pinnedItems.push(folder.id)
    for (const tab of tabs) this.dropTab(tab.id, { zone: 'pinned', spaceId, parentId: folder.id, index: folder.items.length })
    this.syncPinnedOrder()
    this.broadcast()
    this.toast({ id: 'stale', message: `Moved ${tabs.length} tabs to “${name}”`, timeout: 4000 })
  }

  /** Tidy Tabs: related normal tabs go into named folders in the pinned area, with Undo. */
  private async tidySpace(spaceId: string): Promise<void> {
    const space = this.space(spaceId)
    const normals = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === spaceId)
    if (!space || normals.length < 3 || this.tidying) return
    this.tidying = true
    const ai = this.hub.tidy.kind === 'ai' && this.settings.aiFeatures
    this.toast({ id: 'tidy', message: ai ? 'Tidying with Apple Intelligence…' : 'Tidying by site…', timeout: 30_000 })
    try {
      const groups = await tidyGroups(
        normals.map((t) => ({ title: t.title, url: t.url })),
        this.settings.aiFeatures
      )
      if (this.win.isDestroyed() || !this.space(spaceId)) return
      // Tabs closed or moved meanwhile are left out.
      const usable = groups
        .map((g) => ({
          name: g.name,
          tabs: g.tabs.map((i) => normals[i]).filter((t) => this.tab(t.id)?.kind === 'normal' && t.spaceId === spaceId)
        }))
        .filter((g) => g.tabs.length >= 2)
      if (usable.length === 0) {
        this.toast({ id: 'tidy', message: 'Nothing to tidy', description: 'These tabs don’t have much in common.', timeout: 3000 })
        return
      }
      const before = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === spaceId).map((t) => t.id)
      const folders: string[] = []
      for (const group of usable) {
        const folder: Folder = { id: randomUUID(), spaceId, name: group.name, collapsed: false, items: [] }
        this.folders.push(folder)
        space.pinnedItems.push(folder.id)
        folders.push(folder.id)
        for (const tab of group.tabs) this.dropTab(tab.id, { zone: 'pinned', spaceId, parentId: folder.id, index: folder.items.length })
      }
      space.collapsedPins = false
      this.syncPinnedOrder()
      this.broadcast()
      const token = ++this.tidySeq
      this.lastTidy = { token, spaceId, folders, tabs: usable.flatMap((g) => g.tabs.map((t) => t.id)), before }
      const moved = this.lastTidy.tabs.length
      this.toast({
        id: 'tidy',
        message: `Tidied ${moved} tabs into ${usable.length} ${usable.length === 1 ? 'folder' : 'folders'}`,
        description: usable.map((g) => g.name).join(', '),
        action: { label: 'Undo', command: { type: 'space.untidy', token } },
        timeout: 8000
      })
    } finally {
      this.tidying = false
    }
  }

  /** Undoes the last Tidy: its tabs go back among the normal tabs, in their old order, and its folders go. */
  private untidy(token: number): void {
    const last = this.lastTidy
    if (!last || last.token !== token) return
    this.lastTidy = null
    for (const tabId of last.tabs) {
      const tab = this.tab(tabId)
      // Only tabs still inside a Tidy folder; anything moved since stays where you put it.
      const at = this.containerOf(tabId)
      if (!tab || tab.kind !== 'pinned' || !last.folders.some((f) => this.folder(f)?.items === at?.list)) continue
      this.detachPinned(tabId)
      tab.kind = 'normal'
      tab.pinned = null
      tab.spaceId = last.spaceId
    }
    // Folders left empty go; anything you added to one stays pinned in its place.
    for (const folderId of last.folders) {
      const folder = this.folder(folderId)
      if (folder) this.removeFolder(folderId, false)
    }
    const order = new Map(last.before.map((id, i) => [id, i]))
    const rank = (t: Tab): number => order.get(t.id) ?? last.before.length
    const sorted = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === last.spaceId).sort((a, b) => rank(a) - rank(b))
    let next = 0
    this.tabs = this.tabs.map((t) => (t.kind === 'normal' && t.spaceId === last.spaceId ? sorted[next++] : t))
    this.syncPinnedOrder()
    this.broadcast()
    this.toast({ id: 'tidy', message: 'Tidy undone', timeout: 2000 })
  }

  private createFolder(spaceId: string, parentId: string | null, tabIds: string[] = []): void {
    const space = this.space(spaceId)
    const parent = this.folder(parentId)
    if (!space || (parentId && parent?.spaceId !== spaceId)) return
    const folder: Folder = { id: randomUUID(), spaceId, name: 'New Folder', collapsed: false, items: [] }
    this.folders.push(folder)
    ;(parent ? parent.items : space.pinnedItems).push(folder.id)
    for (const tabId of tabIds) this.dropTab(tabId, { zone: 'pinned', spaceId, parentId: folder.id, index: folder.items.length })
    space.collapsedPins = false
    this.syncPinnedOrder()
    this.broadcast()
    this.emitToSidebars({ type: 'folder.startRename', folderId: folder.id })
  }

  private updateFolder(id: string, patch: { name?: string; collapsed?: boolean }): void {
    const folder = this.folder(id)
    if (!folder) return
    if (patch.name !== undefined) folder.name = patch.name.trim() || folder.name
    if (patch.collapsed !== undefined) folder.collapsed = patch.collapsed
    this.broadcast()
  }

  /** Removes a folder; its tabs and folders take its place, or close with it. */
  private removeFolder(id: string, closeTabs: boolean): void {
    const folder = this.folder(id)
    const at = this.containerOf(id)
    if (!folder || !at) return
    if (closeTabs) {
      for (const tabId of this.flattenPinned(folder.items)) {
        const tab = this.tab(tabId)
        if (tab) this.removeTab(tab)
      }
      const gone = new Set([id, ...this.subfolders(id)])
      this.folders = this.folders.filter((f) => !gone.has(f.id))
      this.detachPinned(id)
    } else {
      at.list.splice(at.index, 1, ...folder.items)
      this.folders = this.folders.filter((f) => f.id !== id)
    }
    this.syncPinnedOrder()
    this.broadcast()
  }

  private folderContextMenu(id: string): void {
    const folder = this.folder(id)
    if (!folder) return
    const count = this.flattenPinned(folder.items).length
    this.popup([
      { label: 'Rename Folder', click: () => this.emitToSidebars({ type: 'folder.startRename', folderId: id }) },
      { label: 'New Folder Inside', click: () => this.createFolder(folder.spaceId, id) },
      { label: folder.collapsed ? 'Expand' : 'Collapse', click: () => this.updateFolder(id, { collapsed: !folder.collapsed }) },
      { type: 'separator' },
      { label: 'Ungroup (Keep Tabs)', click: () => this.removeFolder(id, false) },
      {
        label: count > 0 ? `Delete Folder and ${count} ${count === 1 ? 'Tab' : 'Tabs'}` : 'Delete Folder',
        click: () => this.removeFolder(id, true)
      }
    ])
  }

  /** "Add to Folder ▸" for a tab's context menu. */
  private folderMenuItems(tab: Tab): MenuItemConstructorOptions[] {
    if (tab.kind === 'essential' || !tab.spaceId) return []
    const spaceId = tab.spaceId
    const label = (folder: Folder): string => {
      const path: string[] = [folder.name]
      let parent = this.folders.find((f) => f.items.includes(folder.id))
      while (parent) {
        path.unshift(parent.name)
        parent = this.folders.find((f) => f.items.includes(parent!.id))
      }
      return path.join(' › ')
    }
    const current = this.folders.find((f) => f.items.includes(tab.id))
    const targets = this.folders.filter((f) => f.spaceId === spaceId && f !== current)
    return [
      {
        label: 'Add to Folder',
        submenu: [
          { label: 'New Folder', click: () => this.createFolder(spaceId, null, [tab.id]) },
          ...(targets.length > 0 ? [{ type: 'separator' } as MenuItemConstructorOptions] : []),
          ...targets.map((f) => ({
            label: label(f),
            click: () => this.dropItem({ kind: 'tab', id: tab.id }, { zone: 'pinned', spaceId, parentId: f.id, index: f.items.length })
          }))
        ]
      },
      ...(current
        ? [
            {
              label: 'Remove from Folder',
              click: () =>
                this.dropItem(
                  { kind: 'tab', id: tab.id },
                  { zone: 'pinned', spaceId, parentId: null, index: this.space(spaceId)!.pinnedItems.length }
                )
            }
          ]
        : [])
    ]
  }

  private moveToEnd(tab: Tab): void {
    this.tabs = [...this.tabs.filter((t) => t !== tab), tab]
  }

  private moveToFront(tab: Tab): void {
    this.tabs = [tab, ...this.tabs.filter((t) => t !== tab)]
  }

  private toggleMute(id: string): void {
    const tab = this.tab(id)
    const wc = this.views.get(id)?.webContents
    if (!tab || !wc) return
    tab.muted = !tab.muted
    wc.setAudioMuted(tab.muted)
    this.broadcast()
  }

  private clearTabs(spaceId: string): void {
    const inSpace = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === spaceId)
    const safe = inSpace.filter((t) => t.id !== this.activeTabId && !t.audible)
    this.closeTogether(safe.length > 0 ? safe : inSpace)
  }

  /**
   * The menu beside Clear: close all of a space's unpinned tabs, those above or below the one you're on,
   * those you haven't opened in a day, 3 days or a week (each when there are some), or those unloaded to
   * save memory. Tabs playing sound or in split view stay unless you pick them by where they are.
   */
  private clearMenu(spaceId: string, anchor: Rect): void {
    const normal = this.tabs.filter((t) => t.kind === 'normal' && t.spaceId === spaceId)
    const current = normal.findIndex((t) => t.id === this.activeTabId)
    const above = current > 0 ? normal.slice(0, current) : []
    const below = current >= 0 ? normal.slice(current + 1) : []
    const idle = normal.filter((t) => t.id !== this.activeTabId && !t.audible && !this.splitOf(t.id))
    const now = Date.now()
    const unused = (days: number): Tab[] => idle.filter((t) => now - t.lastActiveAt > days * 86_400_000)
    const unloaded = idle.filter((t) => t.discarded)
    const item = (label: string, tabs: Tab[]): MenuItemConstructorOptions => ({
      label: tabs.length ? `${label} (${tabs.length})` : label,
      enabled: tabs.length > 0,
      click: () => this.closeTogether(tabs)
    })
    const items: MenuItemConstructorOptions[] = [
      { label: 'Close All Unpinned Tabs', enabled: normal.length > 0, click: () => this.clearTabs(spaceId) },
      { type: 'separator' },
      item('Close Tabs Above', above),
      item('Close Tabs Below', below)
    ]
    const ages = (
      [
        [1, 'a Day'],
        [3, '3 Days'],
        [7, 'a Week']
      ] as const
    )
      .map(([days, span]) => ({ span, tabs: unused(days) }))
      .filter(({ tabs }) => tabs.length > 0)
    if (ages.length) items.push({ type: 'separator' }, ...ages.map(({ span, tabs }) => item(`Close Tabs Not Opened in ${span}`, tabs)))
    if (unloaded.length) items.push({ type: 'separator' }, item('Close Unloaded Tabs', unloaded))
    if (this.kind !== 'private') {
      items.push({ type: 'separator' }, { label: 'Archived Tabs…', click: () => this.handle({ type: 'ui.openArchive' }) })
    }
    this.popup(items, anchor)
  }

  /** Closes tabs together: ⇧⌘T, or the toast's Undo, brings them all back. */
  private closeTogether(closing: Tab[]): void {
    if (closing.length === 0) return
    const batch = ++this.closeBatch
    for (const tab of closing) {
      this.closed.push({ ...tab, batch })
      this.removeTab(tab)
    }
    this.toast({
      id: 'tabs-cleared',
      message: closing.length === 1 ? 'Tab closed' : `${closing.length} tabs closed`,
      description: 'Press ⌘⇧T to bring them back',
      action: { label: 'Undo', command: { type: 'tab.reopenClosed' } },
      timeout: 4000
    })
  }

  private reopenClosed(): void {
    const last = this.closed.at(-1)
    if (!last) return
    const batch = this.closed.filter((c) => c.batch === last.batch)
    this.closed = this.closed.filter((c) => c.batch !== last.batch)
    let reopened: Tab | undefined
    for (const entry of batch.reverse()) {
      const spaceId = this.space(entry.spaceId ?? '') ? entry.spaceId! : this.activeSpaceId
      reopened = makeTab({ kind: 'normal', url: entry.url, title: entry.title, favicon: entry.favicon, spaceId })
      this.insertNormalTab(reopened)
    }
    if (reopened) this.activateTab(reopened.id)
  }

  /** Selects the Nth visible tab (1-based); 9 always means the last one. */
  selectTabIndex(n: number): void {
    const visible = this.visibleTabs()
    const tab = n === 9 ? visible.at(-1) : visible[n - 1]
    if (tab) this.activateTab(tab.id)
  }

  /**
   * ⌃Tab like Arc: jump to the most recently used tab; pressing Tab again
   * while Control is held walks further back. Releasing Control commits.
   */
  cycleRecent(direction: 1 | -1): void {
    if (!this.recentCycle) {
      const order = this.visibleTabs()
        .filter((t) => t.kind === 'normal' || t.loaded)
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
        .map((t) => t.id)
      if (order.length < 2) return
      this.recentCycle = { order, index: 0, timer: null }
    }
    const cycle = this.recentCycle
    cycle.index = (cycle.index + direction + cycle.order.length) % cycle.order.length
    this.activateTab(cycle.order[cycle.index], { keepRecency: true })
    if (cycle.timer) clearTimeout(cycle.timer)
    cycle.timer = setTimeout(() => this.endRecentCycle(), 1500)
  }

  private endRecentCycle(): void {
    const cycle = this.recentCycle
    if (!cycle) return
    if (cycle.timer) clearTimeout(cycle.timer)
    this.recentCycle = null
    const tab = this.tab(this.activeTabId)
    if (tab) tab.lastActiveAt = Date.now()
  }

  /**
   * Settings (in the overlay) recording a shortcut: each key goes to it, before the menu can take it
   * as a shortcut (⌘T would open a tab) or the page can see it.
   */
  private watchShortcutRecording(wc: WebContents): void {
    wc.on('before-input-event', (event, input) => {
      if (!this.recordingShortcut || input.type !== 'keyDown') return
      event.preventDefault()
      const { key, code, meta, control, alt, shift } = input
      this.emit({ type: 'shortcuts.key', key, code, meta, control, alt, shift }, 'overlay')
    })
  }

  /** Releasing Control ends a ⌃Tab cycle, wherever focus is. */
  private watchControlKey(wc: WebContents): void {
    wc.on('before-input-event', (_event, input) => {
      if (input.type === 'keyUp' && input.key === 'Control' && this.recentCycle) this.endRecentCycle()
    })
  }

  /** ⌥1–9: the Nth Essential. */
  selectEssential(n: number): void {
    const tab = this.essentialsOf(this.activeSpaceId)[n - 1]
    if (tab) this.activateTab(tab.id)
  }

  /**
   * ⇧⌘2: capture mode. The page is frozen as it is (so hover effects or a playing video can't change
   * the shot), then the overlay lets you click an element or drag a region; Visible and Full page
   * take the whole screen or the whole page.
   */
  async startCapture(): Promise<void> {
    const tab = this.tab(this.activeTabId)
    const view = tab && this.views.get(tab.id)
    const wc = view?.webContents
    if (!tab || !view || !wc || wc.isDestroyed() || !/^(https?|file):/.test(wc.getURL())) return
    const page = this.pageRect(tab.id) ?? view.getBounds()
    const zoom = wc.getZoomFactor()
    const [image, info] = await Promise.all([
      wc.capturePage(),
      wc
        .executeJavaScriptInIsolatedWorld(ZEPPER_WORLD, [{ code: CAPTURE_TARGETS_SCRIPT }])
        .catch(() => null) as Promise<CaptureTargets | null>
    ])
    this.captureFrame = { tabId: tab.id, image, page, zoom, scroll: info ? [info.scrollX, info.scrollY] : [0, 0] }
    const targets = (info?.targets ?? []).map(([x, y, width, height]) => ({
      x: page.x + x * zoom,
      y: page.y + y * zoom,
      width: width * zoom,
      height: height * zoom
    }))
    this.overlay.webContents.focus()
    this.emit({ type: 'capture.start', page, targets, scrolls: info?.scrolls ?? false }, 'overlay')
  }

  /** Takes the capture: from the frozen frame, or (full page, or areas reaching off screen) from the page itself. */
  private async takeCapture(mode: 'visible' | 'full' | 'area', rect?: Rect): Promise<void> {
    const frame = this.captureFrame
    this.captureFrame = null
    const wc = frame && this.views.get(frame.tabId)?.webContents
    if (!frame || !wc || wc.isDestroyed()) return
    const scale = frame.image.getSize().width / Math.max(1, frame.page.width)
    const tab = this.tab(frame.tabId)
    // Where it's from, so an easel can take it again: the part of the page (CSS pixels, from its top) at this width.
    const source = (clip: { x: number; y: number; width: number; height: number }): CaptureSource | null =>
      /^https?:/.test(wc.getURL())
        ? {
            url: wc.getURL(),
            title: tab?.title ?? wc.getTitle(),
            profile: this.hub.profileOf(wc.session),
            clip,
            viewport: { width: Math.round(frame.page.width / frame.zoom), height: Math.round(frame.page.height / frame.zoom) }
          }
        : null
    let from: CaptureSource | null = null
    let png: Buffer
    try {
      if (mode === 'full') {
        png = await captureFullPage(wc)
      } else if (mode === 'area' && rect) {
        const x = rect.x - frame.page.x
        const y = rect.y - frame.page.y
        from = source({
          x: frame.scroll[0] + x / frame.zoom,
          y: frame.scroll[1] + y / frame.zoom,
          width: rect.width / frame.zoom,
          height: rect.height / frame.zoom
        })
        const inside = x >= 0 && y >= 0 && x + rect.width <= frame.page.width + 1 && y + rect.height <= frame.page.height + 1
        png = inside
          ? frame.image
              .crop({
                x: Math.round(x * scale),
                y: Math.round(y * scale),
                width: Math.max(1, Math.round(rect.width * scale)),
                height: Math.max(1, Math.round(rect.height * scale))
              })
              .toPNG()
          : await captureArea(wc, {
              x: frame.scroll[0] + x / frame.zoom,
              y: frame.scroll[1] + y / frame.zoom,
              width: rect.width / frame.zoom,
              height: rect.height / frame.zoom
            })
      } else {
        png = frame.image.toPNG()
        from = source({
          x: frame.scroll[0],
          y: frame.scroll[1],
          width: frame.page.width / frame.zoom,
          height: frame.page.height / frame.zoom
        })
      }
    } catch (error) {
      console.warn('[capture] failed', error)
      this.toast({ id: 'capture', message: 'Couldn’t capture this page', timeout: 3000 })
      return
    }
    await this.keepCapture(png, scale, 'Zepper Capture', mode === 'full', from)
  }

  /**
   * A capture taken: on the clipboard, kept for Save, Show in Finder and dragging out, and shown.
   * `save`: straight to Downloads too (full pages, usually long).
   */
  private async keepCapture(source: Buffer, scale: number, label: string, save = false, from: CaptureSource | null = null): Promise<void> {
    const png = pngWithDensity(source, scale)
    const image = nativeImage.createFromBuffer(png, { scaleFactor: scale })
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
    const temp = join(app.getPath('temp'), `${label} ${stamp}.png`)
    await writeFile(temp, png)
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
    const { width, height } = image.getSize()
    this.lastCapture = {
      png,
      scale,
      source: from,
      temp,
      saved: null,
      name: `${label} ${stamp}.png`,
      thumbnail: image.resize({ width: Math.min(560, Math.round(width * scale)), quality: 'good' }).toDataURL(),
      size: [Math.round(width * scale), Math.round(height * scale)]
    }
    if (save) await this.saveCapture()
    this.showCaptureResult()
  }

  private showCaptureResult(): void {
    const capture = this.lastCapture
    if (!capture) return
    const [width, height] = capture.size
    this.emit({ type: 'capture.result', thumbnail: capture.thumbnail, width, height, saved: capture.saved }, 'overlay')
  }

  private async saveCapture(): Promise<void> {
    const capture = this.lastCapture
    if (!capture || capture.saved) return
    const path = uniquePath(join(this.settings.downloadPath || app.getPath('downloads'), capture.name))
    await writeFile(path, capture.png)
    capture.saved = path
  }

  private captureCommand(command: Extract<Command, { type: `capture.${string}` }>): void {
    const capture = this.lastCapture
    switch (command.type) {
      case 'capture.take':
        return void this.takeCapture(command.mode, command.rect)
      case 'capture.cancel':
        this.captureFrame = null
        return
      case 'capture.portrait': {
        const frame = this.captureFrame
        this.captureFrame = null
        return void (frame && this.openPortrait(frame.tabId, command.anchor, frame.image))
      }
      case 'capture.retake':
        this.lastCapture = null
        return void this.startCapture()
      case 'capture.dismiss':
        this.lastCapture = null
        return
      case 'capture.toEasel':
        return this.captureToEaselMenu(command.anchor)
      case 'capture.save':
        return void this.saveCapture().then(() => this.showCaptureResult())
      case 'capture.reveal':
        if (capture) shell.showItemInFolder(capture.saved ?? capture.temp)
        return
      case 'capture.drag':
        // Drag the capture out into Messages, Mail, Finder…
        if (capture && !this.overlay.webContents.isDestroyed()) {
          this.overlay.webContents.startDrag({ file: capture.temp, icon: nativeImage.createFromBuffer(capture.png).resize({ width: 96 }) })
        }
        return
    }
  }

  cycleTab(delta: number): void {
    const visible = this.visibleTabs()
    if (visible.length === 0) return
    const index = visible.findIndex((t) => t.id === this.activeTabId)
    const next = visible[(index + delta + visible.length) % visible.length]
    this.activateTab(next.id)
  }

  togglePinActive(): void {
    const tab = this.tab(this.activeTabId)
    if (!tab) return
    if (tab.kind === 'normal') this.pin(tab.id)
    else if (tab.kind === 'pinned') this.unpin(tab.id)
  }

  closeActive(): void {
    if (this.quickView) return this.closeQuickView(true)
    if (this.activeTabId) this.closeTab(this.activeTabId)
  }

  clearActiveSpace(): void {
    this.clearTabs(this.activeSpaceId)
  }

  reloadActive(hard: boolean): void {
    this.reloadPage(this.pageInFront(), hard)
  }

  /** Reloads a page; on Zepper's error page, tries the address that failed again. */
  private reloadPage(wc: WebContents | null | undefined, hard = false): void {
    if (!wc || wc.isDestroyed()) return
    const failed = this.errorPages.get(wc.getURL())
    if (failed) wc.loadURL(failed).catch(() => {})
    else if (hard) wc.reloadIgnoringCache()
    else wc.reload()
  }

  zoomActive(direction: 1 | -1 | 0): void {
    const wc = this.activeWebContents()
    if (wc) this.zoomPage(wc, direction)
  }

  /** Zooms a page in Chrome's steps; the level is remembered for its site. */
  private zoomPage(wc: WebContents, direction: 1 | -1 | 0): void {
    const factor = nextZoom(wc.getZoomFactor(), direction)
    wc.setZoomFactor(factor)
    const host = safeHost(wc.getURL())
    if (this.kind !== 'private') this.hub.zoom.set(host, factor)
    this.toast({
      id: 'zoom',
      message: `Zoom ${Math.round(factor * 100)}%`,
      description: host.replace(/^www\./, '') || undefined,
      action: factor !== 1 ? { label: 'Reset', command: { type: 'page.zoom', direction: 0 } } : undefined,
      timeout: 2500
    })
  }

  /** A page opens at the zoom you chose for its site. */
  private applySiteZoom(wc: WebContents, url: string): void {
    if (this.kind === 'private') return
    const factor = this.hub.zoom.get(safeHost(url))
    if (Math.abs(wc.getZoomFactor() - factor) > 0.001) wc.setZoomFactor(factor)
  }

  /** The language pages are translated into: the chosen one, or the Mac's. */
  private translationTarget(): string {
    return (this.settings.translateTo || app.getPreferredSystemLanguages()[0] || 'en').split(/[-_]/)[0].toLowerCase()
  }

  /** Offers translation when a page isn't in your language (and this Mac can translate). */
  private async detectLanguage(tabId: string, wc: WebContents): Promise<void> {
    if (!this.settings.offerTranslation || !this.ai.translation || !/^https?:/.test(wc.getURL())) return
    const page = await wc.executeJavaScriptInIsolatedWorld(ZEPPER_WORLD, [{ code: LANGUAGE_SCRIPT }]).catch(() => null)
    if (!page || wc.isDestroyed()) return
    let language = String(page.lang).split(/[-_]/)[0].toLowerCase()
    // Pages often leave lang unset or wrong: check the text itself.
    if (page.sample.trim().length > 80) {
      const detected = await intelligence.request<{ language: string }>('detect', { text: page.sample }).catch(() => null)
      if (detected?.language) language = detected.language.split(/[-_]/)[0].toLowerCase()
    }
    const tab = this.tab(tabId)
    if (!tab || !language || language === this.translationTarget() || tab.language === language) return
    tab.language = language
    this.broadcast()
  }

  /** Translates the page into your language, or shows the original again. */
  private async translatePage(tabId: string): Promise<void> {
    const tab = this.tab(tabId)
    const wc = this.views.get(tabId)?.webContents
    if (!tab || !wc || wc.isDestroyed()) return
    const run = <T>(code: string): Promise<T> => wc.executeJavaScriptInIsolatedWorld(ZEPPER_WORLD, [{ code }])
    if (tab.translation) {
      this.stopTranslating(tabId)
      await run('window.__zepperTranslator && window.__zepperTranslator.restore()').catch(() => {})
      tab.translation = null
      return this.broadcast()
    }
    let from = tab.language ?? ''
    const to = this.translationTarget()
    tab.translation = 'working'
    this.broadcast()
    const session = Symbol(tabId)
    this.translating.set(tabId, session)
    try {
      await run(TRANSLATOR_SCRIPT)
      await run('window.__zepperTranslator.collect()')
      await run('window.__zepperTranslator.watch()')
      // Translates what's on screen first, then outward from wherever you've scrolled to, as long as
      // the translation is showing. Apple's model takes a moment per line, so long pages fill in over time.
      let first = true
      while (this.translating.get(tabId) === session && !wc.isDestroyed()) {
        await run('window.__zepperTranslator.collectAdded()')
        const batch = await run<{ u: number; segments: string[] }[]>(
          `window.__zepperTranslator.next(${first ? 4 : 16}, ${first ? 900 : 3500})`
        )
        if (batch.length === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1200))
          continue
        }
        const result = await intelligence.request<{ from: string; units: [number, string][][] }>('translateRich', {
          from,
          to,
          units: batch.map((unit) => unit.segments)
        })
        from ||= result.from
        if (this.translating.get(tabId) !== session) break
        await run(`window.__zepperTranslator.apply(${JSON.stringify(batch.map((unit, k) => [unit.u, result.units[k] ?? []]))})`)
        if (first && this.tab(tabId)) {
          first = false
          this.tab(tabId)!.translation = 'on'
          this.broadcast()
        }
      }
    } catch (error) {
      // Stopped meanwhile (you went to another page, or showed the original): nothing to report.
      if (this.translating.get(tabId) !== session) return
      this.stopTranslating(tabId)
      if (this.tab(tabId)) tab.translation = null
      this.broadcast()
      const code = error instanceof AiError ? error.code : undefined
      const name = (language: string): string => {
        try {
          return (language && new Intl.DisplayNames(['en'], { type: 'language' }).of(language)) || 'the languages'
        } catch {
          return language
        }
      }
      if (code === 'notInstalled') {
        this.toast({
          id: 'translate',
          message: `Download ${name(from)} and ${name(to)} to translate`,
          description: 'System Settings › General › Language & Region › Translation Languages',
          action: { label: 'Open', command: { type: 'app.openTranslationSettings' } },
          timeout: 8000
        })
      } else {
        this.toast({
          id: 'translate',
          message: 'Couldn’t translate this page',
          description: error instanceof Error ? error.message : undefined,
          timeout: 4000
        })
      }
    }
  }

  private stopTranslating(tabId: string): void {
    this.translating.delete(tabId)
  }

  /** The partition of the active space's session, for its extension buttons (none in private windows). */
  private extensionsPartition(): string {
    if (this.kind === 'private') return ''
    const profile = this.space(this.activeSpaceId)?.profile ?? DEFAULT_PROFILE
    return profile === DEFAULT_PROFILE ? BROWSING_PARTITION : `persist:space-${profile}`
  }

  /** What on-device intelligence can do here: nothing when it's turned off in Settings. */
  private get ai(): IntelligenceStatus {
    return this.settings.aiFeatures
      ? this.hub.aiStatus
      : { ai: false, reason: 'Turned off in Settings.', translation: false, embeddings: false }
  }

  /** Remembers what a page is about, for searching history by meaning (not in private windows). */
  private notePage(wc: WebContents): void {
    const url = wc.getURL()
    if (this.kind === 'private' || !this.ai.embeddings || !/^https?:/.test(url) || this.errorPages.has(url)) return
    void wc
      .executeJavaScriptInIsolatedWorld(ZEPPER_WORLD, [{ code: PAGE_TEXT_SCRIPT }])
      .then((page: { title: string; text: string } | null) => {
        if (page && !wc.isDestroyed() && wc.getURL() === url) this.dataFor(wc).semantic.note(url, page.title, page.text.slice(0, 1500))
      })
      .catch(() => {})
  }

  /** The "Ask this page" panel: a summary of the page, and questions about it. */
  openAssistant(anchor?: Rect): void {
    if (!this.ai.ai) return
    const tab = this.tab(this.activeTabId)
    if (!tab || !/^https?:|^file:/.test(tab.url)) return
    const bounds = this.contentBounds()
    this.handle({
      type: 'ui.openPopover',
      popover: {
        kind: 'assistant',
        anchor: anchor ?? { x: bounds.x + bounds.width - 412, y: bounds.y + 4, width: 0, height: 0 },
        title: tab.title,
        host: safeHost(tab.url).replace(/^www\./, '')
      }
    })
  }

  /** Summarises the page (no question) or answers a question about it, streaming to the panel. */
  private async runAssistant(requestId: string, question: string | undefined, history: [string, string][]): Promise<void> {
    const send = (text: string, done: boolean, error?: string): void =>
      this.emit({ type: 'assistant.text', requestId, text, done, error }, 'overlay')
    const tab = this.tab(this.activeTabId)
    const wc = tab && this.views.get(tab.id)?.webContents
    if (!tab || !wc || wc.isDestroyed()) return send('', true, 'Open a page first.')
    const page: { title: string; text: string } | null = await wc
      .executeJavaScriptInIsolatedWorld(ZEPPER_WORLD, [{ code: PAGE_TEXT_SCRIPT }])
      .catch(() => null)
    if (!page?.text.trim()) return send('', true, 'There’s no text on this page to read.')
    try {
      const result = await intelligence.request<{ text: string }>(
        question ? 'ask' : 'summarize',
        { title: page.title, text: page.text, question: question?.slice(0, 500), history: history.slice(-3) },
        (partial) => send(partial, false)
      )
      send(result.text, true)
    } catch (error) {
      send('', true, error instanceof AiError ? error.message : 'Apple Intelligence couldn’t answer that.')
    }
  }

  printActive(): void {
    const wc = this.pageInFront()
    if (wc) this.printPage(wc)
  }

  printActiveWithSystemDialog(): void {
    const wc = this.pageInFront()
    if (!wc) return
    this.printPreview?.close()
    this.printWithSystemDialog(wc)
  }

  /** Print preview for a tab's page, as in Chrome (a page in some other window gets the system dialog). */
  printPage(wc: WebContents): void {
    if (this.printing.has(wc.id) || wc.isDestroyed() || this.windowClosed) return
    // Quick View's page prints as a tab: the preview needs the room, and the page would sit on top of it.
    if (this.quickView?.view.webContents === wc) this.expandQuickView(false)
    const tabId = this.tabByWebContents.get(wc.id)
    if (!tabId) return this.printWithSystemDialog(wc)
    if (this.printPreview?.page === wc) return
    this.printPreview?.close()
    // A tab printing from the background comes forward to show its preview.
    if (!this.attached.has(tabId)) this.activateTab(tabId)
    const preview = new PrintPreview(wc, this.printHost())
    this.printPreview = preview
    this.setOverlayMode('full')
    this.overlay.webContents.focus()
    void preview.open()
  }

  private printHost(): PrintHost {
    return {
      win: this.win,
      emit: (event) => this.emit(event, 'overlay'),
      attach: (view) => this.win.contentView.addChildView(view),
      detach: (view) => removeView(this.win, view),
      closed: (preview, fromPanel) => {
        if (this.printPreview !== preview) return
        this.printPreview = null
        if (!fromPanel && !this.windowClosed) this.closePalette(true)
      },
      pdfPath: (title) => join(this.settings.downloadPath || app.getPath('downloads'), `${fileNameFor(title)}.pdf`),
      toast: (message, description) => this.toast({ id: 'print', message, description, timeout: 3000 }),
      systemDialog: (page) => this.printWithSystemDialog(page),
      print: (page, options) => {
        if (this.printing.has(page.id)) return
        this.printing.add(page.id)
        page.print(options, (success, reason) => {
          this.printing.delete(page.id)
          if (!success && reason !== 'cancelled') this.toast({ id: 'print', message: 'Couldn’t print', description: reason, timeout: 4000 })
        })
      },
      systemShortcut: () => {
        const accelerator = acceleratorFor('printSystem', this.settings.shortcuts, process.platform)
        return accelerator ? acceleratorLabel(accelerator, process.platform) : null
      }
    }
  }

  /**
   * Prints a page with the system dialog. The page waits while the dialog is open, which isn't it
   * hanging, so the "not responding" prompt stays away until printing is done.
   */
  private printWithSystemDialog(wc: WebContents): void {
    if (this.printing.has(wc.id) || wc.isDestroyed()) return
    this.printing.add(wc.id)
    wc.print({}, () => this.printing.delete(wc.id))
  }

  // ---------------------------------------------------------------------------
  // Quick View: a link in a preview over the page you're on (see quick-view.ts)

  /** The page you're looking at: Quick View's while it's open, otherwise the tab's. */
  private pageInFront(): WebContents | undefined {
    const quick = this.quickView?.view.webContents
    return quick && !quick.isDestroyed() ? quick : this.activeWebContents()
  }

  /** A link clicked on a page: true when it opens in Quick View instead of where it was going. */
  onLinkClick(wc: WebContents, frame: WebFrameMain | null, link: string, modifier: boolean, box: unknown): boolean {
    if (this.windowClosed) return false
    const opener = this.tab(this.tabByWebContents.get(wc.id))
    // Links in Quick View's own page (not a tab yet) go on in it, as do those in pop-ups.
    if (!opener || !this.attached.has(opener.id)) return false
    let page = wc.getURL()
    try {
      page = frame?.top?.url || page
    } catch {
      // The frame went away.
    }
    if (!opensInQuickView(this.settings.quickView, link, page, modifier)) return false
    // Where the link is, in the window, for the card to grow from.
    const bounds = this.views.get(opener.id)?.getBounds()
    const place = box as Rect | null
    const origin =
      bounds && place && validRect(place)
        ? roundedRect({ x: bounds.x + place.x, y: bounds.y + place.y, width: place.width, height: place.height })
        : null
    // After answering the page, which is waiting.
    setImmediate(() => this.openQuickView(link, opener.id, origin))
    return true
  }

  /**
   * Opens a link in Quick View, over the tab it's from. Its page is a tab's (the tab's sign-ins, Zepper's
   * protections, its history kept), out of the sidebar until you open it as a tab, which keeps it as it is.
   */
  openQuickView(url: string, openerId: string, origin: Rect | null): void {
    const opener = this.tab(openerId)
    if (!opener || this.windowClosed) return
    this.closeQuickView()
    this.printPreview?.close()
    const tab = makeTab({ kind: 'normal', url, spaceId: opener.spaceId ?? this.activeSpaceId, loaded: true })
    const view = this.pageView(this.sessionFor(tab))
    view.setBorderRadius(QUICK_VIEW_RADIUS)
    const wc = view.webContents
    const id = ++this.quickViews
    // Esc closes it, ⇧⌘↩ opens it as a tab, and so does full screen (a video's), which a card can't show.
    const keys = (event: Electron.Event, input: Electron.Input): void => {
      if (input.type !== 'keyDown') return
      const primary = process.platform === 'darwin' ? input.meta : input.control
      if (input.key === 'Escape' && !input.meta && !input.control && !input.alt && !input.shift) {
        event.preventDefault()
        this.closeQuickView(true)
      } else if (input.key === 'Enter' && primary && input.shift && !input.alt) {
        event.preventDefault()
        this.expandQuickView(false)
      }
    }
    const fullScreen = (): void => {
      if (this.quickView?.id === id) this.expandQuickView(false)
    }
    // A page that closes itself takes the card with it.
    const gone = (): void => {
      if (this.quickView?.id === id) this.closeQuickView()
    }
    wc.on('before-input-event', keys)
    wc.on('enter-html-full-screen', fullScreen)
    wc.once('destroyed', gone)
    this.quickView = {
      id,
      tab,
      view,
      openerId,
      area: null,
      attached: false,
      closing: false,
      covered: null,
      stop: () => {
        if (wc.isDestroyed()) return
        wc.removeListener('before-input-event', keys)
        wc.removeListener('enter-html-full-screen', fullScreen)
        wc.removeListener('destroyed', gone)
      }
    }
    this.views.set(tab.id, view)
    this.tabByWebContents.set(wc.id, tab.id)
    this.wire(tab.id, wc)
    void wc.loadURL(url).catch(() => {})
    // The link's address, shown while the pointer was on it, would sit under the card.
    this.hideLinkStatus(true)
    this.setOverlayMode('full')
    this.overlay.webContents.focus()
    this.emit({ type: 'quickView.open', id, origin }, 'overlay')
    this.broadcast()
  }

  /** Puts Quick View's page where the card leaves room for it (above the overlay), or takes it off screen. */
  private placeQuickView(): void {
    const quick = this.quickView
    if (!quick || this.win.isDestroyed()) return
    if (quick.area) {
      quick.view.setBounds(quick.area)
      // Again on top, after the window's views were put in order.
      this.win.contentView.addChildView(quick.view)
      if (!quick.attached && !quick.view.webContents.isDestroyed()) quick.view.webContents.focus()
      quick.attached = true
    } else if (quick.attached) {
      removeView(this.win, quick.view)
      quick.attached = false
    }
  }

  /**
   * Closes Quick View and its page. `animate`: the card shrinks back to its link, with a picture of the
   * page taken first (a page can't shrink); the page goes once the card shows it. Otherwise it goes now.
   */
  private closeQuickView(animate = false): void {
    const quick = this.quickView
    if (!quick) return
    if (!animate || !quick.attached || this.settings.reduceMotion || this.windowClosed) return this.endQuickView(quick)
    if (quick.closing) return
    quick.closing = true
    const wc = quick.view.webContents
    const picture: Promise<string | null> = wc.isDestroyed()
      ? Promise.resolve(null)
      : Promise.race([
          wc
            .capturePage()
            .then((image) => (image.isEmpty() ? null : `data:image/jpeg;base64,${image.toJPEG(80).toString('base64')}`))
            .catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), QUICK_VIEW_PICTURE_MS))
        ])
    void picture.then((image) => {
      if (this.quickView !== quick) return
      // Until the card says it's showing the picture, or a moment if it doesn't.
      const timer = setTimeout(() => this.endQuickView(quick), QUICK_VIEW_COVER_MS)
      quick.covered = () => {
        clearTimeout(timer)
        this.endQuickView(quick)
      }
      this.emit({ type: 'quickView.closing', id: quick.id, image }, 'overlay')
    })
  }

  private endQuickView(quick: QuickView): void {
    if (this.quickView !== quick) return
    this.quickView = null
    quick.stop()
    if (!this.win.isDestroyed()) removeView(this.win, quick.view)
    this.views.delete(quick.tab.id)
    this.unwire.delete(quick.tab.id)
    for (const [wcId, id] of this.tabByWebContents) if (id === quick.tab.id) this.tabByWebContents.delete(wcId)
    this.dropDialogs(quick.tab.id)
    this.dropPrompts((prompt) => prompt.tabId === quick.tab.id)
    const wc = quick.view.webContents
    if (!wc.isDestroyed()) {
      wc.setAudioMuted(true)
      void this.closeGently(wc, true)
    }
    this.emit({ type: 'quickView.close', id: quick.id, expanded: false }, 'overlay')
    this.broadcast()
  }

  /**
   * Quick View's page becomes a tab, as it is (where it's got to, its back and forward pages): next to
   * the tab it opened from, or beside it in split view (`split`).
   */
  private expandQuickView(split: boolean): void {
    const quick = this.quickView
    if (!quick || quick.closing) return
    const wc = quick.view.webContents
    if (wc.isDestroyed()) return this.closeQuickView()
    this.quickView = null
    quick.stop()
    this.emit({ type: 'quickView.close', id: quick.id, expanded: true }, 'overlay')
    const { tab, view } = quick
    const opener = this.tab(quick.openerId)
    const splitting = split && !!opener && this.activeTabId === opener.id
    view.setBorderRadius(this.settings.cornerRadius)
    const done = (): void => {
      if (this.windowClosed || wc.isDestroyed()) return
      this.insertNormalTab(tab, opener?.kind === 'normal' ? opener.id : undefined)
      this.openers.set(tab.id, quick.openerId)
      // It's on screen already: becoming the tab (or a pane) just puts it where tabs go.
      if (splitting) this.addToSplit(tab.id)
      else this.activateTab(tab.id)
      // Extensions hear of the tab once it's in place: told sooner, they switch to it, and it would miss the split.
      this.extensions?.apiFor(wc.session)?.addTab(wc, this.win)
    }
    if (splitting || !quick.attached || this.settings.reduceMotion) return done()
    // Opened as a tab, the page grows from the card to the tab's size (the tab's page has no developer bar).
    const from = view.getBounds()
    const to = this.contentBounds()
    const start = Date.now()
    const ease = (t: number): number => 1 - Math.pow(1 - t, 3)
    const tick = (): void => {
      if (this.windowClosed || wc.isDestroyed()) return
      const t = Math.min(1, (Date.now() - start) / QUICK_VIEW_EXPAND_MS)
      const k = ease(t)
      const lerp = (a: number, b: number): number => Math.round(a + (b - a) * k)
      view.setBounds({
        x: lerp(from.x, to.x),
        y: lerp(from.y, to.y),
        width: lerp(from.width, to.width),
        height: lerp(from.height, to.height)
      })
      if (t < 1) setTimeout(tick, 8)
      else done()
    }
    tick()
  }

  private copyQuickViewUrl(markdown: boolean): void {
    const tab = this.quickView?.tab
    if (!tab) return
    const url = stripTracking(tab.url)
    clipboard.writeText(markdown ? `[${tab.title}](${url})` : url)
    this.toast({ id: 'copy-url', message: markdown ? 'Copied as Markdown!' : 'Copied the link', timeout: 2500 })
  }

  /** File › Save Page As… (complete, or HTML only). */
  async savePageAs(): Promise<void> {
    const wc = this.activeWebContents()
    const tab = this.tab(this.activeTabId)
    if (!wc || !tab) return
    const { canceled, filePath } = await dialog.showSaveDialog(this.win, {
      defaultPath: join(this.settings.downloadPath || app.getPath('downloads'), `${fileNameFor(tab.title)}.html`),
      filters: [
        { name: 'Web Page, Complete', extensions: ['html'] },
        { name: 'Web Page, HTML Only', extensions: ['htm'] }
      ]
    })
    if (canceled || !filePath) return
    try {
      await wc.savePage(filePath, filePath.endsWith('.htm') ? 'HTMLOnly' : 'HTMLComplete')
      this.toast({ id: 'saved-page', message: 'Page saved', description: basename(filePath), timeout: 3000 })
    } catch {
      this.toast({ id: 'saved-page', message: 'Couldn’t save the page', description: basename(filePath), timeout: 4000 })
    }
  }

  /** File › Export as PDF… */
  async exportPdf(): Promise<void> {
    const wc = this.activeWebContents()
    const tab = this.tab(this.activeTabId)
    if (!wc || !tab) return
    const { canceled, filePath } = await dialog.showSaveDialog(this.win, {
      defaultPath: join(this.settings.downloadPath || app.getPath('downloads'), `${fileNameFor(tab.title)}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (canceled || !filePath) return
    try {
      await writeFile(filePath, await wc.printToPDF({ printBackground: true }))
      this.toast({ id: 'saved-page', message: 'Exported as PDF', description: basename(filePath), timeout: 3000 })
    } catch {
      this.toast({ id: 'saved-page', message: 'Couldn’t export the page', description: basename(filePath), timeout: 4000 })
    }
  }

  viewSource(): void {
    const tab = this.tab(this.activeTabId)
    if (tab && /^(https?|file):/.test(tab.url)) this.openTab(`view-source:${tab.url}`, { afterTabId: tab.id })
  }

  /** File › Open File… */
  async openFileDialog(): Promise<void> {
    const { canceled, filePaths } = await dialog.showOpenDialog(this.win, { properties: ['openFile', 'multiSelections'] })
    if (canceled) return
    for (const path of filePaths) this.openTab(pathToFileURL(path).href)
  }

  /** A link or file opened from another app (Zepper as the default browser), in a space of yours (a route's) or the one you're in. */
  openFromOutside(url: string, spaceId?: string): void {
    this.openTab(url, spaceId && this.space(spaceId) ? { spaceId } : {})
    if (this.win.isMinimized()) this.win.restore()
    this.win.show()
  }

  /** Tabs in this window (to warn before quitting windows that aren't restored). */
  tabCount(): number {
    return this.tabs.length
  }

  /** A site asks for a client certificate: you choose (Electron would send the first one silently). */
  async selectClientCertificate(url: string, list: Certificate[], callback: (certificate?: Certificate) => void): Promise<void> {
    const shown = list.slice(0, 6)
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'question',
      message: `${safeHost(url) || 'This site'} wants a certificate to identify you`,
      detail: 'Only choose one if you trust this site. You can also continue without sending one.',
      buttons: [...shown.map((c) => c.subjectName || c.issuerName || 'Certificate'), 'Don’t Send'],
      defaultId: shown.length,
      cancelId: shown.length
    })
    callback(shown[response])
  }

  /** A page stopped responding: wait, or end it (it then shows the crash page with Reload). */
  private async onUnresponsive(tabId: string, wc: WebContents): Promise<void> {
    // A page waiting on its own dialog (an alert, a confirm: Calendar's reminders, say) or printing is
    // paused on purpose, not stuck. Chrome doesn't ask then either.
    const waitingOnDialog = this.pendingDialogs.some((d) => d.tabId === tabId)
    if (this.hungTabs.has(tabId) || this.windowClosed || this.printing.has(wc.id) || waitingOnDialog) return
    this.hungTabs.add(tabId)
    // The question goes away by itself if the page comes back.
    const recovered = new AbortController()
    const onResponsive = (): void => recovered.abort()
    wc.once('responsive', onResponsive)
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      message: 'Page isn’t responding',
      detail: `${safeHost(this.tab(tabId)?.url ?? '') || 'This page'} has stopped responding. You can wait for it, or close the page.`,
      buttons: ['Wait', 'Close Page'],
      defaultId: 0,
      cancelId: 0,
      signal: recovered.signal
    })
    if (!wc.isDestroyed()) wc.off('responsive', onResponsive)
    this.hungTabs.delete(tabId)
    if (response === 1 && !recovered.signal.aborted && !wc.isDestroyed()) wc.forcefullyCrashRenderer()
  }

  /** ⌥⌘I: DevTools for the page you're on. */
  toggleDevTools(): void {
    const id = this.activeTabId
    const page = id ? this.views.get(id)?.webContents : undefined
    if (!id || !page || page.isDestroyed()) return
    if (page.isDevToolsOpened()) this.closeDevTools(id)
    else this.showDevTools(id, 'elements', false)
  }

  /** ⌥⇧⌘D (View › Developer Mode for This Site): on or off for the site you're on. */
  toggleDeveloperForActive(): void {
    if (this.activeTabId) this.toggleDeveloper(this.activeTabId)
  }

  /** ⌥⌘J: the Console. */
  showConsole(): void {
    if (this.activeTabId) this.showDevTools(this.activeTabId, 'console', false)
  }

  /** ⌥⌘C: pick an element on the page to inspect, as in Chrome. */
  inspectElementMode(): void {
    if (this.activeTabId) this.showDevTools(this.activeTabId, 'inspect', false)
  }

  /**
   * Opens a tab's DevTools on a panel, docked in the page's own view as in Chrome (with its device
   * toolbar, and its own menu to dock them elsewhere or in a window). Electron remembers where you
   * last put them; the first time, they're on the right. From the developer bar, the panel that's
   * already showing closes them again (`toggle`); Inspect always picks an element on the page.
   */
  private showDevTools(tabId: string, panel: DevToolsPanel, toggle = true): void {
    const page = this.views.get(tabId)?.webContents
    if (!page || page.isDestroyed()) return
    if (page.isDevToolsOpened()) {
      if (toggle && this.devtools.get(tabId) === panel && panel !== 'inspect') return this.closeDevTools(tabId)
      this.devtools.set(tabId, panel)
      if (page.devToolsWebContents) void showDevToolsPanel(page.devToolsWebContents, panel)
      return this.broadcast()
    }
    this.devtools.set(tabId, panel)
    page.once('devtools-opened', () => {
      if (page.devToolsWebContents) void showDevToolsPanel(page.devToolsWebContents, panel)
    })
    // Square while DevTools are open: rounding only reaches the page, leaving DevTools' colour in its
    // corners (and rounding it once they're open would hide them). Rounded again when they close.
    this.views.get(tabId)?.setBorderRadius(0)
    if (this.settings.devtoolsPlaced) page.openDevTools()
    else {
      page.openDevTools({ mode: 'right' })
      this.settingsStore.update({ devtoolsPlaced: true })
    }
    this.broadcast()
  }

  private closeDevTools(tabId: string): void {
    const page = this.views.get(tabId)?.webContents
    if (page && !page.isDestroyed() && page.isDevToolsOpened()) page.closeDevTools()
    if (this.devtools.delete(tabId)) this.broadcast()
  }

  /** Inspect Element (the page's menu): the element in DevTools. */
  private inspectAt(tabId: string, wc: WebContents, x: number, y: number): void {
    if (wc.isDevToolsOpened()) return wc.inspectElement(x, y)
    this.showDevTools(tabId, 'elements', false)
    wc.once('devtools-opened', () => wc.inspectElement(x, y))
  }

  /** Developer Mode on or off for a tab's site (its host), from then on. */
  private toggleDeveloper(tabId: string): void {
    const tab = this.tab(tabId)
    const host = tab ? developerHost(tab.url) : null
    if (!tab || !host) return
    const on = !this.isDeveloping(tab)
    // Its tools go with it: DevTools on that site's tabs close too.
    if (!on) for (const other of this.tabs) if (developerHost(other.url) === host) this.closeDevTools(other.id)
    this.settingsStore.update({
      ...toggleDeveloperHost(host, on, this.settings),
      // Turning it on for a site turns Developer Mode itself back on, if it was off.
      ...(on && !this.settings.developerMode ? { developerMode: true } : {})
    })
    this.toast({
      id: 'developer',
      message: on ? 'Developer Mode on' : 'Developer Mode off',
      description: host,
      action: { label: 'Undo', command: { type: 'developer.toggle', tabId } },
      timeout: 4000
    })
  }

  /**
   * Portrait Mode's popover: the page as it is now (or the frame capture mode froze), for framing on
   * a background. From the developer bar's button or the capture bar.
   */
  private async openPortrait(tabId: string, anchor: Rect, frozen?: Electron.NativeImage): Promise<void> {
    const view = this.views.get(tabId)
    const wc = view?.webContents
    if (!view || !wc || wc.isDestroyed()) return
    const image = frozen ?? (await wc.capturePage().catch(() => null))
    if (!image || image.isEmpty()) return this.toast({ id: 'capture', message: 'Couldn’t capture this page', timeout: 3000 })
    const { width, height } = image.getSize()
    const scale = width / Math.max(1, (this.pageRect(tabId) ?? view.getBounds()).width)
    this.handle({
      type: 'ui.openPopover',
      popover: { kind: 'portrait', anchor, tabId, image: image.toDataURL(), width, height, scale, wallpaper: desktopPicture(1600) }
    })
  }

  /** Portrait Mode's picture, framed: on the clipboard, and shown like any capture (Save, Show in Finder, drag). */
  private async portraitDone(dataUrl: string, scale: number): Promise<void> {
    const match = /^data:image\/png;base64,(.+)$/.exec(String(dataUrl))
    if (!match) return
    await this.keepCapture(Buffer.from(match[1], 'base64'), Math.max(1, Number(scale) || 1), 'Zepper Portrait')
  }

  toggleChromeDevTools(): void {
    this.win.webContents.toggleDevTools()
  }

  // ---------------------------------------------------------------------------
  // Web views

  private ensureView(tab: Tab, adopt?: WebContents): WebContentsView {
    const existing = this.views.get(tab.id)
    if (existing && !this.forgetDeadView(tab.id)) return existing
    tab.discarded = false
    const easelId = easelIdOf(tab.url)
    if (easelId) return this.easelView(tab, easelId)
    const view = this.pageView(this.sessionFor(tab), adopt)
    view.setBorderRadius(this.settings.cornerRadius)
    this.views.set(tab.id, view)
    this.tabByWebContents.set(view.webContents.id, tab.id)
    this.wire(tab.id, view.webContents)
    this.extensions?.apiFor(view.webContents.session)?.addTab(view.webContents, this.win)
    tab.loaded = true
    if (!adopt) {
      // Its back and forward pages come back too (as in Chrome), when it's still on the page they end at.
      const history = this.savedHistory.get(tab.id)
      this.savedHistory.delete(tab.id)
      if (history && history.entries[history.index]?.url === tab.url) void view.webContents.navigationHistory.restore(history)
      else void view.webContents.loadURL(tab.url).catch(() => {})
    }
    return view
  }

  /**
   * An Easel's view: Zepper's own page (easel.html), not a website, with only the Easel's own preload,
   * in Zepper's UI session; it can't go anywhere else.
   */
  private easelView(tab: Tab, easelId: string): WebContentsView {
    const view = new WebContentsView({
      webPreferences: { preload: join(__dirname, '../preload/easel.js'), contextIsolation: true, sandbox: true, partition: 'zepper-ui' }
    })
    view.setBackgroundColor('#ffffff')
    view.setBorderRadius(this.settings.cornerRadius)
    const wc = view.webContents
    wc.on('will-navigate', (event) => event.preventDefault())
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) this.openTab(url)
      return { action: 'deny' }
    })
    this.watchControlKey(wc)
    this.views.set(tab.id, view)
    this.tabByWebContents.set(wc.id, tab.id)
    tab.loaded = true
    tab.title = this.hub.easels.nameOf(easelId) ?? 'Easel'
    tab.favicon = EASEL_ICON
    this.callHost.load(wc, `easel.html?id=${encodeURIComponent(easelId)}`)
    return view
  }

  /** The easel a view shows, if it's an Easel's (for answering its page). */
  easelOf(wc: WebContents): string | null {
    const tab = this.tab(this.tabByWebContents.get(wc.id))
    return tab ? easelIdOf(tab.url) : null
  }

  /** Every Easel page here showing an easel (to tell them it changed). */
  easelPages(easelId: string): WebContents[] {
    return this.tabs.flatMap((tab) => {
      const wc = easelIdOf(tab.url) === easelId ? this.views.get(tab.id)?.webContents : undefined
      return wc && !wc.isDestroyed() ? [wc] : []
    })
  }

  /** An easel renamed: its tabs here take its name. */
  renameEaselTabs(easelId: string, name: string): void {
    for (const tab of this.tabs) {
      if (easelIdOf(tab.url) !== easelId) continue
      tab.title = name
      if (tab.pinned) tab.pinned.title = name
    }
    this.broadcast()
  }

  /** An easel deleted: its tabs here go. */
  closeEaselTabs(easelId: string): void {
    for (const tab of this.tabs.filter((t) => easelIdOf(t.url) === easelId)) this.removeTab(tab)
  }

  /** File › New Easel: a new easel, pinned in the space you're in, open. */
  private newEasel(): Tab | null {
    if (this.kind === 'private') {
      this.toast({ id: 'easel', message: 'Easels aren’t kept in private windows', timeout: 3000 })
      return null
    }
    const easel = this.hub.easels.create()
    return this.openEasel(easel.id, easel.name)
  }

  /** An easel's tab here (or a new one, pinned in the space you're in), shown. */
  private openEasel(easelId: string, name: string): Tab {
    const existing = this.tabs.find((tab) => easelIdOf(tab.url) === easelId)
    if (existing) {
      this.activateTab(existing.id)
      return existing
    }
    const tab = makeTab({ kind: 'normal', url: `${EASEL_URL}${easelId}`, title: name, favicon: EASEL_ICON, spaceId: this.activeSpaceId })
    this.insertNormalTab(tab)
    this.pin(tab.id)
    this.activateTab(tab.id)
    return tab
  }

  /** Deletes an easel, after asking: it can't come back. */
  private async deleteEasel(tabId: string): Promise<void> {
    const easelId = easelIdOf(this.tab(tabId)?.url)
    if (!easelId) return
    const name = this.hub.easels.nameOf(easelId) ?? 'this Easel'
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      message: `Delete “${name}”?`,
      detail: 'Everything on it, its images and captures too, is deleted. This can’t be undone.',
      buttons: ['Delete', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    if (response === 0) this.hub.deleteEasel(easelId)
  }

  /** Add to Easel, from a capture: a menu of your easels (and a new one). */
  private captureToEaselMenu(anchor: Rect): void {
    if (!this.lastCapture) return
    if (this.kind === 'private') {
      this.toast({ id: 'easel', message: 'Easels aren’t kept in private windows', timeout: 3000 })
      return
    }
    const easels = this.hub.easels.list().slice(0, 12)
    this.popup(
      [
        { label: 'New Easel', click: () => this.captureToEasel(null) },
        ...(easels.length ? [{ type: 'separator' as const }] : []),
        ...easels.map((easel) => ({ label: easel.name, click: () => this.captureToEasel(easel.id) }))
      ],
      anchor
    )
  }

  /** The last capture onto an easel, beside what's there, and the easel shown. */
  private captureToEasel(easelId: string | null): void {
    const capture = this.lastCapture
    if (!capture) return
    const easel = easelId ? this.hub.easels.get(easelId) : this.hub.easels.create()
    if (!easel) return
    const added = this.hub.easels.addAsset(easel.id, capture.png, 'image/png', capture.scale)
    if (!added) return
    // To the right of what's on it, along its top.
    let right = -Infinity
    let top = Infinity
    for (const item of easel.items) {
      const xs = item.kind === 'stroke' ? item.points.filter((_, i) => i % 2 === 0) : [item.x, item.x + item.width]
      const ys = item.kind === 'stroke' ? item.points.filter((_, i) => i % 2 === 1) : [item.y, item.y + item.height]
      right = Math.max(right, ...xs)
      top = Math.min(top, ...ys)
    }
    const item: EaselItem = {
      id: randomUUID(),
      kind: 'capture',
      asset: added.asset,
      source: capture.source,
      capturedAt: Date.now(),
      x: Number.isFinite(right) ? right + 48 : 0,
      y: Number.isFinite(top) ? top : 0,
      width: added.width,
      height: added.height
    }
    this.hub.easels.save(easel.id, [...easel.items, item])
    this.hub.easelChanged(easel.id)
    this.lastCapture = null
    this.emit({ type: 'capture.dismissed' }, 'overlay')
    this.openEasel(easel.id, easel.name)
  }

  /** A view for a web page, new or for a page that already exists (`adopt`), in a session. */
  private pageView(ses: Session, adopt?: WebContents): WebContentsView {
    const view = adopt
      ? new WebContentsView({ webContents: adopt })
      : new WebContentsView({
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            session: ses,
            scrollBounce: true,
            spellcheck: true,
            // Chromium's PDF viewer.
            plugins: true,
            // Zepper's page script runs in iframes too (still sandboxed and isolated): sign-in forms, ad
            // filtering and privacy protections inside embedded frames.
            nodeIntegrationInSubFrames: true,
            // Frames Zepper's dialog shim doesn't reach get a "stop dialogs" option.
            safeDialogs: true
          }
        })
    // Part of fingerprinting protection: WebRTC only uses the public interface, so pages can't learn local addresses.
    view.webContents.setWebRTCIPHandlingPolicy(this.settings.blockFingerprinting ? 'default_public_interface_only' : 'default')
    // Like Chrome: pages without a background of their own are white, in dark mode too
    // (pages that support dark mode paint their own).
    view.setBackgroundColor('#ffffff')
    return view
  }

  /**
   * A tab's back/forward history to keep: from its page if it's loaded, or as it was kept. Only web
   * pages (not error pages), up to HISTORY_BACK and HISTORY_FORWARD around the current one.
   */
  private historyOf(tabId: string): TabHistory | null {
    const wc = this.views.get(tabId)?.webContents
    if (!wc || wc.isDestroyed()) return this.savedHistory.get(tabId) ?? null
    return this.historyOfPage(wc)
  }

  private historyOfPage(wc: WebContents): TabHistory | null {
    const all = wc.navigationHistory.getAllEntries()
    const active = wc.navigationHistory.getActiveIndex()
    const start = Math.max(0, active - HISTORY_BACK)
    const kept: NavigationEntry[] = []
    let index = -1
    all.slice(start, active + HISTORY_FORWARD + 1).forEach((entry, i) => {
      if (!/^https?:/.test(entry.url)) return
      if (start + i === active) index = kept.length
      const pageState = entry.pageState && entry.pageState.length <= MAX_PAGE_STATE ? entry.pageState : undefined
      kept.push({ url: entry.url, title: entry.title, ...(pageState ? { pageState } : {}) })
    })
    // Nothing to go back or forward to, or the current page isn't one to keep: just its address.
    return index === -1 || kept.length < 2 ? null : { entries: kept, index }
  }

  /** Keeps a tab's history while its page goes (unloading it, quitting), to bring back with it. */
  private rememberHistory(tabId: string): void {
    const history = this.historyOf(tabId)
    if (history) this.savedHistory.set(tabId, history)
    else this.savedHistory.delete(tabId)
  }

  /**
   * The session a tab's page lives in: its space's profile (Essentials use the default one).
   * Private windows have their own throwaway session; other windows share the
   * default profile.
   */
  private sessionFor(tab: Tab): Session {
    if (this.kind === 'private') return this.ses
    // Essentials too use their space's sign-ins.
    const profile = tab.spaceId ? (this.space(tab.spaceId)?.profile ?? DEFAULT_PROFILE) : DEFAULT_PROFILE
    return this.hub.profileSession(profile)
  }

  /**
   * After a tab moves to another space (or in or out of Essentials), a page in the wrong
   * profile is reloaded in the right one; a page can't change session.
   */
  private rehome(tab: Tab): void {
    const view = this.views.get(tab.id)
    // An Easel's page is Zepper's own: it has no sign-ins to change.
    if (!view || view.webContents.session === this.sessionFor(tab) || easelIdOf(tab.url)) return
    const visible = this.attached.has(tab.id)
    this.destroyView(tab)
    if (visible) {
      this.ensureView(tab)
      this.syncAttachedViews()
    }
  }

  /** The session of the page you're looking at (site data and certificate panels). */
  private activeSession(): Session {
    return this.activeWebContents()?.session ?? this.ses
  }

  /**
   * A tab whose page went away without Zepper closing the tab keeps a view with no page in it, which
   * showed nothing and couldn't be closed. The view goes; the tab stays, unloaded, to load again when
   * you open it. Whether there was such a view.
   */
  private forgetDeadView(tabId: string): boolean {
    const view = this.views.get(tabId)
    if (!view || !isDeadView(view)) return false
    if (!this.win.isDestroyed()) removeView(this.win, view)
    this.views.delete(tabId)
    this.attached.delete(tabId)
    for (const [wcId, id] of this.tabByWebContents) if (id === tabId) this.tabByWebContents.delete(wcId)
    this.unwire.delete(tabId)
    const tab = this.tab(tabId)
    if (tab) Object.assign(tab, { loaded: false, loading: false, audible: false, discarded: true })
    return true
  }

  /** What fingerprinting protection shows a site (see fingerprint.ts), or null where it's off. */
  private disguiseOf(url: string): Disguise | null {
    if (!this.settings.blockFingerprinting || !/^https?:/.test(url) || !this.adblock.protects(url, 'fingerprinting')) return null
    return disguiseFor(fingerprintSeed(url))
  }

  private destroyView(tab: Tab): void {
    if (this.pip?.activeTabId === tab.id) this.pip.exit()
    this.closeDevTools(tab.id)
    const view = this.views.get(tab.id)
    const dead = isDeadView(view)
    if (view && !dead) this.rememberHistory(tab.id)
    tab.loaded = false
    tab.loading = false
    tab.audible = false
    if (!view) return
    if (!this.win.isDestroyed()) removeView(this.win, view)
    this.attached.delete(tab.id)
    this.views.delete(tab.id)
    for (const [wcId, id] of this.tabByWebContents) if (id === tab.id) this.tabByWebContents.delete(wcId)
    this.unwire.delete(tab.id)
    if (dead) return
    this.closedHere.add(view.webContents)
    // Out of sight, the page closes the way a tab you close does: running its closing code first, where
    // some sites save what they need (Discord its sign-in; without it you're signed out next time).
    view.webContents.setAudioMuted(true)
    void this.closeGently(view.webContents, true)
  }

  private wire(tabId: string, wc: WebContents): void {
    // Zepper and the extensions layer each watch a page's lifetime; more than Node's default ten is expected.
    wc.setMaxListeners(30)
    // Fingerprinting protection's core count and graphics chip, the same in the page, its frames and workers.
    guardTab(wc, (url) => this.disguiseOf(url))
    // Every listener is noted, so the page can move to another window without this one still listening.
    const listening: [string, (...args: unknown[]) => void][] = []
    const on = ((event: string, listener: (...args: unknown[]) => void) => {
      wc.on(event as never, listener as never)
      listening.push([event, listener])
      return wc
    }) as WebContents['on']
    const once = ((event: string, listener: (...args: unknown[]) => void) => {
      wc.once(event as never, listener as never)
      listening.push([event, listener])
      return wc
    }) as WebContents['once']
    // How far its page has loaded, for the bar above it.
    const stopProgress = watchLoadProgress(wc, (progress) => this.emit({ type: 'tab.progress', tabId, progress }, 'chrome'))
    this.unwire.set(tabId, () => {
      for (const [event, listener] of listening) wc.removeListener(event as never, listener as never)
      stopProgress()
    })
    const update = (patch: Partial<Tab>): void => {
      // Quick View's tab isn't in the sidebar, but its card shows its title and icon.
      const tab = this.tab(tabId) ?? (this.quickView?.tab.id === tabId ? this.quickView.tab : undefined)
      if (!tab) return
      Object.assign(tab, patch)
      this.broadcast()
    }
    const navState = (): Partial<Tab> => ({
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward()
    })

    on('before-input-event', (_event, input) => {
      if (input.type === 'keyUp' && input.key === 'Control' && this.recentCycle) this.endRecentCycle()
    })
    // Clicking into a split pane makes it the focused (active) tab.
    on('focus', () => {
      if (tabId === this.activeTabId) return
      const split = this.splitOf(tabId)
      if (!split || split !== this.activeSplit()) return
      this.activeTabId = tabId
      const tab = this.tab(tabId)
      if (tab) tab.lastActiveAt = Date.now()
      const space = this.space(this.activeSpaceId)
      if (space) space.lastTabId = tabId
      this.extensions?.apiFor(wc.session)?.selectTab(wc)
      this.broadcast()
    })
    // A page with unsaved changes asks before it's left, as in Chrome (Electron would otherwise cancel silently).
    on('will-prevent-unload', (event) => {
      if (this.win.isDestroyed()) return event.preventDefault()
      const gentle = this.closingGently.get(wc.id)
      if (gentle) {
        if (gentle.leave) event.preventDefault()
        else gentle.stayed()
        return
      }
      this.askingToLeave.add(tabId)
      const choice = dialog.showMessageBoxSync(this.win, {
        type: 'question',
        buttons: ['Leave', 'Stay'],
        defaultId: 0,
        cancelId: 1,
        message: 'Leave site?',
        detail: 'Changes you made may not be saved.'
      })
      this.askingToLeave.delete(tabId)
      if (choice === 0) event.preventDefault()
      // Staying cancels a tab close that was waiting for the page.
      else this.closingTabs.delete(tabId)
    })
    // Dialogs belong to the page that asked; a new page (or a closed tab) cancels them.
    on('did-start-navigation', (details) => {
      if (!details.isMainFrame || details.isSameDocument) return
      this.dropDialogs(tabId)
      if (this.linkStatus?.tabId === tabId) this.hideLinkStatus(false)
      // A new page: its language is checked again once it loads, untranslated.
      this.stopTranslating(tabId)
      if (this.tab(tabId)?.language || this.tab(tabId)?.translation) update({ language: null, translation: null })
    })
    once('destroyed', () => {
      this.dropDialogs(tabId)
      // Gone without Zepper closing the tab (a page that closed after Memory Saver let it stay, say):
      // the tab stays, unloaded, and loads again (now, if you're looking at it).
      setImmediate(() => {
        const showing = this.attached.has(tabId)
        if (!this.forgetDeadView(tabId) || this.windowClosed || this.hub.quitting) return
        if (showing) this.activateTab(tabId, { keepRecency: true })
        this.broadcast()
      })
    })
    // The link under the pointer (or none): its address in the page's corner.
    on('update-target-url', (_event, url) => this.onTargetUrl(tabId, url))
    on('did-start-loading', () => update({ loading: true }))
    on('did-stop-loading', () => {
      this.settledAt.set(tabId, Date.now())
      update({ loading: false, ...navState() })
    })
    // DevTools opened or closed any way (a shortcut, the developer bar, their own ×): the bar's buttons follow.
    on('devtools-opened', () => {
      if (!this.devtools.has(tabId)) this.devtools.set(tabId, 'elements')
      this.broadcast()
    })
    on('devtools-closed', () => {
      this.devtools.delete(tabId)
      // Rounded again (see layout).
      this.layout()
      this.broadcast()
    })
    on('page-title-updated', (_event, title) => {
      // An error page's ("This page crashed"): the tab keeps its page's title, or its address.
      if (this.errorPages.has(wc.getURL())) return
      this.noteBackgroundUpdate(tabId, wc)
      update({ title })
      if (this.tab(tabId)?.media) void this.refreshMedia(tabId, wc)
      if (this.kind !== 'private') this.dataFor(wc).history.updateTitle(wc.getURL(), title)
    })
    on('page-favicon-updated', (_event, favicons) => {
      const favicon = favicons[0] ?? null
      // A pinned tab pinned before its page loaded learns its icon once it's on its pinned page.
      const tab = this.tab(tabId)
      if (favicon && tab?.pinned && !tab.pinned.favicon && stripHash(tab.url) === stripHash(tab.pinned.url)) tab.pinned.favicon = favicon
      this.noteBackgroundUpdate(tabId, wc)
      update({ favicon })
    })
    on('did-navigate', (_event, url) => {
      // What the last page asked for goes with it (a link to an app stands: pages move on as they hand over).
      this.dropPrompts((p) => p.webContentsId === wc.id && !p.app)
      const failed = this.errorPages.get(url)
      if (failed) {
        // Zepper's error page stands in for the address that failed: the tab keeps that address
        // (for the URL bar, reload and restore), and Back skips the failed attempts before it.
        const history = wc.navigationHistory
        for (let i = history.getActiveIndex() - 1; i >= 0; i--) {
          const entry = history.getEntryAtIndex(i)?.url
          if (entry !== failed && this.errorPages.get(entry) !== failed) break
          history.removeEntryAtIndex(i)
        }
        return update({ url: failed, blockedCount: 0, media: null, ...navState() })
      }
      const reading = this.readerPages.get(url)
      // Reader Mode stands in for the page it shows: the tab keeps that page's address.
      if (reading) return update({ url: reading.url, reader: true, blockedCount: 0, media: null, ...navState() })
      update({ url, reader: false, blockedCount: 0, media: null, ...navState() })
      this.applySiteZoom(wc, url)
      if (this.kind !== 'private') this.dataFor(wc).history.record(url, wc.getTitle())
    })
    // In-page address changes are visits once they settle: maps and infinite scroll rewrite the
    // address constantly, and every step would otherwise be a visit.
    let inPageVisit: NodeJS.Timeout | null = null
    on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isMainFrame) return
      update({ url, ...navState() })
      if (this.kind === 'private') return
      if (inPageVisit) clearTimeout(inPageVisit)
      inPageVisit = setTimeout(() => {
        inPageVisit = null
        if (!wc.isDestroyed() && wc.getURL() === url) this.dataFor(wc).history.record(url, wc.getTitle())
      }, 2000)
    })
    // As in Chrome and Firefox, the sound indicator stays on for a moment after the sound stops, so a
    // pause for breath or a quiet moment in a video doesn't turn it off and on. Pausing the page's player
    // turns it off right away.
    let hold: NodeJS.Timeout | null = null
    let pausedAt = 0
    // How long the tab has really made sound since it started (its quiet moments not counted): the
    // held indicator says nothing about that, and a ping is over in a moment where music goes on.
    let soundSince = 0
    let soundBefore = 0
    let mediaCheck: NodeJS.Timeout | null = null
    const heard = (): number => soundBefore + (soundSince ? Date.now() - soundSince : 0)
    const quiet = (): void => {
      if (hold) clearTimeout(hold)
      hold = null
      soundBefore = 0
      if (this.tab(tabId)?.audible) update({ audible: false, audibleAt: Date.now() })
    }
    // Only media gets the now-playing card and the offer to pause the rest: not a sound that's over in
    // a moment (a notification ping), nor one with no player behind it (a ringtone, call audio).
    const checkMedia = (): void => {
      mediaCheck = null
      const tab = this.tab(tabId)
      // A call (camera, microphone or screen in use) isn't media either.
      if (wc.isDestroyed() || !tab?.audible || tab.capture || tab.media) return
      // Not enough sound yet (a pause): looked at again when it comes back.
      if (heard() < MEDIA_SETTLE_MS) return
      void this.refreshMedia(tabId, wc, true).then((media) => media && this.offerToPauseOthers(tabId))
    }
    on('media-paused', () => {
      pausedAt = Date.now()
      if (hold) quiet()
    })
    on('audio-state-changed', (event) => {
      if (!event.audible) {
        if (soundSince) soundBefore += Date.now() - soundSince
        soundSince = 0
        if (!this.tab(tabId)?.audible) return
        if (Date.now() - pausedAt < PAUSED_SOUND_MS) return quiet()
        hold ??= setTimeout(quiet, AUDIBLE_HOLD_MS)
        return
      }
      soundSince = Date.now()
      const held = hold !== null
      if (hold) clearTimeout(hold)
      hold = null
      // Sound again within the hold: the same playing, which never stopped.
      if (!held || !this.tab(tabId)?.audible) {
        soundBefore = 0
        update({ audible: true, audibleAt: Date.now() })
      }
      mediaCheck ??= setTimeout(checkMedia, Math.max(0, MEDIA_SETTLE_MS - heard()))
    })
    on('enter-html-full-screen', () => {
      this.htmlFullscreen = true
      this.layout()
      this.broadcast()
    })
    on('leave-html-full-screen', () => {
      this.htmlFullscreen = false
      this.layout()
      this.broadcast()
    })
    on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      // A typed address goes to HTTPS first; a site without it gets plain HTTP instead of an error.
      const typed = normalizedUrl(url)
      if (this.httpsFirst.delete(typed) && code !== -105 && /^https:/.test(typed)) {
        wc.loadURL(typed.replace(/^https:/, 'http:')).catch(() => {})
        return
      }
      // A plain-HTTP page we upgraded: the site has no (working) HTTPS, so load it as it was.
      const http = this.hub.services.adblock.https.fallback(url, code)
      if (http) {
        wc.loadURL(http).catch(() => {})
        return
      }
      // What went wrong, said as Chrome says it (refused, not found, no internet, an expired certificate…).
      const page = errorPage(url, describeError(code), description || `ERR ${code}`)
      this.errorPages.set(page, url)
      update({ title: safeHost(url) || url })
      if (this.errorPages.size > 100) this.errorPages.delete(this.errorPages.keys().next().value!)
      wc.loadURL(page).catch(() => {})
    })
    on('render-process-gone', (_event, details) => {
      // Zepper closing the page itself (unloading the tab, closing the window, quitting) isn't a crash.
      if (details.reason === 'clean-exit' || this.windowClosed || this.hub.quitting || this.closedHere.has(wc)) return
      const tab = this.tab(tabId)
      if (!tab || !tab.loaded) return
      update({ loading: false, audible: false, media: null })
      this.clearCapture(tabId)
      // Out of sight, the tab unloads (as Memory Saver's do) and loads again when you open it, as Chrome
      // reloads a background tab whose page went away.
      if (!this.attached.has(tabId)) {
        this.destroyView(tab)
        tab.discarded = true
        return this.broadcast()
      }
      // The tab you're on stays, with a page explaining what happened; reloading brings the page back.
      const page = errorPage(tab.url, crashError(), details.reason === 'oom' ? 'Out of memory' : `Error code: ${details.reason}`)
      this.errorPages.set(page, tab.url)
      wc.loadURL(page).catch(() => {})
    })
    on('unresponsive', () => void this.onUnresponsive(tabId, wc))
    // ⌘-scroll zooms like the menu does; pinch-to-zoom magnifies (Electron turns it off by default).
    on('zoom-changed', (_event, direction) => this.zoomPage(wc, direction === 'in' ? 1 : -1))
    on('did-finish-load', () => {
      const reading = this.readerPages.get(wc.getURL())
      if (reading) void fillReader(wc, reading.article)
      void wc.setVisualZoomLevelLimits(1, 3).catch(() => {})
      this.notePage(wc)
      void this.detectLanguage(tabId, wc)
    })
    on('found-in-page', (_event, result) => {
      if (tabId !== this.activeTabId) return
      this.emit({ type: 'find.result', result: { active: result.activeMatchOrdinal, matches: result.matches } }, 'overlay')
    })
    on('context-menu', (_event, params) => this.pageContextMenu(tabId, wc, params))
    wc.setWindowOpenHandler((details) => this.handleWindowOpen(tabId, details))
    const wcId = wc.id
    on('input-event', (_event, input) => {
      if (USER_INPUT.has(input.type)) this.lastInput.set(wcId, Date.now())
    })
    on('did-create-window', (win) => this.adoptPopup(win, tabId))
    // Chromium doesn't ask for a new tab that's sent straight to an app (a sign-in page's redirect, say).
    const toApp = (details: { url: string; isMainFrame: boolean }): void => {
      if (details.isMainFrame && !wc.getURL() && appLinkScheme(details.url)) this.requestAppLink(wc, details.url)
    }
    on('did-redirect-navigation', toApp)
    // A page (or frame) that goes elsewhere leaves its camera, microphone and screen behind.
    on('did-start-navigation', (details) => {
      toApp(details)
      if (details.isMainFrame && !details.isSameDocument) {
        this.clearCapture(tabId)
        this.updatedInBackground.delete(tabId)
      }
      // Another page, or another view in an app: what was typed was sent or left behind.
      if (details.isMainFrame) this.typedIn.delete(tabId)
    })
    on('did-frame-navigate', (_event, _url, _code, _status, isMainFrame, processId, routingId) => {
      if (!isMainFrame) this.setFrameCapture(tabId, `${processId}:${routingId}`, null)
    })
    once('destroyed', () => {
      this.lastInput.delete(wcId)
      this.popupTimes.delete(wcId)
      this.captureFrames.delete(tabId)
    })
  }

  /**
   * A page out of sight changed its title or icon after it had loaded (as Chrome counts it, not while
   * loading): an unread count or a new message, so it's still doing something for you.
   */
  private noteBackgroundUpdate(tabId: string, wc: WebContents): void {
    if (tabId === this.activeTabId || this.attached.has(tabId) || wc.isLoading()) return
    const settled = this.settledAt.get(tabId)
    if (settled !== undefined && Date.now() - settled >= SETTLED_AFTER_MS) this.updatedInBackground.add(tabId)
  }

  /** The page preload says you've typed something in a frame (or sent it). */
  onTyping(wc: WebContents, frame: WebFrameMain | null, typing: boolean): void {
    const tabId = this.tabByWebContents.get(wc.id)
    if (!tabId || !frame) return
    const frames = this.typedIn.get(tabId) ?? new Set<string>()
    const key = `${frame.processId}:${frame.routingId}`
    if (typing) frames.add(key)
    else frames.delete(key)
    if (frames.size > 0) this.typedIn.set(tabId, frames)
    else this.typedIn.delete(tabId)
  }

  /** The page preload says what a frame is capturing now (camera, microphone, screen). */
  onCapture(wc: WebContents, frame: WebFrameMain | null, detail: string): void {
    const tabId = this.tabByWebContents.get(wc.id)
    if (!tabId || !frame) return
    let state: Partial<CaptureState>
    try {
      state = JSON.parse(detail) as Partial<CaptureState>
    } catch {
      return
    }
    const on: CaptureState = {
      camera: state.camera === true,
      microphone: state.microphone === true,
      screen: state.screen === true,
      call: state.call === true
    }
    this.setFrameCapture(tabId, `${frame.processId}:${frame.routingId}`, on.camera || on.microphone || on.screen || on.call ? on : null)
  }

  private setFrameCapture(tabId: string, frameKey: string, state: CaptureState | null): void {
    const frames = this.captureFrames.get(tabId) ?? new Map<string, CaptureState>()
    if (state) frames.set(frameKey, state)
    else if (!frames.delete(frameKey)) return
    if (frames.size) this.captureFrames.set(tabId, frames)
    else this.captureFrames.delete(tabId)
    this.applyCapture(tabId)
  }

  private clearCapture(tabId: string): void {
    if (!this.captureFrames.delete(tabId)) return
    this.applyCapture(tabId)
  }

  /** The tab shows what any of its frames is using. */
  private applyCapture(tabId: string): void {
    const tab = this.tab(tabId)
    if (!tab) return
    const frames = [...(this.captureFrames.get(tabId)?.values() ?? [])]
    const next: CaptureState | null = frames.length
      ? {
          camera: frames.some((f) => f.camera),
          microphone: frames.some((f) => f.microphone),
          screen: frames.some((f) => f.screen),
          call: frames.some((f) => f.call)
        }
      : null
    const same = next === tab.capture || (next && tab.capture && JSON.stringify(next) === JSON.stringify(tab.capture))
    if (same) return
    tab.capture = next
    this.broadcast()
  }

  private handleWindowOpen(openerId: string, details: HandlerDetails): WindowOpenHandlerResponse {
    const openerContents = this.views.get(openerId)?.webContents
    // A page's floating call window: only when you asked (a click) or Zepper did (leaving a call).
    if (details.frameName === DOCUMENT_PIP_FRAME && openerContents) {
      const asked = Date.now() - (this.lastInput.get(openerContents.id) ?? 0) <= USER_ACTIVATION_MS || this.autoDocPips.has(openerId)
      if (!asked) return { action: 'deny' }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegrationInSubFrames: true, safeDialogs: true }
        },
        // Zepper makes the window itself, to give it a title bar with Back to tab (see CallWindow).
        createWindow: (options) => {
          const page = (options as typeof options & { webContents: WebContents }).webContents
          this.openCallWindow(openerId, page, details.features)
          return page
        }
      }
    }
    if (openerContents && this.blocksPopup(openerContents)) {
      if (openerId === this.activeTabId || this.attached.has(openerId)) {
        const origin = originOf(openerContents.getURL())
        const real = /^https?:/.test(details.url)
        this.toast({
          id: 'popup-blocked',
          message: 'Pop-ups blocked',
          description: `${safeHost(origin) || 'This site'} kept opening windows`,
          secondaryAction: real ? { label: 'Open', command: { type: 'tab.open', input: details.url, where: 'new' } } : undefined,
          action: { label: 'Always Allow', command: { type: 'site.setPermission', origin, permission: 'popups', state: 'allow' } },
          timeout: 6000
        })
      }
      return { action: 'deny' }
    }
    // A link to another app needs no tab or window of its own.
    if (openerContents && appLinkScheme(details.url)) {
      this.requestAppLink(openerContents, details.url)
      return { action: 'deny' }
    }
    // Real popups (OAuth, payment flows) keep their own window so window.opener keeps working.
    // As in Chrome, a page's popups and tabs stay when it closes (Electron would close them with it).
    if (details.disposition === 'new-window' && details.features) {
      return {
        action: 'allow',
        outlivesOpener: true,
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegrationInSubFrames: true, safeDialogs: true, plugins: true }
        }
      }
    }
    const opener = this.tab(openerId)
    const spaceId = opener?.spaceId ?? this.activeSpaceId
    const probe = makeTab({ kind: 'normal', url: details.url, spaceId })
    if (openerContents && this.sessionFor(probe) !== openerContents.session) {
      // A link from an Essential into a space with its own sign-ins: open it in that space's
      // profile, where the tab lives, rather than carrying the Essential's session along.
      this.insertNormalTab(probe, undefined)
      if (details.disposition === 'background-tab') {
        this.fillTabMeta(probe)
        this.broadcast()
      } else this.activateTab(probe.id)
      return { action: 'deny' }
    }
    return {
      action: 'allow',
      outlivesOpener: true,
      createWindow: (options) => {
        const tab = makeTab({ kind: 'normal', url: details.url, spaceId })
        this.insertNormalTab(tab, opener?.kind === 'normal' ? opener.id : undefined)
        this.openers.set(tab.id, openerId)
        // Electron passes the pre-created guest in `options.webContents`; returning
        // that same WebContents keeps window.opener intact. It's missing from the typings.
        const guest = (options as typeof options & { webContents: WebContents }).webContents
        const view = this.ensureView(tab, guest)
        if (details.disposition === 'background-tab') this.broadcast()
        else this.activateTab(tab.id)
        return view.webContents
      }
    }
  }

  /**
   * Pop-up blocking. Windows you open by clicking or typing are never blocked. On their own, pages can
   * open a couple (sign-in, payment, a call's companion window); a site that keeps going (a flood
   * of ad windows) is stopped. Per site: "allow" never blocks, "block" allows only after a click.
   */
  private blocksPopup(opener: WebContents): boolean {
    const now = Date.now()
    if (now - (this.lastInput.get(opener.id) ?? 0) <= USER_ACTIVATION_MS) return false
    const state = this.permissionsOf(opener.session).get(originOf(opener.getURL()), 'popups')
    if (state === 'allow') return false
    if (state === 'block') return true
    if (!this.settings.blockPopups) return false
    const recent = (this.popupTimes.get(opener.id) ?? []).filter((at) => now - at < POPUP_BURST_MS)
    recent.push(now)
    this.popupTimes.set(opener.id, recent)
    return recent.length > POPUP_BURST_LIMIT
  }

  /** A page's floating call window: the size the page asked for, bottom right, above everything (like Chrome's). */
  private openCallWindow(tabId: string, page: WebContents, features: string): void {
    const size = (key: string, fallback: number): number => Number(new RegExp(`${key}=(\\d+)`).exec(features)?.[1]) || fallback
    const area = screen.getDisplayMatching(this.win.getBounds()).workArea
    this.docPips.get(tabId)?.close()
    // The page draws this window from its own tab, which is in the background once you've switched
    // away; a background tab gets no animation frames, so the window would stay black. It keeps
    // drawing while the window is open, as in Chrome.
    const opener = this.views.get(tabId)?.webContents
    opener?.setBackgroundThrottling(false)
    const call = new CallWindow(this.callHost, tabId, page, { width: size('width', 400), height: size('height', 300) }, area, () => {
      if (this.docPips.get(tabId) === call) {
        this.docPips.delete(tabId)
        this.autoDocPips.delete(tabId)
      }
      if (opener && !opener.isDestroyed() && !this.docPips.has(tabId)) opener.setBackgroundThrottling(true)
    })
    this.docPips.set(tabId, call)
    this.watchPopupPage(page, tabId)
    call.win.setTitle(safeHost(opener?.getURL() ?? '') || 'Call')
    this.broadcast()
  }

  /** A choice you made in Zepper's own UI for a page (a prompt, the share picker) counts as a click there. */
  private activatedFromUi(webContentsId: number): void {
    this.lastInput.set(webContentsId, Date.now())
  }

  /**
   * Reads what a tab is playing, from its page and its frames (an embedded player). `confirm`: the tab
   * just started making sound, and only gets media details if that's real media. Returns whether it is.
   */
  private async refreshMedia(tabId: string, wc: WebContents, confirm = false): Promise<boolean> {
    const tab = this.tab(tabId)
    if (!tab || wc.isDestroyed()) return false
    // Players that tick their title every second would ask every second: at most every few seconds.
    const last = this.mediaReadAt.get(tabId) ?? 0
    if (tab.media && Date.now() - last < MEDIA_REFRESH_MS) return true
    this.mediaReadAt.set(tabId, Date.now())
    type Meta = { title: string; artist: string; artwork: string | null }
    // Reading it needs no user gesture, so the page isn't handed one.
    const found = await Promise.all(
      wc.mainFrame.framesInSubtree.map(
        (frame) => frame.executeJavaScript(MEDIA_METADATA_SCRIPT, false).catch(() => null) as Promise<Meta | null>
      )
    ).catch(() => [] as (Meta | null)[])
    const playing = found.filter((m): m is Meta => !!m)
    if (confirm && playing.length === 0) return false
    const meta = playing.find((m) => m.title) ?? playing[0] ?? null
    tab.media = {
      title: meta?.title || tab.title,
      artist: meta?.artist || safeHost(tab.url).replace(/^www\./, ''),
      artwork: meta?.artwork ?? null
    }
    this.broadcast()
    return true
  }

  onAdBlocked(webContentsId: number): void {
    const tab = this.tab(this.tabByWebContents.get(webContentsId))
    if (!tab) return
    tab.blockedCount += 1
    // Pages can block dozens of requests a second; refresh the counter a few times a second at most.
    if (this.blockedTimer) return
    this.blockedTimer = setTimeout(() => {
      this.blockedTimer = null
      this.broadcast()
    }, 400)
  }

  // ---------------------------------------------------------------------------
  // Spaces

  private switchSpace(id: string): void {
    if (id === this.activeSpaceId || !this.space(id)) return
    this.activeSpaceId = id
    const space = this.space(id)!
    const remembered = this.tab(space.lastTabId)
    if (remembered && remembered.spaceId === id) {
      this.activateTab(remembered.id)
    } else {
      this.clearActiveTab()
    }
    this.layout()
    this.broadcast()
  }

  switchSpaceRelative(delta: number): void {
    const index = this.spaces.findIndex((s) => s.id === this.activeSpaceId)
    const target = index + delta
    if (!this.settings.wrapSpaces && (target < 0 || target >= this.spaces.length)) return
    const next = this.spaces[(target + this.spaces.length) % this.spaces.length]
    this.switchSpace(next.id)
  }

  switchSpaceIndex(n: number): void {
    const space = this.spaces[n - 1]
    if (space) this.switchSpace(space.id)
  }

  private async createSpace(name: string, icon: string, theme: SpaceTheme, choice: ProfileChoice): Promise<void> {
    const space = makeSpace(name.trim() || 'Space', icon || '✨', theme)
    // Sign-ins are set up before the space opens, so its first page already has them.
    if (this.kind === 'main') await this.profileFor(choice, space)
    else space.profile = DEFAULT_PROFILE
    const index = this.spaces.findIndex((s) => s.id === this.activeSpaceId)
    this.spaces.splice(index + 1, 0, space)
    this.switchSpace(space.id)
  }

  /** Gives a space the chosen sign-ins: shared with another space, or its own (fresh or copied). */
  private async profileFor(choice: ProfileChoice, space: Space): Promise<void> {
    const from = choice.mode === 'new' ? undefined : this.space(choice.from)
    if (choice.mode === 'share' && from) {
      space.profile = from.profile
      return
    }
    space.profile = randomUUID()
    if (choice.mode === 'copy' && from) {
      await this.copyCookies(from.profile, space.profile)
      // Starting signed in includes the passwords, passkeys and site permissions (not the history).
      await this.hub.services.profiles.copy(from.profile, space.profile)
    }
  }

  /** Whether a space (in this window or another) still uses a profile. */
  usesProfile(profile: string): boolean {
    return this.spaces.some((space) => space.profile === profile)
  }

  /**
   * A space left a profile, or went: if no space uses it any more, its sign-ins are cleared and the
   * rest of its data goes too, except its passwords and passkeys, which move to the default profile.
   * Returns how many passwords and passkeys moved.
   */
  private async leftProfile(profile: string): Promise<number> {
    if (profile === DEFAULT_PROFILE || [...this.hub.browsers].some((browser) => browser.usesProfile(profile))) return 0
    void this.clearProfile(profile)
    return this.hub.retireProfile(profile)
  }

  /** What the default profile's spaces are called (where a deleted space's passwords go). */
  private defaultProfileName(): string {
    const names = this.spaces.filter((space) => space.profile === DEFAULT_PROFILE).map((space) => space.name)
    return names.length > 0 ? names.join(', ') : 'Essentials'
  }

  /** Changes an existing space's sign-ins; its open pages reload in the new profile. */
  private async setSpaceProfile(id: string, choice: ProfileChoice): Promise<void> {
    const space = this.space(id)
    if (!space || this.kind !== 'main') return
    const previous = space.profile
    await this.profileFor(choice, space)
    if (space.profile === previous) return
    for (const tab of this.tabs.filter((t) => t.spaceId === id)) this.rehome(tab)
    // A profile nothing uses any more is cleared (the default one always stays).
    const moved = await this.leftProfile(previous)
    this.broadcast()
    const label =
      choice.mode === 'share'
        ? `Sharing sign-ins with ${this.space(choice.from)?.name}`
        : choice.mode === 'copy'
          ? 'Copied sign-ins'
          : 'Started fresh'
    const passwords =
      moved > 0 ? ` · ${moved === 1 ? '1 saved password' : `${moved} saved passwords`} moved to ${this.defaultProfileName()}` : ''
    this.toast({ id: 'space-profile', message: label, description: `${space.name}${passwords}` })
  }

  /**
   * Seeds a profile with another's cookies, which is how most sites keep you signed in
   * (site storage like localStorage isn't copied).
   */
  private async copyCookies(fromProfile: string, toProfile: string): Promise<void> {
    const source = this.hub.profileSession(fromProfile)
    const target = this.hub.profileSession(toProfile)
    const cookies = await source.cookies.get({})
    await Promise.all(
      cookies.map((c) => {
        const host = (c.domain ?? '').replace(/^\./, '')
        if (!host) return Promise.resolve()
        return target.cookies
          .set({
            url: `${c.secure ? 'https' : 'http'}://${host}${c.path ?? '/'}`,
            name: c.name,
            value: c.value,
            domain: c.hostOnly ? undefined : c.domain,
            path: c.path,
            secure: c.secure,
            httpOnly: c.httpOnly,
            expirationDate: c.expirationDate,
            sameSite: c.sameSite
          })
          .catch(() => {})
      })
    )
    await target.cookies.flushStore().catch(() => {})
  }

  private updateSpace(id: string, patch: Partial<Pick<Space, 'name' | 'icon' | 'theme' | 'collapsedPins'>>): void {
    const space = this.space(id)
    if (!space) return
    if (patch.name !== undefined) patch.name = patch.name.trim() || space.name
    Object.assign(space, patch)
    this.broadcast()
  }

  private async deleteSpace(id: string): Promise<void> {
    const space = this.space(id)
    if (!space || this.spaces.length <= 1) return
    // Its own profile goes with it: say what happens to what's in it.
    const ownProfile =
      this.kind === 'main' &&
      space.profile !== DEFAULT_PROFILE &&
      ![...this.hub.browsers].some((browser) => browser.spaces.some((s) => s.id !== id && s.profile === space.profile))
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      message: `Delete “${space.name}”?`,
      detail: ownProfile
        ? `All of its pinned and open tabs will be closed, and its history, site permissions and downloads list deleted. Its saved passwords and passkeys move to ${this.defaultProfileName()}. This can’t be undone.`
        : 'All of its pinned and open tabs will be closed. This can’t be undone.',
      buttons: ['Delete Space', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    if (response !== 0) return
    for (const tab of this.tabs.filter((t) => t.spaceId === id)) {
      this.destroyView(tab)
      this.openers.delete(tab.id)
    }
    this.tabs = this.tabs.filter((t) => t.spaceId !== id)
    this.folders = this.folders.filter((f) => f.spaceId !== id)
    if (this.activeTabId && !this.tab(this.activeTabId)) this.activeTabId = null
    const wasActive = this.activeSpaceId === id
    this.spaces = this.spaces.filter((s) => s.id !== id)
    // Its own profile goes with it (the default profile is shared, so it stays).
    if (this.kind === 'main') void this.leftProfile(space.profile)
    if (wasActive) {
      this.activeSpaceId = '' // forces switchSpace to run
      this.switchSpace(this.spaces[0].id)
    }
    this.broadcast()
  }

  private unloadSpace(id: string): void {
    for (const tab of this.tabs.filter((t) => t.spaceId === id && t.loaded && t.id !== this.activeTabId)) {
      this.destroyView(tab)
      tab.discarded = true
    }
    this.broadcast()
  }

  // ---------------------------------------------------------------------------
  // Overlay: command palette, toasts, popovers

  private openPalette(mode: 'new' | 'current' | 'split'): void {
    // A Little Window's command bar goes somewhere else in its one page.
    if (this.kind === 'little') mode = 'current'
    this.paletteOpen = true
    this.broadcast()
    this.setOverlayMode('full')
    this.overlay.webContents.focus()
    const current = mode === 'current' ? this.tab(this.activeTabId) : undefined
    this.emit({ type: 'palette.open', mode, currentUrl: current?.url ?? null }, 'overlay')
  }

  private closePalette(refocus: boolean, heard?: number): void {
    this.paletteOpen = false
    this.broadcast()
    // The overlay closed something else as a permission prompt was on its way there: that one still stands.
    if (this.showingPrompt !== null && heard !== undefined && heard < this.showingPrompt) return
    if (this.showingPrompt !== null) {
      // Dismissing a permission prompt without answering denies it for now.
      const id = this.showingPrompt
      this.showingPrompt = null
      const prompt = this.prompts.find((p) => p.id === id)
      if (prompt) {
        this.prompts = this.prompts.filter((p) => p.id !== id)
        prompt.callback(false)
      }
    }
    // One that came while the command bar or another prompt was open gets its turn.
    if (this.prompts.length > 0) setTimeout(() => this.showNextPrompt(), 200)
    if (this.showingDialog !== null) {
      // A page dialog was covered (command bar, settings…) before it was answered; the page is
      // still waiting, so it comes back.
      this.showingDialog = null
      setTimeout(() => this.showNextDialog(), 150)
    }
    if (!refocus) return
    const wc = this.activeWebContents()
    if (wc) wc.focus()
    else this.win.webContents.focus()
  }

  private setOverlayMode(mode: OverlayMode): void {
    if (mode === 'full') this.autofill?.hide()
    if (mode !== 'peek' && this.peeking && mode !== 'hidden') {
      this.peeking = false
      this.showTrafficLights(!this.compact)
    }
    this.overlayMode = mode
    this.layoutOverlay()
  }

  toast(toast: ToastSpec): void {
    this.emit({ type: 'toast', toast }, 'overlay')
  }

  private copyUrl(markdown: boolean): void {
    const tab = this.tab(this.activeTabId)
    if (!tab) return
    const url = stripTracking(tab.url)
    clipboard.writeText(markdown ? `[${tab.title}](${url})` : url)
    this.toast({
      id: 'copy-url',
      message: markdown ? 'Copied as Markdown!' : 'Copied current URL!',
      timeout: 2500
    })
  }

  private toggleCompact(): void {
    this.compact = !this.compact
    this.peeking = false
    if (this.overlayMode === 'peek') this.setOverlayMode('hidden')
    // The traffic lights live in the sidebar; with the sidebar hidden they'd sit on the page.
    this.showTrafficLights(!this.compact)
    this.animateLayout()
    this.broadcast()
  }

  /**
   * Shows or hides the traffic lights and puts them in the sidebar's top row: the docked
   * sidebar, or the peek card (inset from the window edge), on whichever side it is. macOS
   * forgets custom positions after visibility and full-screen changes, so the position is
   * applied every time. In full screen they're always there, where macOS puts them in the strip
   * that slides down with the menu bar (otherwise that strip comes down empty, in compact mode).
   */
  private showTrafficLights(visible: boolean): void {
    if (process.platform !== 'darwin' || !this.win || this.win.isDestroyed()) return
    if (this.win.isFullScreen()) {
      this.lightsShown = false
      this.win.setWindowButtonVisibility(true)
      this.win.setWindowButtonPosition(null)
      return
    }
    this.lightsShown = visible
    this.win.setWindowButtonVisibility(visible)
    this.placeTrafficLights()
  }

  /**
   * Where the sidebar's top row starts: 17pt in from the left edge of the window, or with the sidebar
   * on the right, from its own left edge (where its padding is 2pt less), or the peek card's.
   */
  private placeTrafficLights(): void {
    if (process.platform !== 'darwin' || !this.lightsShown || this.win.isDestroyed() || this.win.isFullScreen()) return
    if (this.kind === 'little') return this.win.setWindowButtonPosition(LITTLE_LIGHTS)
    const inset = this.peeking ? PEEK_INSET : 0
    let x = TRAFFIC_LIGHTS.x + inset
    if (this.settings.sidebarPosition === 'right') {
      const [width] = this.win.getContentSize()
      const left = this.peeking ? width - (this.sidebarWidth + PEEK_HOVER_EXTRA) + PEEK_INSET : width - this.sidebarWidth
      x = left + TRAFFIC_LIGHTS.x - 2
    }
    this.win.setWindowButtonPosition({ x, y: TRAFFIC_LIGHTS.y + inset })
  }

  /** Where the pointer is in the window's content. */
  private pointer(): { x: number; y: number } {
    const cursor = screen.getCursorScreenPoint()
    const content = this.win.getContentBounds()
    return { x: cursor.x - content.x, y: cursor.y - content.y }
  }

  /** The pointer's over the peek card's hover area (the card, and a little past it). */
  private pointerOnPeekCard(): boolean {
    if (!this.peeking || this.overlayMode !== 'peek') return false
    const { x, y } = this.pointer()
    const [width, height] = this.win.getContentSize()
    const reach = this.sidebarWidth + PEEK_HOVER_EXTRA
    const across = this.settings.sidebarPosition === 'right' ? x >= width - reach && x < width : x >= 0 && x < reach
    return across && y >= 0 && y < height
  }

  /**
   * The card says the pointer left it, but the pointer can still be over it: on the traffic lights
   * (macOS's own buttons) or the card's top row (where macOS drags the window), the card can't see
   * it. Then it stays until the pointer really leaves.
   */
  private holdPeekWhilePointerOnCard(): void {
    if (!this.pointerOnPeekCard()) return
    // Every time: the pointer can come back onto the card and leave it again while it's followed.
    this.emit({ type: 'peek.hold' }, 'overlay')
    if (this.peekWatch) return
    this.peekWatch = setInterval(() => {
      if (!this.peeking || this.win.isDestroyed()) return this.stopPeekWatch()
      if (this.pointerOnPeekCard()) return
      this.stopPeekWatch()
      this.emit({ type: 'peek.leave' }, 'overlay')
    }, 80)
  }

  private stopPeekWatch(): void {
    if (this.peekWatch) clearInterval(this.peekWatch)
    this.peekWatch = null
  }

  private endPeek(): void {
    if (this.peekCheck) clearTimeout(this.peekCheck)
    this.peekCheck = null
    this.stopPeekWatch()
    this.peeking = false
    this.showTrafficLights(!this.compact)
  }

  /** The overlay starts over (reloaded, or its renderer went away): nothing stays open or covering. */
  private resetOverlay(): void {
    if (this.windowClosed) return
    this.endPeek()
    this.paletteOpen = false
    this.overlayReported = 'hidden'
    this.setOverlayMode('hidden')
    this.broadcast()
  }

  /** Compact mode: float the sidebar over the page while the pointer is at the window edge. */
  private setPeek(show: boolean): void {
    if (!this.compact || !this.settings.compactRevealOnHover) show = false
    if (show === this.peeking) return
    if (show && this.overlayMode === 'full') return
    this.peeking = show
    // Shown once the card has slid in (ui.peekLights), so they never float over the page alone.
    if (!show) this.showTrafficLights(false)
    if (show) {
      this.setOverlayMode('peek')
      this.emit({ type: 'peek.show' }, 'overlay')
      // If the overlay doesn't take it up, don't leave its (invisible) view over the sidebar's edge.
      if (this.peekCheck) clearTimeout(this.peekCheck)
      this.peekCheck = setTimeout(() => {
        this.peekCheck = null
        if (!this.peeking || this.overlayReported === 'peek' || this.overlayReported === 'full') return
        this.endPeek()
        if (this.overlayMode === 'peek') this.setOverlayMode('hidden')
      }, 800)
    } else if (this.overlayMode === 'peek') {
      this.setOverlayMode('hidden')
    }
  }

  // ---------------------------------------------------------------------------
  // Gestures

  /**
   * Two-finger horizontal swipes reported by the page preload, as in Chrome: the page stays put
   * while an arrow slides in from its edge with your fingers, a ring filling as you go; once letting
   * go would navigate, the circle fills in the space's colour. Letting go then (or flicking) goes
   * back or forward at once; letting go sooner slides the arrow away.
   */
  onPageSwipe(wc: WebContents, phase: 'update' | 'end', rawDx: number, peak: number): void {
    const tabId = this.tabByWebContents.get(wc.id)
    if (!tabId || !this.settings.swipeToNavigate || this.htmlFullscreen || !this.attached.has(tabId)) return
    const now = Date.now()
    // The momentum tail of a swipe that just navigated lands on the next page looking like a new
    // swipe. Ignore it until the trackpad goes quiet.
    if (this.swipeCooldown?.tabId === tabId && now < this.swipeCooldown.until) {
      this.swipeCooldown.until = now + 250
      return
    }
    if (this.swipeTabId !== tabId) {
      this.swipeTabId = tabId
      readNaturalScrolling()
    }
    // Swipe right is back either way; with natural scrolling off the wheel deltas are mirrored.
    const dx = naturalScrolling ? rawDx : -rawDx
    const direction = dx < 0 ? 'back' : 'forward'
    const allowed = direction === 'back' ? wc.navigationHistory.canGoBack() : wc.navigationHistory.canGoForward()
    const progress = Math.min(1, Math.abs(dx) / SWIPE_DISTANCE)

    if (phase === 'update') {
      if (allowed) this.showSwipeArrow(tabId, direction, progress)
      else this.hideSwipeArrow()
      return
    }
    this.swipeTabId = null
    const flick = peak >= FLICK_SPEED && Math.abs(dx) >= FLICK_DISTANCE
    if (!allowed || (progress < 1 && !flick)) return this.finishSwipeArrow(tabId, direction, progress, 'cancel')
    this.swipeCooldown = { tabId, until: now + 400 }
    this.finishSwipeArrow(tabId, direction, 1, 'commit')
    if (direction === 'back') wc.navigationHistory.goBack()
    else wc.navigationHistory.goForward()
  }

  /**
   * The hints view (the swipe arrow, a link's address), over the pages and under the overlay. It's made
   * when first needed and goes once unused for a while (HINTS_RELEASE_MS): a renderer kept for a hover.
   */
  private hintsView(): WebContentsView {
    if (this.hintsRelease) clearTimeout(this.hintsRelease)
    this.hintsRelease = null
    if (this.pageHints && !this.pageHints.webContents.isDestroyed()) return this.pageHints
    const view = new WebContentsView({ webPreferences: this.uiPrefs })
    view.setBackgroundColor('#00000000')
    view.setVisible(false)
    const wc = view.webContents
    wc.on('will-navigate', (event) => event.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Until it has loaded it can't be told anything: what it should show, once it can.
    wc.once('did-finish-load', () => {
      if (this.pageHints !== view) return
      if (this.hintsShowing === 'link') this.sendLinkStatus()
      else if (this.hintsShowing === 'swipe' && this.lastSwipe) this.sendSwipeArrow(...this.lastSwipe)
    })
    this.pageHints = view
    const children = this.win.contentView.children
    const under = children.indexOf(this.overlay)
    this.win.contentView.addChildView(view, under >= 0 ? under : children.length)
    this.callHost.load(wc, 'swipe.html')
    return view
  }

  /** The hints view, hidden, goes after a while unused (it's made again when needed). */
  private releaseHintsLater(): void {
    if (this.hintsRelease) clearTimeout(this.hintsRelease)
    this.hintsRelease = setTimeout(() => {
      this.hintsRelease = null
      const view = this.pageHints
      if (!view || this.hintsShowing || this.windowClosed) return
      this.pageHints = null
      removeView(this.win, view)
      if (!view.webContents.isDestroyed()) view.webContents.close()
    }, HINTS_RELEASE_MS)
  }

  /** The arrow's view, at the left or right edge of the tab's pane, halfway down. */
  private showSwipeArrow(tabId: string, direction: 'back' | 'forward', progress: number): void {
    const arrow = this.hintsView()
    const rect = this.panes().find((pane) => pane.tabId === tabId)?.page
    if (!arrow || !rect || arrow.webContents.isDestroyed()) return
    if (this.swipeArrowTimer) clearTimeout(this.swipeArrowTimer)
    this.swipeArrowTimer = null
    // The arrow takes the view over from a link's address.
    if (this.hintsShowing === 'link') this.hideLinkStatus(true)
    this.hintsShowing = 'swipe'
    const size = Math.min(SWIPE_ARROW_SIZE, rect.width, rect.height)
    arrow.setBounds({
      x: direction === 'back' ? rect.x : rect.x + rect.width - size,
      y: Math.round(rect.y + (rect.height - size) / 2),
      width: size,
      height: size
    })
    arrow.setBorderRadius(0)
    arrow.setVisible(true)
    this.sendSwipeArrow(tabId, direction, progress, 'move')
  }

  /** The arrow finishes (pops as it navigates, or slides away), then its view is hidden. */
  private finishSwipeArrow(tabId: string, direction: 'back' | 'forward', progress: number, phase: 'commit' | 'cancel'): void {
    if (this.hintsShowing !== 'swipe') return
    this.sendSwipeArrow(tabId, direction, progress, phase)
    if (this.swipeArrowTimer) clearTimeout(this.swipeArrowTimer)
    this.swipeArrowTimer = setTimeout(() => this.hideSwipeArrow(), SWIPE_ARROW_EXIT_MS)
  }

  private hideSwipeArrow(): void {
    if (this.swipeArrowTimer) clearTimeout(this.swipeArrowTimer)
    this.swipeArrowTimer = null
    if (this.hintsShowing !== 'swipe') return
    this.hintsShowing = null
    this.pageHints?.setVisible(false)
    this.releaseHintsLater()
  }

  // ---------------------------------------------------------------------------
  // Link status

  /**
   * The page points at a link (or at none): its address shows in the page's bottom-left corner, as in
   * Chrome. A third of the page wide at first, the whole address once you've pointed at it a moment,
   * and in the other corner when the pointer comes near.
   */
  private onTargetUrl(tabId: string, url: string): void {
    const timers = this.linkStatusTimers
    if (!url || !this.attached.has(tabId) || this.hintsShowing === 'swipe') {
      if (!this.linkStatus || this.linkStatus.tabId !== tabId || timers.linger) return
      timers.linger = setTimeout(() => {
        timers.linger = undefined
        this.hideLinkStatus(false)
      }, LINK_STATUS_LINGER_MS)
      return
    }
    clearTimeout(timers.linger)
    clearTimeout(timers.fade)
    timers.linger = timers.fade = undefined
    const same = this.linkStatus?.tabId === tabId && this.linkStatus.url === url
    if (!same) {
      this.linkStatus = { tabId, url, expanded: false, side: this.linkStatus?.side ?? 'left', size: this.linkStatus?.size ?? null }
      clearTimeout(timers.expand)
      timers.expand = setTimeout(() => {
        if (!this.linkStatus || this.linkStatus.url !== url) return
        this.linkStatus.expanded = true
        this.sendLinkStatus()
      }, LINK_STATUS_EXPAND_MS)
    }
    this.hintsView()
    this.hintsShowing = 'link'
    this.sendLinkStatus()
    // The pointer moves without the link changing; the bubble keeps out of its way.
    timers.watch ??= setInterval(() => this.placeLinkStatus(), 100)
  }

  private linkStatusPane(): Rectangle | undefined {
    const status = this.linkStatus
    return status ? this.panes().find((pane) => pane.tabId === status.tabId)?.page : undefined
  }

  private sendLinkStatus(): void {
    const status = this.linkStatus
    const rect = this.linkStatusPane()
    const wc = this.pageHints?.webContents
    if (!status || !wc || wc.isDestroyed()) return
    if (!rect) return this.hideLinkStatus(true)
    const room = rect.width - 2 * LINK_STATUS_INSET
    const maxWidth = Math.max(0, Math.round(status.expanded ? room : Math.min(room, Math.max(rect.width / 3, 260))))
    wc.send(IPC.event, { type: 'link.status', url: status.url, maxWidth } satisfies UiEvent)
  }

  /** The hints renderer measured the bubble: its view takes that size, in the corner. */
  private onLinkStatusSize(width: number, height: number): void {
    if (!this.linkStatus || this.hintsShowing !== 'link') return
    this.linkStatus.size = { width: Math.ceil(width), height: Math.ceil(height) }
    this.placeLinkStatus()
  }

  private placeLinkStatus(): void {
    const status = this.linkStatus
    const view = this.pageHints
    if (this.win.isDestroyed()) return this.clearLinkStatusTimers()
    const rect = this.linkStatusPane()
    if (!status?.size || !view || this.hintsShowing !== 'link') return
    if (!rect) return this.hideLinkStatus(true)
    const { width, height } = status.size
    const y = rect.y + rect.height - LINK_STATUS_INSET + LINK_STATUS_PAD - height
    const at = (side: 'left' | 'right'): Rectangle => ({
      x: side === 'left' ? rect.x + LINK_STATUS_INSET - LINK_STATUS_PAD : rect.x + rect.width - LINK_STATUS_INSET + LINK_STATUS_PAD - width,
      y,
      width,
      height
    })
    // Like Chrome's, it moves to the other corner when the pointer comes near (and back once it's gone).
    const near = (box: Rectangle): boolean => {
      const { x: px, y: py } = this.pointer()
      const m = LINK_STATUS_AVOID
      return px >= box.x - m && px < box.x + box.width + m && py >= box.y - m && py < box.y + box.height + m
    }
    if (status.side === 'left' && near(at('left'))) status.side = 'right'
    else if (status.side === 'right' && !near(at('left'))) status.side = 'left'
    view.setBounds(at(status.side))
    view.setBorderRadius(0)
    if (!view.getVisible()) view.setVisible(true)
  }

  private clearLinkStatusTimers(): void {
    const timers = this.linkStatusTimers
    for (const timer of [timers.expand, timers.linger, timers.fade]) clearTimeout(timer)
    clearInterval(timers.watch)
    this.linkStatusTimers = {}
  }

  /** The bubble fades and its view goes (at once when something else needs the view, or the page went). */
  private hideLinkStatus(now: boolean): void {
    const timers = this.linkStatusTimers
    clearTimeout(timers.expand)
    clearTimeout(timers.linger)
    clearInterval(timers.watch)
    timers.expand = timers.linger = timers.watch = undefined
    if (!this.linkStatus) return
    this.linkStatus = null
    const wc = this.pageHints?.webContents
    if (wc && !wc.isDestroyed()) wc.send(IPC.event, { type: 'link.status', url: null, maxWidth: 0 } satisfies UiEvent)
    const done = (): void => {
      timers.fade = undefined
      if (this.hintsShowing !== 'link' || this.linkStatus) return
      this.hintsShowing = null
      this.pageHints?.setVisible(false)
      this.releaseHintsLater()
    }
    clearTimeout(timers.fade)
    if (now) done()
    else timers.fade = setTimeout(done, LINK_STATUS_FADE_MS)
  }

  private sendSwipeArrow(tabId: string, direction: 'back' | 'forward', progress: number, phase: 'move' | 'commit' | 'cancel'): void {
    this.lastSwipe = [tabId, direction, progress, phase]
    const wc = this.pageHints?.webContents
    if (!wc || wc.isDestroyed()) return
    const space = this.space(this.tab(tabId)?.spaceId ?? this.activeSpaceId) ?? this.space(this.activeSpaceId)
    const system = process.platform === 'darwin' ? `#${systemPreferences.getAccentColor().slice(0, 6)}` : '#0a84ff'
    const accent = (space && themeAccent(space.theme)) || system
    wc.send(IPC.event, { type: 'swipe.progress', direction, progress, armed: progress >= 1, phase, accent } satisfies UiEvent)
  }

  /**
   * Animates the web view between the old and new content bounds so layout
   * changes (compact mode, sidebar side, gap) glide instead of jumping. The
   * chrome renderer runs a matching CSS transition.
   */
  private animateLayout(): void {
    const view = this.activeTabId ? this.views.get(this.activeTabId) : undefined
    if (!view || this.settings.reduceMotion || this.attached.size > 1) return this.layout()
    const from = view.getBounds()
    const to = this.panes().find((pane) => pane.tabId === this.activeTabId)?.page ?? this.contentBounds()
    const start = Date.now()
    const duration = 260
    const ease = (t: number): number => 1 - Math.pow(1 - t, 4)
    if (this.layoutAnimation) clearTimeout(this.layoutAnimation)
    const tick = (): void => {
      const t = Math.min(1, (Date.now() - start) / duration)
      const k = ease(t)
      const lerp = (a: number, b: number): number => Math.round(a + (b - a) * k)
      view.setBounds({
        x: lerp(from.x, to.x),
        y: lerp(from.y, to.y),
        width: lerp(from.width, to.width),
        height: lerp(from.height, to.height)
      })
      if (t < 1) {
        this.layoutAnimation = setTimeout(tick, 8)
      } else {
        this.layoutAnimation = null
        this.layout()
      }
    }
    tick()
    this.layoutOverlay()
  }

  // ---------------------------------------------------------------------------
  // Site info, permissions, find

  /** Cookie-holding domains that belong to the same site (registrable domain) as the page. */
  private async siteData(url: string): Promise<{ domain: string; cookies: number }[]> {
    const site = parseDomain(url).domain
    if (!site) return []
    const counts = new Map<string, number>()
    for (const cookie of await this.activeSession().cookies.get({})) {
      const domain = (cookie.domain ?? '').replace(/^\./, '')
      if (domain === site || domain.endsWith(`.${site}`)) counts.set(domain, (counts.get(domain) ?? 0) + 1)
    }
    return [...counts.entries()].map(([domain, cookies]) => ({ domain, cookies })).sort((a, b) => a.domain.localeCompare(b.domain))
  }

  private async clearDomain(domain: string): Promise<void> {
    const ses = this.activeSession()
    const cookies = (await ses.cookies.get({})).filter((c) => (c.domain ?? '').replace(/^\./, '') === domain)
    await Promise.all(
      cookies.map((c) => ses.cookies.remove(`http${c.secure ? 's' : ''}://${domain}${c.path ?? '/'}`, c.name).catch(() => {}))
    )
    await Promise.all(['https', 'http'].map((scheme) => ses.clearStorageData({ origin: `${scheme}://${domain}` }).catch(() => {})))
  }

  private siteInfo(): SiteInfo | null {
    const tab = this.tab(this.activeTabId)
    if (!tab) return null
    let parsed: URL | null
    try {
      parsed = new URL(tab.url)
    } catch {
      parsed = null
    }
    const host = parsed?.hostname ?? tab.url
    const origin = originOf(tab.url)
    const captured = this.certificates.get(host)
    const https = parsed?.protocol === 'https:'
    return {
      url: tab.url,
      origin,
      host,
      secure: https && (captured?.trusted ?? true),
      insecureReason: https
        ? captured && !captured.trusted
          ? 'The certificate for this site isn’t trusted.'
          : null
        : parsed?.protocol === 'http:'
          ? 'Information you send to this site could be seen by others.'
          : 'This is a local or internal page.',
      certificate: https ? this.certificates.info(host) : null,
      chain: https ? this.certificates.chain(host) : null,
      siteData: [],
      blockedCount: tab.blockedCount,
      adblockEnabled: this.settings.adblock,
      adblockSite: this.adblock.protects(tab.url),
      siteDomain: parseDomain(tab.url).domain || host,
      protections: PROTECTIONS.map(({ key, label, setting }) => ({
        key,
        label,
        global: this.settings[setting] === true,
        site: this.adblock.protects(tab.url, key)
      })),
      permissions: /^https?:/.test(tab.url) ? this.permissionsFor(tab).list(origin) : []
    }
  }

  private async openSiteInfo(anchor: Rect): Promise<void> {
    const info = this.siteInfo()
    if (!info) return
    if (/^https?:/.test(info.url)) info.siteData = await this.siteData(info.url)
    this.handle({ type: 'ui.openPopover', popover: { kind: 'siteInfo', anchor, info } })
  }

  /**
   * A page asked for Widevine while it's off. Like Brave, offer to turn it on:
   * once per site per session, only for the tab you're looking at.
   */
  onWidevineNeeded(wc: WebContents, _frameHost: string): void {
    const tabId = this.tabByWebContents.get(wc.id)
    const tab = this.tab(tabId)
    if (!tab || this.settings.widevine || !this.settings.widevinePrompt) return
    this.widevineTabs.add(tab.id)
    const site = parseDomain(tab.url).domain || safeHost(tab.url)
    if (this.widevineAsked.has(site) || tab.id !== this.activeTabId || this.overlayMode === 'full') return
    this.widevineAsked.add(site)
    const bounds = this.contentBounds()
    const anchor = { x: bounds.x + 4, y: bounds.y, width: 0, height: 0 }
    this.handle({ type: 'ui.openPopover', popover: { kind: 'widevine', anchor, host: site, restart: this.hub.widevineNeedsRestart() } })
  }

  private respondToWidevine(choice: 'install' | 'later' | 'never'): void {
    if (choice === 'install') {
      this.settingsStore.update({ widevine: true })
      // castLabs' updater can only install it on a fresh launch: restart (you agreed in the prompt).
      if (this.hub.widevine.state === 'restart') return this.hub.relaunch()
      this.toast({ id: 'widevine', message: 'Installing Widevine…', description: 'Downloading it from Google', timeout: 8000 })
    } else if (choice === 'never') {
      this.settingsStore.update({ widevinePrompt: false })
      this.toast({
        id: 'widevine',
        message: 'Zepper won’t ask again',
        description: 'Turn on Widevine any time in Settings → Media.',
        timeout: 4500
      })
    } else {
      this.toast({
        id: 'widevine',
        message: 'Protected video won’t play here',
        description: 'Turn on Widevine any time in Settings → Media.',
        timeout: 3500
      })
    }
  }

  onWidevineReady(): void {
    const waiting = [...this.widevineTabs].filter((id) => this.views.has(id))
    this.widevineTabs.clear()
    for (const id of waiting) this.reloadPage(this.views.get(id)?.webContents)
    if (waiting.length > 0 || this.win.isFocused()) {
      this.toast({
        id: 'widevine',
        message: 'Widevine is ready',
        description: waiting.length > 0 ? 'Reloaded the page that needed it.' : 'Protected video can play now.'
      })
    }
  }

  onWidevineFailed(): void {
    if (this.widevineTabs.size === 0 && !this.win.isFocused()) return
    this.toast({
      id: 'widevine',
      message: 'Couldn’t install Widevine',
      description: 'Check your connection, then try again in Settings → Media.',
      timeout: 5000
    })
  }

  /** Turns ad blocking off (or back on) for one site, then reloads its tabs so it takes effect. */
  /** One protection on or off for one site; its pages reload so it takes effect. */
  private setSiteProtection(domain: string, key: Protection, enabled: boolean): void {
    if (!domain || !PROTECTIONS.some((p) => p.key === key)) return
    const current = (this.settings.siteExceptions[domain] ?? []).filter((k) => k !== key)
    const next = enabled ? current : [...current, key]
    const exceptions = { ...this.settings.siteExceptions }
    if (next.length > 0) exceptions[domain] = next
    else delete exceptions[domain]
    this.settingsStore.update({ siteExceptions: exceptions })
    this.reloadSite(domain)
  }

  private reloadSite(domain: string): void {
    for (const tab of this.tabs) {
      if (!tab.loaded || (parseDomain(tab.url).domain || safeHost(tab.url)) !== domain) continue
      this.reloadPage(this.views.get(tab.id)?.webContents)
    }
  }

  private setSiteAdblock(domain: string, enabled: boolean): void {
    if (!domain) return
    const list = this.settings.adblockAllowlist.filter((d) => d !== domain)
    this.settingsStore.update({ adblockAllowlist: enabled ? list : [...list, domain] })
    this.reloadSite(domain)
  }

  private async exportCertificate(index: number): Promise<void> {
    const info = this.siteInfo()
    const pem = info && this.certificates.pem(info.host, index)
    if (!info || !pem) return
    const entry = info.chain?.entries[index]
    const name = (entry?.commonName || info.host).replace(/[^\w.-]+/g, '_')
    const { canceled, filePath } = await dialog.showSaveDialog(this.win, {
      defaultPath: join(app.getPath('downloads'), `${name}.pem`),
      filters: [{ name: 'Certificate', extensions: ['pem', 'crt'] }]
    })
    if (canceled || !filePath) return
    await writeFile(filePath, pem)
    this.toast({ id: 'cert-exported', message: 'Certificate exported', description: basename(filePath) })
  }

  private async clearSiteData(origin: string): Promise<void> {
    const ses = this.activeSession()
    await ses.clearStorageData({ origin })
    await ses.clearCache()
    this.toast({ id: 'site-data-cleared', message: 'Site data cleared', description: safeHost(origin) })
    this.reloadPage(this.activeWebContents())
  }

  // ---------------------------------------------------------------------------
  // Screen sharing

  /**
   * A page called getDisplayMedia: your tabs, windows and screens, in Zepper's picker (like Chrome's).
   * A tab can share its own sound; a window or screen can share the Mac's (macOS 14.2 and later).
   */
  async chooseShareSource(
    wc: WebContents,
    request: DisplayMediaRequestHandlerHandlerRequest,
    callback: (streams: Streams) => void
  ): Promise<void> {
    if (this.share) this.cancelShare()
    let answered = false
    // The page closing or going somewhere else takes its picker with it (as in Chrome).
    const onGone = (): void => {
      if (this.share?.id !== pending.id) return
      this.share = null
      pending.answer(null)
      this.emit({ type: 'share.close', id: pending.id }, 'overlay')
    }
    const onNavigate = (details: { isMainFrame: boolean; isSameDocument: boolean }): void => {
      if (details.isMainFrame && !details.isSameDocument) onGone()
    }
    const pending: PendingShare = {
      id: ++this.shareSeq,
      webContentsId: wc.id,
      audio: request.audioRequested,
      tabs: new Map(),
      sources: new Map(),
      answer: (streams) => {
        if (answered) return
        answered = true
        if (!wc.isDestroyed()) {
          wc.off('destroyed', onGone)
          wc.off('did-start-navigation', onNavigate)
        }
        try {
          if (streams) callback(streams)
          else declineShare(callback)
        } catch (error) {
          console.warn('[share] could not start sharing', error)
        }
      }
    }
    this.share = pending
    wc.once('destroyed', onGone)
    wc.on('did-start-navigation', onNavigate)

    const screenAccess = systemPreferences.getMediaAccessStatus('screen') === 'granted'
    const captured = await desktopCapturer
      .getSources({ types: ['window', 'screen'], thumbnailSize: { width: 400, height: 250 }, fetchWindowIcons: true })
      .catch(() => [] as DesktopCapturerSource[])
    if (this.share !== pending) return
    const preview = (image: NativeImage | null | undefined): string | null =>
      image && !image.isEmpty() ? `data:image/jpeg;base64,${image.toJPEG(78).toString('base64')}` : null
    const displays = new Map(screen.getAllDisplays().map((d) => [String(d.id), d.label]))
    const windows: ShareSource[] = []
    const screens: ShareSource[] = []
    for (const source of captured) {
      pending.sources.set(source.id, source)
      if (source.id.startsWith('screen:')) {
        const name =
          displays.get(source.display_id) || (captured.filter((s) => s.id.startsWith('screen:')).length > 1 ? source.name : 'Entire Screen')
        screens.push({ id: source.id, name, thumbnail: preview(source.thumbnail), icon: null })
      } else if (source.name) {
        windows.push({
          id: source.id,
          name: source.name,
          thumbnail: preview(source.thumbnail),
          icon: source.appIcon?.isEmpty() === false ? source.appIcon.toDataURL() : null
        })
      }
    }
    // Your other tabs, most recently used first (Chrome leaves out the one asking, too).
    const tabs: ShareSource[] = []
    for (const tab of [...this.tabs].sort((a, b) => b.lastActiveAt - a.lastActiveAt)) {
      const tabContents = this.views.get(tab.id)?.webContents
      if (!tabContents || tabContents.isDestroyed() || tabContents.id === wc.id || !/^https?:|^file:/.test(tab.url)) continue
      pending.tabs.set(`tab:${tab.id}`, tabContents)
      tabs.push({ id: `tab:${tab.id}`, name: tab.title || tab.url, thumbnail: null, icon: tab.favicon, detail: safeHost(tab.url) })
    }

    this.setOverlayMode('full')
    this.overlay.webContents.focus()
    this.emit(
      {
        type: 'share.open',
        request: {
          id: pending.id,
          host: safeHost(request.securityOrigin) || 'This site',
          audio: request.audioRequested,
          systemAudio: systemAudioCapture(),
          screenAccess,
          tabs,
          windows,
          screens
        }
      },
      'overlay'
    )
  }

  private answerShare(id: number, sourceId: string | null, audio: boolean): void {
    const pending = this.share
    if (!pending || pending.id !== id) return
    this.share = null
    this.activatedFromUi(pending.webContentsId)
    if (!sourceId) return pending.answer(null)
    const tab = pending.tabs.get(sourceId)
    if (tab) {
      if (tab.isDestroyed()) return pending.answer(null)
      // The tab keeps playing for you while it's shared (enableLocalEcho).
      const frame = tab.mainFrame
      return pending.answer(audio && pending.audio ? { video: frame, audio: frame, enableLocalEcho: true } : { video: frame })
    }
    const source = pending.sources.get(sourceId)
    if (!source) return pending.answer(null)
    // The Mac's sound without Zepper's own: in a call, the other side's voices (played by Zepper) would
    // otherwise go back to them as an echo. Electron passes the device id through to Chromium as is.
    const systemAudio = 'loopbackWithoutChrome' as unknown as 'loopback'
    pending.answer(audio && pending.audio && systemAudioCapture() ? { video: source, audio: systemAudio } : { video: source })
  }

  private cancelShare(): void {
    const pending = this.share
    if (!pending) return
    this.share = null
    pending.answer(null)
    this.emit({ type: 'share.close', id: pending.id }, 'overlay')
  }

  /** Shows the oldest pending permission prompt that belongs to the active tab. */
  private showNextPrompt(): void {
    if (this.windowClosed || this.showingPrompt !== null || this.showingDialog !== null || this.paletteOpen) return
    const prompt = this.prompts.find((p) => !p.tabId || p.tabId === this.activeTabId)
    if (!prompt) return
    this.showingPrompt = prompt.id
    const bounds = this.contentBounds()
    // One about a link you clicked is centred over the page, where you're looking.
    const anchor = prompt.app ? { ...bounds, height: 0 } : { x: bounds.x + 4, y: bounds.y, width: 0, height: 0 }
    // Only what the prompt shows: the rest (its profile's permissions, the callback) can't be sent to the
    // overlay, and the whole message would be dropped.
    const { id, origin, host, label, app: forApp } = prompt
    this.handle({ type: 'ui.openPopover', popover: { kind: 'permission', anchor, prompt: { id, origin, host, label, app: forApp } } })
  }

  /** The prompt on screen is another tab's (you switched, or one opened over it): it waits there instead. */
  private keepPromptWithItsTab(): void {
    const prompt = this.prompts.find((p) => p.id === this.showingPrompt)
    if (prompt?.tabId && prompt.tabId !== this.activeTabId) this.withdrawPrompt()
  }

  private withdrawPrompt(): void {
    if (this.showingPrompt === null) return
    this.emit({ type: 'prompt.withdraw', id: this.showingPrompt }, 'overlay')
    this.showingPrompt = null
    if (!this.paletteOpen) this.activeWebContents()?.focus()
  }

  /**
   * A popover that never reached the overlay would leave it covering the window with nothing on it,
   * and every click on the page would go nowhere. If the overlay hasn't said it's showing something
   * in a moment, it goes back to what it does show; a permission prompt that never appeared is
   * answered no (not remembered, so the site can ask again).
   */
  private checkPopoverShown(): void {
    if (this.popoverCheck) clearTimeout(this.popoverCheck)
    this.popoverCheck = setTimeout(() => {
      this.popoverCheck = null
      if (this.win.isDestroyed() || this.overlayMode !== 'full' || this.overlayReported === 'full') return
      console.warn('[overlay] a popover never showed; the page has its clicks back')
      const prompt = this.prompts.find((p) => p.id === this.showingPrompt)
      if (prompt) {
        this.prompts = this.prompts.filter((p) => p !== prompt)
        this.showingPrompt = null
        prompt.callback(false)
      }
      this.setOverlayMode(this.overlayReported)
    }, 2000)
  }

  private respondToPrompt(id: number, allow: boolean): void {
    const prompt = this.prompts.find((p) => p.id === id)
    this.prompts = this.prompts.filter((p) => p.id !== id)
    if (this.showingPrompt === id) this.showingPrompt = null
    if (!prompt) return
    this.activatedFromUi(prompt.webContentsId)
    const state: PermissionState = allow ? 'allow' : 'block'
    for (const key of prompt.keys) prompt.permissions.set(prompt.origin, key, state)
    // Requests the decision now covers (queued behind this one, in the same profile) are answered with it.
    const covered = this.prompts.filter(
      (p) => p.origin === prompt.origin && p.permissions === prompt.permissions && p.keys.every((k) => prompt.keys.includes(k))
    )
    const answer = (granted: boolean): void => {
      prompt.callback(granted)
      // Not another tab's link to the same app: opening them all at once isn't what you answered.
      for (const other of covered) other.callback(granted && !other.app)
    }
    if (allow) this.grant(prompt.keys, answer)
    else answer(false)
    this.prompts = this.prompts.filter((p) => !covered.includes(p))
    setTimeout(() => {
      this.showNextPrompt()
      this.showNextDialog()
    }, 200)
  }

  // ---------------------------------------------------------------------------
  // Page dialogs and sign-in

  /** A page called alert(), confirm() or prompt(). The page waits until we set event.returnValue. */
  onJsDialog(event: IpcMainEvent, kind: string, message: string, value: string): void {
    const type = kind === 'confirm' || kind === 'prompt' ? kind : 'alert'
    const cancelled = type === 'confirm' ? false : null
    const popup = this.popupWindow(event.sender.id) ?? (this.quickView?.view.webContents.id === event.sender.id ? this.win : undefined)
    if (popup) {
      // In a popup window (or Quick View), a sheet on that window (there's no text field for prompt()).
      if (type === 'prompt') return void (event.returnValue = null)
      void dialog
        .showMessageBox(popup, {
          message: `${safeHost(event.sender.getURL()) || 'This page'} says`,
          detail: String(message).slice(0, 4000),
          buttons: type === 'confirm' ? ['OK', 'Cancel'] : ['OK'],
          defaultId: 0,
          cancelId: type === 'confirm' ? 1 : 0
        })
        .then(({ response }) => (event.returnValue = type === 'confirm' ? response === 0 : null))
        .catch(() => (event.returnValue = cancelled))
      return
    }
    const tabId = this.tabByWebContents.get(event.sender.id)
    if (!tabId) {
      event.returnValue = cancelled
      return
    }
    const guard = this.dialogGuard.get(tabId) ?? { count: 0, suppressed: false }
    this.dialogGuard.set(tabId, guard)
    if (guard.suppressed) {
      event.returnValue = cancelled
      return
    }
    guard.count++
    let frameUrl = ''
    let embedded = false
    try {
      frameUrl = event.senderFrame?.url ?? ''
      embedded = !!event.senderFrame?.parent
    } catch {
      // The frame went away.
    }
    const spec: JsDialogSpec = {
      id: ++this.dialogSeq,
      kind: type,
      message: String(message).slice(0, 4000),
      defaultValue: String(value).slice(0, 2000),
      host: safeHost(frameUrl || this.tab(tabId)?.url || '') || 'This page',
      embedded,
      offerSuppress: guard.count > 1
    }
    let answered = false
    this.queueDialog(spec.id, tabId, { kind: 'jsDialog', anchor: this.contentBounds(), dialog: spec }, (ok, text) => {
      if (answered) return
      answered = true
      event.returnValue = type === 'confirm' ? ok : type === 'prompt' ? (ok ? text : null) : null
    })
  }

  /** A site or proxy asked for a username and password (HTTP authentication). */
  onLogin(wc: WebContents | null, authInfo: AuthInfo, callback: (username?: string, password?: string) => void): void {
    const tabId = wc ? this.tabByWebContents.get(wc.id) : undefined
    const port = authInfo.port && authInfo.port !== 80 && authInfo.port !== 443 ? `:${authInfo.port}` : ''
    const auth: AuthSpec = { id: ++this.dialogSeq, host: `${authInfo.host}${port}`, realm: authInfo.realm ?? '', isProxy: authInfo.isProxy }
    let answered = false
    this.queueDialog(auth.id, tabId, { kind: 'auth', anchor: this.contentBounds(), auth }, (ok, credentials) => {
      if (answered) return
      answered = true
      if (!ok) return callback()
      const { username, password } = JSON.parse(credentials) as { username: string; password: string }
      callback(username, password)
    })
  }

  private queueDialog(id: number, tabId: string | undefined, popover: PopoverSpec, answer: (ok: boolean, value: string) => void): void {
    this.pendingDialogs.push({ id, tabId, popover, answer })
    this.showNextDialog()
  }

  /** Shows the oldest waiting dialog of a tab you can see; others wait until you switch to their tab. */
  private showNextDialog(): void {
    if (this.showingDialog !== null || this.showingPrompt !== null) return
    const next = this.pendingDialogs.find((d) => !d.tabId || d.tabId === this.activeTabId || this.attached.has(d.tabId))
    if (!next) return
    this.showingDialog = next.id
    this.handle({ type: 'ui.openPopover', popover: { ...next.popover, anchor: this.contentBounds() } })
  }

  private respondToDialog(id: number, ok: boolean, value: string, suppress = false): void {
    const index = this.pendingDialogs.findIndex((d) => d.id === id)
    if (this.showingDialog === id) this.showingDialog = null
    if (index < 0) return
    const [dialog] = this.pendingDialogs.splice(index, 1)
    if (suppress && dialog.tabId) {
      const guard = this.dialogGuard.get(dialog.tabId)
      if (guard) guard.suppressed = true
    }
    dialog.answer(ok, value)
    setTimeout(() => {
      this.showNextDialog()
      this.showNextPrompt()
    }, 150)
  }

  /** A tab navigated away or closed: its waiting dialogs are cancelled so nothing hangs. */
  private dropDialogs(tabId: string): void {
    this.dialogGuard.delete(tabId)
    const dropped = this.pendingDialogs.filter((d) => d.tabId === tabId)
    if (dropped.length === 0) return
    this.pendingDialogs = this.pendingDialogs.filter((d) => d.tabId !== tabId)
    for (const dialog of dropped) dialog.answer(false, '')
    if (dropped.some((d) => d.id === this.showingDialog)) {
      this.showingDialog = null
      this.handle({ type: 'ui.dismissOverlay' })
      setTimeout(() => this.showNextDialog(), 150)
    }
  }

  private dropPrompts(match: (prompt: PendingPrompt) => boolean): void {
    const dropped = this.prompts.filter(match)
    if (dropped.length === 0) return
    this.prompts = this.prompts.filter((p) => !dropped.includes(p))
    for (const prompt of dropped) prompt.callback(false)
    // Its card too: nothing would come of answering it.
    if (!dropped.some((p) => p.id === this.showingPrompt) || this.windowClosed || this.win.isDestroyed()) return
    this.withdrawPrompt()
    setTimeout(() => this.showNextPrompt(), 200)
  }

  openFind(): void {
    // Not over a page dialog or permission prompt, which need the whole overlay.
    if (!this.activeWebContents() || this.showingDialog !== null || this.showingPrompt !== null || this.quickView) return
    this.emit({ type: 'find.open' }, 'overlay')
    this.setOverlayMode('corner')
    this.overlay.webContents.focus()
  }

  findAgain(forward: boolean): void {
    if (this.lastFindText) this.find(this.lastFindText, forward, true)
  }

  private find(text: string, forward: boolean, again: boolean): void {
    const wc = this.activeWebContents()
    if (!wc) return
    this.lastFindText = text
    if (!text) {
      wc.stopFindInPage('clearSelection')
      this.emit({ type: 'find.result', result: { active: 0, matches: 0 } }, 'overlay')
      return
    }
    // Electron's findNext starts a new search; ours means "the next match of the same text".
    wc.findInPage(text, { forward, findNext: !again })
  }

  // ---------------------------------------------------------------------------
  // Menus

  private popup(items: (MenuItemConstructorOptions | Electron.MenuItem)[], anchor?: Rect): void {
    const menu = Menu.buildFromTemplate(items)
    if (anchor) {
      menu.popup({ window: this.win, x: Math.round(anchor.x), y: Math.round(anchor.y + anchor.height + 4) })
    } else {
      menu.popup({ window: this.win })
    }
  }

  /**
   * Reader Mode: the page's article (found as Firefox's Reader View finds it) on a page of its own, in
   * the tab, like going to a new page: Back, or Done, returns to it. The tab keeps the page's address.
   */
  async toggleReader(tabId: string | null): Promise<void> {
    const tab = this.tab(tabId)
    const wc = tab && this.views.get(tab.id)?.webContents
    if (!tab || !wc || wc.isDestroyed()) return
    const reading = this.readerPages.get(wc.getURL())
    if (reading) {
      const history = wc.navigationHistory
      const before = history.getEntryAtIndex(history.getActiveIndex() - 1)
      if (before?.url === reading.url) history.goBack()
      else void wc.loadURL(reading.url).catch(() => {})
      return
    }
    if (!/^https?:/.test(tab.url)) return
    const article = await readArticle(wc)
    if (!article) return this.toast({ id: 'reader', message: 'Reader Mode isn’t available for this page', timeout: 3000 })
    const page = readerPage(
      randomUUID(),
      article,
      { size: this.settings.readerTextSize, theme: this.settings.readerTheme },
      safeHost(tab.url).replace(/^www\./, '')
    )
    this.readerPages.set(page, { url: tab.url, article })
    if (this.readerPages.size > 30) this.readerPages.delete(this.readerPages.keys().next().value!)
    void wc.loadURL(page).catch(() => {})
  }

  /** A Reader Mode page's text size or colours changed: the next one starts the same. */
  onReaderPrefs(sender: WebContents, json: string): void {
    if (!this.readerPages.has(sender.getURL())) return
    try {
      const { size, theme } = JSON.parse(json) as { size?: unknown; theme?: unknown }
      const patch: Partial<Settings> = {}
      if (typeof size === 'number' && size >= 14 && size <= 30) patch.readerTextSize = Math.round(size)
      if (theme === 'light' || theme === 'sepia' || theme === 'dark') patch.readerTheme = theme
      if (Object.keys(patch).length > 0) this.settingsStore.update(patch)
    } catch {
      // Not from Zepper's page.
    }
  }

  /** The ⋯ menu in the address bar: everything you can do with the page you're on, as in Arc. */
  private pageMenu(anchor: Rect): void {
    const tab = this.tab(this.activeTabId)
    const wc = tab && this.views.get(tab.id)?.webContents
    if (!tab) return
    const live = !!wc && !wc.isDestroyed()
    const web = /^https?:/.test(tab.url)
    const reading = live && this.readerPages.has(wc.getURL())
    const linux = process.platform === 'linux'
    // The shortcut each item has in Zepper's menus (shown here, not registered again).
    const key = (mac: string, accelerator: string): Pick<MenuItemConstructorOptions, 'accelerator' | 'registerAccelerator'> => ({
      accelerator: (linux && linuxAccelerator(mac)) || accelerator,
      registerAccelerator: false
    })
    const items: MenuItemConstructorOptions[] = [
      { label: 'Copy Link', ...key('⇧⌘C', 'CmdOrCtrl+Shift+C'), click: () => this.handle({ type: 'ui.copyUrl' }) },
      {
        label: 'Copy Link as Markdown',
        ...key('⌥⇧⌘C', 'CmdOrCtrl+Alt+Shift+C'),
        click: () => this.handle({ type: 'ui.copyUrl', markdown: true })
      }
    ]
    if (process.platform === 'darwin' && web) items.push({ role: 'shareMenu', sharingItem: { urls: [tab.url] } })
    items.push(
      { type: 'separator' },
      {
        label: reading ? 'Exit Reader Mode' : 'Reader Mode',
        ...key('⌥⌘R', 'CmdOrCtrl+Alt+R'),
        enabled: live && (web || reading),
        click: () => void this.toggleReader(tab.id)
      }
    )
    if (tab.language || tab.translation) {
      const language = tab.language ? new Intl.DisplayNames(['en'], { type: 'language' }).of(tab.language) : null
      items.push({
        label: tab.translation ? 'Show Original' : `Translate from ${language ?? 'This Language'}`,
        click: () => void this.translatePage(tab.id)
      })
    }
    if (this.ai.ai && web)
      items.push({ label: 'Summarise or Ask This Page', ...key('⇧⌘A', 'CmdOrCtrl+Shift+A'), click: () => this.openAssistant(anchor) })
    items.push(
      { type: 'separator' },
      { label: 'Capture…', ...key('⇧⌘2', 'CmdOrCtrl+Shift+2'), enabled: live, click: () => void this.startCapture() },
      { label: 'Portrait Mode…', enabled: live, click: () => void this.openPortrait(tab.id, anchor) },
      { type: 'separator' },
      { label: 'Find…', ...key('⌘F', 'CmdOrCtrl+F'), enabled: live, click: () => this.openFind() },
      {
        label: live ? `Zoom (${Math.round(wc.getZoomFactor() * 100)}%)` : 'Zoom',
        enabled: live,
        submenu: [
          { label: 'Zoom In', ...key('⌘+', 'CmdOrCtrl+Plus'), click: () => this.zoomActive(1) },
          { label: 'Zoom Out', ...key('⌘-', 'CmdOrCtrl+-'), click: () => this.zoomActive(-1) },
          { label: 'Actual Size', ...key('⌘0', 'CmdOrCtrl+0'), click: () => this.zoomActive(0) }
        ]
      },
      { type: 'separator' }
    )
    const host = developerHost(tab.url)
    if (host) {
      items.push({
        label: `Developer Mode for ${host}`,
        type: 'checkbox',
        checked: this.isDeveloping(tab),
        ...key('⌥⇧⌘D', 'CmdOrCtrl+Alt+Shift+D'),
        click: () => this.toggleDeveloper(tab.id)
      })
    }
    items.push(
      { label: 'Developer Tools', ...key('⌥⌘I', 'CmdOrCtrl+Alt+I'), enabled: live, click: () => this.toggleDevTools() },
      { label: 'View Page Source', ...key('⌥⌘U', 'CmdOrCtrl+Alt+U'), enabled: live && web, click: () => this.viewSource() },
      { type: 'separator' },
      { label: 'Print…', ...key('⌘P', 'CmdOrCtrl+P'), enabled: live, click: () => this.printActive() },
      { label: 'Save Page As…', ...key('⇧⌘S', 'CmdOrCtrl+Shift+S'), enabled: live, click: () => void this.savePageAs() },
      { label: 'Export as PDF…', enabled: live, click: () => void this.exportPdf() },
      { type: 'separator' },
      { label: 'Site Settings…', enabled: web, click: () => void this.openSiteInfo(anchor) }
    )
    this.popup(items, anchor)
  }

  private tabContextMenu(id: string): void {
    const tab = this.tab(id)
    if (!tab) return
    const essentialsFull = this.essentialsOf(tab.spaceId ?? this.activeSpaceId).length >= MAX_ESSENTIALS
    const changed = !!tab.pinned && stripHash(tab.url) !== stripHash(tab.pinned.url)
    const otherSpaces = this.spaces.filter((s) => s.id !== tab.spaceId)
    const items: MenuItemConstructorOptions[] = []

    if (tab.loaded) items.push({ label: 'Reload Tab', click: () => this.reloadPage(this.views.get(id)?.webContents) })
    items.push(
      { label: 'Duplicate Tab', click: () => this.openTab(tab.url, { afterTabId: tab.id }) },
      { label: 'Copy Link', click: () => clipboard.writeText(stripTracking(tab.url)) },
      { type: 'separator' }
    )
    const host = developerHost(tab.url)
    if (host) {
      items.push(
        { label: `Developer Mode for ${host}`, type: 'checkbox', checked: this.isDeveloping(tab), click: () => this.toggleDeveloper(id) },
        { type: 'separator' }
      )
    }
    if (tab.kind === 'normal') items.push({ label: 'Pin Tab', click: () => this.pin(id) })
    if (tab.kind === 'pinned') items.push({ label: 'Unpin Tab', click: () => this.unpin(id) })
    if (tab.kind === 'essential') {
      items.push({ label: 'Change Icon…', click: () => this.emitToSidebars({ type: 'essential.pickIcon', tabId: id }) })
      if (tab.emoji) items.push({ label: 'Use Site Icon', click: () => this.setEmoji(id, null) })
      items.push({ label: 'Remove from Essentials', click: () => this.removeEssential(id) })
    } else {
      items.push({ label: 'Add to Essentials', enabled: !essentialsFull, click: () => this.addEssential(id) })
    }
    items.push(...this.folderMenuItems(tab))
    if (tab.pinned) {
      const noun = tab.kind === 'essential' ? 'Essential' : 'Pinned Tab'
      items.push(
        { label: `Reset ${noun}`, enabled: changed, click: () => this.resetPinned(id, false) },
        {
          label: 'Replace Pinned URL with Current',
          enabled: changed,
          click: () => {
            tab.pinned = { url: tab.url, title: tab.title, favicon: tab.favicon }
            this.broadcast()
            this.toast({ id: 'pin-replaced', message: 'Pinned URL updated!' })
          }
        }
      )
    }
    const split = this.splitOf(id)
    const active = this.tab(this.activeTabId)
    if (split) {
      items.push(
        { type: 'separator' },
        {
          label: 'Split Layout',
          submenu: (
            [
              ['horizontal', 'Side by Side'],
              ['vertical', 'Stacked'],
              ['grid', 'Grid']
            ] as [SplitLayout, string][]
          ).map(([layout, label]) => ({
            label,
            type: 'radio' as const,
            checked: split.layout === layout,
            click: () => this.handle({ type: 'split.layout', splitId: split.id, layout })
          }))
        },
        { label: 'Remove from Split View', click: () => this.removeFromSplit(id) },
        { label: 'Unsplit All', click: () => this.dissolveSplit(split.id) }
      )
    } else if (tab.kind !== 'essential' && active && active.id !== id && active.kind !== 'essential') {
      items.push({ type: 'separator' }, { label: 'Split View with Current Tab', click: () => this.addToSplit(id) })
    }
    if (otherSpaces.length > 0) {
      items.push({
        label: 'Move to Space',
        submenu: otherSpaces.map((s) => ({ label: `${s.icon}  ${s.name}`, click: () => this.moveTabToSpace(id, s.id) }))
      })
    }
    items.push({ type: 'separator' })
    if (tab.audible || tab.muted) {
      items.push({ label: tab.muted ? 'Unmute Tab' : 'Mute Tab', click: () => this.toggleMute(id) })
    }
    if (tab.loaded) items.push({ label: 'Unload Tab', click: () => this.unload(id) })
    if (easelIdOf(tab.url)) items.push({ label: 'Delete Easel…', click: () => void this.deleteEasel(id) })
    if (tab.kind !== 'essential') {
      items.push({ label: 'Close Tab', click: () => (tab.kind === 'normal' ? this.closeTab(id) : this.removeTab(tab)) })
    }
    this.popup(items)
  }

  private spaceContextMenu(id: string, anchor: Rect): void {
    const space = this.space(id)
    if (!space) return
    this.popup([
      { label: 'Rename Space', click: () => this.emitToSidebars({ type: 'space.startRename', spaceId: id }) },
      { label: 'Change Icon…', click: () => this.handle({ type: 'ui.openPopover', popover: { kind: 'emoji', spaceId: id, anchor } }) },
      { label: 'Edit Theme…', click: () => this.handle({ type: 'ui.openPopover', popover: { kind: 'theme', spaceId: id, anchor } }) },
      { type: 'separator' },
      { label: 'New Folder', click: () => this.createFolder(id, null) },
      { label: 'Unload Space', click: () => this.unloadSpace(id) },
      ...(this.kind === 'main' ? this.profileMenuItems(space) : []),
      { type: 'separator' },
      { label: 'Create Space', click: () => this.handle({ type: 'ui.createSpace' }) },
      { label: 'Delete Space', enabled: this.spaces.length > 1, click: () => void this.deleteSpace(id) }
    ])
  }

  /** "Sign-ins ▸": keep separate, share with or copy from another space, or clear this space's data. */
  private profileMenuItems(space: Space): MenuItemConstructorOptions[] {
    const others = this.spaces.filter((s) => s.id !== space.id)
    const sharing = others.filter((s) => s.profile === space.profile)
    const choose = (profile: ProfileChoice) => () => void this.setSpaceProfile(space.id, profile)
    return [
      {
        label: 'Sign-ins',
        submenu: [
          {
            label: sharing.length > 0 ? `Shared with ${sharing.map((s) => s.name).join(', ')}` : 'Separate from other spaces',
            enabled: false
          },
          { type: 'separator' },
          { label: 'Start Fresh (Separate)', click: choose({ mode: 'new' }) },
          ...(others.length > 0
            ? ([
                {
                  label: 'Share With',
                  submenu: others.map((s) => ({
                    label: `${s.icon}  ${s.name}`,
                    type: 'checkbox',
                    checked: s.profile === space.profile,
                    click: choose({ mode: 'share', from: s.id })
                  }))
                },
                {
                  label: 'Copy From',
                  submenu: others.map((s) => ({ label: `${s.icon}  ${s.name}`, click: choose({ mode: 'copy', from: s.id }) }))
                }
              ] satisfies MenuItemConstructorOptions[])
            : []),
          { type: 'separator' },
          { label: 'Clear Space Data…', click: () => void this.confirmClearSpaceData(space.id) }
        ]
      }
    ]
  }

  private async chooseDownloadFolder(): Promise<void> {
    const { canceled, filePaths } = await dialog.showOpenDialog(this.win, {
      title: 'Save downloads to',
      defaultPath: this.settings.downloadPath || app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (!canceled && filePaths[0]) this.settingsStore.update({ downloadPath: filePaths[0] })
  }

  private async removeExtension(id: string): Promise<void> {
    const info = this.extensions?.list().find((e) => e.id === id)
    if (!info) return
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      message: `Remove “${info.name}”?`,
      detail: 'Its data and settings are deleted. You can add it again from the Chrome Web Store.',
      buttons: ['Remove', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    if (response === 0) await this.extensions?.remove(id)
  }

  private async openAbout(): Promise<void> {
    if (['idle', 'current', 'error'].includes(this.hub.updater.status.state)) void this.hub.updater.check(true)
    const info = {
      version: app.getVersion(),
      chromium: process.versions.chrome,
      electron: process.versions.electron,
      node: process.versions.node,
      v8: process.versions.v8,
      widevine: this.hub.widevine,
      filtersUpdatedAt: await this.adblock.filtersUpdatedAt(),
      crlset: this.hub.services.certificates.crlset.status()
    }
    this.setOverlayMode('full')
    this.overlay.webContents.focus()
    this.emit({ type: 'about.open', info }, 'overlay')
  }

  /**
   * Chromium's credits, packaged compressed (they're 20 MB of HTML): unpacked once into the temporary
   * folder, then opened like any page. A development build reads Electron's own copy.
   */
  private async openChromiumCredits(): Promise<void> {
    const packaged = join(process.resourcesPath, 'licenses', 'chromium.html.gz')
    const unpacked = join(app.getPath('temp'), `zepper-chromium-credits-${process.versions.chrome}.html`)
    if (!existsSync(unpacked)) {
      if (!app.isPackaged) await copyFile(join(app.getAppPath(), 'node_modules', 'electron', 'dist', 'LICENSES.chromium.html'), unpacked)
      else await writeFile(unpacked, gunzipSync(await readFile(packaged)))
    }
    this.openInput(pathToFileURL(unpacked).href, 'new')
  }

  private async confirmClearSpaceData(id: string): Promise<void> {
    const space = this.space(id)
    if (!space) return
    const sharedWith = [
      ...this.spaces.filter((s) => s.id !== id && s.profile === space.profile).map((s) => s.name),
      ...(space.profile === DEFAULT_PROFILE ? ['Essentials and extensions'] : [])
    ]
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      message: `Clear cookies and site data in “${space.name}”?`,
      detail:
        sharedWith.length > 0
          ? `This space shares its sign-ins with ${sharedWith.join(', ')}; you’ll be signed out there too. History is kept.`
          : 'You’ll be signed out of sites in this space. Other spaces and your history aren’t affected.',
      buttons: ['Clear Data', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    if (response !== 0) return
    await this.clearProfile(space.profile)
    for (const tab of this.tabs) {
      if (tab.loaded && this.sessionFor(tab) === this.hub.profileSession(space.profile))
        this.reloadPage(this.views.get(tab.id)?.webContents)
    }
    this.toast({ id: 'space-data-cleared', message: 'Space data cleared', description: space.name })
  }

  private async clearProfile(profile: string): Promise<void> {
    // Just the profile's storage: not set up as a browsing session (extensions and all) only to be cleared.
    const ses = profile === DEFAULT_PROFILE ? session.defaultSession : session.fromPartition(`persist:space-${profile}`)
    await ses.clearStorageData().catch(() => {})
    await ses.clearCache().catch(() => {})
  }

  /** "Open Link in Space ▸": the other spaces; the link opens there in the background. */
  private openInSpaceItems(url: string, currentSpaceId: string | null): MenuItemConstructorOptions[] {
    const others = this.spaces.filter((space) => space.id !== currentSpaceId)
    if (others.length === 0) return []
    return [
      {
        label: 'Open Link in Space',
        submenu: others.map((space) => ({
          label: `${space.icon}  ${space.name}`,
          click: () => {
            this.openTab(url, { background: true, spaceId: space.id })
            this.toast({
              id: 'opened-in-space',
              message: `Opened in ${space.name}`,
              description: safeHost(url),
              action: { label: 'Switch', command: { type: 'space.switch', spaceId: space.id } },
              timeout: 3000
            })
          }
        }))
      }
    ]
  }

  private pageContextMenu(tabId: string, wc: WebContents, params: ContextMenuParams): void {
    const items: (MenuItemConstructorOptions | Electron.MenuItem)[] = []
    const tab = this.tab(tabId)

    for (const suggestion of params.dictionarySuggestions.slice(0, 4)) {
      items.push({ label: suggestion, click: () => wc.replaceMisspelling(suggestion) })
    }
    if (params.dictionarySuggestions.length > 0) items.push({ type: 'separator' })

    if (params.linkURL) {
      items.push(
        {
          label: 'Open Link in New Tab',
          click: () => this.openTab(params.linkURL, { background: true, spaceId: tab?.spaceId ?? undefined, afterTabId: tabId })
        },
        {
          label: 'Open Link in Split View',
          click: () => {
            this.activateTab(tabId)
            this.openInput(params.linkURL, 'split')
          }
        },
        // Not from Quick View's own page, which isn't a tab of its own yet.
        ...(tab && /^https?:/i.test(params.linkURL)
          ? [{ label: 'Open Link in Quick View', click: () => this.openQuickView(params.linkURL, tabId, null) }]
          : []),
        ...this.openInSpaceItems(params.linkURL, tab?.spaceId ?? null),
        // From a private window, links stay private.
        {
          label: 'Open Link in New Window',
          click: () => void this.hub.openWindow(this.kind === 'private' ? 'private' : 'blank', params.linkURL)
        },
        { label: 'Open Link in Private Window', click: () => void this.hub.openWindow('private', params.linkURL) },
        { type: 'separator' },
        { label: 'Save Link As…', click: () => this.saveAs(wc, params.linkURL) },
        { label: 'Copy Link', click: () => clipboard.writeText(stripTracking(params.linkURL)) },
        ...(params.linkText.trim() ? [{ label: 'Copy Link Text', click: () => clipboard.writeText(params.linkText.trim()) }] : []),
        ...shareItems({ urls: [stripTracking(params.linkURL)] }),
        { type: 'separator' }
      )
    }
    if (params.mediaType === 'image' && params.srcURL) {
      items.push(
        { label: 'Open Image in New Tab', click: () => this.openTab(params.srcURL, { background: true }) },
        { label: 'Copy Image', click: () => wc.copyImageAt(params.x, params.y) },
        { label: 'Copy Image Address', click: () => clipboard.writeText(params.srcURL) },
        { label: 'Save Image As…', click: () => this.saveAs(wc, params.srcURL) },
        // Google Lens finds where else it's from, what's in it, and its text.
        ...(/^https?:/i.test(params.srcURL)
          ? [
              {
                label: 'Search Image with Google Lens',
                click: () =>
                  this.openTab(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(params.srcURL)}`, { afterTabId: tabId })
              }
            ]
          : []),
        ...shareItems({ urls: [params.srcURL] }),
        { type: 'separator' }
      )
    }
    if (params.mediaType === 'video' || params.mediaType === 'audio') {
      // What Chrome offers on a player: the page's own element, found where you clicked.
      const flags = params.mediaFlags
      const media = (action: 'loop' | 'controls' | 'pip'): void => {
        const frame = params.frame && !params.frame.isDestroyed() ? params.frame : wc.mainFrame
        const isMain = frame === wc.mainFrame
        void frame.executeJavaScript(mediaActionScript(action, isMain ? params.x : -1, isMain ? params.y : -1), true).catch(() => {})
      }
      items.push(
        ...(flags.canLoop ? [{ label: 'Loop', type: 'checkbox' as const, checked: flags.isLooping, click: () => media('loop') }] : []),
        ...(flags.canToggleControls
          ? [{ label: 'Show Controls', type: 'checkbox' as const, checked: flags.isControlsVisible, click: () => media('controls') }]
          : []),
        ...(params.mediaType === 'video' && flags.canShowPictureInPicture
          ? [
              {
                label: 'Picture in Picture',
                type: 'checkbox' as const,
                checked: flags.isShowingPictureInPicture,
                click: () => media('pip')
              }
            ]
          : [])
      )
    }
    if ((params.mediaType === 'video' || params.mediaType === 'audio') && params.srcURL && !params.srcURL.startsWith('blob:')) {
      const noun = params.mediaType === 'video' ? 'Video' : 'Audio'
      items.push(
        { label: `Open ${noun} in New Tab`, click: () => this.openTab(params.srcURL, { background: true, afterTabId: tabId }) },
        { label: `Copy ${noun} Address`, click: () => clipboard.writeText(params.srcURL) },
        { label: `Save ${noun} As…`, click: () => this.saveAs(wc, params.srcURL) },
        { type: 'separator' }
      )
    } else if (params.mediaType === 'video' || params.mediaType === 'audio') {
      items.push({ type: 'separator' })
    }
    if (params.misspelledWord) {
      items.push(
        { label: 'Add to Dictionary', click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord) },
        { type: 'separator' }
      )
    }
    if (params.isEditable) {
      items.push(
        { role: 'undo', enabled: params.editFlags.canUndo },
        { role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'pasteAndMatchStyle', enabled: params.editFlags.canPaste },
        // For fields that block pasting: types the clipboard in, so the page's paste handler never sees it.
        {
          label: 'Force Paste',
          enabled: params.editFlags.canPaste,
          click: async () => {
            const text = await clipboard.readText()
            if (text && !wc.isDestroyed()) await wc.insertText(text)
          }
        },
        { role: 'selectAll' },
        { type: 'separator' },
        ...(process.platform === 'linux' ? [] : [{ label: 'Emoji & Symbols', click: () => app.showEmojiPanel() }]),
        ...speechItems(),
        { type: 'separator' }
      )
    } else if (params.selectionText.trim()) {
      const text = params.selectionText.trim()
      const short = text.length > 24 ? `${text.slice(0, 24)}…` : text
      // A selected address ("example.com/page", a pasted link that isn't one): go there, as Chrome offers.
      const address = text.length < 2000 && !/\s/.test(text) && looksLikeUrl(text) ? resolveInput(text) : null
      const page = wc.getURL()
      items.push(
        { role: 'copy' },
        ...(/^https?:/.test(page)
          ? [{ label: 'Copy Link to Highlight', click: () => clipboard.writeText(textFragmentUrl(stripTracking(page), text)) }]
          : []),
        { type: 'separator' },
        ...(address ? [{ label: `Go to “${short}”`, click: () => this.openTab(address, { afterTabId: tabId }) }] : []),
        { label: `Search ${searchEngineName()} for “${short}”`, click: () => this.openTab(searchUrl(text), { afterTabId: tabId }) },
        ...(process.platform === 'darwin' ? [{ label: `Look Up “${short}”`, click: () => wc.showDefinitionForSelection() }] : []),
        ...shareItems({ texts: [text] }),
        ...speechItems(),
        { type: 'separator' }
      )
    }
    if (!params.linkURL && !params.isEditable && !params.selectionText.trim() && params.mediaType === 'none') {
      items.push(
        { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
        { label: 'Reload', click: () => this.reloadPage(wc) },
        { type: 'separator' },
        ...(this.ai.ai ? [{ label: 'Summarise Page', click: () => this.openAssistant() }] : []),
        ...(tab?.translation
          ? [{ label: 'Show Original', click: () => void this.translatePage(tabId) }]
          : this.ai.translation && /^https?:/.test(wc.getURL())
            ? [
                {
                  label: `Translate to ${new Intl.DisplayNames(['en'], { type: 'language' }).of(this.translationTarget()) ?? 'Your Language'}`,
                  click: () => void this.translatePage(tabId)
                }
              ]
            : []),
        { label: 'Save Page As…', click: () => void this.savePageAs() },
        { label: 'Print…', click: () => this.printPage(wc) },
        { label: 'Capture…', click: () => void this.startCapture() },
        ...(/^https?:/.test(wc.getURL()) ? shareItems({ urls: [stripTracking(wc.getURL())] }) : []),
        {
          label: 'View Page Source',
          enabled: /^(https?|file):/.test(wc.getURL()),
          click: () => this.openTab(`view-source:${wc.getURL()}`, { afterTabId: tabId })
        },
        { type: 'separator' }
      )
    }
    const extensionItems = this.extensions?.apiFor(wc.session)?.getContextMenuItems(wc, params) ?? []
    if (extensionItems.length > 0) items.push(...extensionItems, { type: 'separator' })
    const pageTab = this.tabByWebContents.get(wc.id)
    items.push({
      label: 'Inspect Element',
      click: () => (pageTab ? this.inspectAt(pageTab, wc, params.x, params.y) : wc.inspectElement(params.x, params.y))
    })
    this.popup(items)
  }

  // ---------------------------------------------------------------------------
  // Layout, snapshots, persistence

  private contentBounds(): Rectangle {
    const [width, height] = this.win.getContentSize()
    if (this.htmlFullscreen) return { x: 0, y: 0, width, height }
    const gap = this.settings.contentGap
    // A Little Window: its bar along the top, the page under it.
    if (this.kind === 'little') {
      return { x: gap, y: LITTLE_BAR, width: Math.max(0, width - 2 * gap), height: Math.max(0, height - LITTLE_BAR - gap) }
    }
    // Compact mode keeps a sliver at the sidebar's edge for the hover reveal, even with no gap.
    const edge = this.settings.compactRevealOnHover ? Math.max(gap, MIN_REVEAL_EDGE) : gap
    const sidebar = this.compact ? edge : this.sidebarWidth
    const right = this.settings.sidebarPosition === 'right'
    // The traffic lights are in the sidebar's top row, on either side: the page goes to the top.
    const top = gap
    return {
      x: right ? gap : sidebar,
      y: top,
      width: Math.max(0, width - sidebar - gap),
      height: Math.max(0, height - top - gap)
    }
  }

  private layout(): void {
    if (!this.win || this.win.isDestroyed()) return
    // With the sidebar on the right they're placed from the window's right edge: keep up with it.
    this.placeTrafficLights()
    if (!this.layoutAnimation) {
      const panes = this.panes()
      this.panesKey = JSON.stringify(panes)
      for (const pane of panes) {
        const view = this.views.get(pane.tabId)
        if (!view) continue
        const hidden = this.htmlFullscreen && pane.tabId !== this.activeTabId
        view.setVisible(!hidden)
        if (hidden) continue
        view.setBounds(pane.page)
        // Square while its DevTools are open (see showDevTools).
        if (!view.webContents.isDevToolsOpened()) view.setBorderRadius(this.htmlFullscreen ? 0 : this.settings.cornerRadius)
      }
    }
    this.layoutOverlay()
  }

  // ---------------------------------------------------------------------------
  // Split view

  private splitOf(tabId: string | null | undefined): Split | undefined {
    return tabId ? this.splits.find((split) => split.tabIds.includes(tabId)) : undefined
  }

  private activeSplit(): Split | undefined {
    return this.splitOf(this.activeTabId)
  }

  /** Where each visible view goes: the whole content area, or one pane per split tab. */
  private panes(): Pane[] {
    const bounds = this.contentBounds()
    const split = this.activeSplit()
    if (!split || this.htmlFullscreen) {
      return this.activeTabId ? [this.paneParts(this.activeTabId, bounds)] : []
    }
    const rects = splitRects(split, bounds, Math.max(6, this.settings.contentGap))
    return split.tabIds.map((tabId, i) => this.paneParts(tabId, rects[i]))
  }

  /**
   * A pane's parts: Developer Mode's bar along its top, the page in the rest (DevTools dock inside the
   * page's own view, as in Chrome). In full screen (a video, a game) the page has it all.
   */
  private paneParts(tabId: string, rect: Rectangle): Pane {
    if (this.htmlFullscreen) return { tabId, rect, page: rect }
    const tab = this.tab(tabId)
    let page = rect
    let bar: Rectangle | undefined
    if (tab && this.isDeveloping(tab)) {
      bar = { x: rect.x, y: rect.y, width: rect.width, height: DEV_BAR_HEIGHT }
      page = { x: rect.x, y: rect.y + DEV_BAR_HEIGHT, width: rect.width, height: Math.max(0, rect.height - DEV_BAR_HEIGHT) }
    }
    return { tabId, rect, page, ...(bar ? { bar } : {}) }
  }

  /** Where a tab's page is in the window. */
  private pageRect(tabId: string): Rectangle | null {
    return this.views.get(tabId)?.getBounds() ?? null
  }

  /** A site you're building (Developer Mode): it gets the developer bar. */
  private isDeveloping(tab: Tab): boolean {
    return isDeveloping(tab.url, this.settings)
  }

  /** Attaches exactly the views that should be on screen, keeping the overlay on top. */
  private syncAttachedViews(): void {
    const wanted = new Set(this.activeSplit()?.tabIds ?? (this.activeTabId ? [this.activeTabId] : []))
    for (const id of [...this.attached]) {
      if (wanted.has(id)) continue
      const view = this.views.get(id)
      if (view) removeView(this.win, view)
      this.attached.delete(id)
    }
    if (this.pip?.activeTabId && wanted.has(this.pip.activeTabId)) this.pip.exit()
    for (const id of wanted) {
      const tab = this.tab(id)
      if (!tab) continue
      this.win.contentView.addChildView(this.ensureView(tab))
      this.attached.add(id)
    }
    if (this.linkStatus && !wanted.has(this.linkStatus.tabId)) this.hideLinkStatus(true)
    if (this.pageHints) this.win.contentView.addChildView(this.pageHints)
    this.win.contentView.addChildView(this.overlay)
    // Print preview belongs to its tab: it goes when the tab's no longer on screen, and otherwise stays on top.
    const printing = this.printPreview && this.tabByWebContents.get(this.printPreview.page.id)
    if (this.printPreview && (!printing || !wanted.has(printing))) this.printPreview.close()
    this.printPreview?.raise()
    // So does Quick View, over the tab it opened from.
    if (this.quickView && !wanted.has(this.quickView.openerId)) this.closeQuickView()
    this.placeQuickView()
    this.layout()
  }

  /** Adds a tab to the active tab's split, or starts a split with the active tab. */
  private addToSplit(tabId: string): void {
    const active = this.tab(this.activeTabId)
    const tab = this.tab(tabId)
    if (!active || !tab || tab.id === active.id || tab.kind === 'essential' || active.kind === 'essential') {
      if (tab) this.activateTab(tab.id)
      return
    }
    this.leaveSplit(tab.id)
    let split = this.activeSplit()
    if (split && split.tabIds.length >= MAX_SPLIT_PANES) {
      this.toast({ id: 'split-full', message: 'Split view is full', description: `Up to ${MAX_SPLIT_PANES} tabs can be split.` })
      return
    }
    if (!split) {
      split = { id: randomUUID(), tabIds: [active.id], layout: 'horizontal', sizes: [1] }
      this.splits.push(split)
    }
    split.tabIds.push(tab.id)
    split.sizes = evenSizes(split.layout === 'grid' ? 1 : split.tabIds.length)
    if (tab.spaceId !== active.spaceId && active.spaceId) this.setTabSpace(tab, active.spaceId)
    this.rehome(tab)
    this.activateTab(tab.id)
  }

  private leaveSplit(tabId: string): void {
    const split = this.splitOf(tabId)
    if (!split) return
    split.tabIds = split.tabIds.filter((id) => id !== tabId)
    if (split.tabIds.length < 2) this.splits = this.splits.filter((x) => x !== split)
    else split.sizes = evenSizes(split.layout === 'grid' ? 1 : split.tabIds.length)
  }

  private removeFromSplit(tabId: string): void {
    this.leaveSplit(tabId)
    this.activateTab(tabId)
  }

  private dissolveSplit(splitId: string): void {
    this.splits = this.splits.filter((x) => x.id !== splitId)
    if (this.activeTabId) this.activateTab(this.activeTabId)
  }

  /** ⌥⌘V / ⌥⌘H / ⌥⌘G: change the split layout, or split the current tab with the next one. */
  splitWithLayout(layout: SplitLayout): void {
    const split = this.activeSplit()
    if (split) return this.handle({ type: 'split.layout', splitId: split.id, layout })
    const visible = this.visibleTabs().filter((t) => t.kind !== 'essential')
    const index = visible.findIndex((t) => t.id === this.activeTabId)
    const partner = visible[index + 1] ?? visible[index - 1]
    if (!partner) {
      this.toast({ id: 'split-none', message: 'Open another tab to split with' })
      return
    }
    this.addToSplit(partner.id)
    const created = this.activeSplit()
    if (created) this.handle({ type: 'split.layout', splitId: created.id, layout })
  }

  /** ⌃⇧=: open the command bar to pick a page for a new split pane. */
  addSplitPane(): void {
    if (!this.activeTabId) return this.openPalette('new')
    this.openPalette('split')
  }

  /** ⌃⇧−: take the focused tab out of its split. */
  removeSplitPane(): void {
    if (this.activeTabId && this.activeSplit()) this.removeFromSplit(this.activeTabId)
  }

  dissolveActiveSplit(): void {
    const split = this.activeSplit()
    if (split) this.dissolveSplit(split.id)
  }

  private layoutOverlay(): void {
    if (!this.overlay) return
    const [width, height] = this.win.getContentSize()
    if (this.overlayMode === 'hidden') {
      this.overlay.setVisible(false)
      return
    }
    this.overlay.setVisible(true)
    const peekWidth = this.sidebarWidth + PEEK_AREA_EXTRA
    const right = this.settings.sidebarPosition === 'right'
    this.overlay.setBounds(
      this.overlayMode === 'full'
        ? { x: 0, y: 0, width, height }
        : this.overlayMode === 'peek'
          ? { x: right ? width - peekWidth : 0, y: 0, width: peekWidth, height }
          : { x: width - this.cornerSize.width, y: 0, width: this.cornerSize.width, height: Math.min(height, this.cornerSize.height) }
    )
  }

  private windowBounds(): Rect {
    const [width, height] = this.win.getContentSize()
    return { x: 0, y: 0, width, height }
  }

  private snapshot(): Snapshot {
    return {
      spaces: this.spaces,
      tabs: this.tabs.map((tab) => {
        const developing = this.isDeveloping(tab)
        // The tab Quick View is open over shows its page's icon.
        const quick = this.quickView?.openerId === tab.id ? this.quickView.tab : null
        if (!developing && !quick) return tab
        return {
          ...tab,
          ...(developing ? { developing: true } : {}),
          ...(quick ? { quickView: { title: quick.title, favicon: quick.favicon } } : {})
        }
      }),
      activeSpaceId: this.activeSpaceId,
      activeTabId: this.activeTabId,
      sidebarWidth: this.sidebarWidth,
      compact: this.compact,
      focused: this.win?.isFocused() ?? true,
      fullscreen: this.htmlFullscreen,
      fullScreenWindow: this.win && !this.win.isDestroyed() ? this.win.isFullScreen() : false,
      maximizedWindow: this.win && !this.win.isDestroyed() ? this.win.isMaximized() : false,
      systemTitleBar: this.systemFrame,
      adblockEnabled: this.adblock.isEnabled(),
      settings: this.settings,
      kind: this.kind,
      routeSpaces: this.hub.routeSpaces(),
      widevine: this.hub.widevine,
      downloads: this.hub.downloads.list(this.kind === 'private', this.profileId()),
      paletteOpen: this.paletteOpen,
      folders: this.folders,
      tidy: this.settings.aiFeatures ? this.hub.tidy : { kind: 'site', reason: 'Apple Intelligence features are turned off in Settings.' },
      defaultBrowser: this.hub.defaultBrowser,
      update: this.hub.updater.status,
      sitePermissions: this.currentPermissions().sites(),
      profileScope: this.profileScope(),
      systemAccess: this.hub.systemAccess,
      intelligence: this.ai,
      sync: this.hub.sync.snapshot(),
      extensionsPartition: this.extensionsPartition(),
      windowSize: this.win && !this.win.isDestroyed() ? this.windowBounds() : { width: 0, height: 0, x: 0, y: 0 },
      splits: this.splits,
      panes: this.win && !this.win.isDestroyed() ? this.panes() : [],
      devtools: [...this.devtools].map(([tabId, panel]) => ({ tabId, panel })),
      quickView: this.quickView ? { id: this.quickView.id, openerId: this.quickView.openerId, tab: this.quickView.tab } : null
    }
  }

  /** Coalesces state changes into at most one snapshot per frame for both renderers. */
  /** Shared state changed elsewhere (e.g. Widevine): send a fresh snapshot. */
  refresh(): void {
    this.broadcast()
  }

  /** Linux's title bar: the page you're on, then Zepper, as other browsers' title bars read. */
  private updateWindowTitle(): void {
    if (!this.systemFrame) return
    const tab = this.tab(this.activeTabId)
    const page = tab ? tab.title || safeHost(tab.url) || 'New Tab' : ''
    const title = `${page ? `${page} — ` : ''}Zepper${this.kind === 'private' ? ' (Private)' : ''}`
    if (this.win.getTitle() !== title) this.win.setTitle(title)
  }

  private broadcast(): void {
    if (this.broadcastTimer) return
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null
      if (this.windowClosed || this.win.isDestroyed()) return
      // A page that became (or stopped being) a site you're building, DevTools opening: lay out again.
      if (!this.layoutAnimation && JSON.stringify(this.panes()) !== this.panesKey) this.layout()
      const snapshot = this.snapshot()
      this.updateWindowTitle()
      this.win.webContents.send(IPC.snapshot, snapshot)
      this.overlay.webContents.send(IPC.snapshot, snapshot)
      this.pip?.controlsWebContents()?.send(IPC.snapshot, snapshot)
      for (const call of this.docPips.values()) call.bar?.send(IPC.snapshot, snapshot)
      this.stateFile?.schedule(this.persistedState())
      // The main window's spaces and pins sync (sync.ts works out whether anything synced changed).
      if (this.kind === 'main') this.hub.sync.noteChange()
    }, 16)
  }

  /** Events for the sidebar go to both copies: the docked one and the floating one in compact mode. */
  private emitToSidebars(event: UiEvent): void {
    this.emit(event, 'chrome')
    this.emit(event, 'overlay')
  }

  private emit(event: UiEvent, target: 'chrome' | 'overlay'): void {
    // Downloads and other late events can arrive after the window has closed.
    if (this.windowClosed) return
    const wc = target === 'chrome' ? this.win.webContents : this.overlay.webContents
    if (!wc.isDestroyed()) wc.send(IPC.event, event)
  }

  // ---------------------------------------------------------------------------
  // Zepper Sync (the main window only; see sync.ts and sync-model.ts)

  /** This window's spaces, Essentials, pinned tabs and folders, as sync records. */
  syncRecords(orders: Map<string, string>): SharedRecord[] {
    return toRecords({ spaces: this.spaces, tabs: this.tabs.filter((t) => t.spaceId), folders: this.folders }, orders)
  }

  /** Other devices' changes: pins and folders in their places, new spaces sharing your main sign-ins. */
  applySynced(changes: Change[], orders: Map<string, string>): void {
    const state = { spaces: this.spaces, tabs: this.tabs, folders: this.folders }
    const { removed, removedSpaces } = applyChanges(state, changes, orders, {
      tab: (fields) => makeTab(fields),
      space: (record: SpaceRecord) => ({ ...makeSpace(record.name, record.icon, { ...record.theme }, DEFAULT_PROFILE), id: record.id })
    })
    this.spaces = state.spaces
    this.folders = state.folders
    this.tabs = state.tabs
    for (const tab of removed) {
      this.destroyView(tab)
      this.openers.delete(tab.id)
    }
    if (this.spaces.length === 0) this.spaces = [makeSpace('Personal', '😀', DEFAULT_THEME, DEFAULT_PROFILE)]
    // A space deleted on another device: what was open in it here stays open, in another space.
    if (removedSpaces.length > 0) {
      const home = this.spaces.find((s) => s.id === this.activeSpaceId) ?? this.spaces[0]
      for (const tab of this.tabs) if (tab.spaceId && removedSpaces.includes(tab.spaceId)) tab.spaceId = home.id
      if (!this.space(this.activeSpaceId)) {
        this.activeSpaceId = ''
        this.switchSpace(home.id)
      }
    }
    if (this.activeTabId && !this.tab(this.activeTabId)) this.activeTabId = null
    this.normalizePinned()
    this.broadcast()
  }

  /** What's open here, for your other devices (most recent first). */
  syncTabs(): DeviceRecord['tabs'] {
    return this.tabs
      .filter((t) => t.kind === 'normal' && /^https?:/i.test(t.url))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      .slice(0, 60)
      .map((t) => ({ url: t.url, title: t.title, spaceId: t.spaceId }))
  }

  /** A tab another device sent here. */
  openSentTab(url: string, from: string): void {
    this.openTab(url, { background: true })
    this.toast({ id: 'sync-received', message: `Tab from ${from}`, description: url, timeout: 4000 })
  }

  private persistedState(): PersistedState {
    return {
      version: 1,
      spaces: this.spaces,
      tabs: this.tabs.map(({ id, kind, spaceId, url, title, favicon, pinned, lastActiveAt, emoji }) => {
        const history = this.historyOf(id)
        return {
          id,
          kind,
          spaceId,
          url,
          title,
          favicon,
          pinned,
          lastActiveAt,
          ...(emoji && kind === 'essential' ? { emoji } : {}),
          ...(history ? { history } : {})
        }
      }),
      activeSpaceId: this.activeSpaceId,
      activeTabId: this.activeTabId,
      sidebarWidth: this.sidebarWidth,
      compact: this.compact,
      adblockEnabled: this.settings.adblock,
      splits: this.splits,
      folders: this.folders,
      window:
        this.win && !this.win.isDestroyed() ? { bounds: this.win.getNormalBounds(), maximized: this.win.isMaximized() } : this.savedWindow,
      ...(this.closedWithOthersOpen ? { closedWithOthersOpen: true } : {})
    }
  }
}

function evenSizes(n: number): number[] {
  return n <= 1 ? [0.5] : Array.from({ length: n }, () => 1 / n)
}

/**
 * Pane rectangles for a split. Horizontal = side by side, vertical = stacked,
 * grid = 3 (A over B | C) and 4 (2×2) layouts.
 */
function splitRects(split: Split, b: Rectangle, gap: number): Rectangle[] {
  const n = split.tabIds.length
  if (split.layout === 'grid' && n >= 3) {
    const leftW = Math.round((b.width - gap) * Math.min(0.8, Math.max(0.2, split.sizes[0] ?? 0.5)))
    const rightX = b.x + leftW + gap
    const rightW = b.width - leftW - gap
    const topH = Math.round((b.height - gap) / 2)
    const bottomY = b.y + topH + gap
    const bottomH = b.height - topH - gap
    const rects = [
      { x: b.x, y: b.y, width: leftW, height: topH },
      { x: b.x, y: bottomY, width: leftW, height: bottomH }
    ]
    if (n === 3) rects.push({ x: rightX, y: b.y, width: rightW, height: b.height })
    else rects.push({ x: rightX, y: b.y, width: rightW, height: topH }, { x: rightX, y: bottomY, width: rightW, height: bottomH })
    return rects
  }
  const vertical = split.layout === 'vertical'
  const total = (vertical ? b.height : b.width) - gap * (n - 1)
  const raw = split.sizes.length === n ? split.sizes : evenSizes(n)
  const sum = raw.reduce((a, c) => a + c, 0) || 1
  const rects: Rectangle[] = []
  let offset = 0
  raw.forEach((fraction, i) => {
    const length = i === n - 1 ? total - offset : Math.round((total * fraction) / sum)
    const start = offset + i * gap
    rects.push(
      vertical ? { x: b.x, y: b.y + start, width: b.width, height: length } : { x: b.x + start, y: b.y, width: length, height: b.height }
    )
    offset += length
  })
  return rects
}

/** Appends " (1)", " (2)"… so downloads never overwrite an existing file. */
function uniquePath(path: string): string {
  if (!existsSync(path)) return path
  const ext = extname(path)
  const stem = path.slice(0, path.length - ext.length)
  for (let i = 1; ; i++) {
    const candidate = `${stem} (${i})${ext}`
    if (!existsSync(candidate)) return candidate
  }
}

/**
 * Turns a getDisplayMedia request down: the callback with nothing at all (the page's promise rejects).
 * An empty object isn't a refusal to Electron: it throws, and the page would wait forever.
 */
export function declineShare(callback: (streams: Streams) => void): void {
  ;(callback as (streams?: Streams) => void)()
}

/** The Mac's own audio can be shared with a window or screen: Core Audio taps, macOS 14.2 and later. */
function systemAudioCapture(): boolean {
  if (process.platform !== 'darwin') return false
  const [major = 0, minor = 0] = process.getSystemVersion().split('.').map(Number)
  return major > 14 || (major === 14 && minor >= 2)
}

/**
 * macOS's memory pressure level: 1 normal, 2 warning, 4 critical (0 if it can't be read). On Linux, the
 * same scale from how much memory is still available (/proc/meminfo): critical under 5%.
 */
function memoryPressure(): Promise<number> {
  if (process.platform === 'linux') {
    return readFile('/proc/meminfo', 'utf8').then(
      (text) => {
        const kb = (key: string): number => Number(new RegExp(`^${key}:\\s+(\\d+)`, 'm').exec(text)?.[1] ?? 0)
        const total = kb('MemTotal')
        if (!total) return 0
        const free = kb('MemAvailable') / total
        return free < 0.05 ? 4 : free < 0.15 ? 2 : 1
      },
      () => 0
    )
  }
  return new Promise((resolve) =>
    execFile('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], (error, stdout) => resolve(error ? 0 : Number(stdout.trim()) || 0))
  )
}

function safeHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

/** A URL in its canonical form (so typed and loaded addresses compare equal). */
function normalizedUrl(url: string): string {
  try {
    return new URL(url).href
  } catch {
    return url
  }
}

/** A title made safe to use as a file name. */
function fileNameFor(title: string): string {
  return (
    (title || 'Page')
      .replace(/[/\\:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 100) || 'Page'
  )
}

/**
 * Shows a DevTools panel through the frontend's own API (what Chrome's menu items use), once the
 * frontend is up; Inspect also starts picking an element on the page.
 */
async function showDevToolsPanel(devtools: WebContents, panel: DevToolsPanel): Promise<void> {
  const name = panel === 'inspect' ? 'elements' : panel
  const code = `(async () => {
    for (let i = 0; i < 80; i++) {
      const api = window.InspectorFrontendAPI
      if (api && typeof api.showPanel === 'function') {
        try {
          api.showPanel(${JSON.stringify(name)})
          ${panel === 'inspect' ? 'api.enterInspectElementMode()' : ''}
          return true
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
  })()`
  if (!devtools.isDestroyed()) await devtools.executeJavaScript(code).catch(() => false)
}
