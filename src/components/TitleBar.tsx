import { Minus, Settings, Square, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AppMark } from './AppMark'

function RestoreIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
      <rect x="4" y="2.5" width="8.5" height="8.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.5 5.2H3.2A1.2 1.2 0 0 0 2 6.4v6.2A1.2 1.2 0 0 0 3.2 13.8h6.2a1.2 1.2 0 0 0 1.2-1.2v-.3" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

export function TitleBar({
  fileName,
  chrome,
  maximized,
  settingsOpen,
  onOpenSettings,
  className,
}: {
  fileName: string | null
  chrome: 'overlay' | 'custom'
  maximized: boolean
  settingsOpen: boolean
  onOpenSettings: () => void
  className?: string
}) {
  return (
    <header className={cn('drag-region flex h-10 shrink-0 items-center justify-between pl-3.5', chrome === 'overlay' ? 'pr-40' : 'pr-1', className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <AppMark className="size-5 shrink-0" />
        <span className="shrink-0 text-[13px] font-medium tracking-wide text-white/90">Windows Private Player</span>
        {fileName ? (
          <>
            <span className="text-white/25">/</span>
            <span className="truncate text-[13px] text-white/50">{fileName}</span>
          </>
        ) : null}
      </div>
      <div className="no-drag flex shrink-0 items-center">
        <button
          type="button"
          className={`grid h-10 w-10 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white ${settingsOpen ? 'bg-white/10 text-white' : ''}`}
          aria-label="设置"
          aria-expanded={settingsOpen}
          onClick={onOpenSettings}
        >
          <Settings className="size-4" />
        </button>
        {chrome === 'custom' ? (
          <>
          <button type="button" className="grid h-10 w-11 place-items-center text-white/70 transition-colors hover:bg-white/10 hover:text-white" aria-label="最小化" onClick={() => void window.player?.minimize()}>
            <Minus className="size-3.5" />
          </button>
          <button type="button" className="grid h-10 w-11 place-items-center text-white/70 transition-colors hover:bg-white/10 hover:text-white" aria-label={maximized ? '还原' : '最大化'} onClick={() => void window.player?.toggleMaximize()}>
            {maximized ? <RestoreIcon /> : <Square className="size-3" />}
          </button>
          <button type="button" className="grid h-10 w-11 place-items-center text-white/70 transition-colors hover:bg-[#e81123] hover:text-white" aria-label="关闭" onClick={() => void window.player?.close()}>
            <X className="size-4" />
          </button>
          </>
        ) : (
          <span className="sr-only">窗口按钮由系统绘制</span>
        )}
      </div>
    </header>
  )
}
