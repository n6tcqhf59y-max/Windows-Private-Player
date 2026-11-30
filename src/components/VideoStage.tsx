import { useEffect, useRef, useState, type RefObject } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { EmptyState } from './EmptyState'

export function VideoStage({
  videoRef,
  phase,
  error,
  fileName,
  loadingLabel,
  showSpinner,
  seekFlash,
  cursorHidden,
  desktop,
  onOpen,
  onTogglePlay,
  onToggleFullscreen,
  onSummarize,
  onWheelVolume,
}: {
  videoRef: RefObject<HTMLVideoElement | null>
  phase: 'empty' | 'loading' | 'ready' | 'error'
  error: string | null
  fileName: string | null
  loadingLabel: string
  showSpinner: boolean
  seekFlash: string | null
  cursorHidden: boolean
  desktop: boolean
  onOpen: () => void
  onTogglePlay: () => void
  onToggleFullscreen: () => void
  onSummarize: () => void
  onWheelVolume: (delta: number) => void
}) {
  const clickTimer = useRef<number | null>(null)
  const wheelRef = useRef<HTMLDivElement>(null)
  const showVideo = phase === 'ready' || phase === 'loading'
  const [delayedSpinner, setDelayedSpinner] = useState(false)

  useEffect(() => {
    if (!showSpinner) {
      setDelayedSpinner(false)
      return
    }
    const timer = window.setTimeout(() => setDelayedSpinner(true), 280)
    return () => window.clearTimeout(timer)
  }, [showSpinner])

  useEffect(() => {
    const node = wheelRef.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      if (phase === 'empty') return
      event.preventDefault()
      onWheelVolume(event.deltaY < 0 ? 0.05 : -0.05)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [onWheelVolume, phase])

  return (
    <div
      ref={wheelRef}
      className={cn('relative h-full w-full overflow-hidden bg-[#08090b]', cursorHidden && 'cursor-none')}
      onClick={() => {
        if (!showVideo) return
        if (clickTimer.current) window.clearTimeout(clickTimer.current)
        clickTimer.current = window.setTimeout(() => {
          onTogglePlay()
          clickTimer.current = null
        }, 220)
      }}
      onDoubleClick={() => {
        if (!showVideo) return
        if (clickTimer.current) window.clearTimeout(clickTimer.current)
        clickTimer.current = null
        onToggleFullscreen()
      }}
    >
      <video
        ref={videoRef}
        className={cn('h-full w-full bg-black object-contain', showVideo ? 'block' : 'hidden')}
        playsInline
        aria-label={fileName ? `正在播放 ${fileName}` : '视频画面'}
      />
      {phase === 'empty' ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(183,243,223,0.09),transparent_58%)]">
          <EmptyState desktop={desktop} onOpen={onOpen} />
        </div>
      ) : null}
      {phase === 'error' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <p className="max-w-md text-[18px] font-medium leading-relaxed text-white">{error}</p>
          {fileName ? <p className="mt-2 max-w-md truncate text-[13px] text-white/45">{fileName}</p> : null}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button className="h-10 rounded-full px-4" onClick={onOpen} disabled={!desktop}>
              打开其他视频
            </Button>
            {fileName ? (
              <Button variant="outline" className="h-10 rounded-full border-white/15 bg-white/5 px-4 text-white hover:bg-white/10" onClick={onSummarize}>
                总结视频
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {delayedSpinner && phase !== 'error' && phase !== 'empty' ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex items-center gap-2.5 rounded-full bg-black/55 px-4 py-2 text-[13px] text-white/85 ring-1 ring-white/10 backdrop-blur-md">
            <Loader2 className="spin size-4 text-primary" />
            {loadingLabel}
          </div>
        </div>
      ) : null}
      {seekFlash ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="rounded-full bg-black/55 px-4 py-2 text-[15px] tabular-nums text-white ring-1 ring-white/10">{seekFlash}</div>
        </div>
      ) : null}
    </div>
  )
}
