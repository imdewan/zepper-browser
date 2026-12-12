import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { PEEK_AREA_EXTRA, SEARCH_ENGINES } from '@shared/settings'
import { prefersDarkUi, themeAccent } from '@shared/theme'
import type {
  AboutInfo,
  FindResult,
  OverlayMode,
  PopoverSpec,
  PrintRequest,
  Rect,
  ShareRequest,
  Snapshot,
  ToastSpec,
  UiEvent
} from '@shared/types'
import { zepper } from '../bridge'
import { useSnapshot, useSystemDark, useUiEvents } from '../useSnapshot'
import { uiAttributes } from '../chrome/App'
import { CaptureOverlay, CaptureResult, type CaptureResultInfo, type CaptureSession } from './Capture'
import { CreateSpaceDialog } from './CreateSpaceDialog'
import { FindBar } from './FindBar'
import { Palette } from './Palette'
import { Peek } from './Peek'

/** How long the page takes to grow into a tab when Quick View opens as one (main's QUICK_VIEW_EXPAND_MS), plus a frame. */
const QUICK_VIEW_EXPAND_MS = 260

/** Room around the corner's content: its offset from the window edge, plus its shadows. */
const CORNER_MARGIN = { x: 18 + 32, y: 16 + 36 }
import { SettingsPanel } from './SettingsPanel'
import { Onboarding } from './Onboarding'
import { SharePicker } from './SharePicker'
import { AboutPanel } from './AboutPanel'
import { DownloadsPanel } from './DownloadsPanel'
import { HistoryPanel } from './HistoryPanel'
import { Popover } from './Popovers'
import { PrintPreview } from './PrintPreview'
import { QuickView, type QuickViewRequest } from './QuickView'
import { Toasts } from './Toasts'
import { cx, setViewOffsetX } from '../util'

/** The longest a panel takes to close (its animation is done well before). */
const EXIT_LIMIT_MS = 1000

/** The last permission prompt main sent, so closing something else isn't taken as closing one still on its way. */
let heardPrompt = 0

/** Tells main that something here closed, and that the page has the keyboard again. */
const sayClosed = (): void => zepper.send({ type: 'ui.closePalette', refocus: true, heard: heardPrompt })

/**
 * The transparent view stacked above web content. It tells the main process
 * how much of the window it needs: everything while the palette or a popover
 * is open, only the toast corner while toasts show, otherwise nothing.
 */
