// State and IPC contract shared by the main process and both renderers.

import type { Protection, Settings } from './settings'

export type TabKind = 'essential' | 'pinned' | 'normal'

/** The URL a pinned tab or Essential snaps back to. */
export interface PinnedInfo {
  url: string
  title: string
  favicon: string | null
}

export interface Tab {
  id: string
  kind: TabKind
  /** The space the tab belongs to (Essentials too). */
  spaceId: string | null
  url: string
  /** In snapshots only: its page is a site you're building (Developer Mode). */
  developing?: boolean
  /** In snapshots only: the page open in Quick View over this tab (its icon shows on the tab). */
  quickView?: { title: string; favicon: string | null }
  title: string
  favicon: string | null
  pinned: PinnedInfo | null
  /** Whether the tab currently has a live web view. */
  loaded: boolean
  /**
   * Unloaded to free memory, by Memory Saver or by you ("Unload"), as opposed to not opened yet (after
   * a restart, say): only these show Chrome's inactive ring. Cleared when it loads again; not saved.
   */
  discarded?: boolean
  loading: boolean
  audible: boolean
  muted: boolean
  canGoBack: boolean
  canGoForward: boolean
  lastActiveAt: number
  blockedCount: number
  /** Media this tab has played since its last navigation; drives the now-playing card. */
  media: MediaInfo | null
  /** When the tab last started or stopped making sound; the most recent media gets the now-playing card. */
  audibleAt: number
  /** The page's language when it isn't yours and can be translated on the Mac (e.g. "ja"). */
  language: string | null
  /** The page is being translated, or shows a translation. */
  translation: 'working' | 'on' | null
  /** Showing the page in Reader Mode. */
  reader: boolean
  /** What the page is using right now: camera, microphone, screen (null: none). */
  capture: CaptureState | null
  /** An Essential's own icon (an emoji), shown instead of the site's. */
  emoji: string | null
}

export interface CaptureState {
  camera: boolean
  microphone: boolean
  screen: boolean
  /** Receiving other people's audio or video (a call), even with your camera and microphone off. */
  call: boolean
}

export interface MediaInfo {
  title: string
  artist: string
  artwork: string | null
}

export type Harmony = 'floating' | 'complementary' | 'singleAnalogous' | 'analogous' | 'triadic' | 'splitComplementary'

export interface SpaceTheme {
  /** 0–3 hex colours; empty means the default (vibrancy only) theme. */
  colors: string[]
  /** Gradient strength, 0.2–0.9. */
  opacity: number
  /** Grain overlay strength, 0–1. */
  texture: number
  /** Editor state: dot positions on the colour wheel, normalised to -1..1, primary first. */
  dots?: { x: number; y: number }[]
  harmony?: Harmony
  /** Chrome appearance for this space. Auto picks light or dark from the gradient. */
  scheme?: 'auto' | 'light' | 'dark'
}

export interface Space {
  id: string
  name: string
  icon: string
  theme: SpaceTheme
  collapsedPins: boolean
  lastTabId: string | null
  /** The pinned area, top level: pinned tab ids and folder ids, in order. */
  pinnedItems: string[]
  /**
   * Where this space keeps cookies, storage and cache, and its history, passwords and passkeys,
   * downloads list and site permissions: 'default' (shared with extensions) or its own (see profiles.ts).
   */
  profile: string
  /** When you last dismissed the "tabs you haven't opened lately" suggestion here. */
  staleDismissedAt?: number
}

/** A folder in a space's pinned area; folders nest. `items` are tab and folder ids in order. */
export interface Folder {
  id: string
  spaceId: string
  name: string
  collapsed: boolean
  items: string[]
}

/** Where a dragged tab or folder lands. Indexes count the target list as it was before the drag. */
export type DropTarget =
  | { zone: 'pinned'; spaceId: string; parentId: string | null; index: number }
  | { zone: 'normal'; spaceId: string; index: number }
  | { zone: 'essentials'; spaceId: string; index: number }
  | { zone: 'space'; spaceId: string }

/**
 * A space's sign-ins: a fresh profile, a fresh profile seeded with another space's cookies
 * (starts signed in, stays separate), or the same profile as another space (always in sync).
 */
export type ProfileChoice = { mode: 'new' } | { mode: 'copy' | 'share'; from: string }

export type SplitLayout = 'horizontal' | 'vertical' | 'grid'

/** Tabs shown side by side in the content area. */
export interface Split {
  id: string
  tabIds: string[]
  layout: SplitLayout
  /** Fractions along the main axis (horizontal/vertical) or the left column width (grid). */
  sizes: number[]
}

export interface Pane {
  tabId: string
  /** The whole pane: the page, and the developer bar and DevTools when it has them. */
  rect: Rect
  /** Where the web view itself is. */
  page: Rect
  /** The developer bar above the page (Developer Mode). */
  bar?: Rect
}

/** A download, for the downloads panel. */
export interface DownloadEntry {
  id: string
  filename: string
  url: string
  path: string
  state: 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted'
  received: number
  /** 0 when the size isn't known. */
  total: number
  startedAt: number
  /** From a private window: only shown there, never saved. */
  private: boolean
  /** The site you downloaded it from (the link itself often points at a CDN). */
  site?: string
  /** The profile it was downloaded in (its space's); the downloads list shows the current one's. Missing: 'default'. */
  profile?: string
}

/** Google Widevine (DRM): not in this build, turned off, downloading, usable, or failed to install. */
export interface WidevineStatus {
  /** 'restart': turned on, but castLabs' updater can only install it on the next launch. */
  state: 'unavailable' | 'off' | 'restart' | 'installing' | 'ready' | 'error'
  version: string | null
}

