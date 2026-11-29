import {
  BrowserWindow,
  Menu,
  components,
  ipcMain,
  nativeImage,
  nativeTheme,
  screen,
  session,
  shell,
  systemPreferences,
  app,
  webContents,
  type Session,
  type WebContents
} from 'electron'
import { execFile } from 'node:child_process'
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  EASEL_ASSET_SCHEME,
  EASEL_UPDATE_CHANNEL,
  type DropTarget,
  type EaselItem,
  type EaselReplies,
  type EaselRequest,
  IPC,
  type AccessState,
  type Command,
  type IntelligenceStatus,
  type SystemAccess,
  type VaultRequest,
  type WidevineStatus
} from '@shared/types'
import type { AdBlock } from './adblock'
import { Browser, WINDOWS_DIR, declineShare, type BrowserKind, type PersistedState, type WindowSeed } from './browser'
import { clientHintHeaders, servePageConfig, userAgentFor } from './compat'
import { bangs } from './bangs'
import { buildMenu } from './menu'
import { Downloads } from './downloads'
import { Extensions } from './extensions'
import { tidyMode, type TidyMode } from './tidy'
import { intelligence } from './ai'
import { ZoomLevels } from './zoom'
import { attachLoadProgress } from './load-progress'
import { Archive } from './archive'
import { Easels } from './easels'
import { captureArea } from './capture'
import { SECURE_DNS_SERVERS, routeLink, spaceOfTarget } from '@shared/settings'
import type { SettingsStore } from './settings-store'
import { CertificateStore } from './site'
import { PASSWORDS_CHANNEL, type PageMessage } from './autofill'
import { QUICK_VIEW_CHANNEL } from './quick-view'
import { handleVaultRequest } from './password-settings'
import { DEFAULT_PROFILE, Profiles } from './profiles'
import { locationAccess } from './native'
import { RELEASES_PAGE, Updater } from './updater'
import { SyncService } from './sync'
import { WINDOW_FILE, mergeNewestWindow, newestWindowId } from './window-restore'
import { JsonFile } from './persist'

/** Zepper's desktop entry on Linux (package.json's desktopName, which the .deb, .rpm and AppImage install). */
const LINUX_DESKTOP_FILE = 'zepper.desktop'

const WEBAUTHN_CHANNEL = 'zepper:webauthn'
const WEBAUTHN_CANCEL_CHANNEL = 'zepper:webauthn-cancel'

export interface Services {
  settings: SettingsStore
  adblock: AdBlock
  /**
   * Each profile's own data: history, saved passwords and passkeys, and site permissions (a space's
   * profile, or the default one).
   */
  profiles: Profiles
  certificates: CertificateStore
  extensions: Extensions | null
  rendererUrl: string | undefined
  rendererDir: string
}

/**
 * Owns the shared services and every open window. IPC from any renderer or
 * page is routed to the window that owns the sender, and each browsing
 * session (the shared one, and one per private window) is wired up once.
 */
export class Hub {
  readonly browsers = new Set<Browser>()
  readonly services: Services
  /** How Tidy works on this Mac (until checked: by site). */
  tidy: TidyMode = { kind: 'site', reason: 'Checking for Apple Intelligence…' }
  /** What the on-device intelligence helper can do (until checked: nothing). */
  aiStatus: IntelligenceStatus = { ai: false, reason: 'Checking for Apple Intelligence…', translation: false, embeddings: false }
  /** Page zoom per site, shared by all windows. */
  readonly zoom = new ZoomLevels()
  /** Whether Zepper opens links from other apps (macOS default browser). */
  defaultBrowser = false
  /** Set when quitting on purpose (restart), so Zepper doesn't ask first. */
  quitWithoutAsking = false
  /** Zepper is quitting: windows closing now come back next time (rather than being forgotten). */
  quitting = false
  /** The last normal window you closed, with only private ones left: it's forgotten if you open another, as in Chrome. */
  lastClosedWindow: JsonFile<PersistedState> | null = null
  /** The browser window you used last (clicking Zepper in the Dock brings it back). */
  private lastFocused: Browser | null = null
  private secureDns: string | null = null
  /** Zepper's own updates. */
  readonly updater = new Updater(
    () => {
      for (const browser of this.browsers) browser.refresh()
    },
    () => this.services.settings.get().autoUpdate
  )
  /** What macOS lets Zepper use (camera, microphone, screen); checked when a window comes forward. */
  systemAccess: SystemAccess = { camera: 'ask', microphone: 'ask', screen: 'ask', location: 'ask' }
  /** Tabs auto archive closed, shared by every window but private ones. */
  readonly archive = new Archive()
  /** Easels, shared by every window but private ones. */
  readonly easels = new Easels()
  /** Every download, shared by all windows. */
  readonly downloads = new Downloads(() => {
    for (const browser of this.browsers) browser.refresh()
  })
  /** Zepper Sync, with Zepper for iPhone: the main window's spaces, Essentials and pinned tabs. */
  readonly sync = new SyncService(() => {
    for (const browser of this.browsers) browser.refresh()
  })
  private main: Browser | null = null
  private privateCount = 0
  private readonly sessions = new Set<Session>()
  /** Which profile each space session belongs to. */
  private readonly sessionProfiles = new Map<Session, string>()
  /** Our plain Chrome user agent, before any identity choice. */
  private readonly chromeUa = app.userAgentFallback
  private userAgent = app.userAgentFallback
  /** Google Widevine (castLabs' Electron builds only), see applyWidevine. */
  widevine: WidevineStatus = { state: 'unavailable', version: null }
  private widevineWanted: boolean | null = null
  /**
   * castLabs' updater can only install a component on a launch where updates were on from the
   * start (once its startup attempt has failed with updates off, it can't recover until restart).
   */
  private readonly widevineInstallableNow: boolean
  private widevineInstall: Promise<void> | null = null

