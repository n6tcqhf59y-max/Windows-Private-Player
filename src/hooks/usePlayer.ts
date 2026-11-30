import { useCallback, useEffect, useRef, useState } from 'react'
import { clampPlaybackTime } from '../../shared/seek.ts'
import { ERR_PLAYBACK, SUMMARY_NEED_VIDEO, SUMMARY_PENDING } from '../../shared/messages.ts'
import { snapSpeed } from '../../shared/speed.ts'
import { fallbackStrategy } from '../../shared/strategy.ts'
import type { MediaInfo, PlaybackStrategy } from '../../shared/types.ts'

export type Phase = 'empty' | 'loading' | 'ready' | 'error'

function extensionOf(filePath: string): string {
  const index = filePath.lastIndexOf('.')
  return index >= 0 ? filePath.slice(index).toLowerCase() : ''
}

function urlsMatch(currentSrc: string, active: string): boolean {
  if (!currentSrc || !active) return false
  try {
    const left = new URL(currentSrc)
    const right = new URL(active)
    return left.origin === right.origin && left.pathname === right.pathname && left.search === right.search
  } catch {
    return currentSrc === active
  }
}

export function usePlayer() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const session = useRef(0)
  const streamOffset = useRef(0)
  const wantPlay = useRef(true)
  const activeUrl = useRef('')
  const dragging = useRef(false)
  const seekTimer = useRef<number | null>(null)
  const flashTimer = useRef<number | null>(null)
  const clockLock = useRef(0)
  const playbackGen = useRef(0)
  const mediaRef = useRef<MediaInfo | null>(null)
  const phaseRef = useRef<Phase>('empty')
  const durationRef = useRef(0)
  const currentTimeRef = useRef(0)
  const volumeRef = useRef(1)
  const mutedRef = useRef(false)
  const rateRef = useRef(1)

  const [media, setMedia] = useState<MediaInfo | null>(null)
  const [phase, setPhaseState] = useState<Phase>('empty')
  const [error, setError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(1)
  const [muted, setMuted] = useState(false)
  const [rate, setRateState] = useState(1)
  const [buffering, setBuffering] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [seekFlash, setSeekFlash] = useState<string | null>(null)
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null)
  const [playbackSession, setPlaybackSession] = useState(0)
  const desktop = typeof window !== 'undefined' && Boolean(window.player)

  const setPhase = (next: Phase) => {
    phaseRef.current = next
    setPhaseState(next)
  }

  const rememberTime = (value: number) => {
    currentTimeRef.current = value
    setCurrentTime(value)
  }

  const applyPrefs = (video: HTMLVideoElement) => {
    video.playbackRate = rateRef.current
    video.volume = volumeRef.current
    video.muted = mutedRef.current || volumeRef.current === 0
  }

  const releaseClock = (id: number) => {
    if (id !== 0 && clockLock.current === id) clockLock.current = 0
  }

  const startPlayback = useCallback(
    async (info: MediaInfo, strategy: PlaybackStrategy, startSec: number, token: number, clockId = 0) => {
      const api = window.player
      const video = videoRef.current
      if (!api || !video) {
        releaseClock(clockId)
        return
      }
      const generation = ++playbackGen.current
      setBuffering(true)
      try {
        const playback = await api.openPlayback({
          filePath: info.filePath,
          strategy,
          startSec: strategy === 'native' ? 0 : startSec,
          hasAudio: info.hasAudio,
        })
        if (generation !== playbackGen.current || token !== session.current) {
          releaseClock(clockId)
          return
        }
        const nextMedia = { ...info, strategy }
        mediaRef.current = nextMedia
        setMedia(nextMedia)
        streamOffset.current = strategy === 'native' ? 0 : startSec
        rememberTime(startSec)
        activeUrl.current = playback.url
        setPlaybackUrl(playback.url)
        video.src = playback.url
        applyPrefs(video)
        const release = () => releaseClock(clockId)
        if (clockId !== 0) {
          video.addEventListener('loadeddata', release, { once: true })
          video.addEventListener('seeked', release, { once: true })
          window.setTimeout(release, 2500)
        }
        if (strategy === 'native' && startSec > 0) {
          const place = () => {
            if (generation !== playbackGen.current || token !== session.current) return
            video.currentTime = startSec
            applyPrefs(video)
          }
          if (video.readyState >= HTMLMediaElement.HAVE_METADATA) place()
          else video.addEventListener('loadedmetadata', place, { once: true })
        }
        if (wantPlay.current) await video.play()
        else video.pause()
        if (generation !== playbackGen.current || token !== session.current) return
        setPhase('ready')
      } catch {
        releaseClock(clockId)
        if (generation !== playbackGen.current || token !== session.current) return
        setPhase('error')
        setError(ERR_PLAYBACK)
        setBuffering(false)
        setPlaying(false)
      }
    },
    [],
  )

  const openPath = useCallback(
    (filePath: string) => {
      const api = window.player
      if (!api || !filePath) return
      const token = ++session.current
      if (seekTimer.current) window.clearTimeout(seekTimer.current)
      wantPlay.current = true
      activeUrl.current = ''
      setPlaybackUrl(null)
      setPlaybackSession(token)
      streamOffset.current = 0
      setPhase('loading')
      setError(null)
      setPlaying(false)
      rememberTime(0)
      setBuffering(true)
      setSeekFlash(null)
      const video = videoRef.current
      if (video) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
      void (async () => {
        const probe = await api.probe(filePath)
        if (token !== session.current) return
        if (!probe.ok) {
          mediaRef.current = null
          setMedia(null)
          durationRef.current = 0
          setDuration(0)
          setPhase('error')
          setError(probe.message)
          setBuffering(false)
          return
        }
        mediaRef.current = probe
        setMedia(probe)
        const known = probe.durationSeconds ?? 0
        durationRef.current = known
        setDuration(known)
        await startPlayback(probe, probe.strategy, 0, token)
      })()
    },
    [startPlayback],
  )

  const seekTo = useCallback(
    (time: number) => {
      const current = mediaRef.current
      if (!current || phaseRef.current === 'error' || phaseRef.current === 'empty') return
      const clamped = clampPlaybackTime(time, durationRef.current)
      const clockId = ++clockLock.current
      rememberTime(clamped)
      const video = videoRef.current

      if (current.strategy === 'native') {
        const place = () => {
          if (!video || clockLock.current !== clockId) return
          video.currentTime = clamped
        }
        if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) place()
        else video?.addEventListener('loadedmetadata', place, { once: true })
        const release = () => releaseClock(clockId)
        video?.addEventListener('seeked', release, { once: true })
        window.setTimeout(release, 700)
        return
      }

      if (seekTimer.current) window.clearTimeout(seekTimer.current)
      seekTimer.current = window.setTimeout(() => {
        const latest = mediaRef.current
        if (!latest || clockLock.current !== clockId) {
          releaseClock(clockId)
          return
        }
        void startPlayback(latest, latest.strategy, clamped, session.current, clockId)
      }, 80)
    },
    [startPlayback],
  )

  const seekBy = useCallback(
    (delta: number) => {
      if (!mediaRef.current || phaseRef.current === 'empty' || phaseRef.current === 'error') return
      seekTo(currentTimeRef.current + delta)
      setSeekFlash(delta < 0 ? `−${Math.abs(delta)} 秒` : `+${delta} 秒`)
      if (flashTimer.current) window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => setSeekFlash(null), 650)
    },
    [seekTo],
  )

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video || !mediaRef.current || phaseRef.current === 'error' || phaseRef.current === 'empty') return
    if (video.paused) {
      wantPlay.current = true
      void video.play().catch(() => undefined)
    } else {
      wantPlay.current = false
      video.pause()
    }
  }, [])

  const setVolume = useCallback((value: number) => {
    const next = Math.min(1, Math.max(0, value))
    volumeRef.current = next
    setVolumeState(next)
    if (next > 0) {
      mutedRef.current = false
      setMuted(false)
    }
    const video = videoRef.current
    if (video) {
      video.volume = next
      video.muted = next === 0
    }
  }, [])

  const changeVolume = useCallback(
    (delta: number) => {
      setVolume(Math.round((volumeRef.current + delta) * 100) / 100)
    },
    [setVolume],
  )

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (mutedRef.current || volumeRef.current === 0) {
      const restored = volumeRef.current > 0 ? volumeRef.current : 0.8
      mutedRef.current = false
      volumeRef.current = restored
      setMuted(false)
      setVolumeState(restored)
      if (video) {
        video.muted = false
        video.volume = restored
      }
      return
    }
    mutedRef.current = true
    setMuted(true)
    if (video) video.muted = true
  }, [])

  const setRate = useCallback((value: number) => {
    const next = snapSpeed(value)
    rateRef.current = next
    setRateState(next)
    const video = videoRef.current
    if (video) video.playbackRate = next
  }, [])

  const toggleFullscreen = useCallback(() => {
    void window.player?.toggleFullscreen().then((value) => setFullscreen(value))
  }, [])

  const openDialog = useCallback(() => {
    void window.player?.openDialog().then((filePath) => {
      if (filePath) openPath(filePath)
    })
  }, [openPath])

  const summarize = useCallback(async () => {
    const current = mediaRef.current
    const api = window.player
    if (!current || !api) return { ok: false as const, message: SUMMARY_NEED_VIDEO }
    const result = await api.createSummary({
      videoPath: current.filePath,
      timestampSeconds: currentTimeRef.current,
      durationSeconds: durationRef.current > 0 ? durationRef.current : current.durationSeconds,
    })
    if (result.ok) return { ok: true as const, message: SUMMARY_PENDING }
    return { ok: false as const, message: result.message }
  }, [])

  const holdTime = useCallback((holding: boolean) => {
    dragging.current = holding
  }, [])

  useEffect(() => {
    const api = window.player
    if (!api) return
    let cancelled = false
    void api.takeInitialFile().then((filePath) => {
      if (!cancelled && filePath) openPath(filePath)
    })
    const offOpen = api.onOpenFile((filePath) => openPath(filePath))
    const offFull = api.onFullscreen((value) => setFullscreen(value))
    return () => {
      cancelled = true
      offOpen()
      offFull()
    }
  }, [openPath])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onTime = () => {
      if (dragging.current || clockLock.current !== 0) return
      const shown = streamOffset.current + video.currentTime
      if (!Number.isFinite(shown)) return
      rememberTime(shown)
    }
    const onMeta = () => {
      applyPrefs(video)
      const current = mediaRef.current
      if (current?.strategy === 'native' && Number.isFinite(video.duration) && video.duration > 0) {
        durationRef.current = video.duration
        setDuration(video.duration)
      }
      setBuffering(false)
    }
    const onPlay = () => {
      setPlaying(true)
      setBuffering(false)
    }
    const onPause = () => setPlaying(false)
    const onWaiting = () => setBuffering(true)
    const onPlaying = () => {
      applyPrefs(video)
      setBuffering(false)
      setPhase('ready')
    }
    const onEnded = () => {
      wantPlay.current = false
      setPlaying(false)
      setBuffering(false)
    }
    const onError = () => {
      if (video.error?.code === MediaError.MEDIA_ERR_ABORTED) return
      const current = mediaRef.current
      if (!current || !activeUrl.current) return
      if (video.currentSrc && !urlsMatch(video.currentSrc, activeUrl.current)) return
      const next = fallbackStrategy({
        ext: extensionOf(current.filePath),
        videoCodec: current.videoCodec,
        audioCodec: current.audioCodec,
        current: current.strategy,
      })
      if (!next) {
        setPhase('error')
        setError(ERR_PLAYBACK)
        setBuffering(false)
        setPlaying(false)
        return
      }
      void startPlayback(current, next, currentTimeRef.current, session.current)
    }

    video.addEventListener('timeupdate', onTime)
    video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('ended', onEnded)
    video.addEventListener('error', onError)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('ended', onEnded)
      video.removeEventListener('error', onError)
    }
  }, [startPlayback])

  useEffect(() => {
    return () => {
      if (seekTimer.current) window.clearTimeout(seekTimer.current)
      if (flashTimer.current) window.clearTimeout(flashTimer.current)
    }
  }, [])

  return {
    videoRef,
    media,
    phase,
    error,
    playing,
    currentTime,
    duration,
    volume,
    muted,
    rate,
    buffering,
    fullscreen,
    seekFlash,
    playbackUrl,
    playbackSession,
    desktop,
    openPath,
    openDialog,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    changeVolume,
    toggleMute,
    setRate,
    toggleFullscreen,
    summarize,
    holdTime,
  }
}
