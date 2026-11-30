import { spawn, type ChildProcess } from 'node:child_process'
import { buildPreviewFrameArgs } from '../shared/preview.ts'

let current: ChildProcess | null = null
let generation = 0

export function stopPreviewFrames(): void {
  generation += 1
  if (current && current.exitCode === null && !current.killed) current.kill()
  current = null
}

/** JPEG bytes in memory. The output is stdout, not a file named after the video. */
export function grabPreviewJpeg(ffmpegPath: string, filePath: string, time: number): Promise<Buffer | null> {
  const id = ++generation
  if (current && current.exitCode === null && !current.killed) current.kill()
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath, buildPreviewFrameArgs(filePath, time), {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    current = child
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const finish = (value: Buffer | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (current === child) current = null
      resolve(id === generation ? value : null)
    }
    const timer = setTimeout(() => {
      if (child.exitCode === null && !child.killed) child.kill()
    }, 8000)
    child.stdout?.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 2_000_000) {
        if (!child.killed) child.kill()
        return
      }
      chunks.push(chunk)
    })
    child.on('error', () => finish(null))
    child.on('close', () => {
      const jpeg = Buffer.concat(chunks)
      finish(jpeg.length > 16 ? jpeg : null)
    })
  })
}
