import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  CodeXml,
  Hand,
  KeyRound,
  Keyboard,
  Layers,
  Music,
  Palette,
  PlaneTakeoff,
  Puzzle,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react'
import { motion } from 'motion/react'
import {
  PINNED_CLOSE_LABELS,
  PROTECTIONS,
  SEARCH_ENGINES,
  USER_AGENT_LABELS,
  type MemorySaverMode,
  type QuickViewMode,
  type PinnedCloseBehavior,
  type SearchEngineId,
  type SecureDns,
  type Settings,
  type UserAgentChoice
} from '@shared/settings'
import type {
  AccessState,
  IntelligenceStatus,
  SiteDecisions,
  Snapshot,
  SyncSnapshot,
  SystemAccess,
  UpdateStatus,
  WidevineStatus
} from '@shared/types'
import { zepper } from '../bridge'
import { IconBack, IconChevronRight, IconClose, IconSearch } from '../icons'
import { SHOW_IN_FOLDER, YOUR_COMPUTER, cx, isLinux, isMac, listNames } from '../util'
import { ExtensionsSettings } from './ExtensionsSettings'
import { LinkSettings } from './LinkSettings'
import { PasswordsSettings } from './PasswordsSettings'
import { SyncSettings } from './SyncSettings'
import { ShortcutsSettings } from './ShortcutsSettings'
import { acceleratorFor, acceleratorLabel } from '@shared/shortcuts'
import { SiteListLink, SiteListPage, type SiteListItem } from './SiteListPage'
import { Row, SearchScope, searchWords, useSearchHighlight, useSettingsSearch } from './SettingsSearch'
import { Toggle } from './Toggle'

/** What each Memory Saver mode does (Chrome's and Brave's timings). */
const MEMORY_SAVER_HINTS: Record<MemorySaverMode, string> = {
  moderate: `Tabs unload after 6 hours out of sight, or sooner if ${YOUR_COMPUTER} runs short of memory.`,
  balanced: `Recommended. Tabs unload after 4 hours out of sight, or sooner if ${YOUR_COMPUTER} runs short of memory.`,
  maximum: `Tabs unload after 2 hours out of sight, or sooner if ${YOUR_COMPUTER} runs short of memory.`
}

/** The key held to open any link in Quick View: ⌥ on a Mac, Alt elsewhere. */
const QUICK_VIEW_KEY = isMac ? '⌥' : 'Alt'

/** What each Quick View choice does. */
const QUICK_VIEW_HINTS: Record<QuickViewMode, string> = {
  click: `A link to another site opens in a preview over the page you’re on, and so does any link you ${QUICK_VIEW_KEY}-click. Open it as a tab from there, or press Esc to close it.`,
  modifier: `Links you ${QUICK_VIEW_KEY}-click open in a preview over the page you’re on. Open it as a tab from there, or press Esc to close it.`,
  off: 'Links open as they always do. You can still open one in Quick View from its right-click menu.'
}

/** Languages Apple's on-device translation supports. */
const TRANSLATION_LANGUAGES = [
  'ar',
  'zh',
  'nl',
  'en',
  'fr',
  'de',
  'hi',
  'id',
  'it',
  'ja',
  'ko',
  'pl',
  'pt',
  'ru',
  'es',
  'th',
  'tr',
  'uk',
  'vi'
]

type Section =
  | 'general'
  | 'sync'
  | 'appearance'
  | 'tabs'
  | 'media'
  | 'search'
  | 'links'
  | 'downloads'
  | 'gestures'
  | 'privacy'
  | 'passwords'
  | 'extensions'
  | 'developer'
  | 'shortcuts'

/** Sidebar sections, each with a Lucide glyph on a coloured square, like System Settings. */
/** The settings sections; `title` heads the page when it differs from the sidebar's label. */
const SECTIONS: { id: Section; label: string; title?: string; Icon: LucideIcon; color: string }[] = [
  { id: 'general', label: 'General', Icon: Settings2, color: '#8e8e93' },
  { id: 'sync', label: 'Sync', title: 'Sync with iPhone', Icon: RefreshCw, color: '#0a84ff' },
  { id: 'appearance', label: 'Appearance', Icon: Palette, color: '#5e5ce6' },
  { id: 'tabs', label: 'Tabs', Icon: Layers, color: '#ff9f0a' },
  { id: 'media', label: 'Media', Icon: Music, color: '#ff375f' },
  { id: 'search', label: 'Search', Icon: Search, color: '#0a84ff' },
  { id: 'links', label: 'Links', title: 'Air Traffic Control', Icon: PlaneTakeoff, color: '#64d2ff' },
  { id: 'downloads', label: 'Downloads', Icon: ArrowDownToLine, color: '#30b0c7' },
  { id: 'gestures', label: 'Spaces & Gestures', Icon: Hand, color: '#bf5af2' },
  { id: 'privacy', label: 'Privacy', Icon: ShieldCheck, color: '#34c759' },
  { id: 'passwords', label: 'Passwords', Icon: KeyRound, color: '#636366' },
  { id: 'extensions', label: 'Extensions', Icon: Puzzle, color: '#ff453a' },
  { id: 'developer', label: 'Developer', Icon: CodeXml, color: '#d99a00' },
  { id: 'shortcuts', label: 'Shortcuts', title: 'Keyboard Shortcuts', Icon: Keyboard, color: '#48484a' }
]

/** Pages a section opens for its longer lists: what they're called, and the section they're in. */
type SubPage = 'sitePermissions' | 'protectionsOff' | 'neverSaved' | 'developerSites' | 'notDeveloperSites'
const SUB_PAGES: Record<SubPage, { title: string; section: Section }> = {
  sitePermissions: { title: 'Site permissions', section: 'privacy' },
  protectionsOff: { title: 'Sites with protections off', section: 'privacy' },
  neverSaved: { title: 'Passwords never saved', section: 'passwords' },
  developerSites: { title: 'Sites you’re building', section: 'developer' },
  notDeveloperSites: { title: 'Local sites without Developer Mode', section: 'developer' }
}