  constructor(services: Omit<Services, 'extensions' | 'certificates' | 'profiles'>) {
    this.services = {
      ...services,
      // Site decisions show in Settings, in every window.
      profiles: new Profiles((data) =>
        data.permissions.onChange(() => {
          for (const browser of this.browsers) browser.refresh()
        })
      ),
      certificates: new CertificateStore(),
      extensions: null
    }
    this.widevineInstallableNow = services.settings.get().widevine

    // These answer only Zepper's own UI, never web pages.
    ipcMain.handle(IPC.getSnapshot, (event) => this.uiOwner(event.sender)?.publicSnapshot() ?? null)
    ipcMain.handle(IPC.suggest, (event, text: string) => this.uiOwner(event.sender)?.suggestions(String(text ?? '')) ?? [])
    ipcMain.handle(IPC.searchSuggestions, (event, text: string) => this.uiOwner(event.sender)?.searchSuggestions(String(text ?? '')) ?? [])
    ipcMain.handle(IPC.extensions, (event) => (this.uiOwner(event.sender) ? (this.services.extensions?.list() ?? []) : []))
    ipcMain.handle(IPC.downloadIcon, (event, id: unknown) => (this.uiOwner(event.sender) ? this.downloads.iconOf(String(id)) : null))
    // Private windows keep no history, so their history page is empty.
    ipcMain.handle(IPC.history, (event, query: string) => {
      const browser = this.uiOwner(event.sender)
      return !browser || browser.kind === 'private' ? [] : browser.profileData().history.list(String(query ?? ''), 2000)
    })
    ipcMain.handle(IPC.archive, (event, query: string) => {
      const browser = this.uiOwner(event.sender)
      return !browser || browser.kind === 'private' ? [] : this.archive.list(String(query ?? ''))
    })
    // An Easel's page (and only Zepper's own easel.html, showing that easel, in its tab).
    ipcMain.handle(IPC.easel, (event, request: EaselRequest) => {
      const browser = this.owner(event.sender)
      const easelId = browser?.easelOf(event.sender)
      const frame = event.senderFrame
      if (!browser || !easelId || !frame || frame.parent || !this.isEaselPage(frame.url) || !request || typeof request !== 'object')
        return null
      if ('id' in request && request.id !== easelId) return null
      return this.answerEasel(browser, event.sender, easelId, request)
    })
    // Easels' images and captures, for Zepper's own pages only (websites' sessions don't have the scheme).
    session.fromPartition('zepper-ui').protocol.handle(EASEL_ASSET_SCHEME, (request) => {
      const url = new URL(request.url)
      const found = this.easels.readAsset(url.hostname, decodeURIComponent(url.pathname.slice(1)))
      return found
        ? new Response(new Uint8Array(found.bytes), { headers: { 'content-type': found.type } })
        : new Response(null, { status: 404 })
    })
    ipcMain.handle(IPC.historyMeaning, async (event, query: string) => {
      const browser = this.uiOwner(event.sender)
      if (!browser || browser.kind === 'private' || !services.settings.get().aiFeatures) return []
      return browser
        .profileData()
        .semantic.search(String(query ?? '').slice(0, 300))
        .catch(() => [])
    })
    ipcMain.on(IPC.command, (event, command: Command) => this.owner(event.sender)?.handleFromUi(event.sender, command))
    ipcMain.on(IPC.swipe, (event, phase: 'update' | 'end', dx: number, peak: number) =>
      this.owner(event.sender)?.onPageSwipe(event.sender, phase, Number(dx) || 0, Number(peak) || 0)
    )
    ipcMain.on(IPC.pipBack, (event) => this.owner(event.sender)?.onNativePipBack(event.sender.id))
    // Sign-in fields: the passwords dropdown, filling, and offering to save.
    ipcMain.on(PASSWORDS_CHANNEL, (event, message: PageMessage) => {
      if (message && typeof message === 'object') this.owner(event.sender)?.onPasswordsMessage(event.sender, event.senderFrame, message)
    })
    ipcMain.on('zepper:drm-needed', (event, host: string) => this.owner(event.sender)?.onWidevineNeeded(event.sender, String(host)))
    ipcMain.on('zepper:reader-prefs', (event, json: string) => this.owner(event.sender)?.onReaderPrefs(event.sender, String(json)))
    // Page dialogs (alert/confirm/prompt); the page is blocked until event.returnValue is set.
    ipcMain.on('zepper:dialog', (event, kind: string, message: string, value: string) => {
      const browser = this.owner(event.sender)
      if (kind === 'print') {
        event.returnValue = null
        return browser?.printPage(event.sender)
      }
      if (browser) browser.onJsDialog(event, String(kind), String(message), String(value))
      else event.returnValue = kind === 'confirm' ? false : null
    })
    // HTTP authentication: ask in the window that owns the page (or the focused one for proxies).
    app.on('login', (event, wc, _details, authInfo, callback) => {
      const browser = (wc && this.owner(wc)) || this.focused()
      if (!browser) return
      event.preventDefault()
      browser.onLogin(wc ?? null, authInfo, callback)
    })
    servePageConfig(
      services.settings,
      () => this.userAgent,
      (url) => services.adblock.protects(url, 'fingerprinting'),
      (sender, origin) => this.owner(sender)?.blockedPermissions(sender, origin) ?? []
    )
    // Passkeys: pages' WebAuthn requests, answered by the window showing the page.
    ipcMain.handle(WEBAUTHN_CHANNEL, async (event, kind: string, options: string) => {
      const browser = this.owner(event.sender)
      if (!browser || (kind !== 'create' && kind !== 'get'))
        return JSON.stringify({ ok: false, name: 'NotAllowedError', message: 'Not allowed.' })
      return browser.onWebAuthn(event.sender, event.senderFrame, kind, String(options ?? '{}'))
    })
    ipcMain.on(WEBAUTHN_CANCEL_CHANNEL, (event) => this.owner(event.sender)?.cancelWebAuthn(event.sender))
    // Pages say when they start or stop using the camera, microphone or screen (for the tab's indicators).
    ipcMain.on('zepper:capture', (event, detail: unknown) =>
      this.owner(event.sender)?.onCapture(event.sender, event.senderFrame, String(detail))
    )
    ipcMain.on('zepper:typing', (event, typing: unknown) =>
      this.owner(event.sender)?.onTyping(event.sender, event.senderFrame, typing === true)
    )
    // A link clicked on a page: whether it opens in Quick View. The page waits for the answer, so there always is one.
    ipcMain.on(QUICK_VIEW_CHANNEL, (event, link: unknown, modifier: unknown, box: unknown) => {
      let open = false
      try {
        open = this.owner(event.sender)?.onLinkClick(event.sender, event.senderFrame, String(link), modifier === true, box) ?? false
      } catch (error) {
        console.warn('[quick view]', error)
      }
      event.returnValue = open
    })
    // Settings › Passwords (Zepper's own UI only).
    ipcMain.handle(IPC.vault, async (event, request: VaultRequest) => {
      const browser = this.uiOwner(event.sender)
      if (!browser || !request || typeof request !== 'object') return null
      // The passwords of the space you're in (its profile's).
      const data = browser.profileData()
      return handleVaultRequest(data.vault, data.history, services.settings, browser.window(), request, (session, name) =>
        browser.importSession(session, name)
      )
    })
    // Client certificates: you choose which (if any) a site gets.
    app.on('select-client-certificate', (event, wc, url, list, callback) => {
      event.preventDefault()
      const browser = this.owner(wc) ?? this.focused()
      if (browser) void browser.selectClientCertificate(url, list, callback)
      else callback()
    })
    app.on('browser-window-focus', () => {
      this.refreshDefaultBrowser()
      this.refreshSystemAccess()
    })
    this.refreshDefaultBrowser()
    this.refreshSystemAccess()
    nativeTheme.on('updated', () => this.applyAppIcon())
    services.settings.onChange((next, prev) => {
      // Sliders change settings many times a second: only redo what the change touched.
      if (next.appIcon !== prev.appIcon) this.applyAppIcon()
      // The menu is the shortcut table: your shortcuts take effect at once.
      if (next.shortcuts !== prev.shortcuts) Menu.setApplicationMenu(buildMenu(this))
      const touched = (keys: (keyof typeof next)[]): boolean => keys.some((key) => next[key] !== prev[key])
      if (
        touched([
          'widevine',
          'bangs',
          'adblock',
          'adblockAllowlist',
          'siteExceptions',
          'hideCookieBanners',
          'httpsUpgrade',
          'cleanLinks',
          'blockCrossSiteCookies',
          'secureDns',
          'userAgent',
          'customUserAgent'
        ])
      )
        this.applySettings()
    })
    this.applyAppIcon()
    this.applySettings()
    // What this Mac can do: known from last time, or asked once Zepper has started (the helper starts to answer).
    setTimeout(
      () => {
        void intelligence.status().then((status) => {
          this.aiStatus = status
          for (const browser of this.browsers) browser.refresh()
        })
        void tidyMode().then((mode) => {
          this.tidy = mode
          for (const browser of this.browsers) browser.refresh()
        })
      },
      intelligence.knowsStatus() ? 0 : 8000
    )
  }