/** Zepper Sync, as Settings shows it. */
export interface SyncSnapshot {
  status:
    | { kind: 'off' }
    /** This build has no sync service set up. */
    | { kind: 'unavailable' }
    | { kind: 'connecting' }
    | { kind: 'on'; devices: number }
    | { kind: 'error'; message: string }
  /** What other devices call this computer. */
  deviceName: string
  /** Your other devices, with their open tabs. */
  devices: {
    id: string
    name: string
    platform: 'ios' | 'mac' | 'linux' | 'windows'
    seenAt: number
    tabs: { url: string; title: string; spaceId: string | null }[]
  }[]
  /** The sync code, while you've asked to see it. */
  code: string | null
}

export interface Snapshot {
  spaces: Space[]
  tabs: Tab[]
  activeSpaceId: string
  activeTabId: string | null
  sidebarWidth: number
  compact: boolean
  focused: boolean
  fullscreen: boolean
  /** The window is in macOS full screen, where the traffic lights leave the sidebar (they come down with the menu bar). */
  fullScreenWindow: boolean
  /** Maximised (for the maximise button Zepper draws on Linux). */
  maximizedWindow: boolean
  /** Linux: the window has the desktop's title bar (otherwise Zepper draws the window's buttons). */
  systemTitleBar: boolean
  adblockEnabled: boolean
  settings: Settings
  /** The window's kind (see BrowserKind): a Little Window shows its bar instead of the sidebar. */
  kind: 'main' | 'blank' | 'private' | 'little'
  /** Your spaces, for Air Traffic Control's routes and a Little Window's "Open in": the main window's. */
  routeSpaces: { id: string; name: string; icon: string }[]
  widevine: WidevineStatus
  downloads: DownloadEntry[]
  folders: Folder[]
  /** How Tidy groups tabs here: Apple Intelligence, or by site (with why). */
  tidy: { kind: 'ai' } | { kind: 'site'; reason: string }
  /** Zepper opens links from other apps. */
  defaultBrowser: boolean
  /** Zepper's own updates. */
  update: UpdateStatus
  /** Sites you've allowed or blocked something for (Settings › Privacy), in the active space's profile. */
  sitePermissions: SiteDecisions[]
  /**
   * Whose history, passwords, downloads and site permissions the window shows: the active space and
   * any sharing its profile. Null when every space in the window shares one profile (nothing to tell apart).
   */
  profileScope: string[] | null
  /** What macOS lets Zepper use. */
  systemAccess: SystemAccess
  /** The session partition whose extensions the UI shows (the active space's); empty in private windows. */
  extensionsPartition: string
  /** What Apple's on-device intelligence can do on this Mac. */
  intelligence: IntelligenceStatus
  /** Zepper Sync (with Zepper for iPhone). */
  sync: SyncSnapshot
  /** The command bar is open (the empty page steps back while it is). */
  paletteOpen: boolean
  /** Window content size, so floating UI can line up with the window's background. */
  windowSize: { width: number; height: number }
  splits: Split[]
  /** Where each visible web view sits in the window; more than one while a split is shown. */
  panes: Pane[]
  /** Tabs with DevTools open, and the panel the developer bar last showed (for its buttons). */
  devtools: { tabId: string; panel: DevToolsPanel }[]
  /** The page open in Quick View, if one is. */
  quickView: QuickViewInfo | null
}

/** The page in Quick View: the tab it's open over, and its own (the sidebar's address and buttons follow it). */
export interface QuickViewInfo {
  id: number
  openerId: string
  tab: Tab
}

/** The DevTools panels the developer bar opens (inspect: Elements, picking an element on the page). */
export type DevToolsPanel = 'console' | 'network' | 'elements' | 'inspect'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type Suggestion =
  | { kind: 'url'; url: string; title: string }
  | { kind: 'search'; query: string; url: string; fromProvider: boolean }
  | { kind: 'tab'; tabId: string; url: string; title: string; favicon: string | null; group?: 'recent'; completion?: string }
  /** completion: the site this beginning of an address completes to (the top hit); group: frequently visited. */
  | { kind: 'history'; url: string; title: string; completion?: string; group?: 'frequent' }
  /** A popular site you haven't visited (completion: its address, when it's the top hit). */
  | { kind: 'site'; url: string; title: string; domain: string; completion?: string }
  /** A DuckDuckGo bang: a query to send (url set), or a completion for the bang being typed (url null). */
  | { kind: 'bang'; trigger: string; name: string; domain: string; query: string; url: string | null }

export interface ToastSpec {
  id: string
  message: string
  description?: string
  action?: { label: string; command: Command }
  /** A second, quieter button before the main one. */
  secondaryAction?: { label: string; command: Command }
  timeout?: number
}

export type PermissionState = 'allow' | 'block' | 'ask'

export interface CertificateInfo {
  subject: string
  issuer: string
  validFrom: number
  validTo: number
  fingerprint: string
}

export interface NameField {
  label: string
  value: string
}

/** One certificate in a chain, parsed for the certificate viewer. */
export interface CertificateEntry {
  commonName: string
  subject: NameField[]
  issuer: NameField[]
  serialNumber: string
  validFrom: number
  validTo: number
  sha256: string
  sha1: string
  altNames: string[]
  publicKey: string
  signatureAlgorithm: string
  isCA: boolean
}

export interface CertificateChain {
  host: string
  trusted: boolean
  /** Leaf first, root last. */
  entries: CertificateEntry[]
}

export interface IntelligenceStatus {
  /** Apple Intelligence (summaries, answers, Tidy Tabs). */
  ai: boolean
  /** Why it isn't available. */
  reason?: string
  /** On-device translation. */
  translation: boolean
  /** On-device text embeddings (search history by meaning). */
  embeddings: boolean
}

