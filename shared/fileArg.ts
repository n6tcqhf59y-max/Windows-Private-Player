import { VIDEO_EXT_SET } from './formats.ts'

export function extensionOf(filePath: string): string {
  const clean = filePath.split('?')[0] ?? filePath
  const slash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'))
  const base = slash >= 0 ? clean.slice(slash + 1) : clean
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot).toLowerCase() : ''
}

export function extractVideoPath(argv: readonly string[]): string | null {
  for (let index = argv.length - 1; index >= 1; index -= 1) {
    const arg = argv[index]
    if (!arg || arg.startsWith('-')) continue
    if (VIDEO_EXT_SET.has(extensionOf(arg))) return arg
  }
  return null
}

export function firstVideoPath(paths: readonly string[]): string | null {
  for (const filePath of paths) {
    if (VIDEO_EXT_SET.has(extensionOf(filePath))) return filePath
  }
  return paths[0] ?? null
}
