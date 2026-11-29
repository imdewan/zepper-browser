import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Circle,
  ExternalLink,
  Highlighter,
  ImagePlus,
  Maximize,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Square,
  Type,
  Undo2,
  type LucideIcon
} from 'lucide-react'
import { EASEL_ASSET_SCHEME, type EaselItem, type EaselRect, type EaselReplies, type EaselRequest } from '@shared/types'
import { arrowPath, boundsOf, intersects, moved, normalized, resized, strokePath, unionOf } from './geometry'

declare global {
  interface Window {
    easel: {
      platform: string
      request<T extends EaselRequest>(request: T): Promise<EaselReplies[T['type']]>
      /** The easel changed elsewhere (a capture added to it, another window's tab): its items now. */
      onUpdate(callback: (items: EaselItem[]) => void): () => void
    }
  }
}

type Tool = 'select' | 'pen' | 'highlighter' | 'text' | 'rect' | 'ellipse' | 'arrow'
type Point = { x: number; y: number }
type View = { x: number; y: number; zoom: number }

const TOOLS: { id: Tool; label: string; key: string; Icon: LucideIcon }[] = [
  { id: 'select', label: 'Select', key: 'V', Icon: MousePointer2 },
  { id: 'pen', label: 'Pen', key: 'P', Icon: Pencil },
  { id: 'highlighter', label: 'Highlighter', key: 'H', Icon: Highlighter },
  { id: 'text', label: 'Text', key: 'T', Icon: Type },
  { id: 'rect', label: 'Rectangle', key: 'R', Icon: Square },
  { id: 'ellipse', label: 'Ellipse', key: 'O', Icon: Circle },
  { id: 'arrow', label: 'Arrow', key: 'A', Icon: MoveUpRight }
]
const COLORS = ['#1d1d1f', '#0a84ff', '#ff3b30', '#34c759', '#ff9f0a', '#af52de']
const SIZES = [2, 4, 8]
const TEXT_SIZE: Record<number, number> = { 2: 16, 4: 22, 8: 34 }
const CLIPBOARD_TYPE = 'application/x-zepper-easel'
const MIN_ZOOM = 0.1
const MAX_ZOOM = 8
const isMac = window.easel.platform === 'darwin'

const request = window.easel.request
const assetUrl = (easelId: string, asset: string): string => `${EASEL_ASSET_SCHEME}://${easelId}/${asset}`
const uid = (): string => crypto.randomUUID()
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

function timeSince(at: number): string {
  const minutes = Math.round((at - Date.now()) / 60_000)
  if (Math.abs(minutes) < 60) return ago.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return ago.format(hours, 'hour')
  return ago.format(Math.round(hours / 24), 'day')
}

type Gesture =
  | { kind: 'pan'; start: Point; view: View }
  | { kind: 'draw'; item: Extract<EaselItem, { kind: 'stroke' }> }
  | { kind: 'shape'; item: Extract<EaselItem, { kind: 'shape' }> }
  | { kind: 'move'; start: Point; base: EaselItem[]; ids: Set<string>; moved: boolean }
  | { kind: 'resize'; start: Point; base: EaselItem[]; ids: Set<string>; from: EaselRect; keepRatio: boolean }
  | { kind: 'marquee'; start: Point; rect: EaselRect; additive: Set<string> }

/** A view that shows `box`, at most at `maxZoom`, in the middle of the window. */
function viewOf(box: EaselRect, maxZoom: number): View {
  const zoom = clamp(Math.min((innerWidth - 160) / box.width, (innerHeight - 200) / box.height, maxZoom), MIN_ZOOM, MAX_ZOOM)
  return { zoom, x: innerWidth / 2 - (box.x + box.width / 2) * zoom, y: innerHeight / 2 - (box.y + box.height / 2) * zoom }
}

/**
 * An Easel, as in Arc: a canvas of your own to draw on, type on, and put shapes, images and captures of
 * pages on, saved as you go. Two fingers (or Space and drag) move around it; pinch or ⌘-scroll zooms.
 */
