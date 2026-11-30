import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createMediaServer } from '../electron/mediaServer.ts'
import { probeFile } from '../electron/probe.ts'

const require = createRequire(import.meta.url)

function ffmpegBinary(): string | null {
  try {
    const value = require('ffmpeg-static') as string | null
    if (value && fs.existsSync(value)) return value
  } catch {
    // Try the system binary below.
  }
  return fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null
}

function run(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: 'ignore' })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))))
  })
}

const ffmpeg = ffmpegBinary()
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpp-media-'))

describe('local playback engine', () => {
  afterAll(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })

  it('probes an mp4 directly and remuxes an mkv without copying the file', async () => {
    if (!ffmpeg) {
      expect.fail('需要 ffmpeg 才能验证播放引擎')
    }
    const mp4 = path.join(directory, 'clip.mp4')
    const mkv = path.join(directory, 'clip.mkv')
    await run(ffmpeg, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=160x120:rate=15:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      mp4,
    ])
    await run(ffmpeg, ['-y', '-i', mp4, '-c', 'copy', mkv])

    const native = await probeFile(ffmpeg, mp4)
    const matroska = await probeFile(ffmpeg, mkv)
    expect(native.ok && native.strategy).toBe('native')
    expect(matroska.ok && matroska.strategy).toBe('remux-mp4')
    if (!native.ok || !matroska.ok) return
    expect(native.durationSeconds).toBeGreaterThan(0.5)

    const server = await createMediaServer(ffmpeg)
    try {
      const fileUrl = server.open({
        filePath: mp4,
        strategy: 'native',
        startSec: 0,
        hasAudio: true,
      })
      const ranged = await fetch(fileUrl.url, { headers: { Range: 'bytes=0-7' } })
      expect(ranged.status).toBe(206)
      expect(ranged.headers.get('content-range')).toMatch(/^bytes 0-7\//)
      expect(ranged.headers.get('content-disposition')).toBeNull()
      const denied = await fetch(fileUrl.url.replace(/t=[^&]+/, 't=nope'))
      expect(denied.status).toBe(403)

      const streamUrl = server.open({
        filePath: mkv,
        strategy: 'remux-mp4',
        startSec: 0,
        hasAudio: true,
      })
      const streamed = await fetch(streamUrl.url)
      expect(streamed.status).toBe(200)
      expect(streamed.headers.get('content-type')).toContain('video/mp4')
      const bytes = new Uint8Array(await streamed.arrayBuffer())
      expect(Buffer.from(bytes).includes(Buffer.from('ftyp'))).toBe(true)
      expect(fs.readdirSync(directory).sort()).toEqual(['clip.mkv', 'clip.mp4'])
    } finally {
      server.stop()
    }
  })

  it('reports a missing file without writing anything', async () => {
    const result = await probeFile(ffmpeg, path.join(directory, 'gone.mp4'))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('missing')
  })
})