interface SettingsPanelProps {
  settings: Settings
  widevine: WidevineStatus
  tidy: Snapshot['tidy']
  defaultBrowser: boolean
  intelligence: IntelligenceStatus
  update: UpdateStatus
  sitePermissions: SiteDecisions[]
  /** Whose passwords and site permissions these are (see Snapshot.profileScope). */
  profileScope: string[] | null
  systemAccess: SystemAccess
  sync: SyncSnapshot
  /** Your spaces (the main window's), for Air Traffic Control's routes. */
  routeSpaces: { id: string; name: string; icon: string }[]
  /** The section to open on (e.g. "passwords" from the passwords popup). */
  initialSection?: string
  onClose: () => void
}

function widevineHint(status: WidevineStatus): string {
  switch (status.state) {
    case 'unavailable':
      return 'Not available in this build of Zepper.'
    case 'restart':
      return 'Restart Zepper to finish installing it (your tabs come back).'
    case 'installing':
      return 'Downloading from Google…'
    case 'ready':
      return `Installed${status.version ? ` · version ${status.version}` : ''}. Updated automatically.`
    case 'error':
      return 'Couldn’t install it. Check your connection, then turn it off and on again.'
    default:
      return 'Needed for protected video like Netflix or Crunchyroll. A component from Google; off until you turn it on.'
  }
}

