import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { prefersDarkUi, themeAccent, themeBackground } from '@shared/theme'
import type { Settings } from '@shared/settings'
import { LITTLE_BAR, type Rect, type Snapshot, type SpaceTheme, type Tab } from '@shared/types'
import { zepper } from '../bridge'
import { IconPrivate } from '../icons'
import { useSnapshot, useSystemDark } from '../useSnapshot'
import logo from '../assets/logo.png'
import { YOUR_COMPUTER, cx, isLinux, isMac } from '../util'
import { DeveloperLayer } from './DeveloperBar'
import { LittleBar } from './LittleBar'
import { Sidebar } from './Sidebar'

/**
 * The grain over a space's gradient: a small tile of noise, made once (a 160-pixel image; an SVG noise
 * filter here cost the window's page a few megabytes, rendered at its size).
 */
let grainTile: string | null = null
export function grain(): string {
  if (grainTile) return grainTile
  const size = 160
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return (grainTile = 'none')
  const image = context.createImageData(size, size)
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 128
    image.data[i + 3] = Math.round(Math.random() * 230)
  }
  context.putImageData(image, 0, 0)
  return (grainTile = `url(${canvas.toDataURL('image/png')})`)
}

/** CSS variables describing the window layout, shared by both renderers. */
export function layoutVars(snapshot: Snapshot, sidebarWidth: number, accent: string | null): React.CSSProperties {
  const s = snapshot.settings
  const showSidebar = !snapshot.compact && !snapshot.fullscreen
  const right = s.sidebarPosition === 'right'
  const side = showSidebar ? sidebarWidth : s.contentGap
  // A Little Window: its bar along the top, the page under it (Browser.contentBounds).
  if (snapshot.kind === 'little') {
    return {
      '--gap': `${s.contentGap}px`,
      '--radius': `${s.cornerRadius}px`,
      '--sidebar-w': '0px',
      '--content-left': `${s.contentGap}px`,
      '--content-right': `${s.contentGap}px`,
      '--content-top': `${LITTLE_BAR}px`,
      ...(accent ? { '--accent': accent } : {})
    } as React.CSSProperties
  }
  return {
    '--gap': `${s.contentGap}px`,
    '--radius': `${s.cornerRadius}px`,
    '--sidebar-w': `${sidebarWidth}px`,
    '--content-left': `${right ? s.contentGap : side}px`,
    '--content-right': `${right ? side : s.contentGap}px`,
    // The traffic lights are in the sidebar's top row on either side, so the page goes to the top.
    '--content-top': `${s.contentGap}px`,
    ...(accent ? { '--accent': accent } : {})
  } as React.CSSProperties
}

export function uiAttributes(settings: Settings): Record<string, string> {
  return {
    'data-density': settings.density,
    'data-glow': String(settings.essentialsGlow),
    'data-motion': settings.reduceMotion ? 'reduced' : 'full',
    'data-side': settings.sidebarPosition
  }
}