export interface SiteInfo {
  url: string
  origin: string
  host: string
  secure: boolean
  /** Scheme without a certificate (http, file, about…). */
  insecureReason: string | null
  certificate: CertificateInfo | null
  chain: CertificateChain | null
  /** Domains under this site that store cookies or data on this device. */
  siteData: { domain: string; cookies: number }[]
  blockedCount: number
  /** Ad blocking is on globally. */
  adblockEnabled: boolean
  /** Ad blocking is on for this site (not on the allowlist). */
  adblockSite: boolean
  /** The site the per-site switch applies to, e.g. youtube.com. */
  siteDomain: string
  /** Each protection: on in Settings, and on for this site. */
  protections: { key: Protection; label: string; global: boolean; site: boolean }[]
  permissions: { permission: string; label: string; state: PermissionState }[]
}

/** A page's alert(), confirm() or prompt(), shown in Zepper's own dialog. */
export interface JsDialogSpec {
  id: number
  kind: 'alert' | 'confirm' | 'prompt'
  message: string
  defaultValue: string
  host: string
  /** Asked by an embedded frame rather than the page itself. */
  embedded: boolean
  /** The page has shown dialogs before: offer to block more. */
  offerSuppress: boolean
}

/** A site (or proxy) asking for a username and password (HTTP authentication). */
export interface AuthSpec {
  id: number
  host: string
  realm: string
  isProxy: boolean
}

export interface PermissionPrompt {
  id: number
  origin: string
  host: string
  /** Human readable, e.g. "Use your camera and microphone". */
  label: string
  /** A link to another app: it's centred over the page you clicked in, and only goes when you answer or close it. */
  app?: boolean
}

export type PopoverSpec =
  /** A space's icon, or with tabId an Essential's. */
  | { kind: 'emoji'; spaceId: string; anchor: Rect; tabId?: string }
  | { kind: 'theme'; spaceId: string; anchor: Rect }
  | { kind: 'siteInfo'; anchor: Rect; info: SiteInfo }
  | { kind: 'permission'; anchor: Rect; prompt: PermissionPrompt }
  | { kind: 'extensions'; anchor: Rect }
  | { kind: 'spaces'; anchor: Rect }
  | { kind: 'widevine'; anchor: Rect; host: string; restart: boolean }
  | { kind: 'jsDialog'; anchor: Rect; dialog: JsDialogSpec }
  | { kind: 'auth'; anchor: Rect; auth: AuthSpec }
  | { kind: 'assistant'; anchor: Rect; title: string; host: string }
  /** Portrait Mode: the page as it is (a PNG data URL, at `scale` pixels a point) and your desktop picture (JPEG data URL). */
  | { kind: 'portrait'; anchor: Rect; tabId: string; image: string; width: number; height: number; scale: number; wallpaper: string | null }

/** A saved login offered under a sign-in field. Never carries the password itself. */
export interface SavedLogin {
  id: string
  username: string
  /** The site it was saved for (its host). */
  site: string
}

/** A row in the dropdown under a sign-in field. */
export type AutofillItem =
  | ({ kind: 'login' } & SavedLogin)
  /** A passkey the page is waiting to accept (passkey autofill). */
  | { kind: 'passkey'; id: string; username: string; site: string }
  /** A strong password to use for a new account. */
  | { kind: 'generate'; password: string }

/** What Zepper's password popup shows. */
export type AutofillState =
  | { kind: 'list'; host: string; items: AutofillItem[] }
  /** After signing in with a new or changed password. */
  | { kind: 'save'; host: string; username: string; update: boolean }
  /** A suggested password was saved. */
  | { kind: 'saved'; host: string; username: string }
  /** A site wants to create a passkey (other: macOS's passkeys can be offered too). */
  | { kind: 'passkeyCreate'; rpId: string; userName: string; other: boolean }
  /** A site wants you to sign in with a passkey. */
  | { kind: 'passkeyGet'; rpId: string; passkeys: { id: string; userName: string; displayName: string }[]; other: boolean }
  /** Using a passkey from a phone: scan the QR code, then confirm on the phone (FIDO hybrid). */
  | { kind: 'passkeyPhone'; rpId: string; create: boolean; qr: string; status: PhoneStatus; error?: string }

/** Where a phone passkey request is: showing the code, connecting to the phone, waiting for you on it. */
export type PhoneStatus = 'scan' | 'connecting' | 'confirm' | 'error'

/** A saved password, as Settings lists it (never with the password). */
export interface LoginSummary {
  id: string
  origin: string
  host: string
  username: string
  note: string
  updated: number
  lastUsed: number | null
}

/** A saved passkey, as Settings lists it. */
export interface PasskeySummary {
  id: string
  rpId: string
  userName: string
  displayName: string
  created: number
  lastUsed: number | null
}

export type ImportKind = 'history' | 'passwords' | 'tabs'

/** A browser on this Mac whose history or passwords can be imported. */
export interface ImportSource {
  id: string
  name: string
  profiles: { dir: string; name: string }[]
  /** What can come from it (Firefox and Safari: history only). */
  kinds: ImportKind[]
  /** macOS keeps its data from other apps until you allow Zepper (Full Disk Access). */
  blocked?: boolean
}

export interface ImportResult {
  added: number
  /** Already saved, with the same password. */
  skipped: number
  /** Already saved with a different password (Zepper's is kept). */
  conflicts: number
  /** Not a web login (or no password). */
  invalid: number
}

/** Settings › Passwords asks main for these. */
export type VaultRequest =
  | { type: 'list' }
  | { type: 'reveal'; id: string }
  | { type: 'add'; url: string; username: string; password: string }
  | { type: 'update'; id: string; url: string; username: string; password?: string; note?: string }
  | { type: 'delete'; id: string }
  | { type: 'deletePasskey'; id: string }
  | { type: 'sources' }
  | { type: 'importBrowser'; source: string; profile: string }
  | { type: 'importHistory'; source: string; profile: string }
  /** The browser's open tabs (windows, or Arc's spaces), into spaces here. */
  | { type: 'importTabs'; source: string; profile: string }
  | { type: 'importFile' }
  | { type: 'export' }
  | { type: 'openPrivacySettings' }