  /** Chrome extensions live in the shared session; they act on the focused normal window. */
  startExtensions(): void {
    const extensions = new Extensions(
      {
        window: () => this.focusedNormal().window(),
        createTab: (url, active) => this.focusedNormal().openTabForExtension(url, active),
        selectTab: (wc) => this.owner(wc)?.activateByWebContents(wc),
        removeTab: (wc) => this.owner(wc)?.removeByWebContents(wc)
      },
      session.fromPartition('zepper-ui')
    )
    this.services.extensions = extensions
    // Every space's browsing session (not private windows') runs the extensions too.
    for (const ses of this.sessions) if (ses.isPersistent()) extensions.attach(ses)
    void extensions.start(this.services.settings)
  }

  /** Opens a window; with a URL it starts on that page instead of the command bar. */
  openWindow(kind: BrowserKind, url?: string): Browser {
    // With the main window closed, ⌘N brings it back (your spaces and tabs) rather than a blank one.
    if (kind === 'blank' && !this.main) kind = 'main'
    if (kind !== 'private') {
      this.lastClosedWindow?.remove()
      this.lastClosedWindow = null
    }
    const ses = kind === 'private' ? session.fromPartition(`zepper-private-${++this.privateCount}`) : session.defaultSession
    this.attachSession(ses)
    // A new window opens on the space you're in, at your window's size.
    // Its size comes from the window you're in; its space only from a normal (not private) one.
    const from = kind === 'main' ? undefined : this.focused()
    const seed: WindowSeed | undefined = from?.seedForNewWindow(
      kind === 'blank' && from.kind !== 'private' && this.services.settings.get().newWindowSpace === 'current'
    )
    const browser = new Browser(this, kind, ses, seed)
    this.browsers.add(browser)
    if (kind === 'main') this.main = browser
    browser.start(url)
    if (kind === 'main') this.sync.attach(browser)
    return browser
  }

