import { useEffect, useRef, useState } from 'react'
import { nearestCachedTime, previewSampleTimes } from '../../shared/preview.ts'
import type { PlaybackStrategy } from '../../shared/types.ts'

const MAX_FRAMES = 180

interface CachedFrame {
  time: number
  bitmap: ImageBitmap
}

export function useSeekPreview({
  active,
  time,
  duration,
  session,
  nativeUrl,
  filePath,
  strategy,
  hasVideo,
}: {
  active: boolean
  time: number | null
  duration: number
  session: number
  nativeUrl: string | null
  filePath: string | null
  strategy: PlaybackStrategy | null
  hasVideo: boolean
}) {
  const cache = useRef(new Map<number, CachedFrame>())
  const order = useRef<number[]>([])
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const tokenRef = useRef(0)
  const running = useRef(false)
  const pending = useRef<number | null>(null)
  const pumpTask = useRef<Promise<void> | null>(null)
  const interactive = useRef(false)
  const latestTime = useRef<number | null>(null)
  const [frame, setFrame] = useState<ImageBitmap | null>(null)
  const [failed, setFailed] = useState(false)

  interactive.current = active
  latestTime.current = time

  const forget = () => {
    for (const item of cache.current.values()) item.bitmap.close()
    cache.current.clear()
    order.current = []
    setFrame(null)
    setFailed(false)
  }

  const remember = (bucket: number, bitmap: ImageBitmap, sampleTime: number) => {
    const previous = cache.current.get(bucket)
    if (previous && previous.bitmap !== bitmap) previous.bitmap.close()
    cache.current.set(bucket, { time: sampleTime, bitmap })
    order.current = order.current.filter((key) => key !== bucket)
    order.current.push(bucket)
    while (order.current.length > MAX_FRAMES) {
      const old = order.current.shift()
      if (old == null) break
      const removed = cache.current.get(old)
      removed?.bitmap.close()
      cache.current.delete(old)
    }
  }

  const publishNearest = (target: number) => {
    const times = [...cache.current.values()].map((item) => item.time)
    const nearest = nearestCachedTime(target, times)
    if (nearest == null) return false
    const found = [...cache.current.values()].find((item) => item.time === nearest)
    if (!found) return false
    setFrame(found.bitmap)
    setFailed(false)
    return Math.abs(nearest - target) <= 0.45
  }

  useEffect(() => {
    const element = document.createElement('video')
    element.muted = true
    element.playsInline = true
    element.preload = 'auto'
    element.crossOrigin = 'anonymous'
    videoRef.current = element
    return () => {
      element.pause()
      element.removeAttribute('src')
      element.load()
      videoRef.current = null
      tokenRef.current += 1
      forget()
    }
  }, [])

  useEffect(() => {
    tokenRef.current += 1
    pending.current = null
    forget()
    const element = videoRef.current
    if (!element) return
    if (strategy === 'native' && nativeUrl) {
      if (element.src !== nativeUrl) element.src = nativeUrl
      return
    }
    element.removeAttribute('src')
    element.load()
  }, [session, nativeUrl, strategy])

  useEffect(() => {
    if (!hasVideo || duration <= 0 || (!nativeUrl && !filePath)) return
    let cancelled = false
    const samples = previewSampleTimes(duration)
    let index = 0
    const timer = window.setTimeout(() => {
      const step = async () => {
        if (cancelled) return
        if (interactive.current || running.current) {
          window.setTimeout(() => void step(), 120)
          return
        }
        while (index < samples.length && cache.current.has(Math.round(samples[index] ?? 0))) index += 1
        const sample = samples[index]
        if (sample == null) return
        index += 1
        pending.current = sample
        await pump()
        if (!cancelled) window.setTimeout(() => void step(), strategy === 'native' ? 30 : 70)
      }
      void step()
    }, strategy === 'native' ? 600 : 1400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // requestExact is recreated each render; the session boundary is what restarts sampling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, duration, strategy, nativeUrl, filePath, hasVideo])

  useEffect(() => {
    if (!active || time == null || !hasVideo) return
    const closeEnough = publishNearest(time)
    if (closeEnough) return
    const timer = window.setTimeout(() => {
      schedule(time, true)
    }, 140)
    return () => window.clearTimeout(timer)
    // publishNearest and requestExact close over the latest cache on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, time, session, hasVideo])

  function schedule(target: number, preempt = false) {
    pending.current = target
    if (preempt && running.current) {
      tokenRef.current += 1
      void window.player?.cancelPreviewFrame()
    }
    void pump()
  }

  function pump(): Promise<void> {
    if (pumpTask.current) return pumpTask.current
    pumpTask.current = (async () => {
      running.current = true
      try {
        while (pending.current != null) {
          const sample = pending.current
          pending.current = null
          const token = ++tokenRef.current
          const bitmap = await grab(sample, token)
          if (token !== tokenRef.current) {
            bitmap?.close()
            continue
          }
          if (!bitmap) {
            if (latestTime.current != null && interactive.current && !publishNearest(latestTime.current)) setFailed(true)
            continue
          }
          remember(Math.round(sample), bitmap, sample)
          const shown = latestTime.current
          if (shown == null || !interactive.current || Math.abs(shown - sample) < 8) publishNearest(shown ?? sample)
        }
      } finally {
        running.current = false
      }
    })().finally(() => {
      pumpTask.current = null
      if (pending.current != null) void pump()
    })
    return pumpTask.current
  }

  async function grab(sample: number, token: number): Promise<ImageBitmap | null> {
    if (strategy === 'native' && videoRef.current && nativeUrl) {
      return grabFromVideo(videoRef.current, sample, () => token === tokenRef.current)
    }
    if (!filePath || !window.player) return null
    const result = await window.player.grabPreviewFrame(filePath, sample)
    if (token !== tokenRef.current || !result.ok) return null
    try {
      const source = result.jpeg instanceof Uint8Array ? result.jpeg : new Uint8Array(result.jpeg)
      const copy = new Uint8Array(source.byteLength)
      copy.set(source)
      return await createImageBitmap(new Blob([copy], { type: 'image/jpeg' }))
    } catch {
      return null
    }
  }

  const showFrame = hasVideo && !failed
  return { bitmap: showFrame ? frame : null, showFrame: showFrame && (frame != null || active) }
}

function grabFromVideo(video: HTMLVideoElement, time: number, isCurrent: () => boolean): Promise<ImageBitmap | null> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (bitmap: ImageBitmap | null) => {
      if (settled) return
      settled = true
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('loadeddata', onReady)
      window.clearTimeout(timer)
      resolve(bitmap)
    }
    const draw = () => {
      if (!isCurrent() || video.videoWidth === 0 || video.videoHeight === 0) {
        finish(null)
        return
      }
      const width = 220
      const height = Math.max(2, Math.round((width * video.videoHeight) / video.videoWidth / 2) * 2)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        finish(null)
        return
      }
      context.drawImage(video, 0, 0, width, height)
      void createImageBitmap(canvas).then(finish).catch(() => finish(null))
    }
    const onSeeked = () => draw()
    const onReady = () => {
      try {
        video.currentTime = time
      } catch {
        finish(null)
      }
    }
    const timer = window.setTimeout(() => finish(null), 2500)
    video.addEventListener('seeked', onSeeked)
    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      video.addEventListener('loadeddata', onReady, { once: true })
      return
    }
    if (Math.abs(video.currentTime - time) < 0.05 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      draw()
      return
    }
    try {
      video.currentTime = time
    } catch {
      finish(null)
    }
  })
}