export interface VaultReplies {
  /** unavailable: macOS kept Zepper's Keychain key this time, so the saved passwords can't be opened. */
  list: { logins: LoginSummary[]; passkeys: PasskeySummary[]; unavailable: boolean }
  reveal: { password: string } | { error: string }
  add: { error?: string }
  update: { error?: string }
  delete: { error?: string }
  deletePasskey: { error?: string }
  sources: ImportSource[]
  importBrowser: ImportResult | { error: string }
  importHistory: { added: number; updated: number } | { error: string }
  /** routes: Arc's Air Traffic Control routes that came along (importing from Arc). */
  importTabs: { tabs: number; spaces: number; routes?: number } | { error: string }
  /** null: you closed the file dialog. */
  importFile: ImportResult | { error: string } | null
  export: { saved: string | null; error?: string }
  openPrivacySettings: Record<string, never>
}

export interface FindResult {
  active: number
  matches: number
}

/**
 * Which part of the window the transparent overlay view needs to cover:
 * nothing, the top-right corner (toasts and the find bar), or everything
 * (palette and popovers).
 */
export type OverlayMode = 'hidden' | 'corner' | 'peek' | 'full'

export type Command =
  | { type: 'tab.activate'; tabId: string }
  | { type: 'tab.close'; tabId: string }
  | { type: 'tab.middleClick'; tabId: string }
  /** where: as the command bar was opened for, or (with a modifier, as in Chrome) a background tab or a new window. */
  | { type: 'tab.open'; input: string; where: 'new' | 'current' | 'split' | 'background' | 'window' }
  | { type: 'tab.pin'; tabId: string }
  | { type: 'tab.unpin'; tabId: string }
  | { type: 'tab.addEssential'; tabId: string }
  | { type: 'tab.removeEssential'; tabId: string }
  | { type: 'tab.resetPinned'; tabId: string; separate?: boolean }
  | { type: 'tab.unload'; tabId: string }
  | { type: 'tab.toggleMute'; tabId: string }
  | { type: 'tab.contextMenu'; tabId: string }
  | { type: 'tab.reopenClosed' }
  | { type: 'nav.back' }
  | { type: 'nav.forward' }
  | { type: 'nav.reload' }
  | { type: 'space.switch'; spaceId: string }
  | { type: 'space.switchRelative'; delta: number }
  | { type: 'space.create'; name: string; icon: string; theme: SpaceTheme; profile?: ProfileChoice }
  | { type: 'space.setProfile'; spaceId: string; profile: ProfileChoice }
  | { type: 'item.drop'; item: { kind: 'tab' | 'folder'; id: string }; target: DropTarget }
  | { type: 'folder.create'; spaceId: string; parentId: string | null; tabIds?: string[] }
  | { type: 'folder.update'; folderId: string; patch: { name?: string; collapsed?: boolean } }
  | { type: 'folder.contextMenu'; folderId: string }
  /** Group a space's normal tabs into folders (Apple Intelligence where available). */
  | { type: 'space.tidy'; spaceId: string }
  /** Tabs you haven't opened lately: close them (one ⇧⌘T brings them back), set them aside in a folder, or not now. */
  | { type: 'tabs.closeStale'; spaceId: string; tabIds: string[] }
  | { type: 'tabs.folderStale'; spaceId: string; tabIds: string[] }
  | { type: 'space.dismissStale'; spaceId: string }
  | { type: 'space.untidy'; token: number }
  | {
      type: 'space.update'
      spaceId: string
      patch: Partial<Pick<Space, 'name' | 'icon' | 'theme' | 'collapsedPins'>>
    }
  | { type: 'space.contextMenu'; spaceId: string; anchor: Rect }
  | { type: 'space.clearTabs'; spaceId: string }
  /** The menu beside Clear: other ways to close a space's unpinned tabs. */
  | { type: 'space.clearMenu'; spaceId: string; anchor: Rect }
  | { type: 'ui.setSidebarWidth'; width: number }
  | { type: 'ui.openPalette'; mode: 'new' | 'current' | 'split' }
  /** The overlay closed something; `heard` is the last permission prompt it was sent, if any. */
  | { type: 'ui.closePalette'; refocus: boolean; heard?: number }
  | { type: 'ui.overlayMode'; mode: OverlayMode }
  | { type: 'ui.openPopover'; popover: PopoverSpec }
  | { type: 'ui.copyUrl'; markdown?: boolean }
  | { type: 'ui.toggleCompact' }
  | { type: 'ui.siteInfo'; anchor: Rect }
  | { type: 'site.exportCertificate'; index: number }
  | { type: 'clipboard.write'; text: string }
  | { type: 'media.toggle'; tabId: string }
  | { type: 'media.seek'; tabId: string; seconds: number }
  | { type: 'site.setAdblock'; domain: string; enabled: boolean }
  | { type: 'widevine.respond'; host: string; choice: 'install' | 'later' | 'never' }
  | { type: 'app.relaunch' }
  | { type: 'app.makeDefaultBrowser' }
  /** Screen captures: take one (window coordinates for a region or element), cancel, and act on the result. */
  /** Developer Mode on or off for a tab's site (its host), from then on (no tab: the one you're on). */
  | { type: 'developer.toggle'; tabId?: string }
  | { type: 'developer.copyUrl'; tabId: string }
  /** The developer bar's capture button: Zepper's capture, on that tab. */
  | { type: 'developer.capture'; tabId: string }
  /** Opens Portrait Mode's popover under the developer bar's button. */
  | { type: 'developer.portrait'; tabId: string; anchor: Rect }
  /** Portrait Mode's finished picture (a PNG data URL): onto the clipboard, then as a capture. */
  | { type: 'developer.portraitDone'; png: string; scale: number }
  /** A tab's DevTools on a panel; the same panel again closes them. */
  | { type: 'devtools.show'; tabId: string; panel: DevToolsPanel }
  | { type: 'devtools.close'; tabId: string }
  | { type: 'capture.take'; mode: 'visible' | 'full' | 'area'; rect?: Rect }
  | { type: 'capture.cancel' }
  /** Portrait Mode from the capture bar: the frame being captured, framed (its popover under the button). */
  | { type: 'capture.portrait'; anchor: Rect }
  | { type: 'capture.save' }
  | { type: 'capture.reveal' }
  | { type: 'capture.retake' }
  | { type: 'capture.drag' }
  | { type: 'capture.dismiss' }
  /** Add to Easel: a menu of your easels (and a new one) under the button. */
  | { type: 'capture.toEasel'; anchor: Rect }
  /** File › New Easel. */
  | { type: 'easel.new' }
  /** Deletes the easel a tab shows, after asking. */
  | { type: 'easel.delete'; tabId: string }
  | { type: 'autofill.choose'; index: number }
  | { type: 'autofill.save'; choice: 'save' | 'later' | 'never' }
  | { type: 'autofill.dismiss' }
  | { type: 'autofill.resize'; height: number }
  | { type: 'autofill.manage' }
  | { type: 'autofill.passkeyCreate' }
  | { type: 'autofill.passkeyChoose'; id: string }
  | { type: 'autofill.passkeyOther' }
  | { type: 'autofill.passkeyPhone' }
  /** Translate the page into your language, or back to the original. */
  | { type: 'page.translate'; tabId: string }
  /** The ⋯ menu in the address bar: what you can do with the page you're on. */
  | { type: 'page.menu'; anchor: Rect }
  /** Reader Mode on or off for a tab (the active one if none). */
  | { type: 'page.reader'; tabId?: string }
  | { type: 'app.openTranslationSettings' }
  /** System Settings › Privacy & Security › Camera, Microphone, or Screen & System Audio Recording. */
  | { type: 'app.openMediaPrivacySettings'; kind: 'camera' | 'microphone' | 'screen' | 'location' }
  /** Look for a newer Zepper now (About shows how it went). */
  | { type: 'app.checkForUpdates' }
  /** Restart into the downloaded update (or, where Zepper can't update itself, open the download page). */
  | { type: 'app.restartToUpdate' }
  /** Chromium's credits (every component it's made of, with its license) in a new tab. */
  | { type: 'app.openChromiumCredits' }
  /** Print preview: new choices (the preview is made again), where on screen the preview goes, and its answer. */
  | { type: 'print.update'; id: number; settings: PrintSettings }
  | { type: 'print.previewArea'; id: number; rect: Rect | null }
  | { type: 'print.submit'; id: number; settings: PrintSettings }
  | { type: 'print.cancel'; id: number }
  | { type: 'print.systemDialog'; id: number }
  /** The screen-share picker's answer: a tab, window or screen (null: cancelled), and whether to share audio. */
  | { type: 'share.choose'; id: number; sourceId: string | null; audio: boolean }
  /**
   * Quick View: where on screen its page goes (null: nowhere, while the card comes or goes), and what
   * to do with it: close it (`animate`: shrinking back to its link), or open it as a tab or beside this
   * one in split view. `covered`: the card shows the picture of the page it was sent, so the page can go.
   */
  | { type: 'quickView.area'; id: number; rect: Rect | null }
  | { type: 'quickView.close'; id: number; animate: boolean }
  | { type: 'quickView.expand'; id: number }
  | { type: 'quickView.split'; id: number }
  | { type: 'quickView.covered'; id: number }
  /** Summarise the current page, or answer a question about it (with earlier questions and answers). */
  | { type: 'ui.openAssistant'; anchor?: Rect }
  | { type: 'assistant.run'; requestId: string; question?: string; history?: [string, string][] }
  /** Settings › Privacy › Clear browsing data. `since` (ms since epoch) applies to history. */
  /** One protection on or off for one site (from the lock icon). */
  | { type: 'site.setProtection'; domain: string; key: Protection; enabled: boolean }
  | { type: 'site.resetProtections'; domain: string }
  | { type: 'data.clear'; since: number; history: boolean; cookies: boolean; cache: boolean; downloads: boolean }
  | { type: 'window.open'; kind: 'blank' | 'private' }
  | { type: 'window.minimize' }
  | { type: 'window.maximize' }
  | { type: 'window.close' }
  /** Compact-mode peek: the card has slid in (show the traffic lights) or started leaving (hide them). */
  | { type: 'ui.peekLights'; visible: boolean }
  | { type: 'dialog.respond'; id: number; ok: boolean; value: string; suppress: boolean }
  | { type: 'auth.respond'; id: number; username: string | null; password: string }
  | { type: 'media.dismiss'; tabId: string }
  | { type: 'media.pauseOthers'; keepTabId: string }
  | { type: 'site.setPermission'; origin: string; permission: string; state: PermissionState }
  /** An Essential's icon: an emoji, or null for the site's own. */
  | { type: 'tab.setEmoji'; tabId: string; emoji: string | null }
  /** Forget every decision for a site (it asks again). */
  | { type: 'site.resetPermissions'; origin: string }
  | { type: 'site.clearData'; origin: string }
  | { type: 'site.clearDomain'; domain: string }
  | { type: 'permission.respond'; id: number; allow: boolean }
  | { type: 'page.zoom'; direction: 1 | -1 | 0 }
  | { type: 'find.query'; text: string; forward: boolean; findNext: boolean }
  | { type: 'find.stop' }
  | { type: 'download.show'; path: string }
  /** Drag a finished download out as the file itself (onto a page to upload it, a tab, Finder…). */
  | { type: 'download.drag'; id: string }
  /** A tab dragged out of the sidebar and let go elsewhere: a window of its own (or the one it was let go over). */
  | { type: 'tab.tearOff'; tabId: string }
  /** Files or links dropped on the sidebar: new tabs where they were dropped, or onto a tab to open there. */
  | { type: 'tab.openDropped'; urls: string[]; target: DropTarget | null; ontoTabId?: string }
  | { type: 'download.action'; id: string; action: 'open' | 'reveal' | 'pause' | 'resume' | 'cancel' | 'remove' | 'trash' }
  | { type: 'downloads.clear' }
  /** Opens the folder downloads go to, in Finder. */
  | { type: 'downloads.openFolder' }
  | { type: 'settings.chooseDownloadFolder' }
  | { type: 'ui.downloads' }
  | { type: 'ui.openHistory' }
  /** History's Archived Tabs (see auto archive in Settings › Tabs). */
  | { type: 'ui.openArchive' }
  /** Settings › Links: Arc's Air Traffic Control routes, as Zepper's. */
  | { type: 'links.importArc' }
  /** A Little Window (⌥⌘N), on the command bar. */
  | { type: 'little.open' }
  /** A Little Window's page goes to your main window: into a space there, or the one its sign-ins come from. */
  | { type: 'little.openInWindow'; spaceId?: string }
  /** The spaces a Little Window's page can go to, as a menu under its "Open in" button. */
  | { type: 'little.spaceMenu'; anchor: Rect }
  /** Opens an archived tab again, where it was, and takes it out of the archive. */
  | { type: 'archive.restore'; id: string }
  | { type: 'archive.remove'; id: string }
  | { type: 'archive.clear' }
  | { type: 'ui.openAbout' }
  | { type: 'extension.setEnabled'; id: string; enabled: boolean }
  | { type: 'extension.remove'; id: string }
  | { type: 'extension.options'; id: string }
  | { type: 'history.remove'; url: string }
  /** Forget history since a time; 0 clears it all. */
  | { type: 'history.clear'; since: number }
  | { type: 'settings.update'; patch: Partial<Settings> }
  /**
   * Settings is recording a shortcut: the keys you press go to it (shortcuts.key), not to the menu or
   * the page, until it stops.
   */
  | { type: 'shortcuts.record'; on: boolean }
  /** Zepper Sync: start a chain here (its code shows for the phone to scan), or join one with its code. */
  | { type: 'sync.start' }
  | { type: 'sync.join'; code: string }
  | { type: 'sync.showCode'; show: boolean }
  | { type: 'sync.leave' }
  | { type: 'sync.rename'; name: string }
  | { type: 'sync.sendTab'; deviceId: string; tabId?: string }
  | { type: 'ui.openSettings'; section?: string }
  /** The welcome and setup (it opens by itself on first launch; Settings › General shows it again). */
  /** The welcome and setup; `step: 'import'` opens it at bringing things over from other browsers. */
  | { type: 'ui.openOnboarding'; step?: 'import' }
  /** The size of what the overlay shows in the window's corner (toasts, find bar), so only that takes clicks. */
  | { type: 'ui.overlayCorner'; width: number; height: number }
  | { type: 'ui.peekSidebar'; show: boolean }
  /** The link address bubble's size as drawn, with room for its shadow (its view takes this size). */
  | { type: 'ui.linkStatusSize'; width: number; height: number }
  /**
   * The pointer left the peek card, as far as the card can tell. Over the traffic lights or the top
   * row (where macOS takes the pointer to drag the window) it's still on the card, which then stays.
   */
  | { type: 'ui.peekLeft' }
  | { type: 'ui.dismissOverlay' }
  | { type: 'ui.createSpace' }
  | { type: 'pip.back' }
  | { type: 'pip.close' }
  /** The floating player's progress bar: to this time in its video, in seconds. */
  | { type: 'pip.seekTo'; time: number }
  /** The floating player's previous and next buttons: the page's own (the Short before or after). */
  | { type: 'pip.track'; action: 'previoustrack' | 'nexttrack' }
  /** Back to tab, from a page's floating call window: the tab comes forward and the window closes. */
  | { type: 'call.back'; tabId: string }
  | { type: 'split.add'; tabId: string }
  | { type: 'split.remove'; tabId: string }
  | { type: 'split.dissolve'; splitId: string }
  | { type: 'split.layout'; splitId: string; layout: SplitLayout }
  | { type: 'split.resize'; splitId: string; sizes: number[] }

