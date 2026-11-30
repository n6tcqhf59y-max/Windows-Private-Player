import { useEffect, useRef, useState } from 'react'
import { firstVideoPath } from '../shared/fileArg.ts'
import { LOADING_OPEN, LOADING_REMUX, LOADING_TRANSCODE, SUMMARY_NEED_VIDEO } from '../shared/messages.ts'
import { ControlBar } from './components/ControlBar'
import { SettingsPanel } from './components/SettingsPanel'
import { StatusToast } from './components/StatusToast'
import { TitleBar } from './components/TitleBar'
import { VideoStage } from './components/VideoStage'
import { usePlayer } from './hooks/usePlayer'
import { useShortcuts } from './hooks/useShortcuts'
import { cn } from './lib/utils'

export default function App() {
  const player = usePlayer()
  const [speedOpen, setSpeedOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'success' | 'error' } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [chromeHidden, setChromeHidden] = useState(false)
  const dragDepth = useRef(0)
  const toastTimer = useRef<number | null>(null)
  const chrome = window.player?.windowChrome ?? 'custom'

  useShortcuts({
    openDialog: player.openDialog,
    togglePlay: player.togglePlay,
    seekBy: player.seekBy,
    changeVolume: player.changeVolume,
    toggleMute: player.toggleMute,
    toggleFullscreen: player.toggleFullscreen,
    fullscreen: player.fullscreen,
    speedOpen,
    settingsOpen,
    closeSpeed: () => setSpeedOpen(false),
    closeSettings: () => setSettingsOpen(false),
  })

  useEffect(() => {
    const api = window.player
    if (!api) return
    return api.onMaximized(setMaximized)
  }, [])

  useEffect(() => {
    if (!player.playing || speedOpen || settingsOpen || player.phase !== 'ready') {
      setChromeHidden(false)
      return
    }
    let timer = window.setTimeout(() => setChromeHidden(true), 2400)
    const poke = () => {
      setChromeHidden(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setChromeHidden(true), 2400)
    }
    window.addEventListener('mousemove', poke)
    window.addEventListener('focusin', poke)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('mousemove', poke)
      window.removeEventListener('focusin', poke)
    }
  }, [player.playing, player.phase, speedOpen, settingsOpen])

  const showToast = (text: string, tone: 'info' | 'success' | 'error') => {
    setToast({ text, tone })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 7000)
  }

  const onSummarize = () => {
    void player.summarize().then((result) => {
      showToast(result.message, result.ok ? 'success' : result.message === SUMMARY_NEED_VIDEO ? 'info' : 'error')
    })
  }

  const hideControls = chromeHidden && player.playing && player.phase === 'ready'
  const loadingLabel =
    player.media?.strategy === 'transcode'
      ? LOADING_TRANSCODE
      : player.media?.strategy === 'remux-mp4' || player.media?.strategy === 'remux-webm'
        ? LOADING_REMUX
        : LOADING_OPEN
  const showControls = Boolean(player.media) && player.phase !== 'error' && player.phase !== 'empty'

  return (
    <div
      className="relative flex h-full flex-col bg-[#08090b] text-foreground"
      onDragEnter={(event) => {
        if (!event.dataTransfer?.types?.includes('Files')) return
        event.preventDefault()
        dragDepth.current += 1
        setDragOver(true)
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer?.types?.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragOver(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        dragDepth.current = 0
        setDragOver(false)
        const paths = [...event.dataTransfer.files]
          .map((file) => window.player?.getPathForFile(file) ?? '')
          .filter(Boolean)
        const chosen = firstVideoPath(paths)
        if (chosen) player.openPath(chosen)
      }}
    >
      {!player.fullscreen ? (
        <TitleBar
          fileName={player.media?.fileName ?? null}
          chrome={chrome}
          maximized={maximized}
          settingsOpen={settingsOpen}
          onOpenSettings={() => setSettingsOpen((value) => !value)}
        />
      ) : null}
      <div className="relative min-h-0 flex-1">
        <VideoStage
          videoRef={player.videoRef}
          phase={player.phase}
          error={player.error}
          fileName={player.media?.fileName ?? null}
          loadingLabel={loadingLabel}
          showSpinner={player.buffering && player.phase !== 'empty'}
          seekFlash={player.seekFlash}
          cursorHidden={hideControls}
          desktop={player.desktop}
          onOpen={player.openDialog}
          onTogglePlay={player.togglePlay}
          onToggleFullscreen={player.toggleFullscreen}
          onSummarize={onSummarize}
          onWheelVolume={player.changeVolume}
        />
        {player.fullscreen ? (
          <TitleBar
            fileName={player.media?.fileName ?? null}
            chrome={chrome}
            maximized={maximized}
            settingsOpen={settingsOpen}
            onOpenSettings={() => setSettingsOpen((value) => !value)}
            className={cn(
              'absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-200',
              hideControls && 'pointer-events-none opacity-0',
            )}
          />
        ) : null}
        {showControls ? (
          <div className={cn('absolute inset-x-0 bottom-0 z-20 transition-opacity duration-200', hideControls && 'pointer-events-none opacity-0')}>
            <ControlBar
              playing={player.playing}
              currentTime={player.currentTime}
              duration={player.duration}
              volume={player.volume}
              muted={player.muted}
              rate={player.rate}
              speedOpen={speedOpen}
              fullscreen={player.fullscreen}
              onSpeedOpenChange={setSpeedOpen}
              onTogglePlay={player.togglePlay}
              onSeek={player.seekTo}
              onHold={player.holdTime}
              onVolume={player.setVolume}
              onToggleMute={player.toggleMute}
              onRate={player.setRate}
              onToggleFullscreen={player.toggleFullscreen}
              onSummarize={onSummarize}
              previewSession={player.playbackSession}
              previewUrl={player.media?.strategy === 'native' ? player.playbackUrl : null}
              previewPath={player.media?.filePath ?? null}
              previewStrategy={player.media?.strategy ?? null}
              hasVideo={Boolean(player.media?.videoCodec) || player.media?.strategy === 'native'}
            />
          </div>
        ) : null}
        <StatusToast text={toast?.text ?? null} tone={toast?.tone ?? 'info'} />
        <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        {dragOver ? (
          <div className="absolute inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-[2px]">
            <div className="rounded-3xl border border-dashed border-primary/50 bg-primary/10 px-10 py-8 text-center">
              <p className="text-lg font-medium text-white">松开即可播放</p>
              <p className="mt-1 text-sm text-white/60">
                {player.media ? '将替换当前视频，并从开头播放' : '从开头播放这个视频'}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
