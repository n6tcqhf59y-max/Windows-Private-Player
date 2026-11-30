import { useEffect, useRef } from 'react'
import { shortcutForKey } from '../../shared/shortcuts.ts'

interface ShortcutActions {
  openDialog: () => void
  togglePlay: () => void
  seekBy: (delta: number) => void
  changeVolume: (delta: number) => void
  toggleMute: () => void
  toggleFullscreen: () => void
  fullscreen: boolean
  speedOpen: boolean
  settingsOpen: boolean
  closeSpeed: () => void
  closeSettings: () => void
}

export function useShortcuts(actions: ShortcutActions) {
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const current = actionsRef.current
      const command = shortcutForKey({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        speedOpen: current.speedOpen,
        settingsOpen: current.settingsOpen,
        fullscreen: current.fullscreen,
      })
      if (!command) return

      event.preventDefault()
      event.stopPropagation()

      switch (command.type) {
        case 'open-file':
          current.openDialog()
          break
        case 'toggle-play':
          current.togglePlay()
          break
        case 'seek':
          current.seekBy(command.seconds)
          break
        case 'volume':
          current.changeVolume(command.delta)
          break
        case 'mute':
          current.toggleMute()
          break
        case 'fullscreen':
          current.toggleFullscreen()
          break
        case 'close-speed':
          current.closeSpeed()
          break
        case 'close-settings':
          current.closeSettings()
          break
      }
    }
    // Capture phase runs before a focused slider can turn the arrow keys into a one-step nudge.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}
