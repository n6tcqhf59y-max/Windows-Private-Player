import { FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AppMark } from './AppMark'

const CHIPS = ['MP4', 'MKV', 'MOV', 'WebM', 'AVI', 'WMV', 'M4V']

export function EmptyState({ desktop, onOpen }: { desktop: boolean; onOpen: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-7">
        <AppMark className="mx-auto size-16" />
      </div>
      <h1 className="text-[28px] font-semibold tracking-tight text-white">把视频放进来</h1>
      <p className="mt-2 max-w-md text-[14px] leading-relaxed text-white/55">
        {desktop
          ? '拖到窗口上，或从这里打开。设为默认应用之后，在资源管理器里双击视频也会直接开始播放。'
          : '这是界面预览。打开本机视频、文件关联和总结任务需要在桌面窗口里使用。'}
      </p>
      <Button className="mt-6 h-11 rounded-full px-5 text-[14px]" onClick={onOpen} disabled={!desktop}>
        <FolderOpen />
        打开视频
      </Button>
      <div className="mt-8 flex max-w-lg flex-wrap justify-center gap-2">
        {CHIPS.map((chip) => (
          <span key={chip} className="rounded-full bg-white/[0.04] px-2.5 py-1 text-[11px] tracking-[0.08em] text-white/45 ring-1 ring-white/10">
            {chip}
          </span>
        ))}
      </div>
      <p className="mt-8 text-[12px] tracking-wide text-white/35">空格 播放 · ← → 10 秒 · ↑ ↓ 音量 · M 静音 · F 全屏</p>
    </div>
  )
}
