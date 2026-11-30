import type { PlaybackStrategy } from './types.ts'

const NATIVE_EXT = new Set(['.mp4', '.m4v', '.mov', '.webm', '.ogv'])
const MP4_VIDEO = new Set(['h264', 'avc1'])
const WEBM_VIDEO = new Set(['vp8', 'vp9', 'av1'])
const MP4_NATIVE_VIDEO = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1'])
const OGV_VIDEO = new Set(['theora', 'vp8', 'vp9'])
const MP4_AUDIO = new Set(['aac', 'mp3', 'opus'])
const WEBM_AUDIO = new Set(['opus', 'vorbis'])
const OGV_AUDIO = new Set(['vorbis', 'opus'])

export function normalizeCodec(codec: string | null | undefined): string | null {
  if (!codec) return null
  const normalized = codec.toLowerCase().replace(/[^a-z0-9]/g, '')
  return normalized || null
}

function audioOk(codec: string | null, allowed: Set<string>): boolean {
  return codec === null || allowed.has(codec)
}

export function decideStrategy(input: {
  ext: string
  videoCodec: string | null
  audioCodec: string | null
  allowNative?: boolean
}): PlaybackStrategy {
  const ext = input.ext.toLowerCase()
  const video = normalizeCodec(input.videoCodec)
  const audio = normalizeCodec(input.audioCodec)
  const allowNative = input.allowNative !== false

  if (allowNative && NATIVE_EXT.has(ext) && nativeCodecs(ext, video, audio)) {
    return 'native'
  }
  if (video && MP4_VIDEO.has(video) && audioOk(audio, MP4_AUDIO)) return 'remux-mp4'
  if (video && WEBM_VIDEO.has(video) && audioOk(audio, WEBM_AUDIO)) return 'remux-webm'
  return 'transcode'
}

function nativeCodecs(ext: string, video: string | null, audio: string | null): boolean {
  if (video === null && audio === null) return true
  if (ext === '.webm') {
    return (video === null || WEBM_VIDEO.has(video)) && audioOk(audio, WEBM_AUDIO)
  }
  if (ext === '.ogv') {
    return (video === null || OGV_VIDEO.has(video)) && audioOk(audio, OGV_AUDIO)
  }
  return (video === null || MP4_NATIVE_VIDEO.has(video)) && audioOk(audio, MP4_AUDIO)
}

export function fallbackStrategy(input: {
  ext: string
  videoCodec: string | null
  audioCodec: string | null
  current: PlaybackStrategy
}): PlaybackStrategy | null {
  if (input.current === 'transcode') return null
  if (input.current === 'remux-mp4' || input.current === 'remux-webm') return 'transcode'
  const next = decideStrategy({ ...input, allowNative: false })
  return next === 'native' ? 'transcode' : next
}
