/** Sparse in-memory preview samples. Never used as a filename or a disk cache key. */
export function previewInterval(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 3
  const cap = duration / 160
  return cap < 2 ? 2 : cap
}

export function previewSampleTimes(duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return []
  const step = previewInterval(duration)
  const times: number[] = []
  for (let time = step / 2; time < duration && times.length < 160; time += step) {
    times.push(Math.min(Math.max(0, duration - 0.05), time))
  }
  return times
}

export function nearestCachedTime(time: number, times: number[]): number | null {
  if (!Number.isFinite(time) || times.length === 0) return null
  let best = times[0] ?? 0
  let distance = Math.abs(best - time)
  for (const candidate of times) {
    const next = Math.abs(candidate - time)
    if (next < distance) {
      best = candidate
      distance = next
    }
  }
  return best
}

export function seekBarEnlarged(input: { hovering: boolean; dragging: boolean }): boolean {
  return input.hovering || input.dragging
}

export function clampPreviewBox(input: {
  pointerX: number
  anchorTop: number
  width: number
  height: number
  viewportWidth: number
  viewportHeight: number
  margin?: number
}): { left: number; top: number } {
  const margin = input.margin ?? 10
  const width = Math.min(input.width, Math.max(0, input.viewportWidth - margin * 2))
  const height = Math.min(input.height, Math.max(0, input.viewportHeight - margin * 2))
  const maxLeft = Math.max(margin, input.viewportWidth - width - margin)
  const maxTop = Math.max(margin, input.viewportHeight - height - margin)
  let left = input.pointerX - width / 2
  left = Math.min(Math.max(margin, left), maxLeft)
  let top = input.anchorTop - height - 12
  if (top < margin) top = Math.min(input.anchorTop + 28, maxTop)
  top = Math.min(Math.max(margin, top), maxTop)
  return { left, top }
}

/** One JPEG on stdout. -ss is before -i so ffmpeg can grab a nearby keyframe quickly. */
export function buildPreviewFrameArgs(filePath: string, time: number): string[] {
  const start = Math.max(0, Number.isFinite(time) ? time : 0)
  return [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    start.toFixed(3),
    '-i',
    filePath,
    '-frames:v',
    '1',
    '-an',
    '-vf',
    'scale=220:-2:flags=fast_bilinear',
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    'pipe:1',
  ]
}
