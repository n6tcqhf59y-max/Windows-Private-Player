import type { PlaybackStrategy } from './types.ts'

export function buildFfmpegArgs(options: {
  strategy: Exclude<PlaybackStrategy, 'native'>
  filePath: string
  startSec: number
  hasAudio: boolean
}): string[] {
  const start = Math.max(0, Number.isFinite(options.startSec) ? options.startSec : 0)
  const args = [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    start.toFixed(3),
    '-i',
    options.filePath,
    '-map',
    '0:v:0',
  ]
  if (options.hasAudio) args.push('-map', '0:a:0')

  if (options.strategy === 'remux-mp4') {
    args.push(
      '-c',
      'copy',
      '-f',
      'mp4',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1',
    )
    return args
  }

  if (options.strategy === 'remux-webm') {
    args.push('-c', 'copy', '-f', 'webm', 'pipe:1')
    return args
  }

  args.push(
    '-vf',
    "scale=w='min(1920,iw)':h=-2:flags=fast_bilinear",
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '23',
  )
  if (options.hasAudio) {
    args.push('-c:a', 'aac', '-ac', '2', '-b:a', '160k', '-ar', '48000')
  } else {
    args.push('-an')
  }
  args.push('-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', 'pipe:1')
  return args
}