export function Easel({ id }: { id: string }): React.JSX.Element {
  const [loaded, setLoaded] = useState<'loading' | 'missing' | 'ready'>('loading')
  const [name, setName] = useState('')
  const [items, setItems] = useState<EaselItem[]>([])
  const itemsRef = useRef<EaselItem[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState(COLORS[0])
  const [size, setSize] = useState(SIZES[1])
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const viewRef = useRef(view)
  viewRef.current = view
  const [preview, setPreview] = useState<EaselItem | null>(null)
  const [marquee, setMarquee] = useState<EaselRect | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState<string | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const past = useRef<EaselItem[][]>([])
  const future = useRef<EaselItem[][]>([])
  const saveTimer = useRef<number | null>(null)
  const surface = useRef<SVGSVGElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const show = useCallback((next: EaselItem[]) => {
    itemsRef.current = next
    setItems(next)
  }, [])
  const save = useCallback(
    (next: EaselItem[]) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null
        void request({ type: 'save', id, items: next })
      }, 300)
    },
    [id]
  )
  /** A change you can undo. */
  const commit = useCallback(
    (next: EaselItem[]) => {
      past.current.push(itemsRef.current)
      if (past.current.length > 200) past.current.shift()
      future.current = []
      show(next)
      save(next)
    },
    [save, show]
  )
  const undo = (): void => {
    const previous = past.current.pop()
    if (!previous) return
    future.current.push(itemsRef.current)
    show(previous)
    save(previous)
    setSelected(new Set())
  }
  const redo = (): void => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(itemsRef.current)
    show(next)
    save(next)
    setSelected(new Set())
  }

  // Opening: its items, with everything on it in view.
  useEffect(() => {
    void request({ type: 'load', id }).then((easel) => {
      if (!easel) return setLoaded('missing')
      setName(easel.name)
      document.title = easel.name
      show(easel.items)
      setLoaded('ready')
      const box = unionOf(easel.items.map(boundsOf))
      if (box) setView(viewOf(box, 1))
    })
    return window.easel.onUpdate((next) => {
      if (gesture.current) return
      const known = new Set(itemsRef.current.map((item) => item.id))
      past.current.push(itemsRef.current)
      show(next)
      // Something added elsewhere (a capture): selected, and brought into view if it's out of it.
      const fresh = next.filter((item) => !known.has(item.id))
      const added = unionOf(fresh.map(boundsOf))
      if (!added) return
      setSelected(new Set(fresh.map((item) => item.id)))
      setView((v) => {
        const left = added.x * v.zoom + v.x
        const top = added.y * v.zoom + v.y
        const inView = left >= 0 && top >= 0 && left + added.width * v.zoom <= innerWidth && top + added.height * v.zoom <= innerHeight - 80
        return inView ? v : viewOf(added, v.zoom)
      })
    })
  }, [id, show])
  // Saved before the page goes (closing the tab, quitting).
  useEffect(() => {
    const flush = (): void => {
      if (saveTimer.current) void request({ type: 'save', id, items: itemsRef.current })
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [id])

  const toWorld = (clientX: number, clientY: number): Point => {
    const v = viewRef.current
    return { x: (clientX - v.x) / v.zoom, y: (clientY - v.y) / v.zoom }
  }
  const viewCenter = (): Point => toWorld(innerWidth / 2, innerHeight / 2)
  const zoomAt = (zoom: number, at: Point = { x: innerWidth / 2, y: innerHeight / 2 }): void => {
    setView((v) => {
      const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
      return { zoom: next, x: at.x - ((at.x - v.x) / v.zoom) * next, y: at.y - ((at.y - v.y) / v.zoom) * next }
    })
  }
  const fit = (): void => {
    const box = unionOf(itemsRef.current.map(boundsOf))
    setView(box ? viewOf(box, 2) : { x: innerWidth / 2, y: innerHeight / 2, zoom: 1 })
  }

  const selection = items.filter((item) => selected.has(item.id))
  const selectionBox = unionOf(selection.map(boundsOf))
  const single = selection.length === 1 ? selection[0] : null

  // Text's height follows its words (as it wraps at its width): kept on the item for selecting it.
  const measured = useCallback(
    (textId: string, height: number) => {
      const item = itemsRef.current.find((i) => i.id === textId)
      if (!item || item.kind !== 'text' || Math.abs(item.height - height) <= 1) return
      const next = itemsRef.current.map((i) => (i.id === textId ? { ...item, height } : i))
      show(next)
      save(next)
    },
    [save, show]
  )

  // ---- Adding things ---------------------------------------------------------------------------

  const addImages = async (files: File[], at?: Point): Promise<void> => {
    const center = at ?? viewCenter()
    const added: EaselItem[] = []
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      const image = await request({ type: 'addImage', id, bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type })
      if (!image) continue
      const scale = Math.min(1, 480 / image.width)
      const width = image.width * scale
      const height = image.height * scale
      const offset = added.length * 24
      added.push({
        id: uid(),
        kind: 'image',
        asset: image.asset,
        x: center.x - width / 2 + offset,
        y: center.y - height / 2 + offset,
        width,
        height
      })
    }
    if (added.length === 0) return
    commit([...itemsRef.current, ...added])
    setSelected(new Set(added.map((item) => item.id)))
    setTool('select')
  }

  const newText = (text: string, at: Point): EaselItem => ({
    id: uid(),
    kind: 'text',
    text,
    color,
    size: TEXT_SIZE[size] ?? 22,
    x: at.x,
    y: at.y,
    width: 320,
    height: 32
  })

  const addText = (text: string, at: Point): void => {
    const item = newText(text, at)
    commit([...itemsRef.current, item])
    setSelected(new Set([item.id]))
  }

  /** A new text where you clicked, to type into. */
  const startText = (at: Point): void => {
    const item = newText('', { x: at.x, y: at.y - 14 })
    show([...itemsRef.current, item])
    setSelected(new Set([item.id]))
    setEditing(item.id)
  }

  const remove = (ids: Set<string>): void => {
    if (ids.size === 0) return
    commit(itemsRef.current.filter((item) => !ids.has(item.id)))
    setSelected(new Set())
  }

  const paste = (list: EaselItem[]): void => {
    const box = unionOf(list.map(boundsOf))
    if (!box) return
    const center = viewCenter()
    const copies = list.map((item) => ({ ...moved(item, center.x - box.x - box.width / 2, center.y - box.y - box.height / 2), id: uid() }))
    commit([...itemsRef.current, ...copies])
    setSelected(new Set(copies.map((item) => item.id)))
    setTool('select')
  }

  const refresh = async (item: EaselItem): Promise<void> => {
    if (item.kind !== 'capture') return
    setRefreshing(item.id)
    setNotice(null)
    const reply = await request({ type: 'refresh', id, itemId: item.id })
    setRefreshing(null)
    if (!reply) return
    if ('error' in reply) return setNotice(reply.error)
    commit(itemsRef.current.map((existing) => (existing.id === item.id ? reply : existing)))
  }

  // ---- Pointer ---------------------------------------------------------------------------------

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (editing) return
    const point = toWorld(e.clientX, e.clientY)
    const target = e.target as Element
    surface.current?.setPointerCapture(e.pointerId)
    if (e.button === 1 || spaceHeld) {
      gesture.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, view: viewRef.current }
      return
    }
    if (e.button !== 0) return
    if (tool === 'pen' || tool === 'highlighter') {
      const highlighter = tool === 'highlighter'
      const item: EaselItem = {
        id: uid(),
        kind: 'stroke',
        points: [point.x, point.y],
        color,
        size: highlighter ? size * 4 : size,
        highlighter
      }
      gesture.current = { kind: 'draw', item }
      setPreview(item)
      return
    }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'arrow') {
      const item: EaselItem = { id: uid(), kind: 'shape', shape: tool, color, size, x: point.x, y: point.y, width: 0, height: 0 }
      gesture.current = { kind: 'shape', item }
      setPreview(item)
      return
    }
    const hit = target.closest('[data-id]')?.getAttribute('data-id') ?? null
    if (tool === 'text') {
      const existing = itemsRef.current.find((item) => item.id === hit && item.kind === 'text')
      if (existing) return setEditing(existing.id)
      return startText(point)
    }
    // Select: a corner handle resizes, an item moves (with the rest of the selection), the canvas starts a box.
    if (target.closest('[data-handle]') && selectionBox) {
      const ids = new Set(selected)
      const ratio = selection.length === 1 && (selection[0].kind === 'image' || selection[0].kind === 'capture')
      gesture.current = { kind: 'resize', start: point, base: itemsRef.current, ids, from: selectionBox, keepRatio: ratio }
      return
    }
    if (hit) {
      const ids = selected.has(hit) ? new Set(selected) : e.shiftKey ? new Set([...selected, hit]) : new Set([hit])
      setSelected(ids)
      gesture.current = { kind: 'move', start: point, base: itemsRef.current, ids, moved: false }
      return
    }
    const additive = e.shiftKey ? new Set(selected) : new Set<string>()
    if (!e.shiftKey) setSelected(new Set())
    gesture.current = { kind: 'marquee', start: point, rect: { ...point, width: 0, height: 0 }, additive }
  }

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>): void => {
    const g = gesture.current
    if (!g) return
    if (g.kind === 'pan') {
      setView({ ...g.view, x: g.view.x + e.clientX - g.start.x, y: g.view.y + e.clientY - g.start.y })
      return
    }
    const point = toWorld(e.clientX, e.clientY)
    if (g.kind === 'draw') {
      const points = g.item.points
      const lastX = points[points.length - 2]
      const lastY = points[points.length - 1]
      // Points closer than a pixel or so add nothing but weight.
      if (Math.hypot(point.x - lastX, point.y - lastY) * viewRef.current.zoom < 1.5) return
      g.item = { ...g.item, points: [...points, Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10] }
      setPreview(g.item)
    } else if (g.kind === 'shape') {
      let width = point.x - g.item.x
      let height = point.y - g.item.y
      // Shift: a square, a circle, or an arrow along 45°.
      if (e.shiftKey && g.item.shape !== 'arrow') {
        const side = Math.max(Math.abs(width), Math.abs(height))
        width = Math.sign(width || 1) * side
        height = Math.sign(height || 1) * side
      } else if (e.shiftKey) {
        const angle = Math.round(Math.atan2(height, width) / (Math.PI / 4)) * (Math.PI / 4)
        const length = Math.hypot(width, height)
        width = Math.cos(angle) * length
        height = Math.sin(angle) * length
      }
      g.item = { ...g.item, width, height }
      setPreview(g.item)
    } else if (g.kind === 'move') {
      const dx = point.x - g.start.x
      const dy = point.y - g.start.y
      if (!g.moved && Math.hypot(dx, dy) * viewRef.current.zoom < 3) return
      g.moved = true
      show(g.base.map((item) => (g.ids.has(item.id) ? moved(item, dx, dy) : item)))
    } else if (g.kind === 'resize') {
      let width = Math.max(8, g.from.width + point.x - g.start.x)
      let height = Math.max(8, g.from.height + point.y - g.start.y)
      if (g.keepRatio || e.shiftKey) {
        const scale = Math.max(width / g.from.width, height / g.from.height)
        width = g.from.width * scale
        height = g.from.height * scale
      }
      const to = { x: g.from.x, y: g.from.y, width, height }
      show(g.base.map((item) => (g.ids.has(item.id) ? resized(item, g.from, to) : item)))
    } else if (g.kind === 'marquee') {
      g.rect = normalized({ x: g.start.x, y: g.start.y, width: point.x - g.start.x, height: point.y - g.start.y })
      setMarquee(g.rect)
      const inside = itemsRef.current.filter((item) => intersects(boundsOf(item), g.rect)).map((item) => item.id)
      setSelected(new Set([...g.additive, ...inside]))
    }
  }

  const onPointerUp = (): void => {
    const g = gesture.current
    gesture.current = null
    setPreview(null)
    setMarquee(null)
    if (!g) return
    if (g.kind === 'draw') commit([...itemsRef.current, g.item])
    else if (g.kind === 'shape') {
      const item = g.item.shape === 'arrow' ? g.item : { ...g.item, ...normalized(g.item) }
      // A click without a drag: a shape of a usable size where you clicked.
      const tiny = Math.hypot(item.width, item.height) < 4
      const placed = tiny ? { ...item, width: item.shape === 'arrow' ? 120 : 160, height: item.shape === 'arrow' ? 0 : 110 } : item
      commit([...itemsRef.current, placed])
    } else if ((g.kind === 'move' && g.moved) || g.kind === 'resize') {
      const next = itemsRef.current
      show(g.base)
      commit(next)
    }
  }

  const onWheel = (e: React.WheelEvent): void => {
    // Pinching (which arrives as ⌃-scroll) or ⌘-scrolling zooms around the pointer; scrolling moves around.
    if (e.ctrlKey || e.metaKey) zoomAt(viewRef.current.zoom * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY })
    else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
  }

  const onDoubleClick = (e: React.MouseEvent): void => {
    const hit = (e.target as Element).closest('[data-id]')?.getAttribute('data-id')
    const item = itemsRef.current.find((i) => i.id === hit)
    if (item?.kind === 'text') setEditing(item.id)
    else if (item?.kind === 'capture' && item.source) void request({ type: 'openUrl', url: item.source.url })
    else if (!item && tool === 'select') startText(toWorld(e.clientX, e.clientY))
  }

  // ---- Keys, clipboard, dropping ---------------------------------------------------------------

  useEffect(() => {
    const typing = (): boolean => {
      const el = document.activeElement
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === ' ' && !typing()) {
        setSpaceHeld(e.type === 'keydown')
        e.preventDefault()
        return
      }
      if (e.type !== 'keydown' || typing()) return
      const command = isMac ? e.metaKey : e.ctrlKey
      const key = e.key.toLowerCase()
      if (command && key === 'z') {
        e.preventDefault()
        return e.shiftKey ? redo() : undo()
      }
      if (command && key === 'y') return void (e.preventDefault(), redo())
      if (command && key === 'a') {
        e.preventDefault()
        setTool('select')
        return setSelected(new Set(itemsRef.current.map((item) => item.id)))
      }
      if (command && key === 'd' && selected.size) {
        e.preventDefault()
        const copies = itemsRef.current.filter((item) => selected.has(item.id)).map((item) => ({ ...moved(item, 20, 20), id: uid() }))
        commit([...itemsRef.current, ...copies])
        return setSelected(new Set(copies.map((item) => item.id)))
      }
      if (command && (key === '=' || key === '+')) return void (e.preventDefault(), zoomAt(viewRef.current.zoom * 1.25))
      if (command && key === '-') return void (e.preventDefault(), zoomAt(viewRef.current.zoom / 1.25))
      if (command && key === '0') return void (e.preventDefault(), zoomAt(1))
      if (command || e.altKey) return
      if ((e.key === 'Backspace' || e.key === 'Delete') && selected.size) return void (e.preventDefault(), remove(selected))
      if (e.key === 'Escape') {
        setSelected(new Set())
        return setTool('select')
      }
      if (e.key.startsWith('Arrow') && selected.size) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        return commit(itemsRef.current.map((item) => (selected.has(item.id) ? moved(item, dx, dy) : item)))
      }
      const picked = TOOLS.find((t) => t.key.toLowerCase() === key)
      if (picked) {
        setTool(picked.id)
        if (picked.id !== 'select') setSelected(new Set())
      } else if (key === 'i') fileInput.current?.click()
    }
    const onCopy = (e: ClipboardEvent): void => {
      if (typing() || selected.size === 0) return
      const list = itemsRef.current.filter((item) => selected.has(item.id))
      e.clipboardData?.setData(CLIPBOARD_TYPE, JSON.stringify(list))
      e.clipboardData?.setData('text/plain', list.flatMap((item) => (item.kind === 'text' ? [item.text] : [])).join('\n\n'))
      e.preventDefault()
      if (e.type === 'cut') remove(selected)
    }
    const onPaste = (e: ClipboardEvent): void => {
      if (typing() || !e.clipboardData) return
      e.preventDefault()
      const own = e.clipboardData.getData(CLIPBOARD_TYPE)
      if (own) {
        try {
          return paste(JSON.parse(own) as EaselItem[])
        } catch {
          // Not ours after all.
        }
      }
      const files = [...e.clipboardData.files]
      if (files.length) return void addImages(files)
      const text = e.clipboardData.getData('text/plain').trim()
      if (text) addText(text, viewCenter())
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('copy', onCopy)
    window.addEventListener('cut', onCopy)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('cut', onCopy)
      window.removeEventListener('paste', onPaste)
    }
  })

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    const at = toWorld(e.clientX, e.clientY)
    const files = [...e.dataTransfer.files]
    if (files.length) return void addImages(files, at)
    const text = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).trim()
    if (text) addText(text, at)
  }

  const finishEditing = (text: string): void => {
    const editedId = editing
    setEditing(null)
    const existing = itemsRef.current.find((item) => item.id === editedId)
    if (!existing || existing.kind !== 'text') return
    if (!text.trim()) {
      // A new text left empty goes, as if never there; an emptied one is deleted (and can come back).
      const without = itemsRef.current.filter((item) => item.id !== editedId)
      if (existing.text) commit(without)
      else show(without)
      setSelected(new Set())
      return
    }
    if (text === existing.text) return
    // A new text (never committed) is one change, from before it was there.
    if (!existing.text) {
      past.current.push(itemsRef.current.filter((item) => item.id !== editedId))
      future.current = []
      const next = itemsRef.current.map((item) => (item.id === editedId ? { ...existing, text } : item))
      show(next)
      save(next)
      return
    }
    commit(itemsRef.current.map((item) => (item.id === editedId ? { ...existing, text } : item)))
  }

  if (loaded === 'missing') {
    return (
      <div className="easel-missing">
        <h1>This Easel is gone</h1>
        <p>It was deleted, or it’s from another computer. Close this tab, or start a new Easel from File › New Easel.</p>
      </div>
    )
  }

  const editingItem = items.find((item) => item.id === editing && item.kind === 'text') as Extract<EaselItem, { kind: 'text' }> | undefined
  const handleSize = 10 / view.zoom
  const cursor = spaceHeld ? 'grab' : tool === 'text' ? 'text' : tool === 'select' ? 'default' : 'crosshair'

  return (
    <div className="easel" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <svg
        ref={surface}
        className="easel-surface"
        style={{ cursor, backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {items.map((item) => (
            <ItemView key={item.id} item={item} easelId={id} hidden={item.id === editing} onMeasure={measured} />
          ))}
          {preview && <ItemView item={preview} easelId={id} hidden={false} onMeasure={measured} />}
          {selectionBox && !editing && (
            <g className="easel-selection">
              <rect
                x={selectionBox.x - 4 / view.zoom}
                y={selectionBox.y - 4 / view.zoom}
                width={selectionBox.width + 8 / view.zoom}
                height={selectionBox.height + 8 / view.zoom}
                vectorEffect="non-scaling-stroke"
              />
              {tool === 'select' && (
                <rect
                  data-handle="resize"
                  className="easel-handle"
                  x={selectionBox.x + selectionBox.width + 4 / view.zoom - handleSize / 2}
                  y={selectionBox.y + selectionBox.height + 4 / view.zoom - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  rx={2 / view.zoom}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )}
          {marquee && (
            <rect
              className="easel-marquee"
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
      </svg>

      {editingItem && (
        <TextEditor
          item={editingItem}
          view={view}
          onDone={finishEditing}
          onResize={(height) => show(itemsRef.current.map((item) => (item.id === editingItem.id ? { ...editingItem, height } : item)))}
        />
      )}

      {single?.kind === 'capture' && !editing && selectionBox && (
        <div
          className="easel-capture-bar"
          style={{ left: Math.max(12, selectionBox.x * view.zoom + view.x), top: Math.max(56, selectionBox.y * view.zoom + view.y - 44) }}
        >
          {single.source ? (
            <>
              <span className="easel-capture-from" title={single.source.url}>
                {hostOf(single.source.url)} · {timeSince(single.capturedAt)}
              </span>
              <button
                disabled={refreshing === single.id}
                onClick={() => void refresh(single)}
                title="Take this capture again, as the page is now"
              >
                <RefreshCw size={13} className={refreshing === single.id ? 'spinning' : undefined} />
                {refreshing === single.id ? 'Refreshing…' : 'Refresh'}
              </button>
              <button title="Open the page it’s from" onClick={() => void request({ type: 'openUrl', url: single.source!.url })}>
                <ExternalLink size={13} /> Open Page
              </button>
            </>
          ) : (
            <span className="easel-capture-from">A capture of a whole page</span>
          )}
        </div>
      )}

      <input
        className="easel-name"
        value={name}
        spellCheck={false}
        aria-label="Easel name"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim() || 'Untitled Easel'
          setName(next)
          document.title = next
          void request({ type: 'rename', id, name: next })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
        }}
      />

      {loaded === 'ready' && items.length === 0 && !preview && (
        <div className="easel-empty">
          <p>Draw, type, or paste or drop an image.</p>
          <p>Capture part of a page with {isMac ? '⇧⌘2' : 'Ctrl+Shift+2'}, then choose Add to Easel.</p>
        </div>
      )}

      {notice && (
        <div className="easel-notice" role="status" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}

      <div className="easel-toolbar" role="toolbar" aria-label="Easel tools">
        {TOOLS.map(({ id: toolId, label, key, Icon }) => (
          <button
            key={toolId}
            className={tool === toolId ? 'active' : undefined}
            title={`${label} (${key})`}
            aria-pressed={tool === toolId}
            onClick={() => {
              setTool(toolId)
              if (toolId !== 'select') setSelected(new Set())
            }}
          >
            <Icon size={16} strokeWidth={2} />
          </button>
        ))}
        <button title="Image (I)" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={16} strokeWidth={2} />
        </button>
        <span className="easel-divider" />
        {COLORS.map((swatch) => (
          <button
            key={swatch}
            className={`easel-swatch${color === swatch ? ' active' : ''}`}
            title="Colour"
            aria-pressed={color === swatch}
            onClick={() => {
              setColor(swatch)
              if (selection.length) {
                commit(itemsRef.current.map((item) => (selected.has(item.id) && 'color' in item ? { ...item, color: swatch } : item)))
              }
            }}
          >
            <span style={{ background: swatch }} />
          </button>
        ))}
        <span className="easel-divider" />
        {SIZES.map((option) => (
          <button
            key={option}
            className={`easel-size${size === option ? ' active' : ''}`}
            title={option === 2 ? 'Thin' : option === 4 ? 'Medium' : 'Thick'}
            aria-pressed={size === option}
            onClick={() => setSize(option)}
          >
            <span style={{ width: option + 3, height: option + 3 }} />
          </button>
        ))}
        <span className="easel-divider" />
        <button title={`Undo (${isMac ? '⌘Z' : 'Ctrl+Z'})`} onClick={undo}>
          <Undo2 size={16} strokeWidth={2} />
        </button>
        <button title={`Redo (${isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z'})`} onClick={redo}>
          <Redo2 size={16} strokeWidth={2} />
        </button>
      </div>

      <div className="easel-zoom">
        <button title="Zoom Out" onClick={() => zoomAt(view.zoom / 1.25)}>
          <Minus size={14} />
        </button>
        <button className="easel-zoom-level" title="Actual Size" onClick={() => zoomAt(1)}>
          {Math.round(view.zoom * 100)}%
        </button>
        <button title="Zoom In" onClick={() => zoomAt(view.zoom * 1.25)}>
          <Plus size={14} />
        </button>
        <button title="Show Everything" onClick={fit}>
          <Maximize size={13} />
        </button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void addImages([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </div>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** One thing on the canvas. */
const ItemView = memo(function ItemView({
  item,
  easelId,
  hidden,
  onMeasure
}: {
  item: EaselItem
  easelId: string
  hidden: boolean
  /** A text's height, as it lays out. */
  onMeasure: (id: string, height: number) => void
}) {
  if (hidden) return null
  switch (item.kind) {
    case 'stroke':
      return (
        <g data-id={item.id} className={item.highlighter ? 'easel-highlight' : undefined}>
          {/* A wider invisible stroke under it, so a thin line is easy to pick. */}
          <path d={strokePath(item.points)} className="easel-hit" strokeWidth={Math.max(item.size, 1) + 12} />
          <path
            d={strokePath(item.points)}
            fill="none"
            stroke={item.color}
            strokeWidth={item.size}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={item.highlighter ? 0.35 : 1}
          />
        </g>
      )
    case 'shape': {
      const box = normalized(item)
      const common = {
        fill: 'none',
        stroke: item.color,
        strokeWidth: item.size,
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const
      }
      return (
        <g data-id={item.id}>
          {item.shape === 'arrow' ? (
            <>
              <path d={arrowPath(item)} className="easel-hit" strokeWidth={item.size + 12} />
              <path d={arrowPath(item)} {...common} />
            </>
          ) : item.shape === 'ellipse' ? (
            <ellipse
              cx={box.x + box.width / 2}
              cy={box.y + box.height / 2}
              rx={box.width / 2}
              ry={box.height / 2}
              {...common}
              className="easel-shape"
            />
          ) : (
            <rect
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              rx={Math.min(10, box.width / 6, box.height / 6)}
              {...common}
              className="easel-shape"
            />
          )}
        </g>
      )
    }
    case 'text':
      return (
        <foreignObject data-id={item.id} x={item.x} y={item.y} width={Math.max(1, item.width)} height={Math.max(item.height, 1)}>
          <div
            data-text={item.id}
            ref={(el) => {
              if (el) onMeasure(item.id, el.offsetHeight)
            }}
            className="easel-text"
            style={{ color: item.color, fontSize: item.size }}
          >
            {item.text}
          </div>
        </foreignObject>
      )
    case 'image':
    case 'capture':
      return (
        <g data-id={item.id}>
          <image
            href={assetUrl(easelId, item.asset)}
            x={item.x}
            y={item.y}
            width={Math.max(1, item.width)}
            height={Math.max(1, item.height)}
            preserveAspectRatio="none"
            className={item.kind === 'capture' ? 'easel-capture' : undefined}
          />
          {item.kind === 'capture' && (
            <rect x={item.x} y={item.y} width={item.width} height={item.height} className="easel-capture-edge" rx={6} />
          )}
        </g>
      )
  }
})

/** Typing into a text on the canvas: over it, at its size. Done when you click away (or press Esc). */
function TextEditor({
  item,
  view,
  onDone,
  onResize
}: {
  item: Extract<EaselItem, { kind: 'text' }>
  view: View
  onDone: (text: string) => void
  onResize: (height: number) => void
}): React.JSX.Element {
  const [text, setText] = useState(item.text)
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
    onResize(el.scrollHeight / view.zoom)
    // Measured as the text changes.
  }, [text])
  // Once the click that opened it is over (it would take the focus back).
  useEffect(() => {
    const timer = setTimeout(() => {
      field.current?.focus()
      field.current?.select()
    }, 0)
    return () => clearTimeout(timer)
  }, [])
  return (
    <textarea
      ref={field}
      className="easel-text-editor"
      value={text}
      spellCheck
      style={{
        left: item.x * view.zoom + view.x,
        top: item.y * view.zoom + view.y,
        width: item.width * view.zoom,
        fontSize: item.size * view.zoom,
        color: item.color
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(text)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.blur()
        e.stopPropagation()
      }}
    />
  )
}