  /** A tab dragged to another window's sidebar moves there, still running (see Browser.releaseTab). */
  moveTab(tabId: string, to: Browser, target: DropTarget): void {
    const from = [...this.browsers].find((browser) => browser !== to && browser.hasTab(tabId))
    if (!from || from.kind === 'private' || to.kind === 'private') return
    const moving = from.releaseTab(tabId)
    if (moving) to.adoptTab(moving, target.spaceId, target)
  }

  /**
   * A tab dragged out of a window's sidebar and let go somewhere nothing took it: over another
   * window, it joins that one; anywhere else, its own window's page included, it gets a window of
   * its own there (with your spaces), as Chrome detaches a tab dragged off its tab strip. Either way
   * its page keeps running. Let go back in its own sidebar, nothing happens.
   */
  tearOffTab(from: Browser, tabId: string): void {
    if (from.kind === 'private' || !from.hasTab(tabId)) return
    const point = screen.getCursorScreenPoint()
    const inside = (r: Electron.Rectangle | null): boolean =>
      !!r && point.x >= r.x && point.x < r.x + r.width && point.y >= r.y && point.y < r.y + r.height
    const over = (browser: Browser): boolean => {
      const win = browser.window()
      return !win.isDestroyed() && win.isVisible() && !win.isMinimized() && inside(win.getBounds())
    }
    if (inside(from.sidebarScreenRect())) return
    // The window in front under the pointer (the source's own page counts as "elsewhere").
    const front = BrowserWindow.getFocusedWindow()
    const others = [...this.browsers].filter((browser) => browser !== from && browser.kind !== 'private' && over(browser))
    const other = over(from) ? undefined : (others.find((browser) => browser.window() === front) ?? others[0])
    if (other) {
      const moving = from.releaseTab(tabId)
      if (moving) other.adoptTab(moving, other.currentSpaceId(), null)
      return
    }
    const seed = from.seedForNewWindow(true)
    const space = from.spaceOfTab(tabId)
    const moving = from.releaseTab(tabId)
    if (!moving) return
    // Where you let go (a new window is placed a little down and right of its seed).
    seed.bounds = { ...seed.bounds, x: Math.round(point.x - 164), y: Math.round(point.y - 44) }
    const browser = new Browser(this, 'blank', session.defaultSession, seed)
    this.browsers.add(browser)
    browser.start()
    browser.adoptTab(moving, (space && seed.spaceIds?.[space]) || browser.currentSpaceId(), null)
  }

  /** Whether another window would come back next time; private ones don't count, as in Chrome. */
  hasOtherWindows(browser: Browser): boolean {
    return [...this.browsers].some((other) => other !== browser && other.kind !== 'private' && other.kind !== 'little')
  }

  windowClosed(browser: Browser): void {
    this.browsers.delete(browser)
    // A private window's session ends with it: its cache too (not only cookies and storage), and Zepper stops holding it.
    if (browser.kind === 'private') {
      const ses = browser.session()
      void Promise.all([ses.clearStorageData(), ses.clearCache(), ses.clearCodeCaches({}), ses.clearHostResolverCache()]).catch(() => {})
      this.sessions.delete(ses)
      this.services.adblock.detachSession(ses)
    }
    // Other windows stay open when the main one closes (it has saved its spaces and tabs);
    // Zepper quits with the last window.
    if (browser === this.main) {
      this.sync.detach(browser)
      this.main = null
    }
  }

  /** The window that owns a WebContents: its chrome, overlay, player controls or one of its tabs. */
  /** The window whose own UI `wc` is (not a page in it). */
  private uiOwner(wc: WebContents): Browser | undefined {
    const browser = this.owner(wc)
    return browser?.isUi(wc) ? browser : undefined
  }

  owner(wc: WebContents | null | undefined): Browser | undefined {
    if (!wc) return undefined
    for (const browser of this.browsers) if (browser.owns(wc)) return browser
    return undefined
  }

  ownerOfWebContentsId(id: number): Browser | undefined {
    for (const browser of this.browsers) if (browser.ownsWebContentsId(id)) return browser
    return undefined
  }

  focused(): Browser | undefined {
    const win = BrowserWindow.getFocusedWindow()
    for (const browser of this.browsers) if (browser.window() === win) return browser
    return this.main ?? [...this.browsers][0]
  }

  noteFocused(browser: Browser): void {
    this.lastFocused = browser
  }