/** Events pushed from the main process to renderers. */
/** Where the floating player's video is, for its controls; duration is null for a live stream. */
export interface PipState {
  time: number
  duration: number | null
  paused: boolean
  /** The page has previous and next (Media Session), as for Shorts or a playlist. */
  previous: boolean
  next: boolean
}

export type UiEvent =
  /** The floating player's video, a couple of times a second (to its controls). */
  | { type: 'pip.state'; state: PipState }
  /**
   * The pointer moved over the floating player (inside), or left it. The player is a drag area, where a
   * Mac doesn't pass the pointer's moves on to the page, so the main process watches for them.
   */
  | { type: 'pip.pointer'; inside: boolean }
  /**
   * A two-finger swipe back or forward, for the arrow at the page's edge: how far (0–1), whether
   * letting go now navigates (armed), and how it ended (commit: it navigates; cancel: it doesn't).
   */
  | {
      type: 'swipe.progress'
      direction: 'back' | 'forward'
      progress: number
      armed: boolean
      phase: 'move' | 'commit' | 'cancel'
      accent: string
    }
  /** The address of the link you're pointing at, at most maxWidth wide; null when it goes. */
  | { type: 'link.status'; url: string | null; maxWidth: number }
  /** How far a tab's page has loaded (0–1), as it loads; 1 when it's done. */
  | { type: 'tab.progress'; tabId: string; progress: number }
  | { type: 'palette.open'; mode: 'new' | 'current' | 'split'; currentUrl: string | null }
  /** Capture mode (⇧⌘2): the page's area and its elements (window coordinates) for hover snapping. */
  | { type: 'capture.start'; page: Rect; targets: Rect[]; scrolls: boolean }
  /** A capture is done: a thumbnail, its size, and where it was saved (if it was). */
  | { type: 'capture.result'; thumbnail: string; width: number; height: number; saved: string | null }
  /** The capture went onto an easel: its card goes. */
  | { type: 'capture.dismissed' }
  | { type: 'autofill.show'; state: AutofillState; dark: boolean }
  /** Arrow keys and Return pressed in the page's sign-in field while the dropdown is open. */
  | { type: 'autofill.key'; key: 'ArrowDown' | 'ArrowUp' | 'Enter' }
  /** A summary or answer about the page, as it streams in. */
  | { type: 'assistant.text'; requestId: string; text: string; done: boolean; error?: string }
  | { type: 'toast'; toast: ToastSpec }
  | { type: 'history.open'; view?: 'history' | 'archive' }
  | { type: 'folder.startRename'; folderId: string }
  | { type: 'about.open'; info: AboutInfo }
  /** Show the downloads window (centred, like History). */
  | { type: 'downloads.open' }
  /** A key pressed while Settings records a shortcut (see shortcuts.record). */
  | { type: 'shortcuts.key'; key: string; code: string; meta: boolean; control: boolean; alt: boolean; shift: boolean }
  | { type: 'space.startRename'; spaceId: string }
  | { type: 'space.startCreate' }
  | { type: 'popover.open'; popover: PopoverSpec }
  | { type: 'find.open' }
  | { type: 'find.result'; result: FindResult }
  | { type: 'settings.open'; section?: string }
  | { type: 'onboarding.open'; step?: 'import' }
  /** Open the emoji picker for an Essential's icon (the sidebar knows where its tile is). */
  | { type: 'essential.pickIcon'; tabId: string }
  /** Print preview, for the page that's printing; each new preview's page count (null: unknown), or why there isn't one. */
  | { type: 'print.open'; request: PrintRequest }
  | { type: 'print.rendered'; id: number; pages: number | null; error: 'range' | 'failed' | null }
  /** Saved, sent to the printer, or the page went away. */
  | { type: 'print.close'; id: number }
  /** A page wants to share your screen: choose a tab, window or screen. */
  | { type: 'share.open'; request: ShareRequest }
  /** The page went away before you chose. */
  | { type: 'share.close'; id: number }
  /** A link opened in Quick View, with where the link is (window coordinates; null: unknown), for the card to grow from. */
  | { type: 'quickView.open'; id: number; origin: Rect | null }
  /** Quick View is closing: a picture of its page (null: none) for the card to shrink back with. */
  | { type: 'quickView.closing'; id: number; image: string | null }
  /** Quick View closed, or became a tab (`expanded`: the card makes way rather than leaving). */
  | { type: 'quickView.close'; id: number; expanded: boolean }
  | { type: 'peek.show' }
  /** The pointer's still over the peek card where the card can't see it: the card stays. */
  | { type: 'peek.hold' }
  /** The pointer went from there off the card: it leaves, as when the pointer leaves it. */
  | { type: 'peek.leave' }
  | { type: 'overlay.dismiss' }
  /** A permission prompt leaves the screen without an answer: you went to another tab, or its page is gone. */
  | { type: 'prompt.withdraw'; id: number }

