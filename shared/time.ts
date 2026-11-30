export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  if (hours > 0) return `${hours}:${mm}:${ss}`
  return `${mm}:${ss}`
}

export function formatRate(rate: number): string {
  if (!Number.isFinite(rate)) return '1×'
  const rounded = Math.round(rate * 100) / 100
  const text = rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return `${text}×`
}
