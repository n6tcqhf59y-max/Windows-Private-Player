export const SKIP_SECONDS = 10

export type ShortcutCommand =
  | { type: 'seek'; seconds: number }
  | { type: 'toggle-play' }
  | { type: 'volume'; delta: number }
  | { type: 'mute' }
  | { type: 'fullscreen' }
  | { type: 'close-speed' }
  | { type: 'close-settings' }
  | { type: 'open-file' }

export function shortcutForKey(input: {
  key: string
  code: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  speedOpen?: boolean
  settingsOpen?: boolean
  fullscreen?: boolean
}): ShortcutCommand | null {
  const key = input.key
  const code = input.code
  const ctrl = Boolean(input.ctrlKey)
  const meta = Boolean(input.metaKey)
  const alt = Boolean(input.altKey)
  const shift = Boolean(input.shiftKey)

  if (ctrl || meta || alt) {
    if (ctrl && !meta && !alt && !shift && key.toLowerCase() === 'o') return { type: 'open-file' }
    return null
  }

  if (key === 'Escape' || code === 'Escape') {
    if (input.settingsOpen) return { type: 'close-settings' }
    if (input.speedOpen) return { type: 'close-speed' }
    if (input.fullscreen) return { type: 'fullscreen' }
    return null
  }

  // Left/Right always skip, even when a slider or button is focused.
  if (key === 'ArrowLeft' || code === 'ArrowLeft') return { type: 'seek', seconds: -SKIP_SECONDS }
  if (key === 'ArrowRight' || code === 'ArrowRight') return { type: 'seek', seconds: SKIP_SECONDS }

  if (key === ' ' || code === 'Space' || key === 'MediaPlayPause') return { type: 'toggle-play' }
  if (key === 'ArrowUp' || code === 'ArrowUp' || key === 'AudioVolumeUp') return { type: 'volume', delta: 0.05 }
  if (key === 'ArrowDown' || code === 'ArrowDown' || key === 'AudioVolumeDown') return { type: 'volume', delta: -0.05 }
  if (key === 'm' || key === 'M' || key === 'AudioVolumeMute') return { type: 'mute' }
  if (key === 'f' || key === 'F' || key === 'F11' || code === 'F11') return { type: 'fullscreen' }
  return null
}
