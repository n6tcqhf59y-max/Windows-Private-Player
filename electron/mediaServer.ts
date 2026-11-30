import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { buildFfmpegArgs } from '../shared/ffmpegArgs.ts'
import type { OpenPlaybackRequest } from '../shared/types.ts'

interface NativeSession {
  id: string
  filePath: string
}

interface StreamSession {
  id: string
  request: OpenPlaybackRequest
  child: ChildProcess | null
}

export interface MediaServer {
  origin: string
  open(request: OpenPlaybackRequest): { url: string }
  stop(): void
}

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.ogg': 'video/ogg',
  '.mkv': 'video/x-matroska',
}

function contentType(filePath: string, fallback: string): string {
  return MIME[path.extname(filePath).toLowerCase()] ?? fallback
}

function isUuid(value: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(value)
}

export function createMediaServer(ffmpegPath: string | null): Promise<MediaServer> {
  const token = randomBytes(24).toString('hex')
  let nativeSession: NativeSession | null = null
  let streamSession: StreamSession | null = null

  const server = http.createServer((req, res) => {
    let url: URL
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1')
    } catch {
      res.statusCode = 400
      res.end()
      return
    }
    if (url.searchParams.get('t') !== token) {
      res.statusCode = 403
      res.end()
      return
    }
    if (req.method === 'OPTIONS') {
      applyMediaCors(res)
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Range')
      res.statusCode = 204
      res.end()
      return
    }
    const parts = url.pathname.split('/').filter(Boolean)
    const kind = parts[0]
    const id = parts[1] ?? ''
    if (!isUuid(id)) {
      res.statusCode = 404
      res.end()
      return
    }
    if (kind === 'native' && nativeSession?.id === id) {
      serveFile(req, res, nativeSession.filePath)
      return
    }
    if (kind === 'stream' && streamSession?.id === id) {
      serveStream(res, streamSession, ffmpegPath)
      return
    }
    res.statusCode = 404
    res.end()
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({
        origin: `http://127.0.0.1:${port}`,
        open(request) {
          stopChild(streamSession?.child ?? null)
          streamSession = null
          if (request.strategy === 'native') {
            nativeSession = { id: randomUUID(), filePath: request.filePath }
            return { url: `http://127.0.0.1:${port}/native/${nativeSession.id}?t=${token}` }
          }
          streamSession = { id: randomUUID(), request, child: null }
          return { url: `http://127.0.0.1:${port}/stream/${streamSession.id}?t=${token}` }
        },
        stop() {
          stopChild(streamSession?.child ?? null)
          streamSession = null
          nativeSession = null
          server.close()
        },
      })
    })
  })
}

function serveFile(req: http.IncomingMessage, res: http.ServerResponse, filePath: string): void {
  let stat: fs.Stats
  try {
    stat = fs.statSync(filePath)
  } catch {
    res.statusCode = 404
    res.end()
    return
  }
  if (!stat.isFile()) {
    res.statusCode = 404
    res.end()
    return
  }
  const size = stat.size
  const type = contentType(filePath, 'application/octet-stream')
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-store')
  applyMediaCors(res)

  const range = req.headers.range
  if (!range) {
    res.statusCode = 200
    res.setHeader('Content-Length', size)
    const stream = fs.createReadStream(filePath)
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
    return
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range)
  if (!match) {
    res.statusCode = 416
    res.setHeader('Content-Range', `bytes */${size}`)
    res.end()
    return
  }
  let start = match[1] ? Number.parseInt(match[1], 10) : 0
  let end = match[2] ? Number.parseInt(match[2], 10) : size - 1
  if (!Number.isFinite(start) || start < 0) start = 0
  if (!Number.isFinite(end) || end >= size) end = size - 1
  if (start >= size || start > end) {
    res.statusCode = 416
    res.setHeader('Content-Range', `bytes */${size}`)
    res.end()
    return
  }
  res.statusCode = 206
  res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  res.setHeader('Content-Length', end - start + 1)
  const stream = fs.createReadStream(filePath, { start, end })
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

function serveStream(
  res: http.ServerResponse,
  session: StreamSession,
  ffmpegPath: string | null,
): void {
  if (!ffmpegPath) {
    res.statusCode = 500
    res.end()
    return
  }
  stopChild(session.child)
  const args = buildFfmpegArgs({
    strategy: session.request.strategy as Exclude<OpenPlaybackRequest['strategy'], 'native'>,
    filePath: session.request.filePath,
    startSec: session.request.startSec,
    hasAudio: session.request.hasAudio,
  })
  const child = spawn(ffmpegPath, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  session.child = child
  const type = session.request.strategy === 'remux-webm' ? 'video/webm' : 'video/mp4'
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  })
  child.stdout?.on('error', () => res.destroy())
  child.stdout?.pipe(res)
  child.on('error', () => {
    if (!res.writableEnded) res.destroy()
  })
  child.on('close', () => {
    if (!res.writableEnded) res.end()
  })
  res.on('close', () => {
    if (session.child === child) stopChild(child)
  })
}

function applyMediaCors(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Range, Content-Length')
}

function stopChild(child: ChildProcess | null): void {
  if (!child || child.killed || child.exitCode !== null) return
  child.kill()
}
