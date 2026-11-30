export type PlaybackStrategy = 'native' | 'remux-mp4' | 'remux-webm' | 'transcode'

export type ProbeErrorCode = 'missing' | 'not-file' | 'no-video' | 'probe-failed' | 'ffmpeg-missing'

export interface MediaInfo {
  filePath: string
  fileName: string
  durationSeconds: number | null
  videoCodec: string | null
  audioCodec: string | null
  strategy: PlaybackStrategy
  hasAudio: boolean
}

export type ProbeResult =
  | ({ ok: true } & MediaInfo)
  | { ok: false; code: ProbeErrorCode; message: string }

export interface OpenPlaybackRequest {
  filePath: string
  strategy: PlaybackStrategy
  startSec: number
  hasAudio: boolean
}

export interface SummaryJob {
  version: 1
  id: string
  videoPath: string
  fileName: string
  durationSeconds: number | null
  timestampSeconds: number
  createdAt: string
}

export type SummaryCreateResult =
  | { ok: true; jobId: string }
  | { ok: false; code: 'no-path' | 'missing' | 'write-failed'; message: string }
