import { app, nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Easel, EaselItem } from '@shared/types'
import { JsonFile } from './persist'

/** An easel's or asset's name: ours are UUIDs (with an extension), nothing that could reach outside the folder. */
const SAFE = /^[A-Za-z0-9-]{8,64}(\.(png|jpg|jpeg|gif|webp))?$/

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

/**
 * Easels on disk, in the profile: each one's items in easels/<id>.json, its images and captures in
 * easels/<id>/. Saved a moment after each change (and on quit); images no item uses any more are tidied
 * away the next time the easel opens.
 */
export class Easels {
  private readonly dir = join(app.getPath('userData'), 'easels')
  private readonly files = new Map<string, JsonFile<Easel>>()
  private readonly open = new Map<string, Easel>()

  create(name = 'Untitled Easel'): Easel {
    const now = Date.now()
    const easel: Easel = { id: randomUUID(), name, items: [], createdAt: now, updatedAt: now }
    this.open.set(easel.id, easel)
    this.file(easel.id).schedule(easel)
    return easel
  }

  get(id: string): Easel | null {
    if (!SAFE.test(id)) return null
    const cached = this.open.get(id)
    if (cached) return cached
    const saved = this.file(id).read()
    if (!saved || !Array.isArray(saved.items)) return null
    const easel: Easel = { ...saved, id }
    this.open.set(id, easel)
    this.tidyAssets(easel)
    return easel
  }

  /** The easel's name, for its tab (without loading it, when it's already open). */
  nameOf(id: string): string | null {
    return this.get(id)?.name ?? null
  }

  save(id: string, items: EaselItem[]): void {
    const easel = this.get(id)
    if (!easel) return
    easel.items = items
    easel.updatedAt = Date.now()
    this.file(id).schedule(easel)
  }

  rename(id: string, name: string): void {
    const easel = this.get(id)
    if (!easel) return
    easel.name = name.trim().slice(0, 80) || 'Untitled Easel'
    easel.updatedAt = Date.now()
    this.file(id).schedule(easel)
  }

  /** Every easel, newest first: id and name. */
  list(): { id: string; name: string; updatedAt: number }[] {
    let names: string[]
    try {
      names = readdirSync(this.dir).filter((name) => name.endsWith('.json'))
    } catch {
      return []
    }
    return names
      .map((name) => this.get(name.slice(0, -'.json'.length)))
      .filter((easel): easel is Easel => !!easel)
      .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /** Keeps an image for an easel; its name, and its size in CSS pixels (a Retina capture's at half). */
  addAsset(id: string, bytes: Buffer, mime: string, scale = 1): { asset: string; width: number; height: number } | null {
    if (!this.get(id)) return null
    const ext = Object.entries(MIME).find(([, type]) => type === mime)?.[0] ?? 'png'
    const image = nativeImage.createFromBuffer(bytes)
    if (image.isEmpty() && ext !== 'gif' && ext !== 'webp') return null
    const asset = `${randomUUID()}.${ext}`
    mkdirSync(join(this.dir, id), { recursive: true })
    writeFileSync(join(this.dir, id, asset), bytes)
    const size = image.getSize()
    return { asset, width: Math.round(size.width / scale) || 320, height: Math.round(size.height / scale) || 240 }
  }

  /** An image's bytes and type, for the zepper-easel scheme. */
  readAsset(id: string, asset: string): { bytes: Buffer; type: string } | null {
    if (!SAFE.test(id) || !SAFE.test(asset)) return null
    const path = join(this.dir, id, asset)
    if (!existsSync(path)) return null
    return { bytes: readFileSync(path), type: MIME[asset.split('.').pop() ?? ''] ?? 'application/octet-stream' }
  }

  remove(id: string): void {
    if (!SAFE.test(id)) return
    this.files.get(id)?.remove()
    this.files.delete(id)
    this.open.delete(id)
    rmSync(join(this.dir, `${id}.json`), { force: true })
    rmSync(join(this.dir, id), { recursive: true, force: true })
  }

  flush(): void {
    for (const file of this.files.values()) file.flush()
  }

  private file(id: string): JsonFile<Easel> {
    let file = this.files.get(id)
    if (!file) {
      file = new JsonFile<Easel>(join('easels', `${id}.json`), 600)
      this.files.set(id, file)
    }
    return file
  }

  /** Images no item uses (deleted, and past undoing since the easel was last open). */
  private tidyAssets(easel: Easel): void {
    const used = new Set(easel.items.flatMap((item) => ('asset' in item ? [item.asset] : [])))
    try {
      for (const name of readdirSync(join(this.dir, easel.id))) if (!used.has(name)) rmSync(join(this.dir, easel.id, name), { force: true })
    } catch {
      // No images yet.
    }
  }
}