export function Overlay(): React.JSX.Element | null {
  const snapshot = useSnapshot()
  const systemDark = useSystemDark()
  const [palette, setPalette] = useState<{ mode: 'new' | 'current' | 'split'; currentUrl: string | null; key: number } | null>(null)
  const [popover, setPopover] = useState<PopoverSpec | null>(null)
  const [toasts, setToasts] = useState<ToastSpec[]>([])
  const [find, setFind] = useState<{ key: number; result: FindResult } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<string | undefined>(undefined)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [onboardingStep, setOnboardingStep] = useState<'import' | undefined>(undefined)
  const [share, setShare] = useState<ShareRequest | null>(null)
  // The open picker, for answering it when the overlay is dismissed some other way.
  const shareId = useRef<number | null>(null)
  shareId.current = share?.id ?? null
  const [print, setPrint] = useState<PrintRequest | null>(null)
  const printId = useRef<number | null>(null)
  printId.current = print?.id ?? null
  const [quickView, setQuickView] = useState<QuickViewRequest | null>(null)
  const quickViewId = useRef<number | null>(null)
  quickViewId.current = quickView?.id ?? null
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyView, setHistoryView] = useState<'history' | 'archive'>('history')
  const [about, setAbout] = useState<AboutInfo | null>(null)
  const [downloadsOpen, setDownloadsOpen] = useState(false)
  const [creatingSpace, setCreatingSpace] = useState(false)
  const [peek, setPeek] = useState<'shown' | 'exiting' | null>(null)
  const [capture, setCapture] = useState<CaptureSession | null>(null)
  const [captureResult, setCaptureResult] = useState<CaptureResultInfo | null>(null)
  const [exiting, setExiting] = useState(false)
  const lastMode = useRef<OverlayMode | null>(null)

  useUiEvents(
    useCallback((event: UiEvent) => {
      if (event.type === 'palette.open') {
        setPopover(null)
        setPalette({ mode: event.mode, currentUrl: event.currentUrl, key: Date.now() })
      } else if (event.type === 'capture.start') {
        setPalette(null)
        setPopover(null)
        setCaptureResult(null)
        setCapture({ page: event.page, targets: event.targets, scrolls: event.scrolls })
      } else if (event.type === 'capture.result') {
        setCaptureResult({ thumbnail: event.thumbnail, width: event.width, height: event.height, saved: event.saved })
      } else if (event.type === 'capture.dismissed') {
        setCaptureResult(null)
      } else if (event.type === 'toast') {
        setToasts((list) => [...list.filter((t) => t.id !== event.toast.id), event.toast])
      } else if (event.type === 'popover.open') {
        if (event.popover.kind === 'permission') heardPrompt = event.popover.prompt.id
        setPalette(null)
        setPopover(event.popover)
      } else if (event.type === 'prompt.withdraw') {
        if (event.id === heardPrompt) setExiting(true)
        setPopover((p) => (p?.kind === 'permission' && p.prompt.id === event.id ? null : p))
      } else if (event.type === 'find.open') {
        setFind((f) => ({ key: Date.now(), result: f?.result ?? { active: 0, matches: 0 } }))
      } else if (event.type === 'find.result') {
        setFind((f) => (f ? { ...f, result: event.result } : f))
      } else if (event.type === 'settings.open') {
        setPalette(null)
        setPopover(null)
        setHistoryOpen(false)
        setDownloadsOpen(false)
        setAbout(null)
        setSettingsSection(event.section)
        setSettingsOpen(true)
      } else if (event.type === 'onboarding.open') {
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setHistoryOpen(false)
        setDownloadsOpen(false)
        setAbout(null)
        setOnboardingStep(event.step)
        setOnboardingOpen(true)
      } else if (event.type === 'share.open') {
        setPalette(null)
        setPopover(null)
        setShare(event.request)
      } else if (event.type === 'share.close') {
        // Stay up while the picker animates out (a hidden overlay would leave it half-gone until next time).
        if (shareId.current === event.id) {
          setExiting(true)
          setShare(null)
        }
      } else if (event.type === 'print.open') {
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setHistoryOpen(false)
        setDownloadsOpen(false)
        setAbout(null)
        setPrint(event.request)
      } else if (event.type === 'print.close') {
        if (printId.current === event.id) {
          setExiting(true)
          setPrint(null)
        }
      } else if (event.type === 'quickView.open') {
        setPalette(null)
        setPopover(null)
        setQuickView({ id: event.id, origin: event.origin, phase: 'open' })
      } else if (event.type === 'quickView.closing') {
        // The picture of its page to shrink back with; main takes the page away once the card shows it.
        setQuickView((q) => (q?.id === event.id ? { ...q, phase: 'closing', image: event.image } : q))
      } else if (event.type === 'quickView.close') {
        if (quickViewId.current !== event.id) return
        if (event.expanded) {
          // The page grows into a tab over the card; the card goes once it has, and the tab has the keyboard.
          setQuickView((q) => (q?.id === event.id ? { ...q, phase: 'expanding' } : q))
          setTimeout(() => {
            if (quickViewId.current !== event.id) return
            setQuickView(null)
            sayClosed()
          }, QUICK_VIEW_EXPAND_MS)
          return
        }
        // Closed (in the card, in the page with Esc, or its tab went): the card shrinks back to its link.
        setExiting(true)
        setQuickView(null)
        sayClosed()
      } else if (event.type === 'space.startCreate') {
        setPalette(null)
        setPopover(null)
        setCreatingSpace(true)
      } else if (event.type === 'downloads.open') {
        // One panel at a time: a new one replaces whatever was open.
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setHistoryOpen(false)
        setAbout(null)
        setDownloadsOpen(true)
      } else if (event.type === 'about.open') {
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setHistoryOpen(false)
        setDownloadsOpen(false)
        setAbout(event.info)
      } else if (event.type === 'history.open') {
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setDownloadsOpen(false)
        setAbout(null)
        setHistoryView(event.view ?? 'history')
        setHistoryOpen(true)
      } else if (event.type === 'peek.show') {
        setPeek('shown')
      } else if (event.type === 'overlay.dismiss') {
        if (shareId.current !== null) zepper.send({ type: 'share.choose', id: shareId.current, sourceId: null, audio: false })
        if (printId.current !== null) zepper.send({ type: 'print.cancel', id: printId.current })
        if (quickViewId.current !== null) zepper.send({ type: 'quickView.close', id: quickViewId.current, animate: false })
        setShare(null)
        setPrint(null)
        setQuickView(null)
        setPalette(null)
        setPopover(null)
        setSettingsOpen(false)
        setHistoryOpen(false)
        setAbout(null)
        setDownloadsOpen(false)
        setCreatingSpace(false)
        setPeek((p) => (p ? 'exiting' : p))
        sayClosed()
      }
    }, [])
  )

  // The closing animation ends it, but draws nothing while the window is covered (the app you just allowed
  // came to the front): without a limit, an overlay with nothing on it would go on taking the page's clicks.
  useEffect(() => {
    if (!exiting) return
    const timer = setTimeout(() => setExiting(false), EXIT_LIMIT_MS)
    return () => clearTimeout(timer)
  }, [exiting])

  const wantsFull =
    capture !== null ||
    palette !== null ||
    popover !== null ||
    settingsOpen ||
    onboardingOpen ||
    share !== null ||
    print !== null ||
    quickView !== null ||
    historyOpen ||
    downloadsOpen ||
    about !== null ||
    creatingSpace ||
    exiting
  // During a right-hand peek this view sits at the window's right edge; rects sent to main are in window coordinates.
  const peekOffset =
    peek === 'shown' && !wantsFull && snapshot?.settings.sidebarPosition === 'right'
      ? snapshot.windowSize.width - (snapshot.sidebarWidth + PEEK_AREA_EXTRA)
      : 0
  useEffect(() => setViewOffsetX(peekOffset), [peekOffset])
  const mode: OverlayMode = wantsFull ? 'full' : peek ? 'peek' : toasts.length > 0 || find || captureResult ? 'corner' : 'hidden'
  useEffect(() => {
    if (lastMode.current === mode) return
    lastMode.current = mode
    zepper.send({ type: 'ui.overlayMode', mode })
  }, [mode])

  // The corner region is sized to what's in it (with room for shadows), so the rest of the page keeps its clicks.
  // It exists once the first snapshot has arrived (nothing renders before it).
  const corner = useRef<HTMLDivElement>(null)
  const rendered = snapshot !== null
  useEffect(() => {
    const el = corner.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const box = el.getBoundingClientRect()
      if (box.width === 0 && box.height === 0) return
      zepper.send({
        type: 'ui.overlayCorner',
        width: Math.ceil(box.width) + CORNER_MARGIN.x,
        height: Math.ceil(box.height) + CORNER_MARGIN.y
      })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [rendered])

  const closePalette = useCallback(() => {
    setExiting(true)
    setPalette(null)
    sayClosed()
  }, [])
  const closeFind = useCallback(() => {
    setFind(null)
    zepper.send({ type: 'find.stop' })
    sayClosed()
  }, [])
  const closeCreate = useCallback(() => {
    setExiting(true)
    setCreatingSpace(false)
    sayClosed()
  }, [])
  const closeSettings = useCallback(() => {
    setExiting(true)
    setSettingsOpen(false)
    sayClosed()
  }, [])
  const answerShare = useCallback((id: number, sourceId: string | null, audio: boolean) => {
    zepper.send({ type: 'share.choose', id, sourceId, audio })
    setExiting(true)
    setShare(null)
    sayClosed()
  }, [])
  const closePrint = useCallback(() => {
    if (printId.current !== null) zepper.send({ type: 'print.cancel', id: printId.current })
    setExiting(true)
    setPrint(null)
    sayClosed()
  }, [])
  // Something else opening over print preview (the command bar, settings…) ends it: its preview would sit on top.
  const othersOpen =
    palette !== null ||
    popover !== null ||
    settingsOpen ||
    onboardingOpen ||
    share !== null ||
    historyOpen ||
    downloadsOpen ||
    about !== null ||
    creatingSpace ||
    capture !== null
  useEffect(() => {
    if (othersOpen && printId.current !== null) closePrint()
  }, [othersOpen, closePrint])
  // Main shrinks the card back with a picture of the page, then says it's closed (see 'quickView.close').
  const closeQuickView = useCallback(() => {
    if (quickViewId.current !== null) zepper.send({ type: 'quickView.close', id: quickViewId.current, animate: true })
  }, [])
  // The same for Quick View, whose page is on top too: it goes at once, out of the way.
  useEffect(() => {
    if ((othersOpen || print !== null) && quickViewId.current !== null) {
      zepper.send({ type: 'quickView.close', id: quickViewId.current, animate: false })
      setQuickView(null)
    }
  }, [othersOpen, print])
  const closeOnboarding = useCallback(() => {
    setExiting(true)
    setOnboardingOpen(false)
    sayClosed()
  }, [])
  const closeDownloads = useCallback(() => {
    setExiting(true)
    setDownloadsOpen(false)
    sayClosed()
  }, [])
  const closeAbout = useCallback(() => {
    setExiting(true)
    setAbout(null)
    sayClosed()
  }, [])
  const closeHistory = useCallback(() => {
    setExiting(true)
    setHistoryOpen(false)
    sayClosed()
  }, [])
  const closePopover = useCallback(() => {
    setExiting(true)
    setPopover(null)
    sayClosed()
  }, [])

  if (!snapshot) return null
  const space = snapshot.spaces.find((s) => s.id === snapshot.activeSpaceId)
  const popoverSpace = popover && 'spaceId' in popover ? snapshot.spaces.find((s) => s.id === popover.spaceId) : undefined
  const dark = space ? prefersDarkUi(space.theme, systemDark) : systemDark
  const accent = space ? themeAccent(space.theme) : null

  return (
    <div
      className="overlay"
      data-ui={dark ? 'dark' : 'light'}
      {...uiAttributes(snapshot.settings)}
      style={accent ? ({ '--accent': accent } as React.CSSProperties) : undefined}
    >
      <AnimatePresence
        onExitComplete={() => {
          setPeek(null)
          zepper.send({ type: 'ui.peekSidebar', show: false })
        }}
      >
        {peek === 'shown' && !wantsFull && (
          <Peek key="peek" snapshot={snapshot} onHide={() => setPeek('exiting')} onShow={() => setPeek('shown')} />
        )}
      </AnimatePresence>
      <AnimatePresence onExitComplete={() => setExiting(false)}>
        {settingsOpen && (
          <SettingsPanel
            key="settings"
            settings={snapshot.settings}
            widevine={snapshot.widevine}
            tidy={snapshot.tidy}
            defaultBrowser={snapshot.defaultBrowser}
            intelligence={snapshot.intelligence}
            update={snapshot.update}
            sitePermissions={snapshot.sitePermissions}
            profileScope={snapshot.profileScope}
            systemAccess={snapshot.systemAccess}
            sync={snapshot.sync}
            routeSpaces={snapshot.routeSpaces}
            initialSection={settingsSection}
            onClose={closeSettings}
          />
        )}
        {onboardingOpen && <Onboarding key="onboarding" snapshot={snapshot} startAt={onboardingStep} onClose={closeOnboarding} />}
        {share && (
          <SharePicker key={`share-${share.id}`} request={share} onDone={(sourceId, audio) => answerShare(share.id, sourceId, audio)} />
        )}
        {print && <PrintPreview key={`print-${print.id}`} request={print} onCancel={closePrint} />}
        {quickView && (
          <QuickView key={`quick-view-${quickView.id}`} request={quickView} pageArea={pageArea(snapshot)} onClose={closeQuickView} />
        )}
        {historyOpen && (
          <HistoryPanel
            key="history"
            meaning={snapshot.intelligence.embeddings}
            scope={snapshot.profileScope}
            view={historyView}
            onView={setHistoryView}
            autoArchive={snapshot.settings.autoArchive}
            onClose={closeHistory}
          />
        )}
        {about && <AboutPanel key="about" info={about} update={snapshot.update} onClose={closeAbout} />}
        {downloadsOpen && (
          <DownloadsPanel key="downloads" downloads={snapshot.downloads} scope={snapshot.profileScope} onClose={closeDownloads} />
        )}
        {creatingSpace && (
          <CreateSpaceDialog
            key="create"
            systemDark={systemDark}
            spaces={snapshot.spaces}
            activeSpaceId={snapshot.activeSpaceId}
            windowKind={snapshot.kind}
            onClose={closeCreate}
          />
        )}
        {palette && (
          <Palette
            key={palette.key}
            mode={palette.mode}
            currentUrl={palette.currentUrl}
            engineName={SEARCH_ENGINES[snapshot.settings.searchEngine].name}
            onClose={closePalette}
            // Centred on the page area, not the whole window (the sidebar takes the rest).
            insetLeft={!snapshot.compact && snapshot.settings.sidebarPosition === 'left' ? snapshot.sidebarWidth : 0}
            insetRight={!snapshot.compact && snapshot.settings.sidebarPosition === 'right' ? snapshot.sidebarWidth : 0}
          />
        )}
        {popover && (
          <Popover
            key="popover"
            popover={popover}
            space={popoverSpace}
            snapshot={snapshot}
            pinnedExtensions={snapshot?.settings.pinnedExtensions ?? []}
            onClose={closePopover}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{capture && <CaptureOverlay key="capture" session={capture} onDone={() => setCapture(null)} />}</AnimatePresence>
      <div ref={corner} className={cx('corner', peek === 'shown' && !wantsFull && 'corner-in-peek')}>
        <AnimatePresence>{find && <FindBar key="find" result={find.result} focusKey={find.key} onClose={closeFind} />}</AnimatePresence>
        <AnimatePresence>
          {captureResult && <CaptureResult key="capture-result" result={captureResult} onDismiss={() => setCaptureResult(null)} />}
        </AnimatePresence>
        <Toasts toasts={toasts} onDismiss={(id) => setToasts((list) => list.filter((t) => t.id !== id))} />
      </div>
    </div>
  )
}

/** Where the tab's page is (all of a split's panes), in the window; the window less the sidebar before it's known. */
function pageArea(snapshot: Snapshot): Rect {
  const rects = snapshot.panes.map((p) => p.rect)
  if (rects.length > 0) {
    const left = Math.min(...rects.map((r) => r.x))
    const top = Math.min(...rects.map((r) => r.y))
    const right = Math.max(...rects.map((r) => r.x + r.width))
    const bottom = Math.max(...rects.map((r) => r.y + r.height))
    return { x: left, y: top, width: right - left, height: bottom - top }
  }
  const { width, height } = snapshot.windowSize
  const sidebar = snapshot.compact ? 0 : snapshot.sidebarWidth
  const x = snapshot.settings.sidebarPosition === 'left' ? sidebar : 0
  return { x, y: 0, width: Math.max(0, (width || window.innerWidth) - sidebar), height: height || window.innerHeight }
}
