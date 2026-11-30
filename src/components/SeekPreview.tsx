import { useLayoutEffect, useRef, useState } from 'react'
import { clampPreviewBox } from '../../shared/preview.ts'
import { formatTime } from '../../shared/time.ts'

const PREVIEW_WIDTH = 200

export function SeekPreview({
  open,
  time,
  clientX,
  anchorTop,
  bitmap,
  showFrame,
}: {
  open: boolean
  time: number
  clientX: number
  anchorTop: number
  bitmap: ImageBitmap | null
  showFrame: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ left: 0, top: 0 })
  const aspect = bitmap && bitmap.height > 0 ? bitmap.width / bitmap.height : 16 / 9

  useLayoutEffect(() => {
    const height = rootRef.current?.offsetHeight ?? (showFrame ? PREVIEW_WIDTH / aspect + 28 : 28)
    setBox(
      clampPreviewBox({
        pointerX: clientX,
        anchorTop,
        width: PREVIEW_WIDTH,
        height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }),
    )
  }, [anchorTop, aspect, clientX, open, showFrame, bitmap])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !bitmap) return
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  }, [bitmap])

  return (
    <div
      ref={rootRef}
      className="pointer-events-none fixed z-40 w-[200px] overflow-hidden rounded-xl bg-[#141618]/88 text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-md"
      style={{
        left: box.left,
        top: box.top,
        opacity: open ? 1 : 0,
        transform: open ? 'scale(1)' : 'scale(0.975)',
        transition: open
          ? 'opacity 230ms ease, transform 230ms cubic-bezier(.3,1.4,.5,1)'
          : 'opacity 150ms ease, transform 150ms ease',
      }}
    >
      {showFrame ? (
        <div className="relative bg-white/[0.06]" style={{ aspectRatio: aspect }}>
          {bitmap ? <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" /> : null}
        </div>
      ) : null}
      <p className="px-2 py-1 text-center text-[12px] tabular-nums tracking-wide text-white/90">{formatTime(time)}</p>
    </div>
  )
}
