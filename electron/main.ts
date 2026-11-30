import { app, BrowserWindow, Menu, dialog, ipcMain, session, type BrowserWindowConstructorOptions } from 'electron'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractVideoPath } from '../shared/fileArg.ts'
import { VIDEO_EXTENSIONS } from '../shared/formats.ts'
import { resolveFfmpegPath } from '../shared/ffmpegResolve.ts'
import {
  DEFAULT_APP_DEV,
  DEFAULT_APP_FAILED,
  DEFAULT_APP_RESTORE_FAILED,
  DEFAULT_APP_RESTORED,
  DEFAULT_APP_RESTORED_UNTRACKED,
  DEFAULT_APP_SET,
  DEFAULT_APP_UNSUPPORTED,
  SUMMARY_FILE_GONE,
  SUMMARY_NO_PATH,
  SUMMARY_WRITE_FAILED,
} from '../shared/messages.ts'
import type { OpenPlaybackRequest } from '../shared/types.ts'
import { createMediaServer, type MediaServer } from './mediaServer.ts'
import { probeFile } from './probe.ts'
import { startStaticServer } from './staticServer.ts'
import { summaryJobsDirectory, writeSummaryJob } from './summaryStore.ts'
import { grabPreviewJpeg, stopPreviewFrames } from './previewFrame.ts'
import { openDefaultAppsSettings, restorePerUserVideoDefaults, setPerUserVideoDefaults, writeAssociationRegistry } from './windowsIntegration.ts'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '..')
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'windows-private-player-'))
  app.setPath('userData', runtimeDir)
  app.setPath('sessionData', path.join(runtimeDir, 'session'))
  app.setName('Windows Private Player')
  app.setAppUserModelId('app.windowsprivateplayer')
  app.commandLine.appendSwitch('disable-http-cache')
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
  void bootstrap(runtimeDir)
}

