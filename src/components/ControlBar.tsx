import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize2, Pause, Play, Sparkles, Volume1, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { useSeekPreview } from '../hooks/useSeekPreview'
import { seekBarEnlarged } from '../../shared/preview.ts'
import { formatTime } from '../../shared/time.ts'
import type { PlaybackStrategy } from '../../shared/types.ts'
import { SeekPreview } from './SeekPreview'
import { SpeedControl } from './SpeedControl'

export function ControlBar({
  playing,
  currentTime,
  duration,
  volume,
  muted,
  rate,
  speedOpen,
  fullscreen,
  onSpeedOpenChange,
  onTogglePlay,
  onSeek,
  onHold,
  onVolume,
  onToggleMute,
  onRate,
  onToggleFullscreen,
  onSummarize,
  previewSession,
  previewUrl,
  previewPath,
  previewStrategy,
  hasVideo,
}: {
  playing: boolean
  currentTime: number
  duration: number
  volume: number
  muted: boolean
  rate: number
  speedOpen: boolean
  fullscreen: boolean
  onSpeedOpenChange: (open: boolean) => void
  onTogglePlay: () => void
  onSeek: (time: number) => void
  onHold: (holding: boolean) => void
  onVolume: (value: number) => void
  onToggleMute: () => void
  onRate: (value: number) => void
  onToggleFullscreen: () => void
  onSummarize: () => void
  previewSession: number
  previewUrl: string | null
  previewPath: string | null
  previewStrategy: PlaybackStrategy | null
  hasVideo: boolean
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const overBar = useRef(false)
  const [dragValue, setDragValue] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [clientX, setClientX] = useState(0)
  const clientXRef = useRef(0)
  const [anchorTop, setAnchorTop] = useState(0)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [ghost, setGhost] = useState<{ time: number; clientX: number; anchorTop: number } | null>(null)
  const shown = dragValue ?? currentTime
  const max = duration > 0 ? duration : 0
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const previewTime = dragging ? dragValue : hoverTime
  const { bitmap, showFrame } = useSeekPreview({
    active: previewTime != null && max > 0,
    time: previewTime,
    duration: max,
    session: previewSession,
    nativeUrl: previewUrl,
    filePath: previewPath,
    strategy: previewStrategy,
    hasVideo,
  })

  useEffect(() => {
    if (!dragging) return
    const move = (event: PointerEvent) => {
      clientXRef.current = event.clientX
      setClientX(event.clientX)
      const top = barRef.current?.getBoundingClientRect().top
      if (top != null) setAnchorTop(top)
    }
    const up = () => {
      setDragging(false)
      if (!overBar.current || max <= 0) {
        setHoverTime(null)
        return
      }
      const rect = barRef.current?.getBoundingClientRect()
      if (!rect) return
      const ratio = Math.min(1, Math.max(0, (clientXRef.current - rect.left) / rect.width))
      setHoverTime(ratio * max)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [dragging, max])

  useEffect(() => {
    if (previewTime == null) {
      setPreviewOpen(false)
      const timer = window.setTimeout(() => setGhost(null), 160)
      return () => window.clearTimeout(timer)
    }
    setPreviewOpen(true)
  }, [previewTime])

  useEffect(() => {
    if (previewTime == null) return
    setGhost({ time: previewTime, clientX, anchorTop })
  }, [previewTime, clientX, anchorTop])

  return (
    <div className="bg-gradient-to-t from-black via-black/75 to-transparent px-5 pb-4 pt-16 sm:px-6 sm:pb-5">
      <div
        ref={barRef}
        className="relative"
        onPointerEnter={(event) => {
          overBar.current = true
          if (max <= 0 || dragging) return
          const rect = event.currentTarget.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
          clientXRef.current = event.clientX
          setClientX(event.clientX)
          setAnchorTop(rect.top)
          setHoverTime(ratio * max)
        }}
        onPointerMove={(event) => {
          if (max <= 0) return
          const rect = event.currentTarget.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
          clientXRef.current = event.clientX
          setClientX(event.clientX)
          setAnchorTop(rect.top)
          if (!dragging) setHoverTime(ratio * max)
        }}
        onPointerLeave={() => {
          overBar.current = false
          if (!dragging) setHoverTime(null)
        }}
      >
        {ghost ? (
          <SeekPreview
            open={previewOpen}
            time={ghost.time}
            clientX={ghost.clientX}
            anchorTop={ghost.anchorTop}
            bitmap={bitmap}
            showFrame={showFrame}
          />
        ) : null}
        <Slider
          min={0}
          max={max > 0 ? max : 1}
          step={0.1}
          disabled={max <= 0}
          enlarged={seekBarEnlarged({ hovering: hoverTime != null, dragging })}
          hoverScale={false}
          value={[max > 0 ? Math.min(shown, max) : 0]}
          aria-label="播放进度"
          onPointerDown={(event) => {
            onHold(true)
            setDragging(true)
            clientXRef.current = event.clientX
            setClientX(event.clientX)
            const top = barRef.current?.getBoundingClientRect().top
            if (top != null) setAnchorTop(top)
          }}
          onValueChange={([value]) => {
            onHold(true)
            setDragging(true)
            setDragValue(value ?? 0)
          }}
          onValueCommit={([value]) => {
            onHold(false)
            setDragging(false)
            setDragValue(null)
            onSeek(value ?? 0)
          }}
        />
      </div>
      <div className="mt-1.5 flex items-center gap-2 sm:gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="size-11 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white"
          aria-label={playing ? '暂停' : '播放'}
          onClick={onTogglePlay}
        >
          {playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
        </Button>
        <p className="min-w-[92px] text-[13px] tabular-nums tracking-wide text-white/75">
          {formatTime(shown)}
          <span className="px-1 text-white/30">/</span>
          {max > 0 ? formatTime(max) : '--:--'}
        </p>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            aria-label={muted || volume === 0 ? '取消静音' : '静音'}
            onClick={onToggleMute}
          >
            <VolumeIcon />
          </Button>
          <Slider
            className="hidden w-24 sm:flex"
            min={0}
            max={1}
            step={0.01}
            value={[muted ? 0 : volume]}
            aria-label="音量"
            onValueChange={([value]) => onVolume(value ?? 0)}
          />
        </div>
        <div className="flex-1" />
        <SpeedControl rate={rate} open={speedOpen} onOpenChange={onSpeedOpenChange} onRate={onRate} />
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-full border-white/15 bg-white/5 px-3.5 text-[13px] text-white hover:bg-white/10"
          onClick={onSummarize}
        >
          <Sparkles className="text-primary" />
          总结视频
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full text-white/80 hover:bg-white/10 hover:text-white"
          aria-label={fullscreen ? '退出全屏' : '全屏'}
          onClick={onToggleFullscreen}
        >
          {fullscreen ? <Minimize2 /> : <Maximize />}
        </Button>
      </div>
    </div>
  )
}