export interface ZepperApi {
  platform: string
  getSnapshot(): Promise<Snapshot>
  onSnapshot(callback: (snapshot: Snapshot) => void): () => void
  onEvent(callback: (event: UiEvent) => void): () => void
  send(command: Command): void
  /** Results from this Mac (tabs, history, sites): instant. */
  suggest(text: string): Promise<Suggestion[]>
  /** The search engine's suggestions, which take a moment (shown below the rest once they arrive). */
  searchSuggestions(text: string): Promise<Suggestion[]>
  /** History page entries, newest first. */
  history(query: string): Promise<HistoryEntry[]>
  /** History pages that match what a query means (on-device), best first. */
  historyMeaning(query: string): Promise<HistoryEntry[]>
  /** Archived tabs, newest first; with a query, those that match it. */
  archived(query: string): Promise<ArchivedTab[]>
  /** Installed extensions (enabled and disabled). */
  extensions(): Promise<ExtensionInfo[]>
  /** Zepper's password manager, for Settings › Passwords. */
  vault<T extends VaultRequest>(request: T): Promise<VaultReplies[T['type']]>
  /** Where a file dropped on Zepper's UI is on disk ('' when it isn't a file there). */
  pathForFile(file: File): string
  /** A download's file icon, as Finder shows it (a data URL), or null. */
  downloadIcon(id: string): Promise<string | null>
}