function staticFfmpegPath(): string | null {
  try {
    const value = require('ffmpeg-static') as string | null
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

function systemFfmpegPath(): string | null {
  try {
    const command = process.platform === 'win32' ? 'where.exe' : 'which'
    const output = execFileSync(command, ['ffmpeg'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const line = output
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find(Boolean)
    return line ?? null
  } catch {
    return null
  }
}

function locateFfmpeg(): string | null {
  return (
    resolveFfmpegPath({
      platform: process.platform,
      resourcesPath: process.resourcesPath,
      envPath: process.env.WPP_FFMPEG,
      staticPath: staticFfmpegPath(),
      exists: (candidate) => {
        try {
          return fs.existsSync(candidate)
        } catch {
          return false
        }
      },
    }) ?? systemFfmpegPath()
  )
}

function existingFile(filePath: unknown): string | null {
  if (typeof filePath !== 'string' || !filePath.trim()) return null
  const resolved = path.resolve(filePath)
  try {
    return fs.statSync(resolved).isFile() ? resolved : null
  } catch {
    return null
  }
}

async function bootstrap(runtimeDir: string): Promise<void> {
  let win: BrowserWindow | null = null
  let pendingOpen = extractVideoPath(process.argv)
  let rendererReady = false
  let media: MediaServer | null = null
  let staticSite: { origin: string; close: () => void } | null = null
  let uiOrigin = ''
  const ffmpegPath = locateFfmpeg()

  const deliverFile = (filePath: string | null) => {
    if (!filePath) return
    if (rendererReady && win && !win.isDestroyed()) {
      win.webContents.send('file:open', filePath)
      return
    }
    pendingOpen = filePath
  }

  app.on('second-instance', (_event, argv) => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
    deliverFile(extractVideoPath(argv))
  })

  const cleanRuntime = () => {
    try {
      fs.rmSync(runtimeDir, { recursive: true, force: true })
    } catch {
      // The OS temp folder is cleared later if a file is still in use.
    }
  }

  app.on('will-quit', () => {
    stopPreviewFrames()
    media?.stop()
    staticSite?.close()
    cleanRuntime()
  })

  await app.whenReady()
  Menu.setApplicationMenu(null)
  await session.defaultSession.clearStorageData()
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  if (app.isPackaged) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self' http://127.0.0.1:*; media-src 'self' http://127.0.0.1:* blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*",
          ],
        },
      })
    })
  }

  media = await createMediaServer(ffmpegPath)
  if (process.platform === 'win32' && app.isPackaged) {
    void writeAssociationRegistry(app.getPath('exe')).catch(() => undefined)
  }

  const iconPath = path.join(process.env.APP_ROOT, 'build', 'icon.png')
  const useOverlay = process.platform === 'win32'
  const windowOptions: BrowserWindowConstructorOptions = {
    width: 1200,
    height: 740,
    minWidth: 880,
    minHeight: 560,
    backgroundColor: '#08090b',
    title: 'Windows Private Player',
    show: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }
  if (useOverlay) {
    windowOptions.titleBarStyle = 'hidden'
    windowOptions.titleBarOverlay = {
      color: '#08090b',
      symbolColor: '#f5f5f4',
      height: 40,
    }
  } else {
    windowOptions.frame = false
  }

  const createWindow = async () => {
    win = new BrowserWindow(windowOptions)
    rendererReady = false
    win.on('ready-to-show', () => win?.show())
    win.on('closed', () => {
      win = null
    })
    win.on('enter-full-screen', () => win?.webContents.send('window:fullscreen', true))
    win.on('leave-full-screen', () => win?.webContents.send('window:fullscreen', false))
    win.on('maximize', () => win?.webContents.send('window:maximized', true))
    win.on('unmaximize', () => win?.webContents.send('window:maximized', false))
    win.webContents.on('did-start-loading', () => {
      rendererReady = false
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event, url) => {
      if (VITE_DEV_SERVER_URL && sameOrigin(url, VITE_DEV_SERVER_URL)) return
      if (uiOrigin && sameOrigin(url, uiOrigin)) return
      event.preventDefault()
    })

    if (VITE_DEV_SERVER_URL) {
      await win.loadURL(VITE_DEV_SERVER_URL)
    } else {
      if (!staticSite) {
        staticSite = await startStaticServer(RENDERER_DIST)
        uiOrigin = staticSite.origin
      }
      await win.loadURL(`${staticSite.origin}/`)
    }
  }

  ipcMain.handle('file:takeInitial', () => {
    rendererReady = true
    const file = pendingOpen
    pendingOpen = null
    return file
  })
  ipcMain.handle('dialog:open', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: '打开视频',
      properties: ['openFile'],
      filters: [
        { name: '视频', extensions: [...VIDEO_EXTENSIONS] },
        { name: '所有文件', extensions: ['*'] },
      ],
    })
    if (result.canceled) return null
    return result.filePaths[0] ?? null
  })
  ipcMain.handle('media:probe', (_event, filePath: string) => probeFile(ffmpegPath, filePath))
  ipcMain.handle('preview:cancel', () => {
    stopPreviewFrames()
  })
  ipcMain.handle('preview:frame', async (_event, input: { filePath?: string; time?: number }) => {
    const filePath = existingFile(input?.filePath)
    const time = Number(input?.time)
    if (!filePath || !ffmpegPath || !Number.isFinite(time) || time < 0) return { ok: false as const }
    const jpeg = await grabPreviewJpeg(ffmpegPath, filePath, time)
    if (!jpeg) return { ok: false as const }
    const copy = Uint8Array.from(jpeg)
    return { ok: true as const, jpeg: copy.buffer }
  })
  ipcMain.handle('media:open', (_event, request: OpenPlaybackRequest) => {
    const filePath = existingFile(request?.filePath)
    if (!filePath || !media) throw new Error('missing-file')
    const strategy = request.strategy
    if (strategy !== 'native' && strategy !== 'remux-mp4' && strategy !== 'remux-webm' && strategy !== 'transcode') {
      throw new Error('bad-strategy')
    }
    if (strategy !== 'native' && !ffmpegPath) throw new Error('ffmpeg-missing')
    const startSec = Number.isFinite(request.startSec) ? Math.max(0, request.startSec) : 0
    return media.open({
      filePath,
      strategy,
      startSec,
      hasAudio: Boolean(request.hasAudio),
    })
  })
  ipcMain.handle(
    'summary:create',
    (
      _event,
      input: { videoPath?: string; timestampSeconds?: number; durationSeconds?: number | null },
    ) => {
      try {
        const videoPath = existingFile(input?.videoPath)
        if (!videoPath) {
          return { ok: false as const, code: 'missing' as const, message: input?.videoPath ? SUMMARY_FILE_GONE : SUMMARY_NO_PATH }
        }
        const timestamp = Number(input?.timestampSeconds)
        const duration = input?.durationSeconds
        const job = writeSummaryJob(summaryJobsDirectory(app.getPath('appData')), {
          id: randomUUID(),
          videoPath,
          fileName: path.basename(videoPath),
          durationSeconds: typeof duration === 'number' ? duration : null,
          timestampSeconds: timestamp,
          createdAt: new Date().toISOString(),
        })
        return { ok: true as const, jobId: job.id }
      } catch {
        return { ok: false as const, code: 'write-failed' as const, message: SUMMARY_WRITE_FAILED }
      }
    },
  )
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: process.platform,
  }))
  ipcMain.handle('windows:makeDefault', async () => {
    if (process.platform !== 'win32') return { ok: false as const, message: DEFAULT_APP_UNSUPPORTED }
    if (!app.isPackaged) return { ok: false as const, message: DEFAULT_APP_DEV }
    try {
      await writeAssociationRegistry(app.getPath('exe'))
      await setPerUserVideoDefaults()
      return { ok: true as const, message: DEFAULT_APP_SET }
    } catch {
      try {
        await openDefaultAppsSettings()
      } catch {
        // The failure message still tells the user where to finish the choice.
      }
      return { ok: false as const, message: DEFAULT_APP_FAILED }
    }
  })
  ipcMain.handle('windows:restoreDefault', async () => {
    if (process.platform !== 'win32') return { ok: false as const, message: DEFAULT_APP_UNSUPPORTED }
    if (!app.isPackaged) return { ok: false as const, message: DEFAULT_APP_DEV }
    try {
      const mode = await restorePerUserVideoDefaults()
      return { ok: true as const, message: mode === 'snapshot' ? DEFAULT_APP_RESTORED : DEFAULT_APP_RESTORED_UNTRACKED }
    } catch {
      try {
        await openDefaultAppsSettings()
      } catch {
        // The failure message still tells the user where to finish the choice.
      }
      return { ok: false as const, message: DEFAULT_APP_RESTORE_FAILED }
    }
  })
  ipcMain.handle('window:minimize', () => win?.minimize())
  ipcMain.handle('window:toggleMaximize', () => {
    if (!win) return false
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return win.isMaximized()
  })
  ipcMain.handle('window:close', () => win?.close())
  ipcMain.handle('window:toggleFullscreen', () => {
    if (!win) return false
    win.setFullScreen(!win.isFullScreen())
    return win.isFullScreen()
  })

  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

function sameOrigin(target: string, base: string): boolean {
  try {
    return new URL(target).origin === new URL(base).origin
  } catch {
    return false
  }
}
