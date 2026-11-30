import type { SummaryJob } from './types.ts'

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SummaryJobInput {
  id: string
  videoPath: string
  fileName: string
  durationSeconds: number | null
  timestampSeconds: number
  createdAt: string
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function buildSummaryJob(input: SummaryJobInput): SummaryJob {
  if (!ID_PATTERN.test(input.id)) {
    throw new Error('invalid job id')
  }
  if (!input.videoPath.trim()) {
    throw new Error('missing video path')
  }
  if (!input.fileName.trim() || input.fileName.includes('/') || input.fileName.includes('\\')) {
    throw new Error('invalid file name')
  }
  if (!Number.isFinite(input.timestampSeconds) || input.timestampSeconds < 0) {
    throw new Error('invalid timestamp')
  }
  let durationSeconds: number | null = null
  if (input.durationSeconds !== null) {
    if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 0) {
      durationSeconds = null
    } else {
      durationSeconds = round3(input.durationSeconds)
    }
  }
  return {
    version: 1,
    id: input.id.toLowerCase(),
    videoPath: input.videoPath,
    fileName: input.fileName,
    durationSeconds,
    timestampSeconds: round3(input.timestampSeconds),
    createdAt: input.createdAt,
  }
}
