import { cn } from '@/lib/utils'

export function StatusToast({
  text,
  tone,
}: {
  text: string | null
  tone: 'info' | 'success' | 'error'
}) {
  if (!text) return null
  return (
    <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2">
      <div
        role="status"
        aria-live="polite"
        className="toast-in pointer-events-auto flex items-center gap-2.5 rounded-full bg-[#121316]/90 px-4 py-2 text-[13px] text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
      >
        <span
          className={cn(
            'size-1.5 rounded-full',
            tone === 'success' && 'bg-primary',
            tone === 'info' && 'bg-white/70',
            tone === 'error' && 'bg-[#fb7185]',
          )}
        />
        {text}
      </div>
    </div>
  )
}
