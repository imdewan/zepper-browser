import { Menu, app, protocol } from 'electron'
import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { AdBlock, RESOURCE_SCHEME } from './adblock'
import { EASEL_ASSET_SCHEME } from '@shared/types'
import { bangs } from './bangs'
import { Hub } from './hub'
import { buildMenu } from './menu'
import { SettingsStore } from './settings-store'

// Development copies are "Zepper Dev": their own profile folder and their own Keychain item ("Zepper
// Dev Safe Storage"), so running one never touches the installed Zepper's logins, data or Keychain.
app.setName(app.isPackaged ? 'Zepper' : 'Zepper Dev')

// With Widevine off we disable castLabs' component updater, and its own background
// install then rejects internally ("No component available"). That's expected.
// Logged rather than shown as Electron's "A JavaScript error occurred" dialog; Zepper keeps running.
process.on('uncaughtException', (error) => {
  console.error('[zepper] Uncaught error in the main process:', error)
})

process.on('unhandledRejection', (reason) => {
  if (reason instanceof Error && reason.message === 'No component available') return
  console.error('Unhandled promise rejection:', reason)
})

// Extension pages may keep files in the origin's private file system, as in Chrome (GoFullPage saves
// its captures there): Electron allows that for standard schemes registered here.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'chrome-extension',
    privileges: { standard: true, secure: true, allowServiceWorkers: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  },
  // The ad blocker's stand-ins for what it blocks: fetchable by pages, whatever their CSP says.
  { scheme: RESOURCE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } },
  // Easels' images and captures, for Zepper's own Easel pages (served in its UI's session only).
  { scheme: EASEL_ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

// A second, isolated instance with its own profile (for automated checks, and trying an update).
if (process.env['ZEPPER_PROFILE']) {
  app.setPath('userData', process.env['ZEPPER_PROFILE'])
  // Test instances usually sit behind other windows; keep animating there (as if on screen). When
  // measuring (ZEPPER_BENCH), tabs out of sight still go to the background, as for everyone else.
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  if (!process.env['ZEPPER_BENCH']) app.commandLine.appendSwitch('disable-renderer-backgrounding')
  // A packaged test copy keeps out of your Keychain (it's signed differently, so macOS would ask).
  if (app.isPackaged) app.commandLine.appendSwitch('use-mock-keychain')
}

// Sharing the Mac's audio along with a window or screen (Core Audio taps, macOS 14.2 and later).
app.commandLine.appendSwitch('enable-features', 'MacCatapLoopbackAudioForScreenShare')

// Present a plain Chrome user agent: many sites (Google sign-in, WhatsApp Web,
// Teams) refuse or degrade when they see Electron or an unknown app token.
// Chrome itself sends a reduced version ("Chrome/152.0.0.0", the full one only in client hints); a full
// version in the user agent marks an embedded browser, which sign-in checks (X's, say) treat as a bot.
app.userAgentFallback = app.userAgentFallback
  .replace(/\(KHTML, like Gecko\) .*?Chrome\//, '(KHTML, like Gecko) Chrome/')
  .replace(/ Electron\/\S+/, '')
  .replace(/Chrome\/(\d+)\.\d+\.\d+\.\d+/, 'Chrome/$1.0.0.0')

/** Quitting is over within this long, whatever's still closing. */
const QUIT_DEADLINE_MS = 10_000

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let hub: Hub | null = null

  // Links and files opened from other apps (Zepper as the default browser). They can arrive
  // before the first window exists, so they wait for it.
  const pendingUrls: string[] = []
  const openFromOutside = (url: string): void => {
    if (hub) hub.openUrl(url)
    else pendingUrls.push(url)
  }
  app.on('open-url', (event, url) => {
    event.preventDefault()
    openFromOutside(url)
  })
  app.on('open-file', (event, path) => {
    event.preventDefault()
    openFromOutside(pathToFileURL(path).href)
  })
  // Linux hands them over on the command line instead (`zepper https://…`, or a file), the first
  // time and to the Zepper already running (second-instance).
  if (process.platform !== 'darwin') for (const url of linksIn(process.argv, process.cwd())) openFromOutside(url)

  void app.whenReady().then(async () => {
    const icon = join(__dirname, '../../resources/icon.png')
    app.setAboutPanelOptions({
      applicationName: 'Zepper',
      applicationVersion: app.getVersion(),
      copyright: '© 2026 Dewan Shakil',
      iconPath: icon
    })
    const adblock = new AdBlock((id) => hub?.ownerOfWebContentsId(id)?.onAdBlocked(id))
    hub = new Hub({
      adblock,
      settings: new SettingsStore(),
      rendererUrl: process.env['ELECTRON_RENDERER_URL'],
      rendererDir: join(__dirname, '../renderer')
    })
    // Development: the debugger (--inspect) can reach the app's state.
    if (process.env['ZEPPER_DEBUG_PORT'] && !app.isPackaged) Object.assign(globalThis, { zepperHub: hub })
    // The certificates Chrome blocks, before the first page loads.
    await hub.services.certificates.crlset.start(app.getPath('userData'))
    await hub.widevineSettled(15_000)
    hub.replaceClosedMain()
    hub.openWindow('main')
    hub.restoreWindows()
    for (const url of pendingUrls.splice(0)) hub.openUrl(url)
    hub.startExtensions()
    hub.updater.start()
    Menu.setApplicationMenu(buildMenu(hub))
    await adblock.start()
    void bangs.load()
  })

  // Clicking Zepper in the Dock: the window you were using comes back (see Hub.showLastWindow).
  app.on('activate', () => hub?.showLastWindow())

  app.on('second-instance', (_event, argv, workingDirectory) => {
    if (process.platform !== 'darwin') for (const url of linksIn(argv, workingDirectory)) openFromOutside(url)
    const win = hub?.focusedNormal().window()
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  let pagesClosed = false
  let closingPages = false
  app.on('before-quit', (event) => {
    // Every window comes back next time (see Hub.restoreWindows), so quitting doesn't need to ask.
    if (hub) hub.quitting = true
    // Pages close themselves before Zepper goes, running their closing code as in Chrome (some sites
    // save a login there), then quitting carries on.
    if (hub && !pagesClosed) {
      event.preventDefault()
      if (closingPages) return
      closingPages = true
      hub.persist()
      // Whatever hasn't closed by then (a page or window that never finishes), Zepper goes, installing a
      // downloaded update first as quitting does, so a restart to update can't leave it hanging.
      const quitting = hub
      setTimeout(() => {
        try {
          quitting.persist()
        } finally {
          quitting.updater.install()
          app.exit(0)
        }
      }, QUIT_DEADLINE_MS)
      void hub.closePagesGently().finally(() => {
        pagesClosed = true
        app.quit()
      })
      return
    }
    if (hub?.services.settings.get().clearHistoryOnQuit) hub.forgetHistory()
    hub?.persist()
  })

  app.on('window-all-closed', () => app.quit())
}

/** Web addresses and files on a command line (Linux opens links that way): the files as file:// URLs. */
function linksIn(argv: string[], cwd: string): string[] {
  return argv.slice(1).flatMap((arg) => {
    if (arg.startsWith('-')) return []
    if (/^(https?|file):/i.test(arg)) return [arg]
    try {
      const path = resolve(cwd, arg)
      return statSync(path).isFile() ? [pathToFileURL(path).href] : []
    } catch {
      return []
    }
  })
}