export function App(): React.JSX.Element | null {
  const snapshot = useSnapshot()
  const systemDark = useSystemDark()
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const [animating, setAnimating] = useState(false)
  const previous = useRef<string>('')

  // Animate the content card only for discrete layout changes, never while dragging the resize handle.
  const layoutKey = snapshot
    ? `${snapshot.compact}|${snapshot.settings.sidebarPosition}|${snapshot.settings.contentGap}|${snapshot.settings.cornerRadius}`
    : ''
  useEffect(() => {
    if (!layoutKey) return
    if (previous.current && previous.current !== layoutKey) {
      setAnimating(true)
      const timer = setTimeout(() => setAnimating(false), 320)
      previous.current = layoutKey
      return () => clearTimeout(timer)
    }
    previous.current = layoutKey
  }, [layoutKey])

  if (!snapshot) return null

  const space = snapshot.spaces.find((s) => s.id === snapshot.activeSpaceId) ?? snapshot.spaces[0]
  const dark = prefersDarkUi(space.theme, systemDark)
  const accent = themeAccent(space.theme)
  const activeTab = snapshot.tabs.find((t) => t.id === snapshot.activeTabId) ?? null
  const sidebarWidth = dragWidth ?? snapshot.sidebarWidth
  const little = snapshot.kind === 'little'
  const showSidebar = !little && !snapshot.compact && !snapshot.fullscreen

  return (
    <MotionConfig reducedMotion={snapshot.settings.reduceMotion ? 'always' : 'never'}>
      <div
        className="window"
        data-ui={dark ? 'dark' : 'light'}
        data-focused={snapshot.focused}
        data-compact={!showSidebar}
        data-little={little}
        data-animating={animating}
        // Linux without the desktop's title bar: Zepper rounds the window's corners itself.
        data-rounded={isLinux && !snapshot.systemTitleBar && !snapshot.maximizedWindow && !snapshot.fullScreenWindow}
        {...uiAttributes(snapshot.settings)}
        style={layoutVars(snapshot, sidebarWidth, accent)}
      >
        {/* Linux has no system material to see through: the window is solid there. */}
        <Background theme={space.theme} spaceKey={space.id} transparency={isLinux ? 0 : snapshot.settings.transparency} />
        <div className="drag-strip drag" />
        {little && <LittleBar snapshot={snapshot} tab={activeTab} />}
        <AnimatePresence initial={false}>
          {showSidebar && (
            <motion.div
              key="sidebar"
              className="sidebar-slot"
              initial={{ x: snapshot.settings.sidebarPosition === 'right' ? 40 : -40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: snapshot.settings.sidebarPosition === 'right' ? 40 : -40, opacity: 0, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
            >
              <Sidebar snapshot={snapshot} width={sidebarWidth} onResize={setDragWidth} />
            </motion.div>
          )}
        </AnimatePresence>
        {!little && snapshot.compact && !snapshot.fullscreen && snapshot.settings.compactRevealOnHover && (
          <div className="edge-hotzone" onMouseEnter={() => zepper.send({ type: 'ui.peekSidebar', show: true })} />
        )}
        {snapshot.panes.length > 1 ? (
          <SplitPanes snapshot={snapshot} />
        ) : (
          <ContentCard tab={activeTab} isPrivate={snapshot.kind === 'private'} quiet={snapshot.paletteOpen} />
        )}
        <DeveloperLayer snapshot={snapshot} />
      </div>
    </MotionConfig>
  )
}

/** The space gradient over the window's vibrancy. */
interface BackgroundProps {
  theme: SpaceTheme
  spaceKey: string
  /** 1 shows the desktop through the window (vibrancy); 0 is a solid window. */
  transparency?: number
}

export function Background({ theme, spaceKey, transparency = 0.5 }: BackgroundProps): React.JSX.Element {
  // Up to 50% the solid base fades out to reveal the system material; past it the gradient fades too.
  const base = Math.max(0, 1 - transparency * 2)
  const gradient = transparency <= 0.5 ? 1 : 1 - (transparency - 0.5) * 1.4
  // Crossfade when switching spaces; edits within a space apply instantly so dragging feels live.
  return (
    <div className="background">
      <div className="background-base" style={{ opacity: base }} />
      <AnimatePresence initial={false}>
        <motion.div
          key={spaceKey}
          className="background-layer"
          style={{ background: themeBackground(theme), opacity: gradient }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.25 }}
        />
      </AnimatePresence>
      {/* None at all without texture (most themes): nothing to draw. */}
      {theme.texture > 0 && <div className="background-grain" style={{ backgroundImage: grain(), opacity: theme.texture * 0.35 }} />}
    </div>
  )
}

/** Placeholder card under the web view: provides the shadow, and the empty state when no tab is open. */
function ContentCard({ tab, isPrivate, quiet }: { tab: Tab | null; isPrivate: boolean; quiet: boolean }): React.JSX.Element {
  return (
    <>
      <div className={cx('content-card', quiet && 'quiet')}>
        {!tab && isPrivate && (
          <div className="empty-state private">
            <div className="private-mark">
              <IconPrivate size={34} />
            </div>
            <div className="private-title">You're browsing privately</div>
            <p className="private-text">
              Zepper won't save your history, and this window's cookies, site data and permissions are erased when you close it. Files you
              download stay on {YOUR_COMPUTER}, and ads and trackers are still blocked.
            </p>
            <div className="empty-hint">
              Press <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd>
              <kbd>T</kbd> to search or enter an address
            </div>
          </div>
        )}
        {!tab && !isPrivate && (
          <div className="empty-state">
            <img className="empty-logo" src={logo} alt="Zepper" draggable={false} />
            <div className="empty-hint">
              Press <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd>
              <kbd>T</kbd> to search or enter an address
            </div>
          </div>
        )}
      </div>
      <LoadingBar tab={tab} />
    </>
  )
}

/** How far each tab's page has loaded (0–1), as the main process tells it (load-progress.ts). */
const loadProgress = new Map<string, number>()
const progressListeners = new Set<() => void>()
zepper.onEvent((event) => {
  if (event.type !== 'tab.progress') return
  loadProgress.set(event.tabId, event.progress)
  for (const listener of progressListeners) listener()
})
const onProgress = (listener: () => void): (() => void) => {
  progressListeners.add(listener)
  return () => progressListeners.delete(listener)
}

/** The bar above the page while it loads: it fills as the page does, shows full for a moment once it's done, then goes. */
function LoadingBar({ tab }: { tab: Tab | null | undefined }): React.JSX.Element {
  const id = tab?.id
  const loading = !!tab?.loading
  const progress = useSyncExternalStore(onProgress, () => (id ? (loadProgress.get(id) ?? 0) : 0))
  // Just done (on the same tab, not another one that isn't loading): full for a moment.
  const [before, setBefore] = useState({ id, loading })
  const [finishing, setFinishing] = useState(false)
  if (before.id !== id || before.loading !== loading) {
    setBefore({ id, loading })
    setFinishing(before.id === id && before.loading && !loading)
  }
  useEffect(() => {
    if (!finishing) return
    const timer = setTimeout(() => setFinishing(false), 250)
    return () => clearTimeout(timer)
  }, [finishing])
  const shown = loading || finishing
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          className="loading-pill"
          role="progressbar"
          aria-label="Loading"
          aria-valuenow={Math.round((loading ? progress : 1) * 100)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
          transition={{ duration: 0.2 }}
        >
          <div className="loading-pill-fill" style={{ width: `${(loading ? progress : 1) * 100}%` }} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Split view: a card (shadow + focus ring) under each pane, and draggable dividers in the gaps. */
function SplitPanes({ snapshot }: { snapshot: Snapshot }): React.JSX.Element | null {
  const split = snapshot.splits.find((s) => snapshot.activeTabId && s.tabIds.includes(snapshot.activeTabId))
  const frame = useRef(0)
  if (!split) return null
  const panes = snapshot.panes
  const activeTab = snapshot.tabs.find((t) => t.id === snapshot.activeTabId)

  const sendSizes = (sizes: number[]): void => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => zepper.send({ type: 'split.resize', splitId: split.id, sizes }))
  }

  const dividers: { key: string; rect: Rect; axis: 'x' | 'y'; onMove: (pointer: number) => void }[] = []
  if (split.layout === 'grid' && panes.length >= 3) {
    const left = panes[0].rect
    const right = panes[2].rect
    const top = Math.min(left.y, right.y)
    const bottom = Math.max(panes[1].rect.y + panes[1].rect.height, right.y + right.height)
    const span = right.x + right.width - left.x - (right.x - left.x - left.width)
    dividers.push({
      key: 'grid',
      axis: 'x',
      rect: { x: left.x + left.width, y: top, width: right.x - left.x - left.width, height: bottom - top },
      onMove: (pointer) => sendSizes([Math.min(0.8, Math.max(0.2, (pointer - left.x) / span))])
    })
  } else {
    const vertical = split.layout === 'vertical'
    const first = panes[0].rect
    const last = panes[panes.length - 1].rect
    const gap = vertical ? panes[1].rect.y - first.y - first.height : panes[1].rect.x - first.x - first.width
    const start = vertical ? first.y : first.x
    const total = (vertical ? last.y + last.height : last.x + last.width) - start - gap * (panes.length - 1)
    const sum = split.sizes.reduce((a, c) => a + c, 0) || 1
    const sizes = split.sizes.length === panes.length ? split.sizes.map((v) => v / sum) : panes.map(() => 1 / panes.length)
    for (let i = 0; i < panes.length - 1; i++) {
      const a = panes[i].rect
      dividers.push({
        key: `d${i}`,
        axis: vertical ? 'y' : 'x',
        rect: vertical
          ? { x: a.x, y: a.y + a.height, width: a.width, height: gap }
          : { x: a.x + a.width, y: a.y, width: gap, height: a.height },
        onMove: (pointer) => {
          const before = sizes.slice(0, i).reduce((acc, v) => acc + v, 0)
          const pair = sizes[i] + sizes[i + 1]
          const position = (pointer - start - gap * i) / total - before
          const next = [...sizes]
          next[i] = Math.min(pair - 0.1, Math.max(0.1, position))
          next[i + 1] = pair - next[i]
          sendSizes(next)
        }
      })
    }
  }

  return (
    <>
      {panes.map((pane) => (
        <div
          key={pane.tabId}
          className={`content-card pane${pane.tabId === snapshot.activeTabId ? ' focused' : ''}`}
          style={{ left: pane.rect.x, top: pane.rect.y, width: pane.rect.width, height: pane.rect.height, right: 'auto', bottom: 'auto' }}
        />
      ))}
      {dividers.map((d) => (
        <div
          key={d.key}
          className={`split-divider-handle ${d.axis}`}
          style={{ left: d.rect.x, top: d.rect.y, width: d.rect.width, height: d.rect.height }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.dataset.dragging = 'true'
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) d.onMove(d.axis === 'x' ? e.clientX : e.clientY)
          }}
          onPointerUp={(e) => {
            e.currentTarget.releasePointerCapture(e.pointerId)
            delete e.currentTarget.dataset.dragging
          }}
        />
      ))}
      <LoadingBar tab={activeTab} />
    </>
  )
}