/** An installed extension, for Settings → Extensions. */
export interface ExtensionInfo {
  id: string
  name: string
  version: string
  description: string
  enabled: boolean
  /** Has a settings page (manifest options_ui / options_page). */
  hasOptions: boolean
}

/** What the About page shows. */
export interface SiteDecisions {
  origin: string
  host: string
  decisions: { key: string; label: string; state: 'allow' | 'block' }[]
}

/** macOS's answer for Zepper: allowed, refused, or not asked yet. */
export type AccessState = 'allowed' | 'denied' | 'ask'

export interface SystemAccess {
  camera: AccessState
  microphone: AccessState
  screen: AccessState
  location: AccessState
}

/** Where Zepper's own update is at. */
export type UpdateStatus =
  /** Development builds (no update feed). */
  | { state: 'off' }
  | { state: 'idle' | 'checking' | 'current' }
  | { state: 'downloading'; version: string; progress: number }
  /** Downloaded and unpacked: restart (or quit) to install. */
  | { state: 'ready'; version: string }
  /** Newer version out, but Zepper can't replace itself where it's installed: download it from the release page. */
  | { state: 'manual'; version: string }
  | { state: 'error'; message: string }

/** Something you can share in the screen-share picker. */
export interface ShareSource {
  id: string
  name: string
  /** A preview (data URL), when there is one. */
  thumbnail: string | null
  /** The app's icon for windows, the favicon for tabs. */
  icon: string | null
  /** The site, for tabs. */
  detail?: string
}