  /**
   * Clicking Zepper in the Dock brings back the window you were using, restored if it was minimised and
   * on its own desktop (or in full screen), as in Chrome. macOS does that by itself only when Zepper has
   * no window showing, so a call window or picture-in-picture floating over everything kept it away.
   */
  showLastWindow(): void {
    const last = this.lastFocused && this.browsers.has(this.lastFocused) ? this.lastFocused : null
    const browser = last ?? this.main ?? [...this.browsers][0]
    const win = browser?.window()
    // (Launching fires this too, before the first window is ready to show: it shows itself then.)
    if (!browser || !win || win.isDestroyed() || (!win.isVisible() && !win.isMinimized())) return
    browser.focusWindow()
  }

  /** The focused window that isn't private (extensions and "open in new tab" from other apps). */
  focusedNormal(): Browser {
    const focused = this.focused()
    if (focused && focused.kind !== 'private' && focused.kind !== 'little') return focused
    return this.normalWindow()
  }

  /** Before quitting: every window's pages close themselves (see Browser.closePagesGently). */
  async closePagesGently(): Promise<void> {
    await Promise.all([...this.browsers].map((browser) => browser.closePagesGently()))
    // Passwords are written in the background: those just saved get to the file before Zepper goes
    // (but an unanswered Keychain prompt doesn't keep it from quitting).
    await Promise.race([this.services.profiles.written(), new Promise((resolve) => setTimeout(resolve, 3000))])
    // Sync's last changes go out too (briefly: offline, they wait for next time).
    await Promise.race([this.sync.flush(), new Promise((resolve) => setTimeout(resolve, 2500))])
  }

  persist(): void {
    this.main?.persistNow()
    this.zoom.flush()
    for (const data of this.services.profiles.open()) data.flush()
    this.downloads.flush()
    this.archive.flush()
    this.easels.flush()
    this.services.settings.flush()
  }

  /**
   * A space's profile (its own cookies, logins, storage and cache),
   * wired up like every browsing session. 'default' is Electron's default session.
   */
  profileSession(profile: string): Session {
    const ses = profile === DEFAULT_PROFILE ? session.defaultSession : session.fromPartition(`persist:space-${profile}`)
    this.sessionProfiles.set(ses, profile)
    this.attachSession(ses)
    return ses
  }

  /** The profile whose session this is ('default' for the default session, and for private windows'). */
  profileOf(ses: Session): string {
    return this.sessionProfiles.get(ses) ?? DEFAULT_PROFILE
  }

  /**
   * A profile no space uses any more: its passwords and passkeys move to the default profile, and its
   * history, site permissions and downloads list go. Returns how many passwords and passkeys moved.
   */
  retireProfile(profile: string): Promise<number> {
    if (profile === DEFAULT_PROFILE) return Promise.resolve(0)
    this.downloads.forget(profile)
    return this.services.profiles.retire(profile)
  }

  /** Settings › Privacy › Clear history when quitting: every profile's. */
  forgetHistory(): void {
    for (const data of this.services.profiles.all()) data.history.clearSince(0)
  }

