import { contextBridge, ipcRenderer } from 'electron'
// Types only: a sandboxed preload can't load code shared with another preload (the build would split it out).
import type { EASEL_UPDATE_CHANNEL, EaselItem, EaselReplies, EaselRequest, IPC } from '../shared/types'

/** The channels, as types.ts names them (the types check they match). */
const REQUEST: (typeof IPC)['easel'] = 'zepper:easel'
const UPDATE: typeof EASEL_UPDATE_CHANNEL = 'zepper:easel-update'

/**
 * An Easel's page (easel.html, in its tab): only what it needs, to load and save its own easel. Zepper
 * answers only its own easel page (see Hub), so a website loaded here by mistake gets nothing.
 */
contextBridge.exposeInMainWorld('easel', {
  platform: process.platform,
  request: <T extends EaselRequest>(request: T): Promise<EaselReplies[T['type']]> => ipcRenderer.invoke(REQUEST, request),
  onUpdate(callback: (items: EaselItem[]) => void): () => void {
    const listener = (_event: Electron.IpcRendererEvent, items: EaselItem[]): void => callback(items)
    ipcRenderer.on(UPDATE, listener)
    return () => ipcRenderer.removeListener(UPDATE, listener)
  }
})