export type PaperSize = 'A3' | 'A4' | 'A5' | 'Legal' | 'Letter' | 'Tabloid'

/** Print preview's choices, as in Chrome's. */
export interface PrintSettings {
  /** 'pdf' (Save as PDF), or a printer's name. */
  destination: string
  pages: 'all' | 'custom'
  /** Custom pages, like "1-5, 8, 11-13". */
  range: string
  copies: number
  landscape: boolean
  color: boolean
  /** 'page': the size the page sets for itself (CSS @page). */
  paper: PaperSize | 'page'
  margins: 'default' | 'none'
  /** Percent: 100 is the page at its own size. */
  scale: number
  headersFooters: boolean
  backgrounds: boolean
}

export interface PrintRequest {
  id: number
  printers: { name: string; displayName: string }[]
  settings: PrintSettings
  /** The size the page sets for itself (CSS @page), as it reads: "A4", "Letter landscape", "210mm × 297mm" (null: none). */
  pageSize: string | null
  /** The keys for printing with the system dialog instead (null: none set). */
  systemShortcut: string | null
}

export interface ShareRequest {
  id: number
  /** The site asking. */
  host: string
  /** The page asked for audio too. */
  audio: boolean
  /** This Mac can share its own audio (macOS 14.2 and later). */
  systemAudio: boolean
  /** macOS lets Zepper record the screen (windows and screens need it; tabs don't). */
  screenAccess: boolean
  tabs: ShareSource[]
  windows: ShareSource[]
  screens: ShareSource[]
}

export interface AboutInfo {
  version: string
  chromium: string
  electron: string
  node: string
  v8: string
  widevine: WidevineStatus
  /** When the ad-block filter lists were last downloaded (0 if never). */
  filtersUpdatedAt: number
  /** Chrome's CRLSet (the certificates it blocks): which one, and when it came. */
  crlset: { sequence: number; updatedAt: number } | null
}

export interface HistoryEntry {
  url: string
  title: string
  visits: number
  lastVisit: number
}

/** A tab auto archive closed (Settings › Tabs), to open again from History's Archived Tabs. */
export interface ArchivedTab {
  id: string
  url: string
  title: string
  favicon: string | null
  /** The space it was in (it opens there again, if that space is still there). */
  spaceId: string | null
  archivedAt: number
}

// ---- Easels ------------------------------------------------------------------------------

/**
 * Easels, as in Arc: a canvas of your own, in a tab, to draw on and put text, shapes, images and
 * captures of pages on. A capture remembers where it came from, so it can be taken again (Refresh).
 */
export interface EaselRect {
  x: number
  y: number
  width: number
  height: number
}

/** Where a capture came from: the page, the part of it (CSS pixels, from the page's top), the window's width then, and its sign-ins. */
export interface CaptureSource {
  url: string
  title: string
  profile: string
  clip: EaselRect
  viewport: { width: number; height: number }
}

export type EaselItem =
  | { id: string; kind: 'stroke'; points: number[]; color: string; size: number; highlighter?: boolean }
  | ({ id: string; kind: 'text'; text: string; color: string; size: number } & EaselRect)
  | ({ id: string; kind: 'shape'; shape: 'rect' | 'ellipse' | 'arrow'; color: string; size: number } & EaselRect)
  | ({ id: string; kind: 'image'; asset: string } & EaselRect)
  | ({ id: string; kind: 'capture'; asset: string; source: CaptureSource | null; capturedAt: number } & EaselRect)

export interface Easel {
  id: string
  name: string
  items: EaselItem[]
  createdAt: number
  updatedAt: number
}

/** An Easel's address in its tab (its page is Zepper's own, not a website). */
export const EASEL_URL = 'zepper://easel/'

export function easelIdOf(url: string | null | undefined): string | null {
  return url?.startsWith(EASEL_URL) ? url.slice(EASEL_URL.length).split(/[/?#]/)[0] || null : null
}

/** Where an Easel's images and captures are (the zepper-easel scheme, served to Zepper's own pages only). */
export const EASEL_ASSET_SCHEME = 'zepper-easel'

/** The easel changed elsewhere (a capture added, another tab's edits): its items, to an Easel's page. */
export const EASEL_UPDATE_CHANNEL = 'zepper:easel-update'

/** What an Easel's page asks of Zepper (window.easel.request). */
export type EaselRequest =
  | { type: 'load'; id: string }
  | { type: 'save'; id: string; items: EaselItem[] }
  | { type: 'rename'; id: string; name: string }
  | { type: 'addImage'; id: string; bytes: Uint8Array; mime: string }
  | { type: 'refresh'; id: string; itemId: string }
  | { type: 'openUrl'; url: string }

export interface EaselReplies {
  load: Easel | null
  save: null
  rename: null
  addImage: { asset: string; width: number; height: number } | null
  /** The capture taken again, or why it couldn't be. */
  refresh: EaselItem | { error: string } | null
  openUrl: null
}

/** A Little Window's bar over its page, in pixels (the page starts under it). */
export const LITTLE_BAR = 44

export const IPC = {
  swipe: 'zepper:swipe',
  pipBack: 'zepper:pip-back',
  snapshot: 'zepper:snapshot',
  getSnapshot: 'zepper:get-snapshot',
  event: 'zepper:event',
  command: 'zepper:command',
  suggest: 'zepper:suggest',
  searchSuggestions: 'zepper:search-suggestions',
  extensions: 'zepper:extensions',
  history: 'zepper:history',
  historyMeaning: 'zepper:history-meaning',
  archive: 'zepper:archive',
  easel: 'zepper:easel',
  vault: 'zepper:vault',
  downloadIcon: 'zepper:download-icon'
} as const
