export function clampPlaybackTime(time: number, duration: number): number {
  if (!Number.isFinite(time) || time < 0) return 0
  if (Number.isFinite(duration) && duration > 0) return Math.min(time, duration)
  return time
}
