import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { PlayerApi } from '../src/playerApi.ts'

const api: PlayerApi = {
  probe: (filePath) => ipcRenderer.invoke('media:probe', filePath),
  openPlayback: (request) => ipcRenderer.invoke('media:open', request),
  takeInitialFile: () => ipcRenderer.invoke('file:takeInitial'),
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  createSummary: (input) => ipcRenderer.invoke('summary:create', input),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  close: () => ipcRenderer.invoke('window:close'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggleFullscreen'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  makeDefaultPlayer: () => ipcRenderer.invoke('windows:makeDefault'),
  restoreDefaultPlayer: () => ipcRenderer.invoke('windows:restoreDefault'),
  grabPreviewFrame: (filePath, time) => ipcRenderer.invoke('preview:frame', { filePath, time }),
  cancelPreviewFrame: () => ipcRenderer.invoke('preview:cancel'),
  windowChrome: process.platform === 'win32' ? 'overlay' : 'custom',
  onOpenFile: (callback) => {
    const listener = (_event: unknown, filePath: string) => callback(filePath)
    ipcRenderer.on('file:open', listener)
    return () => ipcRenderer.off('file:open', listener)
  },
  onFullscreen: (callback) => {
    const listener = (_event: unknown, value: boolean) => callback(value)
    ipcRenderer.on('window:fullscreen', listener)
    return () => ipcRenderer.off('window:fullscreen', listener)
  },
  onMaximized: (callback) => {
    const listener = (_event: unknown, value: boolean) => callback(value)
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.off('window:maximized', listener)
  },
}

contextBridge.exposeInMainWorld('player', api)
