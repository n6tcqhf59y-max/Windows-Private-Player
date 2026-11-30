export const SPEED_MIN = 0.1
export const SPEED_MAX = 4
export const SPEED_MARKS = [0.5, 1, 1.25, 1.5, 2] as const

/** Pull values that land next to 1× onto 1× so the default speed is easy to hit. */
export function snapSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1
  const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, value))
  const rounded = Math.round(clamped * 100) / 100
  if (Math.abs(rounded - 1) <= 0.03) return 1
  return rounded
}
