import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [version, setVersion] = useState('1.0.9')
  const [status, setStatus] = useState<string | null>(null)
  const [ok, setOk] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<null | 'set' | 'restore'>(null)

  useEffect(() => {
    if (!open) return
    void window.player?.getAppInfo().then((info) => setVersion(info.version))
  }, [open])

  if (!open) return null

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="no-drag w-full max-w-lg rounded-3xl bg-[#141618] p-6 text-left shadow-2xl ring-1 ring-white/10"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="settings-title" className="text-lg font-semibold tracking-tight text-white">
            设置
          </h2>
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            aria-label="关闭设置"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </div>

        <section className="mt-5 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <h3 className="text-[14px] font-medium text-white">默认播放器</h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-white/55">
            把 Windows Private Player 直接设为已登记视频格式的默认打开方式，不用再逐个格式确认。设置前会记下原来的播放器；「恢复系统默认播放器」会改回去。如果系统拒绝这次更改，会打开「默认应用」页面。这不是 Windows 公开的做法，系统更新后可能失效。
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              className="h-11 rounded-full px-5"
              disabled={busy !== null || !window.player}
              onClick={() => {
                setBusy('set')
                void window.player
                  ?.makeDefaultPlayer()
                  .then((result) => {
                    setOk(result.ok)
                    setStatus(result.message)
                  })
                  .finally(() => setBusy(null))
              }}
            >
              {busy === 'set' ? '正在设置…' : '一键设为默认播放器'}
            </Button>
            <Button
              variant="outline"
              className="h-11 rounded-full border-white/15 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white"
              disabled={busy !== null || !window.player}
              onClick={() => {
                setBusy('restore')
                void window.player
                  ?.restoreDefaultPlayer()
                  .then((result) => {
                    setOk(result.ok)
                    setStatus(result.message)
                  })
                  .finally(() => setBusy(null))
              }}
            >
              {busy === 'restore' ? '正在恢复…' : '恢复系统默认播放器'}
            </Button>
          </div>
          {status ? (
            <p role="status" className={ok ? 'mt-3 text-[13px] leading-relaxed text-primary' : 'mt-3 text-[13px] leading-relaxed text-[#fb7185]'}>
              {status}
            </p>
          ) : null}
        </section>

        <p className="mt-4 text-[12px] text-white/35">版本 {version}</p>
      </div>
    </div>
  )
}
