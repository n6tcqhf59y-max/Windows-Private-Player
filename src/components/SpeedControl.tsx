import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { formatRate } from '../../shared/time.ts'
import { SPEED_MARKS, SPEED_MAX, SPEED_MIN } from '../../shared/speed.ts'
import { cn } from '@/lib/utils'

export function SpeedControl({
  rate,
  open,
  onOpenChange,
  onRate,
}: {
  rate: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onRate: (value: number) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onOpenChange(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [open, onOpenChange])

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant="ghost"
        size="sm"
        className={cn('h-9 rounded-full px-3 text-[13px] tabular-nums text-white/85 hover:bg-white/10 hover:text-white', open && 'bg-white/10 text-white')}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`播放速度 ${formatRate(rate)}`}
        onClick={() => onOpenChange(!open)}
      >
        {formatRate(rate)}
      </Button>
      {open ? (
        <div role="dialog" aria-label="播放速度" className="absolute bottom-12 right-0 z-30 w-[280px] rounded-2xl bg-[#16181b]/95 p-4 text-left shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-baseline justify-between">
            <p className="text-[13px] text-white/60">播放速度</p>
            <p className="text-[22px] font-medium tabular-nums tracking-tight text-white">{formatRate(rate)}</p>
          </div>
          <Slider
            className="mt-3"
            min={SPEED_MIN}
            max={SPEED_MAX}
            step={0.01}
            value={[rate]}
            aria-label="播放速度"
            onValueChange={([value]) => onRate(value ?? 1)}
          />
          <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-white/35">
            <span>0.1×</span>
            <span>4.0×</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SPEED_MARKS.map((mark) => {
              const active = Math.abs(rate - mark) < 0.001
              return (
                <button
                  key={mark}
                  type="button"
                  aria-pressed={active}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[12px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'bg-primary text-primary-foreground' : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white',
                  )}
                  onClick={() => onRate(mark)}
                >
                  {formatRate(mark)}
                </button>
              )
            })}
          </div>
          <button type="button" className="mt-3 text-[12px] text-white/55 underline-offset-4 hover:text-white hover:underline" onClick={() => onRate(1)}>
            回到 1.0×
          </button>
        </div>
      ) : null}
    </div>
  )
}