  /** Permission prompts, certificates, privacy headers, page preload, ad blocking and downloads for a session. */
  private attachSession(ses: Session): void {
    if (this.sessions.has(ses)) return
    this.sessions.add(ses)
    if (ses.isPersistent()) this.services.extensions?.attach(ses)
    ses.setUserAgent(this.userAgent)
    const { certificates, adblock, settings } = this.services
    certificates.attach(ses)
    adblock.attachSession(ses)
    attachLoadProgress(ses)
    ses.registerPreloadScript({ type: 'frame', filePath: join(__dirname, '../preload/page.js') })
    ses.registerPreloadScript({ type: 'service-worker', filePath: join(__dirname, '../preload/service-worker.js') })
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers: Record<string, string> = clientHintHeaders(details.requestHeaders, this.userAgent)
      // Global Privacy Control; not Do Not Track, which is retired, and which Chrome and Brave don't send
      // (it only made Zepper stand out to fingerprinters).
      if (settings.get().globalPrivacyControl) Object.assign(headers, { 'Sec-GPC': '1' })
      // Third parties don't get your cookies (their Set-Cookie is dropped in AdBlock), and nor do sites an
      // extension may only reach once you use it on them (see Extensions.sendsCookies).
      const extensions = this.services.extensions
      if (adblock.crossSiteCookiesBlocked(details) || (extensions && !extensions.sendsCookies(details.initiatorOrigin, details.url))) {
        for (const key of Object.keys(headers)) if (key.toLowerCase() === 'cookie') delete headers[key]
      }
      callback({ requestHeaders: headers })
    })
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      const browser = this.owner(wc)
      if (!browser) return callback(false)
      browser.requestPermission(wc, permission, callback, details)
    })
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
      const browser = this.owner(wc) ?? this.focused()
      return browser ? browser.checkPermission(ses, permission, requestingOrigin, details) : false
    })
    ses.on('will-download', (_event, item, wc) => (this.owner(wc) ?? this.focused())?.handleDownload(item, wc))
    // Screen sharing (getDisplayMedia): Zepper's picker, in the window showing the page.
    ses.setDisplayMediaRequestHandler((request, callback) => {
      const wc = request.frame ? webContents.fromFrame(request.frame) : undefined
      const browser = wc ? this.owner(wc) : null
      if (!wc || !browser) return declineShare(callback)
      void browser.chooseShareSource(wc, request, callback)
    })
  }

  /**
   * Opens a link or file from another app where Air Traffic Control sends it (Settings › Links): a Little
   * Window, a space of yours in the main window, or, as it always has, the window you're using.
   */
  openUrl(url: string): void {
    const { linkRoutes, otherLinksTo } = this.services.settings.get()
    const to = routeLink(url, linkRoutes, otherLinksTo)
    if (to === 'little') return void this.openLittleWindow(url)
    const spaceId = spaceOfTarget(to)
    if (spaceId && this.main?.hasSpace(spaceId)) return this.main.openFromOutside(url, spaceId)
    this.focusedNormal().openFromOutside(url)
  }

  /** Zepper's own Easel page (from its build, or its development server). */
  private isEaselPage(url: string): boolean {
    const { rendererUrl, rendererDir } = this.services
    const page = rendererUrl ? `${rendererUrl}/easel.html` : pathToFileURL(join(rendererDir, 'easel.html')).href
    return url === page || url.startsWith(`${page}?`)
  }

  private async answerEasel(
    browser: Browser,
    sender: Electron.WebContents,
    easelId: string,
    request: EaselRequest
  ): Promise<EaselReplies[EaselRequest['type']]> {
    switch (request.type) {
      case 'load':
        return this.easels.get(easelId)
      case 'save':
        if (!Array.isArray(request.items)) return null
        this.easels.save(easelId, request.items)
        this.easelChanged(easelId, sender)
        return null
      case 'rename':
        this.easels.rename(easelId, String(request.name ?? ''))
        for (const other of this.browsers) other.renameEaselTabs(easelId, this.easels.nameOf(easelId) ?? 'Easel')
        return null
      case 'addImage':
        if (!(request.bytes instanceof Uint8Array) || request.bytes.length > 50_000_000) return null
        return this.easels.addAsset(easelId, Buffer.from(request.bytes), String(request.mime))
      case 'refresh':
        return this.refreshCapture(easelId, String(request.itemId))
      case 'openUrl':
        if (/^https?:/.test(String(request.url))) browser.openTab(String(request.url))
        return null
      default:
        return null
    }
  }

  /** An easel changed: its pages elsewhere (another tab, another window) show it as it is now. */
  easelChanged(easelId: string, except?: Electron.WebContents): void {
    const items = this.easels.get(easelId)?.items
    if (!items) return
    for (const browser of this.browsers)
      for (const wc of browser.easelPages(easelId)) if (wc !== except) wc.send(EASEL_UPDATE_CHANNEL, items)
  }

  /** Deletes an easel, and closes its tabs everywhere. */
  deleteEasel(easelId: string): void {
    for (const browser of this.browsers) browser.closeEaselTabs(easelId)
    this.easels.remove(easelId)
  }

  /**
   * A capture on an easel taken again, as its page is now: the page loads out of sight (with the sign-ins
   * it was captured with, at the width it was), and the same part of it is captured.
   */
  private async refreshCapture(easelId: string, itemId: string): Promise<EaselItem | { error: string } | null> {
    const item = this.easels.get(easelId)?.items.find((i) => i.id === itemId)
    if (!item || item.kind !== 'capture' || !item.source) return null
    const { url, clip, viewport, profile } = item.source
    if (!/^https?:/.test(url)) return null
    const page = new BrowserWindow({
      show: false,
      width: Math.max(320, Math.round(viewport.width)),
      height: Math.max(240, Math.round(viewport.height)),
      webPreferences: { session: this.profileSession(profile), sandbox: true, contextIsolation: true, backgroundThrottling: false }
    })
    page.webContents.setAudioMuted(true)
    page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    try {
      await Promise.race([page.loadURL(url), new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 30_000))])
      // Late content (charts, feeds) a moment to arrive.
      await new Promise((resolve) => setTimeout(resolve, 2000))
      const png = await captureArea(page.webContents, clip)
      const added = this.easels.addAsset(easelId, png, 'image/png')
      if (!added) return { error: 'Couldn’t keep the new capture.' }
      return { ...item, asset: added.asset, capturedAt: Date.now() }
    } catch {
      return { error: `Couldn’t load ${new URL(url).hostname} to capture it again.` }
    } finally {
      if (!page.isDestroyed()) page.destroy()
    }
  }

  /** The window Zepper keeps: the main one, or another of yours (not private, not a Little Window), or the main one again. */
  private normalWindow(): Browser {
    return this.main ?? [...this.browsers].find((b) => b.kind === 'blank') ?? this.openWindow('main')
  }

  /** Your spaces, for Air Traffic Control's routes and a Little Window's "Open in": the main window's. */
  routeSpaces(): { id: string; name: string; icon: string }[] {
    return (this.main ?? [...this.browsers].find((b) => b.kind === 'blank'))?.spaceList() ?? []
  }

  /**
   * A Little Window (⌥⌘N, or a link a route sends there), with the sign-ins of one of your spaces (the
   * one you're in, unless a space is given). Without a page, it starts on the command bar.
   */
  openLittleWindow(url?: string, spaceId?: string): Browser {
    const from = this.main ?? [...this.browsers].find((b) => b.kind === 'blank')
    const browser = new Browser(this, 'little', session.defaultSession, from?.seedForNewWindow(true, spaceId))
    this.browsers.add(browser)
    browser.start(url)
    return browser
  }

  /** A page a Little Window opened in a new tab: in your main window, in a space of yours if it's there. */
  openInMainWindow(url: string, spaceId: string, background: boolean): void {
    const to = this.normalWindow()
    to.openTab(url, { spaceId: to.hasSpace(spaceId) ? spaceId : undefined, background })
    if (!background) to.focusWindow()
  }

  /** A Little Window's page moves to your main window, still running, into a space there; the Little Window closes. */
  moveLittleTab(from: Browser, tabId: string, spaceId: string): void {
    const to = this.normalWindow()
    const moving = from.releaseTab(tabId)
    if (!moving) return
    to.adoptTab(moving, to.hasSpace(spaceId) ? spaceId : to.currentSpaceId(), null)
    if (!from.window().isDestroyed()) from.window().close()
  }

  /**
   * Before the first window opens: if you closed the main window and carried on in others, it isn't
   * coming back as it was. The newest of them does, in its place, with the main window's spaces, pinned
   * tabs and Essentials (which only that window keeps and syncs).
   */
  replaceClosedMain(): void {
    if (!this.services.settings.get().restoreTabs) return
    try {
      const mainFile = new JsonFile<PersistedState>('zepper-state.json')
      const main = mainFile.read()
      if (!main?.closedWithOthersOpen) return
      const id = newestWindowId(join(app.getPath('userData'), WINDOWS_DIR))
      if (!id) return
      const windowFile = new JsonFile<PersistedState>(`${WINDOWS_DIR}/${id}.json`)
      const newest = windowFile.read()
      if (newest?.version !== 1 || newest.spaces.length === 0) return
      // In this order, so nothing's lost if it stops halfway.
      mainFile.schedule(mergeNewestWindow(main, newest))
      mainFile.flush()
      windowFile.remove()
    } catch {
      // Zepper still opens, with its windows as they were saved.
    }
  }

  /**
   * Brings back the windows that were open when Zepper last quit (besides the main one), each where
   * it was with its spaces and tabs, as in Chrome. With Settings › Tabs › Restore tabs off, they don't
   * come back, and are forgotten.
   */
  restoreWindows(): void {
    const dir = join(app.getPath('userData'), WINDOWS_DIR)
    let files: string[]
    try {
      files = readdirSync(dir).filter((file) => WINDOW_FILE.test(file))
    } catch {
      return
    }
    const { restoreTabs } = this.services.settings.get()
    for (const file of files) {
      if (!restoreTabs) {
        rmSync(join(dir, file), { force: true })
        continue
      }
      const browser = new Browser(this, 'blank', session.defaultSession, undefined, file.slice(0, -'.json'.length))
      this.browsers.add(browser)
      browser.start()
    }
    // The main window stays in front.
    this.main?.focusWindow()
  }

  /** The focused window when it isn't one of Zepper's (a sign-in popup, say). */
  focusedForeignWindow(): BrowserWindow | null {
    const win = BrowserWindow.getFocusedWindow()
    if (!win) return null
    for (const browser of this.browsers) if (browser.window() === win) return null
    return win
  }

  makeDefaultBrowser(): void {
    if (process.platform === 'linux') {
      // The desktop's web browser (links, and web pages you open), through xdg-settings as Chrome does.
      execFile('xdg-settings', ['set', 'default-web-browser', LINUX_DESKTOP_FILE], () => this.refreshDefaultBrowser())
      return
    }
    app.setAsDefaultProtocolClient('http')
    app.setAsDefaultProtocolClient('https')
    // macOS asks you to confirm; check again once you have.
    setTimeout(() => this.refreshDefaultBrowser(), 1000)
  }

  /** Asks macOS again what Zepper may use (after a prompt, or coming back from System Settings). */
  refreshSystemAccess(): void {
    const read = (kind: 'camera' | 'microphone' | 'screen'): AccessState => {
      if (process.platform !== 'darwin') return 'allowed'
      const status = systemPreferences.getMediaAccessStatus(kind)
      return status === 'granted' ? 'allowed' : status === 'denied' || status === 'restricted' ? 'denied' : 'ask'
    }
    const next: SystemAccess = {
      camera: read('camera'),
      microphone: read('microphone'),
      screen: read('screen'),
      location: process.platform === 'darwin' ? locationAccess() : 'allowed'
    }
    if (JSON.stringify(next) === JSON.stringify(this.systemAccess)) return
    this.systemAccess = next
    for (const browser of this.browsers) browser.refresh()
  }

  private refreshDefaultBrowser(): void {
    const now = app.isDefaultProtocolClient('https')
    if (now === this.defaultBrowser) return
    this.defaultBrowser = now
    for (const browser of this.browsers) browser.refresh()
  }

  /** Clears browsing data in every profile (normal windows; private ones forget everything anyway). */
  async clearBrowsingData(what: { since: number; history: boolean; cookies: boolean; cache: boolean; downloads: boolean }): Promise<void> {
    if (what.history) for (const data of this.services.profiles.all()) data.history.clearSince(what.since)
    if (what.downloads) this.downloads.clear()
    const sessions = [...this.sessions].filter((ses) => !this.isPrivateSession(ses))
    for (const ses of sessions) {
      if (what.cookies) {
        await ses.clearStorageData().catch(() => {})
        await ses.clearAuthCache().catch(() => {})
      }
      if (what.cache) {
        await ses.clearCache().catch(() => {})
        await ses.clearCodeCaches({}).catch(() => {})
      }
    }
  }

  private isPrivateSession(ses: Session): boolean {
    return !ses.isPersistent()
  }

  /** Ad blocking switches and the browser identity, from settings. */
  private applySettings(): void {
    const settings = this.services.settings.get()
    this.applyWidevine(settings.widevine)
    bangs.enabled = settings.bangs
    this.services.adblock.setEnabled(settings.adblock)
    this.services.adblock.setAllowlist(settings.adblockAllowlist, settings.siteExceptions)
    this.services.adblock.setAnnoyances(settings.hideCookieBanners)
    this.services.adblock.setProtections({
      httpsUpgrade: settings.httpsUpgrade,
      cleanLinks: settings.cleanLinks,
      crossSiteCookies: settings.blockCrossSiteCookies
    })
    this.applySecureDns(settings.secureDns)

    const ua = userAgentFor(settings, this.chromeUa)
    if (ua === this.userAgent) return
    this.userAgent = ua
    app.userAgentFallback = ua
    for (const ses of this.sessions) ses.setUserAgent(ua)
    // Open pages pick it up on their next load.
    for (const wc of webContents.getAllWebContents()) {
      if (!wc.isDestroyed() && this.sessions.has(wc.session)) wc.setUserAgent(ua)
    }
  }

  /**
   * Widevine is opt-in, like Brave: while it's off, castLabs' component updater
   * stays disabled so nothing is downloaded. Turning it on installs it straight
   * away (no restart needed on macOS) and keeps it updated.
   */
  private applyWidevine(wanted: boolean): void {
    if (this.widevineWanted === wanted) return
    this.widevineWanted = wanted
    if (!components) return this.setWidevine({ state: 'unavailable', version: null })
    const installed = (): string | null => components.status()[components.WIDEVINE_CDM_ID]?.version ?? null
    if (!wanted) {
      components.updatesEnabled = false
      return this.setWidevine({ state: 'off', version: installed() })
    }
    components.updatesEnabled = true
    const version = installed()
    if (!version && !this.widevineInstallableNow) return this.setWidevine({ state: 'restart', version: null })
    this.setWidevine({ state: version ? 'ready' : 'installing', version })
    this.widevineInstall = components.whenReady([components.WIDEVINE_CDM_ID]).then(
      () => {
        if (!this.widevineWanted) return
        this.setWidevine({ state: 'ready', version: installed() })
        for (const browser of this.browsers) browser.onWidevineReady()
      },
      (error: unknown) => {
        console.error('[widevine] install failed', error)
        if (this.widevineWanted) this.setWidevine({ state: 'error', version: null })
        for (const browser of this.browsers) browser.onWidevineFailed()
      }
    )
  }

  /**
   * On the launch that installs Widevine, wait for it (briefly) before opening windows, so
   * the page that needed it doesn't load first and fail.
   */
  async widevineSettled(timeoutMs: number): Promise<void> {
    if (!this.widevineInstall || this.widevine.state !== 'installing') return
    await Promise.race([this.widevineInstall, new Promise((resolve) => setTimeout(resolve, timeoutMs))])
  }

  /** Whether turning Widevine on now would need a restart to finish installing. */
  widevineNeedsRestart(): boolean {
    if (!components || this.widevineInstallableNow) return false
    return !components.status()[components.WIDEVINE_CDM_ID]?.version
  }

  /** DNS over HTTPS: off, upgrade when your DNS provider supports it, or always via a chosen provider. */
  private applySecureDns(choice: string): void {
    if (choice === this.secureDns) return
    this.secureDns = choice
    const servers = SECURE_DNS_SERVERS[choice as keyof typeof SECURE_DNS_SERVERS]
    try {
      if (choice === 'off') app.configureHostResolver({ secureDnsMode: 'off' })
      else if (servers) app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: [servers] })
      else app.configureHostResolver({ secureDnsMode: 'automatic' })
    } catch (error) {
      console.warn('[dns] could not configure secure DNS', error)
    }
  }

  /** Restarts into the downloaded update, or opens the download page where Zepper can't update itself. */
  restartToUpdate(): void {
    if (this.updater.restartToUpdate()) {
      this.quitWithoutAsking = true
      app.quit()
    } else if (this.updater.status.state === 'manual') {
      void shell.openExternal(RELEASES_PAGE)
    }
  }

  /** Restarts Zepper (tabs and spaces are restored). */
  relaunch(): void {
    this.quitWithoutAsking = true
    // In development the renderer dev server goes away with this process; use the built UI.
    Reflect.deleteProperty(process.env, 'ELECTRON_RENDERER_URL')
    app.relaunch()
    app.quit()
  }

  private setWidevine(status: WidevineStatus): void {
    this.widevine = status
    for (const browser of this.browsers) browser.refresh()
  }

  private appIconSet = false

  private applyAppIcon(): void {
    const choice = this.services.settings.get().appIcon
    // Installed, "Auto" is the app's own icon (its asset catalog): macOS shows light, dark, clear or
    // tinted to match your icon style, the same whether Zepper is open or not, as for every other app.
    if (choice === 'auto' && app.isPackaged) {
      // Only undo an icon set earlier (Light or Dark chosen this session); otherwise leave macOS's.
      if (this.appIconSet) app.dock?.setIcon(null as unknown as string)
      this.appIconSet = false
      return
    }
    const dark = choice === 'dark' || (choice === 'auto' && nativeTheme.shouldUseDarkColors)
    // At 512 pixels, as large as the Dock shows it: macOS keeps the image it's given, and the 1024-pixel
    // original cost Zepper some 40 MB more.
    const icon = nativeImage.createFromPath(join(__dirname, `../../resources/${dark ? 'icon-dark' : 'icon'}.png`))
    app.dock?.setIcon(icon.resize({ width: 512, height: 512, quality: 'best' }))
    this.appIconSet = true
  }
}
