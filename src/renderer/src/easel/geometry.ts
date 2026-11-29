import type { EaselItem, EaselRect } from '@shared/types'

/** An item's bounds on the canvas (a stroke's and an arrow's from their points). */
export function boundsOf(item: EaselItem): EaselRect {
  if (item.kind === 'stroke') {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < item.points.length; i += 2) {
      minX = Math.min(minX, item.points[i])
      maxX = Math.max(maxX, item.points[i])
      minY = Math.min(minY, item.points[i + 1])
      maxY = Math.max(maxY, item.points[i + 1])
    }
    const pad = item.size / 2
    return { x: minX - pad, y: minY - pad, width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad }
  }
  return normalized(item)
}

/** A rectangle with its width and height made positive (an arrow drawn up and left has negative ones). */
export function normalized({ x, y, width, height }: EaselRect): EaselRect {
  return { x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) }
}

/** What several items cover together. */
export function unionOf(rects: EaselRect[]): EaselRect | null {
  if (rects.length === 0) return null
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x, y, width: right - x, height: bottom - y }
}

export function intersects(a: EaselRect, b: EaselRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

export function moved(item: EaselItem, dx: number, dy: number): EaselItem {
  if (item.kind === 'stroke') return { ...item, points: item.points.map((v, i) => v + (i % 2 === 0 ? dx : dy)) }
  return { ...item, x: item.x + dx, y: item.y + dy }
}

/** An item stretched from one box to another (resizing); a stroke's points and an arrow's ends go with it. */
export function resized(item: EaselItem, from: EaselRect, to: EaselRect): EaselItem {
  const sx = from.width ? to.width / from.width : 1
  const sy = from.height ? to.height / from.height : 1
  const mapX = (x: number): number => to.x + (x - from.x) * sx
  const mapY = (y: number): number => to.y + (y - from.y) * sy
  if (item.kind === 'stroke') return { ...item, points: item.points.map((v, i) => (i % 2 === 0 ? mapX(v) : mapY(v))) }
  const x = mapX(item.x)
  const y = mapY(item.y)
  return { ...item, x, y, width: mapX(item.x + item.width) - x, height: mapY(item.y + item.height) - y }
}

/** A smooth path through a stroke's points (quadratic curves through the midpoints). */
export function strokePath(points: number[]): string {
  if (points.length < 4) {
    const [x = 0, y = 0] = points
    return `M${x} ${y}l0.01 0`
  }
  let d = `M${points[0]} ${points[1]}`
  for (let i = 2; i < points.length - 2; i += 2) {
    const midX = (points[i] + points[i + 2]) / 2
    const midY = (points[i + 1] + points[i + 3]) / 2
    d += `Q${points[i]} ${points[i + 1]} ${midX} ${midY}`
  }
  return `${d}L${points[points.length - 2]} ${points[points.length - 1]}`
}

/** An arrow from its start to its end, with its head. */
export function arrowPath(item: EaselRect & { size: number }): string {
  const x2 = item.x + item.width
  const y2 = item.y + item.height
  const angle = Math.atan2(item.height, item.width)
  const head = 10 + item.size * 2.5
  const spread = Math.PI / 7
  const left = [x2 - head * Math.cos(angle - spread), y2 - head * Math.sin(angle - spread)]
  const right = [x2 - head * Math.cos(angle + spread), y2 - head * Math.sin(angle + spread)]
  return `M${item.x} ${item.y}L${x2} ${y2}M${left[0]} ${left[1]}L${x2} ${y2}L${right[0]} ${right[1]}`
}
