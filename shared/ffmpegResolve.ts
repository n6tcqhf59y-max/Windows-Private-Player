import path from 'node:path'

export function resolveFfmpegPath(options: {
  platform: NodeJS.Platform
  resourcesPath?: string
  envPath?: string
  staticPath?: string | null
  exists: (candidate: string) => boolean
}): string | null {
  const executable = options.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const candidates: string[] = []
  if (options.envPath) candidates.push(options.envPath)
  if (options.resourcesPath) {
    candidates.push(path.join(options.resourcesPath, 'ffmpeg-bin', executable))
  }
  if (options.staticPath) {
    const unpacked = options.staticPath.includes('app.asar')
      ? options.staticPath.replaceAll('app.asar', 'app.asar.unpacked')
      : options.staticPath
    candidates.push(unpacked)
  }
  for (const candidate of candidates) {
    if (candidate && options.exists(candidate)) return candidate
  }
  return null
}
