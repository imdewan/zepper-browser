import type { Session, WebContents } from 'electron'

/**
 * How much of a page has loaded, for the bar above it, as Safari and Chrome work it out: a tenth as it
 * starts (creeping on while the site takes its time to answer), a third once the site answers, then the
 * share of the page's requests (scripts, styles, images, data) that have finished. Never less than 60%
 * once the page is parsed, nor 90% once it has loaded, and all of it when it stops. It only goes forward.
 */
interface Load {
  /** Requests the page made since it started loading, by id: only those count when they finish. */
  requests: Set<number>
  finished: number
  floor: number
  value: number
  /** The last value sent. */
  sent: number
  timer: NodeJS.Timeout | null
}

const STARTED = 0.1
const ANSWERED = 0.3
const PARSED = 0.6
const LOADED = 0.9
/** Short of done while requests are still out. */
const MOST = 0.95
const TICK = 100

const loads = new Map<number, Load>()

/** Counts each page's requests, in a session (one listener per event, so once per session). */
export function attachLoadProgress(session: Session): void {
  session.webRequest.onSendHeaders((details) => {
    if (details.resourceType === 'mainFrame' || details.webContentsId === undefined) return
    loads.get(details.webContentsId)?.requests.add(details.id)
  })
  const done = (details: { id: number; webContentsId?: number }): void => {
    const load = details.webContentsId === undefined ? undefined : loads.get(details.webContentsId)
    if (load?.requests.has(details.id)) load.finished++
  }
  session.webRequest.onCompleted(done)
  session.webRequest.onErrorOccurred(done)
}

/** Tells `listener` how far the page has loaded (0–1) as it loads; returns a way to stop. */
export function watchLoadProgress(wc: WebContents, listener: (progress: number) => void): () => void {
  const id = wc.id
  const send = (load: Load): void => {
    if (load.value - load.sent < 0.01 && load.value < 1) return
    load.sent = load.value
    listener(load.value)
  }
  const stopTicking = (load: Load): void => {
    if (load.timer) clearInterval(load.timer)
    load.timer = null
  }
  const tick = (): void => {
    const load = loads.get(id)
    if (!load) return
    const share = load.floor >= ANSWERED && load.requests.size > 0 ? load.finished / load.requests.size : 0
    const measured = load.floor >= ANSWERED ? ANSWERED + (MOST - ANSWERED) * share : load.floor
    let value = Math.max(load.value, load.floor, Math.min(MOST, measured))
    // Waiting for the site to answer: on towards a third, so a slow site doesn't look stuck.
    if (load.floor < ANSWERED) value += (ANSWERED * 0.85 - value) * 0.06
    load.value = Math.min(MOST, value)
    send(load)
  }
  const raise = (floor: number): void => {
    const load = loads.get(id)
    if (!load || load.floor >= floor) return
    load.floor = floor
    tick()
  }
  const onStart = (): void => {
    const before = loads.get(id)
    if (before) stopTicking(before)
    const load: Load = { requests: new Set(), finished: 0, floor: STARTED, value: STARTED, sent: 0, timer: null }
    loads.set(id, load)
    send(load)
    load.timer = setInterval(tick, TICK)
  }
  const onNavigate = (): void => raise(ANSWERED)
  const onParsed = (): void => raise(PARSED)
  const onLoaded = (): void => raise(LOADED)
  const onStop = (): void => {
    const load = loads.get(id)
    if (!load) return
    stopTicking(load)
    load.value = 1
    send(load)
    loads.delete(id)
  }
  const stop = (): void => {
    wc.removeListener('did-start-loading', onStart)
    wc.removeListener('did-navigate', onNavigate)
    wc.removeListener('dom-ready', onParsed)
    wc.removeListener('did-finish-load', onLoaded)
    wc.removeListener('did-stop-loading', onStop)
    const load = loads.get(id)
    if (load) stopTicking(load)
    loads.delete(id)
  }
  wc.on('did-start-loading', onStart)
  wc.on('did-navigate', onNavigate)
  wc.on('dom-ready', onParsed)
  wc.on('did-finish-load', onLoaded)
  wc.on('did-stop-loading', onStop)
  wc.once('destroyed', stop)
  // Already loading (a tab moved from another window, say): from here.
  if (wc.isLoading()) onStart()
  return stop
}