/** Settings sheet: every change applies immediately. */
export function SettingsPanel({
  settings,
  widevine,
  tidy,
  defaultBrowser,
  intelligence,
  update,
  sitePermissions,
  profileScope,
  systemAccess,
  sync,
  routeSpaces,
  initialSection,
  onClose
}: SettingsPanelProps): React.JSX.Element {
  const [section, setSection] = useState<Section>(() => SECTIONS.find((s) => s.id === initialSection)?.id ?? 'general')
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]
  const body = useRef<HTMLDivElement>(null)
  // The bar's divider shows once the page scrolls under it.
  const [scrolled, setScrolled] = useState(false)
  // A list's own page within its section (site permissions…), with a way back.
  const [page, setPage] = useState<SubPage | null>(null)
  // A search: every section's rows it finds, on one page, in place of the section's.
  const [query, setQuery] = useState('')
  const searching = searchWords(query).length > 0
  const results = useRef<HTMLDivElement>(null)
  /** The sections the search finds rows in, by id, space-separated (so finding the same ones again changes nothing). */
  const [found, setFound] = useState('')
  const foundIn = new Set(found ? found.split(' ') : [])
  const sections = SECTIONS.filter((s) => s.id !== 'sync' || sync.status.kind !== 'unavailable')
  const set = (patch: Partial<Settings>): void => zepper.send({ type: 'settings.update', patch })
  /** A command's shortcut as you've set it (Settings › Shortcuts), for the hints that mention it. */
  const keys = (id: string): string => {
    const accelerator = acceleratorFor(id, settings.shortcuts, zepper.platform)
    return accelerator ? acceleratorLabel(accelerator, zepper.platform) : 'no shortcut'
  }
  const show = (next: Section, nextPage: SubPage | null = null): void => {
    setSection(next)
    setPage(nextPage)
    setQuery('')
    body.current?.scrollTo({ top: 0 })
    setScrolled(false)
  }
  const open = (next: Section): void => show(next)
  const openPage = (next: SubPage): void => show(SUB_PAGES[next].section, next)

  /** A section's rows: on its own page, or among the search results. */
  const rows = (id: Section): React.ReactNode => {
    switch (id) {
      case 'general':
        return (
          <>
            <Row
              label="Default browser"
              hint={
                defaultBrowser
                  ? 'Links you open in other apps open in Zepper.'
                  : 'Open links from other apps (Mail, Slack, Notes…) in Zepper.'
              }
            >
              {defaultBrowser ? (
                <span className="settings-status">Zepper is your default browser</span>
              ) : (
                <button className="panel-button" onClick={() => zepper.send({ type: 'app.makeDefaultBrowser' })}>
                  Make Default
                </button>
              )}
            </Row>
            {isMac && (
              <>
                <Row
                  label="Apple Intelligence features"
                  keywords="ai summary summarise questions"
                  hint={
                    settings.aiFeatures && !intelligence.ai && !intelligence.translation
                      ? (intelligence.reason ?? 'Not available on this Mac.')
                      : 'Page summaries and questions, translation, history search by meaning and Tidy Tabs. Everything runs on your Mac.'
                  }
                >
                  <Toggle checked={settings.aiFeatures} onChange={(aiFeatures) => set({ aiFeatures })} />
                </Row>
                <Row
                  label="Offer to translate pages"
                  keywords="translation language"
                  hint="When a page isn’t in your language, a translate button appears in the address bar. Translation runs on your Mac."
                >
                  <Toggle
                    checked={settings.aiFeatures && settings.offerTranslation}
                    disabled={!settings.aiFeatures}
                    onChange={(offerTranslation) => set({ offerTranslation })}
                  />
                </Row>
                <Row label="Translate into" keywords="translation language" hint="Your Mac’s language, or another one.">
                  <select value={settings.translateTo} onChange={(e) => set({ translateTo: e.target.value })}>
                    <option value="">My Mac’s language</option>
                    {TRANSLATION_LANGUAGES.map((code) => (
                      <option key={code} value={code}>
                        {new Intl.DisplayNames([navigator.language], { type: 'language' }).of(code)}
                      </option>
                    ))}
                  </select>
                </Row>
              </>
            )}
            <Row
              label="New windows open"
              keywords="window"
              hint={`${keys('newWindow')}. With your spaces: every space, with its sign-ins and Essentials, starting on the one you're in (pinned and open tabs stay in your main window).`}
            >
              <Segmented
                value={settings.newWindowSpace}
                options={[
                  ['current', 'With your spaces'],
                  ['empty', 'Empty']
                ]}
                onChange={(newWindowSpace) => set({ newWindowSpace })}
              />
            </Row>
            <UpdatesRow update={update} />
            <Row
              label="Download updates automatically"
              hint="Zepper looks for a new version every few hours and gets it ready; an Update button then appears in the sidebar."
            >
              <Toggle checked={settings.autoUpdate} disabled={update.state === 'off'} onChange={(autoUpdate) => set({ autoUpdate })} />
            </Row>
            <Row
              label="Import from another browser"
              keywords="migrate switch"
              hint="Open tabs (Arc’s spaces too), history and passwords from Chrome, Arc, Brave, Edge, Firefox, Safari and others."
            >
              <button className="panel-button" onClick={() => zepper.send({ type: 'ui.openOnboarding', step: 'import' })}>
                Import…
              </button>
            </Row>
            <Row
              label="Welcome and setup"
              keywords="onboarding tour"
              hint="Import from other browsers, pick a look and see what Zepper can do."
            >
              <button className="panel-button" onClick={() => zepper.send({ type: 'ui.openOnboarding' })}>
                Show Again
              </button>
            </Row>
          </>
        )

      case 'appearance':
        return (
          <>
            <Row label="Theme" keywords="dark mode light mode appearance colour scheme" hint="Websites follow this too.">
              <Segmented
                value={settings.colorScheme}
                options={[
                  ['system', 'Auto'],
                  ['light', 'Light'],
                  ['dark', 'Dark']
                ]}
                onChange={(colorScheme) => set({ colorScheme })}
              />
            </Row>
            {isMac && (
              <Row
                label="App icon"
                keywords="dock"
                hint="Auto follows your Mac’s icon style (System Settings › Appearance), like your other apps."
              >
                <Segmented
                  value={settings.appIcon}
                  options={[
                    ['auto', 'Auto'],
                    ['light', 'Light'],
                    ['dark', 'Dark']
                  ]}
                  onChange={(appIcon) => set({ appIcon })}
                />
              </Row>
            )}
            {isLinux && (
              <Row
                label="Use the system title bar"
                keywords="window frame decorations"
                hint="Your desktop’s own title bar and borders around the window, with its corners. Off: Zepper’s window buttons sit in the sidebar instead, and pages get more room. For windows you open next."
              >
                <Toggle checked={settings.systemTitleBar} onChange={(systemTitleBar) => set({ systemTitleBar })} />
              </Row>
            )}
            <Row label="Sidebar position">
              <Segmented
                value={settings.sidebarPosition}
                options={[
                  ['left', 'Left'],
                  ['right', 'Right']
                ]}
                onChange={(sidebarPosition) => set({ sidebarPosition })}
              />
            </Row>
            <Row label="Tab density" keywords="size spacing">
              <Segmented
                value={settings.density}
                options={[
                  ['comfortable', 'Comfortable'],
                  ['compact', 'Compact']
                ]}
                onChange={(density) => set({ density })}
              />
            </Row>
            {/* Linux has no system material to see through (the window is solid there). */}
            {!isLinux && (
              <Row
                label="Transparency"
                keywords="translucent see through opacity vibrancy"
                hint={settings.transparency === 0 ? 'Solid window' : `${Math.round(settings.transparency * 100)}% see-through`}
              >
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.transparency}
                  onChange={(e) => set({ transparency: Number(e.target.value) })}
                />
              </Row>
            )}
            <Row label="Content gap" keywords="padding margin spacing border" hint={`${settings.contentGap}px around the page`}>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={settings.contentGap}
                onChange={(e) => set({ contentGap: Number(e.target.value) })}
              />
            </Row>
            <Row label="Corner radius" keywords="rounded corners" hint={`${settings.cornerRadius}px`}>
              <input
                type="range"
                min={0}
                max={18}
                step={1}
                value={settings.cornerRadius}
                onChange={(e) => set({ cornerRadius: Number(e.target.value) })}
              />
            </Row>
            <Row label="Essentials glow" keywords="favorites colour" hint="Tint the active Essential with its icon’s colour.">
              <Toggle checked={settings.essentialsGlow} onChange={(essentialsGlow) => set({ essentialsGlow })} />
            </Row>
            <Row label="Reduce motion" keywords="animations accessibility" hint="Turn off animations.">
              <Toggle checked={settings.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} />
            </Row>
          </>
        )

      case 'tabs':
        return (
          <>
            <Row label="New tabs open at" keywords="position order">
              <Segmented
                value={settings.newTabPosition}
                options={[
                  ['top', 'Top'],
                  ['bottom', 'Bottom']
                ]}
                onChange={(newTabPosition) => set({ newTabPosition })}
              />
            </Row>
            <Row label="Quick View" keywords="preview peek links" hint={QUICK_VIEW_HINTS[settings.quickView]}>
              <Segmented
                value={settings.quickView}
                options={[
                  ['click', 'Click'],
                  ['modifier', `${QUICK_VIEW_KEY}-click`],
                  ['off', 'Off']
                ]}
                onChange={(quickView) => set({ quickView })}
              />
            </Row>
            <Row
              label="Memory Saver"
              keywords="unload sleeping tabs performance ram"
              hint={`Tabs you haven’t looked at for a while give back their memory and reload when you open them. Time ${YOUR_COMPUTER} is asleep or locked doesn’t count. Tabs you keep coming back to, pinned tabs, and tabs playing sound, in a call or with something typed stay.`}
            >
              <Toggle checked={settings.memorySaver} onChange={(memorySaver) => set({ memorySaver })} />
            </Row>
            <Row label="How soon" keywords="memory saver unload" hint={MEMORY_SAVER_HINTS[settings.memorySaverMode]}>
              <Segmented
                value={settings.memorySaverMode}
                options={[
                  ['moderate', 'Moderate'],
                  ['balanced', 'Balanced'],
                  ['maximum', 'Maximum']
                ]}
                onChange={(memorySaverMode) => set({ memorySaverMode })}
              />
            </Row>
            <Row
              label="Closing a pinned tab"
              keywords="pins essentials"
              hint={`What ${keys('closeTab')} does on pinned tabs and Essentials.`}
            >
              <select
                value={settings.pinnedCloseBehavior}
                onChange={(e) => set({ pinnedCloseBehavior: e.target.value as PinnedCloseBehavior })}
              >
                {Object.entries(PINNED_CLOSE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Row>
            <Row
              label="Reopen tabs from last time"
              keywords="restore session startup launch"
              hint="Your open tabs come back when Zepper starts. Pinned tabs always do."
            >
              <Toggle checked={settings.restoreTabs} onChange={(restoreTabs) => set({ restoreTabs })} />
            </Row>
            <Row
              label="Keep Essentials"
              keywords="favorites pins"
              hint="Essentials stay between launches. Turn off to start each launch with none."
            >
              <Toggle checked={settings.keepEssentials} onChange={(keepEssentials) => set({ keepEssentials })} />
            </Row>
            <Row
              label="Suggest closing tabs you haven’t opened in"
              keywords="stale old unused tabs archive"
              hint="A card above your tabs offers to close them or put them in a folder."
            >
              <select value={settings.staleTabDays} onChange={(e) => set({ staleTabDays: Number(e.target.value) })}>
                <option value={1}>A day</option>
                <option value={3}>3 days</option>
                <option value={7}>A week</option>
                <option value={14}>Two weeks</option>
                <option value={0}>Never</option>
              </select>
            </Row>
            <Row
              label="Auto archive"
              hint="Unpinned tabs you haven’t opened in a while close by themselves into Archived Tabs, in History, where you can open them again for 30 days. Tabs playing sound, in a call or with something typed stay."
              keywords="archived close old tabs automatically"
            >
              <button className="panel-button" onClick={() => zepper.send({ type: 'ui.openArchive' })}>
                Archived Tabs
              </button>
              <Toggle checked={settings.autoArchive} onChange={(autoArchive) => set({ autoArchive })} />
            </Row>
            {settings.autoArchive && (
              <Row label="Archive tabs not opened in" keywords="auto archive">
                <select value={settings.autoArchiveHours} onChange={(e) => set({ autoArchiveHours: Number(e.target.value) })}>
                  <option value={12}>12 hours</option>
                  <option value={24}>A day</option>
                  <option value={168}>A week</option>
                  <option value={720}>30 days</option>
                </select>
              </Row>
            )}
            <Row label="After closing a tab, go to the most recently used tab" hint="Otherwise the tab next to it.">
              <Toggle checked={settings.closeSelectsRecent} onChange={(closeSelectsRecent) => set({ closeSelectsRecent })} />
            </Row>
            <Row
              label="Tidy button"
              keywords="group organise organize folders"
              hint={
                tidy.kind === 'ai'
                  ? 'Groups related tabs into folders with Apple Intelligence, on this Mac.'
                  : `Groups tabs from the same site into folders. ${tidy.reason}`.trim()
              }
            >
              <Toggle checked={settings.showTidy} onChange={(showTidy) => set({ showTidy })} />
            </Row>
          </>
        )

      case 'media':
        return (
          <>
            <Row
              label="Now playing in the sidebar"
              keywords="music media controls"
              hint="Controls for media playing in a tab you’re not looking at."
            >
              <Toggle checked={settings.showMediaCard} onChange={(showMediaCard) => set({ showMediaCard })} />
            </Row>
            <Row
              label="When another tab starts playing"
              keywords="music media audio pause"
              hint="What to do with media that’s already playing elsewhere."
            >
              <Segmented
                value={settings.otherMedia}
                options={[
                  ['nothing', 'Keep playing'],
                  ['offer', 'Offer to pause'],
                  ['pause', 'Pause others']
                ]}
                onChange={(otherMedia) => set({ otherMedia })}
              />
            </Row>
            <Row
              label="Picture-in-picture when you leave a video"
              keywords="pip floating mini player"
              hint="A playing video floats in a mini player until you come back."
            >
              <Toggle checked={settings.autoPictureInPicture} onChange={(autoPictureInPicture) => set({ autoPictureInPicture })} />
            </Row>
            <Row label="Play protected content (Google Widevine)" keywords="drm netflix spotify video" hint={widevineHint(widevine)}>
              {settings.widevine && widevine.state === 'restart' && (
                <button className="settings-inline-button" onClick={() => zepper.send({ type: 'app.relaunch' })}>
                  Restart now
                </button>
              )}
              <Toggle checked={settings.widevine && widevine.state !== 'unavailable'} onChange={(on) => set({ widevine: on })} />
            </Row>
            {!settings.widevine && (
              <Row label="Ask when a site needs it" hint="Offer to turn Widevine on when a page asks for it.">
                <Toggle checked={settings.widevinePrompt} onChange={(widevinePrompt) => set({ widevinePrompt })} />
              </Row>
            )}
            <Row
              label="Picture-in-picture size"
              keywords="pip mini player"
              hint="Relative to your screen. Resize the player to fine-tune it."
            >
              <Segmented
                value={settings.pipSize}
                options={[
                  ['small', 'Small'],
                  ['medium', 'Medium'],
                  ['large', 'Large']
                ]}
                onChange={(pipSize) => set({ pipSize })}
              />
            </Row>
          </>
        )

      case 'search':
        return (
          <>
            <Row label="Search engine" keywords="default">
              <select value={settings.searchEngine} onChange={(e) => set({ searchEngine: e.target.value as SearchEngineId })}>
                {Object.entries(SEARCH_ENGINES).map(([id, engine]) => (
                  <option key={id} value={id}>
                    {engine.name}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Search suggestions" keywords="autocomplete" hint="Ask the search engine for suggestions while you type.">
              <Toggle checked={settings.searchSuggestions} onChange={(searchSuggestions) => set({ searchSuggestions })} />
            </Row>
            <Row
              label="DuckDuckGo bangs"
              keywords="shortcuts"
              hint="Type !yt cats or !gh zepper to go straight to the site's search, without a detour."
            >
              <Toggle checked={settings.bangs} onChange={(bangs) => set({ bangs })} />
            </Row>
            <Row label="Recently visited sites" keywords="command bar history" hint="An empty command bar lists sites you visited lately.">
              <Toggle checked={settings.paletteRecents} onChange={(paletteRecents) => set({ paletteRecents })} />
            </Row>
          </>
        )

      case 'links':
        return (
          <LinkSettings settings={settings} spaces={routeSpaces} defaultBrowser={defaultBrowser} littleShortcut={keys('newLittleWindow')} />
        )
      case 'sync':
        return <SyncSettings sync={sync} />

      case 'downloads':
        return (
          <>
            <Row label="Save downloads to" keywords="folder location" hint={settings.downloadPath || 'Downloads folder'}>
              <button className="panel-button" onClick={() => zepper.send({ type: 'settings.chooseDownloadFolder' })}>
                Change…
              </button>
              {settings.downloadPath && (
                <button className="panel-button" onClick={() => set({ downloadPath: '' })}>
                  Reset
                </button>
              )}
            </Row>
            <Row label="Ask where to save each file" keywords="save as location">
              <Toggle checked={settings.downloadAsk} onChange={(downloadAsk) => set({ downloadAsk })} />
            </Row>
            <Row label="Your downloads" hint={`Progress, finished files and ${SHOW_IN_FOLDER}. ${keys('downloads')}`}>
              <button className="panel-button" onClick={() => zepper.send({ type: 'ui.downloads' })}>
                Show Downloads
              </button>
            </Row>
          </>
        )

      case 'gestures':
        return (
          <>
            <Row label="Swipe between spaces" keywords="trackpad gesture" hint="Two-finger swipe on the sidebar.">
              <Toggle checked={settings.swipeBetweenSpaces} onChange={(swipeBetweenSpaces) => set({ swipeBetweenSpaces })} />
            </Row>
            <Row label="Swipe to go back and forward" keywords="trackpad gesture navigation" hint="Two-finger swipe on a page.">
              <Toggle checked={settings.swipeToNavigate} onChange={(swipeToNavigate) => set({ swipeToNavigate })} />
            </Row>
            <Row
              label="Shift-right-click for Zepper’s menu"
              keywords="context menu"
              hint="On sites with their own right-click menu, hold Shift to get Zepper’s instead. Applies as pages load."
            >
              <Toggle checked={settings.shiftRightClick} onChange={(shiftRightClick) => set({ shiftRightClick })} />
            </Row>
            <Row label="Wrap around spaces" keywords="cycle loop" hint="Next space after the last one is the first.">
              <Toggle checked={settings.wrapSpaces} onChange={(wrapSpaces) => set({ wrapSpaces })} />
            </Row>
            <Row label="Reveal sidebar on hover in compact mode" keywords="hide autohide">
              <Toggle checked={settings.compactRevealOnHover} onChange={(compactRevealOnHover) => set({ compactRevealOnHover })} />
            </Row>
          </>
        )

      case 'privacy':
        return (
          <>
            <Row
              label="Block ads and trackers"
              keywords="ad blocker adblock content blocker youtube"
              hint="The lists Brave uses, built in: uBlock Origin’s, EasyList’s and Brave’s own. Turn protections off for one site from the lock icon."
            >
              <Toggle checked={settings.adblock} onChange={(adblock) => set({ adblock })} />
            </Row>
            <SiteListLink
              label="Sites with protections off"
              hint="Sites you turned protections off for, from the lock icon. Turn them back on here."
              count={protectionsOff(settings).length}
              onOpen={() => openPage('protectionsOff')}
            />
            <Row
              label="Hide cookie banners"
              keywords="consent notices gdpr"
              hint="Hides cookie consent pop-ups, with Brave’s cookie notice blocker."
            >
              <Toggle checked={settings.hideCookieBanners} onChange={(hideCookieBanners) => set({ hideCookieBanners })} />
            </Row>
            <Row
              label="Block fingerprinting"
              keywords="tracking"
              hint="Adds tiny per-site noise to canvas, WebGL and audio readouts and hides local network addresses, so sites can’t recognise you."
            >
              <Toggle checked={settings.blockFingerprinting} onChange={(blockFingerprinting) => set({ blockFingerprinting })} />
            </Row>
            <Row
              label="Block cross-site cookies"
              keywords="third party tracking"
              hint="Embedded content from other sites can’t set or read cookies, so it can’t follow you around. Sign-in frames still work."
            >
              <Toggle checked={settings.blockCrossSiteCookies} onChange={(blockCrossSiteCookies) => set({ blockCrossSiteCookies })} />
            </Row>
            <Row
              label="Upgrade connections to HTTPS"
              keywords="secure ssl http"
              hint="Loads sites over HTTPS when they support it, and falls back when they don’t."
            >
              <Toggle checked={settings.httpsUpgrade} onChange={(httpsUpgrade) => set({ httpsUpgrade })} />
            </Row>
            <Row
              label="Remove trackers from links"
              keywords="clean urls utm tracking"
              hint="Strips click identifiers like fbclid and gclid, and opens Google AMP pages on the real site."
            >
              <Toggle checked={settings.cleanLinks} onChange={(cleanLinks) => set({ cleanLinks })} />
            </Row>
            <Row
              label="Secure DNS"
              keywords="doh dns over https"
              hint="Encrypts site lookups, so your network can’t see or change where you go. Automatic uses your DNS provider’s encryption when it offers it."
            >
              <select value={settings.secureDns} onChange={(e) => set({ secureDns: e.target.value as SecureDns })}>
                <option value="automatic">Automatic</option>
                <option value="cloudflare">Cloudflare</option>
                <option value="quad9">Quad9</option>
                <option value="google">Google</option>
                <option value="off">Off</option>
              </select>
            </Row>
            <Row
              label="Block pop-up floods"
              keywords="popups windows"
              hint="Windows you open are never blocked, and sites can open a couple on their own; one that keeps opening them is stopped. Change it for a site from its lock icon."
            >
              <Toggle checked={settings.blockPopups} onChange={(blockPopups) => set({ blockPopups })} />
            </Row>
            <SiteListLink
              label="Site permissions"
              hint={`What you’ve allowed or blocked for each site${profileScope ? ` in ${listNames(profileScope)}` : ''} (camera, microphone, location, notifications, pop-ups).`}
              count={sitePermissions.length}
              onOpen={() => openPage('sitePermissions')}
            />
            {isMac && <SystemAccessRows access={systemAccess} />}
            <Row label="Ask sites not to sell or share my data" keywords="gpc do not track" hint="Sends Global Privacy Control.">
              <Toggle checked={settings.globalPrivacyControl} onChange={(globalPrivacyControl) => set({ globalPrivacyControl })} />
            </Row>
            <Row label="Clear history when Zepper quits" keywords="delete" hint="Every space’s. Your tabs, spaces and sign-ins stay.">
              <Toggle checked={settings.clearHistoryOnQuit} onChange={(clearHistoryOnQuit) => set({ clearHistoryOnQuit })} />
            </Row>
            <ClearBrowsingData />
            <Row label="Browsing history" hint={`Search it, open pages again or delete them. ${keys('history')}`}>
              <button className="panel-button" onClick={() => zepper.send({ type: 'ui.openHistory' })}>
                Show History
              </button>
            </Row>
            <Row
              label="Identify as"
              keywords="user agent ua browser"
              hint="The browser websites think you’re using. Google sign-in needs Chrome or Edge."
            >
              <select value={settings.userAgent} onChange={(e) => set({ userAgent: e.target.value as UserAgentChoice })}>
                {Object.entries(USER_AGENT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Row>
            {settings.userAgent === 'custom' && (
              <CustomUserAgent value={settings.customUserAgent} onChange={(customUserAgent) => set({ customUserAgent })} />
            )}
            <Row
              label="Google sign-in compatibility"
              keywords="login account"
              hint="Lets Google’s sign-in page accept Zepper. Only affects accounts.google.com."
            >
              <Toggle checked={settings.googleSignInCompat} onChange={(googleSignInCompat) => set({ googleSignInCompat })} />
            </Row>
          </>
        )

      case 'passwords':
        return <PasswordsSettings settings={settings} scope={profileScope} onOpenNeverSaved={() => openPage('neverSaved')} />

      case 'extensions':
        return <ExtensionsSettings settings={settings} />

      case 'developer':
        return (
          <>
            <Row
              label="Developer Mode"
              keywords="devtools inspect console localhost"
              hint="Sites you’re building get a bar over the page: the full address, DevTools (Console, Network, Inspect), Portrait Mode, captures and split view. On by itself for local sites: localhost, .test and .local addresses, and your network."
            >
              <Toggle checked={settings.developerMode} onChange={(developerMode) => set({ developerMode })} />
            </Row>
            <SiteListLink
              label="Sites you’re building"
              hint={`Turn Developer Mode on or off for any site with ${keys('developerMode')}, from its lock icon, or from its tab’s menu.`}
              count={settings.developerSites.length}
              onOpen={() => openPage('developerSites')}
            />
            <SiteListLink
              label="Local sites without it"
              hint="Local sites you turned Developer Mode off for."
              count={settings.notDeveloperSites.length}
              onOpen={() => openPage('notDeveloperSites')}
            />
          </>
        )

      case 'shortcuts':
        return <ShortcutsSettings settings={settings} />
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      // Esc clears a search first, then steps back out of a list's page, then closes Settings.
      if (query) setQuery('')
      else if (page) show(SUB_PAGES[page].section)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, page, query])

  // Which sections the search found rows in: those whose rows are there (the rest render nothing).
  useLayoutEffect(() => {
    if (!searching || !results.current) return
    const ids = [...results.current.querySelectorAll<HTMLElement>('.settings-result')]
      .filter((result) => result.querySelector('.settings-result-body > *'))
      .map((result) => result.dataset.section)
    setFound(ids.join(' '))
  })
  useSearchHighlight(results, searching ? query : '')

  return (
    <motion.div
      className="settings-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        className="settings"
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.15 } }}
        transition={{ type: 'spring', bounce: 0.12, duration: 0.35 }}
      >
        <nav className="settings-nav">
          <div className="settings-title">Settings</div>
          <label className="settings-search">
            <IconSearch size={13} />
            <input
              autoFocus
              value={query}
              placeholder="Search"
              spellCheck={false}
              aria-label="Search settings"
              onChange={(e) => {
                setQuery(e.target.value)
                body.current?.scrollTo({ top: 0 })
                setScrolled(false)
              }}
            />
          </label>
          {/* Sync only in a build with its service. While searching, the sections it found nothing in are greyed. */}
          {sections.map((s) => (
            <button
              key={s.id}
              className={cx('settings-nav-item', !searching && section === s.id && 'active', searching && !foundIn.has(s.id) && 'unfound')}
              onClick={() => open(s.id)}
            >
              <span className="settings-nav-icon" style={{ background: s.color }}>
                <s.Icon size={12} strokeWidth={2.4} />
              </span>
              {s.label}
            </button>
          ))}
        </nav>
        <div className="settings-main">
          {/* Stays put while the page scrolls, so closing is always one click away. */}
          <header className={cx('settings-bar', scrolled && 'scrolled', page && !searching && 'sub')}>
            {page && !searching && (
              <button className="settings-back" title={`Back to ${current.label} (Esc)`} onClick={() => show(section)}>
                <IconBack size={15} />
              </button>
            )}
            <h2>{searching ? 'Search Results' : page ? SUB_PAGES[page].title : (current.title ?? current.label)}</h2>
            <button className="settings-close" title="Close (Esc)" onClick={onClose}>
              <IconClose size={14} />
            </button>
          </header>
          <div className="settings-body" ref={body} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}>
            {searching ? (
              <div className="settings-results" ref={results}>
                {sections.map((s) => (
                  <section key={s.id} className="settings-result" data-section={s.id} hidden={!foundIn.has(s.id)}>
                    <button className="settings-result-title" title={`Open ${s.label}`} onClick={() => open(s.id)}>
                      <span className="settings-nav-icon" style={{ background: s.color }}>
                        <s.Icon size={11} strokeWidth={2.4} />
                      </span>
                      {s.title ?? s.label}
                      <IconChevronRight size={11} />
                    </button>
                    <div className="settings-result-body">
                      <SearchScope query={query} section={`${s.label} ${s.title ?? ''}`}>
                        {rows(s.id)}
                      </SearchScope>
                    </div>
                  </section>
                ))}
                {foundIn.size === 0 && <p className="settings-results-empty">No settings match “{query.trim()}”.</p>}
              </div>
            ) : (
              <motion.div
                key={page ?? section}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.25 }}
              >
                {page === 'sitePermissions' && (
                  <SiteListPage
                    items={sitePermissions.map((site) => ({ key: site.origin, site: site.host, detail: permissionSummary(site) }))}
                    action="Reset"
                    actionTitle={(item) => `Ask again on ${item.site}`}
                    empty="Sites you allow or block the camera, microphone, location, notifications or pop-ups for show up here."
                    onAction={(item) => zepper.send({ type: 'site.resetPermissions', origin: item.key })}
                  />
                )}
                {page === 'protectionsOff' && (
                  <SiteListPage
                    items={protectionsOff(settings)}
                    action="Turn On"
                    actionTitle={(item) => `Turn protections back on for ${item.site}`}
                    empty="Sites you turn protections off for (from the lock icon) show up here."
                    onAction={(item) => zepper.send({ type: 'site.resetProtections', domain: item.key })}
                  />
                )}
                {page === 'neverSaved' && (
                  <SiteListPage
                    items={settings.neverSavePasswords.map((domain) => ({ key: domain, site: domain }))}
                    action="Remove"
                    actionTitle={(item) => `Offer to save passwords on ${item.site} again`}
                    empty="Sites you choose Never for, when Zepper offers to save a password, show up here."
                    onAction={(item) => set({ neverSavePasswords: settings.neverSavePasswords.filter((d) => d !== item.key) })}
                  />
                )}
                {page === 'developerSites' && (
                  <SiteListPage
                    items={settings.developerSites.map((host) => ({ key: host, site: host }))}
                    action="Remove"
                    actionTitle={(item) => `Turn off Developer Mode for ${item.site}`}
                    empty={`Sites you turn Developer Mode on for (${keys('developerMode')}, their lock icon or their tab’s menu) show up here.`}
                    onAction={(item) => set({ developerSites: settings.developerSites.filter((h) => h !== item.key) })}
                  />
                )}
                {page === 'notDeveloperSites' && (
                  <SiteListPage
                    items={settings.notDeveloperSites.map((host) => ({ key: host, site: host }))}
                    action="Turn On"
                    actionTitle={(item) => `Turn Developer Mode back on for ${item.site}`}
                    empty="Local sites you turn Developer Mode off for show up here."
                    onAction={(item) => set({ notDeveloperSites: settings.notDeveloperSites.filter((h) => h !== item.key) })}
                  />
                )}
                {!page && rows(section)}
              </motion.div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

const CLEAR_HINT =
  'Cookies, site data and cached files are cleared from every space, for all time. Clearing cookies signs you out of sites.'

/** Settings › Privacy: clear history, cookies, cache or the downloads list in one go. */
function ClearBrowsingData(): React.JSX.Element | null {
  const [range, setRange] = useState('hour')
  const [what, setWhat] = useState({ history: true, cookies: false, cache: true, downloads: false })
  const [confirming, setConfirming] = useState(false)
  const { finds } = useSettingsSearch()
  const nothing = !Object.values(what).some(Boolean)
  const toggle = (key: keyof typeof what): void => setWhat((w) => ({ ...w, [key]: !w[key] }))
  const clear = (): void => {
    if (!confirming) {
      setConfirming(true)
      setTimeout(() => setConfirming(false), 4000)
      return
    }
    const now = new Date()
    const since =
      range === 'hour'
        ? now.getTime() - 3_600_000
        : range === 'day'
          ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
          : range === 'week'
            ? now.getTime() - 7 * 86_400_000
            : 0
    zepper.send({ type: 'data.clear', since, ...what })
    setConfirming(false)
  }
  if (!finds('Clear browsing data', CLEAR_HINT, 'history cookies site data cached images files downloads list delete erase cache'))
    return null
  return (
    <div className="settings-row settings-row-stacked">
      <div className="settings-row-text">
        <div className="settings-row-label">Clear browsing data</div>
        <div className="settings-row-hint">{CLEAR_HINT}</div>
      </div>
      <div className="clear-data">
        <label className="clear-data-option">
          <input type="checkbox" checked={what.history} onChange={() => toggle('history')} />
          History from
          <select value={range} onChange={(e) => setRange(e.target.value)} disabled={!what.history}>
            <option value="hour">the last hour</option>
            <option value="day">today</option>
            <option value="week">the last 7 days</option>
            <option value="all">all time</option>
          </select>
        </label>
        <label className="clear-data-option">
          <input type="checkbox" checked={what.cookies} onChange={() => toggle('cookies')} />
          Cookies and site data
        </label>
        <label className="clear-data-option">
          <input type="checkbox" checked={what.cache} onChange={() => toggle('cache')} />
          Cached images and files
        </label>
        <label className="clear-data-option">
          <input type="checkbox" checked={what.downloads} onChange={() => toggle('downloads')} />
          Downloads list
        </label>
        <button className={cx('panel-button', confirming && 'danger')} disabled={nothing} onClick={clear}>
          {confirming ? 'Click again to clear' : 'Clear Data'}
        </button>
      </div>
    </div>
  )
}

/** Settings › General: where Zepper's update is at, and what to do about it. */
function UpdatesRow({ update }: { update: UpdateStatus }): React.JSX.Element {
  const check = (): void => zepper.send({ type: 'app.checkForUpdates' })
  const restart = (): void => zepper.send({ type: 'app.restartToUpdate' })
  const [hint, control]: [string, React.ReactNode] = (() => {
    switch (update.state) {
      case 'off':
        return ['Updates are off in development builds.', null]
      case 'checking':
        return ['Checking for updates…', null]
      case 'downloading':
        return [`Downloading Zepper ${update.version}… ${Math.round(update.progress * 100)}%`, null]
      case 'ready':
        return [
          `Zepper ${update.version} is ready. Restart to update (quitting installs it too).`,
          <button key="restart" className="panel-button primary" onClick={restart}>
            Restart to Update
          </button>
        ]
      case 'manual':
        return [
          `Zepper ${update.version} is out. Zepper can’t update itself where it’s installed: download it and move it to Applications.`,
          <button key="download" className="panel-button primary" onClick={restart}>
            Download
          </button>
        ]
      case 'error':
        return [update.message + '.', <CheckButton key="check" onClick={check} />]
      case 'current':
        return ['Zepper is up to date.', <CheckButton key="check" onClick={check} />]
      default:
        return ['Zepper checks for new versions and downloads them in the background.', <CheckButton key="check" onClick={check} />]
    }
  })()
  return (
    <Row label="Updates" hint={hint} keywords="version new check now">
      {control}
    </Row>
  )
}

function CheckButton({ onClick }: { onClick: () => void }): React.JSX.Element {
  return (
    <button className="panel-button" onClick={onClick}>
      Check Now
    </button>
  )
}

/** What's allowed and blocked for a site, in a line ("Camera, Microphone allowed · Notifications blocked"). */
function permissionSummary(site: SiteDecisions): string {
  const named = (state: 'allow' | 'block'): string[] => site.decisions.filter((d) => d.state === state).map((d) => d.label)
  const allowed = named('allow')
  const blocked = named('block')
  return [allowed.length ? `${allowed.join(', ')} allowed` : '', blocked.length ? `${blocked.join(', ')} blocked` : '']
    .filter(Boolean)
    .join(' · ')
}

/** Sites with protections off: every one (from the lock icon's main switch), or some. */
function protectionsOff(settings: Settings): SiteListItem[] {
  return [...new Set([...settings.adblockAllowlist, ...Object.keys(settings.siteExceptions)])].map((domain) => ({
    key: domain,
    site: domain,
    detail: settings.adblockAllowlist.includes(domain)
      ? 'All protections off'
      : `Off: ${(settings.siteExceptions[domain] ?? []).map((key) => PROTECTIONS.find((p) => p.key === key)?.label).join(', ')}`
  }))
}

const ACCESS_LABELS: [keyof SystemAccess, string, string][] = [
  ['camera', 'Camera', 'camera'],
  ['microphone', 'Microphone', 'microphone'],
  ['screen', 'Screen & System Audio Recording', 'screen'],
  ['location', 'Location Services', 'location']
]

function accessHint(state: AccessState): string {
  if (state === 'allowed') return 'Allowed. Sites still ask you first.'
  if (state === 'denied') return 'Turned off for Zepper in macOS. Turn it on in System Settings, then reload the page.'
  return 'macOS asks the first time a site you’ve allowed uses it.'
}

/** Settings › Privacy: what macOS lets Zepper use, with a way to change it there. */
function SystemAccessRows({ access }: { access: SystemAccess }): React.JSX.Element {
  return (
    <>
      {ACCESS_LABELS.map(([key, label]) => (
        <Row key={key} label={`macOS: ${label}`} hint={accessHint(access[key])}>
          <button
            className={cx('panel-button', access[key] === 'denied' && 'primary')}
            onClick={() => zepper.send({ type: 'app.openMediaPrivacySettings', kind: key })}
          >
            Open Settings
          </button>
        </Row>
      ))}
    </>
  )
}

/** The custom user agent field; saved when you leave it or press Return, not on every keystroke. */
function CustomUserAgent({ value, onChange }: { value: string; onChange: (value: string) => void }): React.JSX.Element | null {
  const [draft, setDraft] = useState(value)
  const { finds } = useSettingsSearch()
  const commit = (): void => {
    if (draft.trim() !== value) onChange(draft.trim())
  }
  if (!finds('Custom user agent', 'Takes effect as pages load. Leave empty to use Chrome’s.', 'ua identify as browser')) return null
  return (
    <div className="settings-row settings-row-stacked">
      <div className="settings-row-text">
        <div className="settings-row-label">Custom user agent</div>
        <div className="settings-row-hint">Takes effect as pages load. Leave empty to use Chrome’s.</div>
      </div>
      <input
        className="settings-input"
        value={draft}
        spellCheck={false}
        placeholder="Mozilla/5.0 (Macintosh; …)"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    </div>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div className="segmented">
      {options.map(([option, label]) => (
        <button key={option} className={cx(value === option && 'selected')} onClick={() => onChange(option)}>
          {label}
        </button>
      ))}
    </div>
  )
}
