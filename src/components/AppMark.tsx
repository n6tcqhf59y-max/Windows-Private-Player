import { cn } from '@/lib/utils'

export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('text-primary', className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="currentColor" fillOpacity="0.12" />
      <rect x="0.6" y="0.6" width="30.8" height="30.8" rx="7.4" fill="none" stroke="currentColor" strokeOpacity="0.45" />
      <path d="M13 10.2c-.7 0-1.3.6-1.3 1.3v9c0 .7.6 1.3 1.3 1.3.2 0 .5 0 .7-.2l7.2-4.5c.7-.4.7-1.4 0-1.8l-7.2-4.5c-.2-.2-.5-.2-.7-.2z" fill="currentColor" />
    </svg>
  )
}
