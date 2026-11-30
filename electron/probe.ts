import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseFfmpegProbe } from '../shared/probeParse.ts'
import { probeErrorMessage } from '../shared/messages.ts'
import { decideStrategy } from '../shared/strategy.ts'
import type { ProbeResult } from '../shared/types.ts'

export function probeFile(ffmpegPath: string | null, filePath: string): Promise<ProbeResult> {
  const resolved = path.resolve(filePath)
  let stat: fs.Stats
  try {
    stat = fs.statSync(resolved)
  } catch {
    return Promise.resolve({ ok: false, code: 'missing', message: probeErrorMessage('missing') })
  }
  if (!stat.isFile()) {
    return Promise.resolve({ ok: false, code: 'not-file', message: probeErrorMessage('not-file') })
  }
  const ext = path.extname(resolved)
  const fileName = path.basename(resolved)
  if (!ffmpegPath) {
    const strategy = decideStrategy({ ext, videoCodec: null, audioCodec: null })
    if (strategy === 'native') {
      return Promise.resolve({
        ok: true,
        filePath: resolved,
        fileName,
        durationSeconds: null,
        videoCodec: null,
        audioCodec: null,
        strategy,
        hasAudio: false,
      })
    }
    return Promise.resolve({
      ok: false,
      code: 'ffmpeg-missing',
      message: probeErrorMessage('ffmpeg-missing'),
    })
  }

  return new Promise((resolve) => {
    const child = spawn(ffmpegPath, ['-nostdin', '-hide_banner', '-i', resolved], {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
    }, 20_000)
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
      if (stderr.length > 200_000) stderr = stderr.slice(-200_000)
    })
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ ok: false, code: 'probe-failed', message: probeErrorMessage('probe-failed') })
    })
    child.on('close', () => {
      clearTimeout(timer)
      const parsed = parseFfmpegProbe(stderr)
      if (!parsed.videoCodec && !/Video:/.test(stderr)) {
        if (/Audio:/.test(stderr) || parsed.audioCodec) {
          resolve({ ok: false, code: 'no-video', message: probeErrorMessage('no-video') })
          return
        }
        if (!parsed.container && !parsed.durationSeconds) {
          resolve({ ok: false, code: 'probe-failed', message: probeErrorMessage('probe-failed') })
          return
        }
      }
      const strategy = decideStrategy({
        ext,
        videoCodec: parsed.videoCodec,
        audioCodec: parsed.audioCodec,
      })
      resolve({
        ok: true,
        filePath: resolved,
        fileName,
        durationSeconds: parsed.durationSeconds,
        videoCodec: parsed.videoCodec,
        audioCodec: parsed.audioCodec,
        strategy,
        hasAudio: Boolean(parsed.audioCodec),
      })
    })
  })
}
