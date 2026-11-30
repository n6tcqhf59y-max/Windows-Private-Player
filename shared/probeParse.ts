export interface ParsedProbe {
  durationSeconds: number | null
  container: string | null
  videoCodec: string | null
  audioCodec: string | null
}

export function parseFfmpegProbe(stderr: string): ParsedProbe {
  const container = /Input #\d+,\s*([^,\n]+)/.exec(stderr)?.[1]?.trim() ?? null
  let durationSeconds: number | null = null
  const duration = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr)
  if (duration) {
    durationSeconds =
      Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
    if (!Number.isFinite(durationSeconds)) durationSeconds = null
  }
  const videoCodec = /Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?:\s*Video:\s*([^\s,(]+)/.exec(stderr)?.[1] ?? null
  const audioCodec = /Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?:\s*Audio:\s*([^\s,(]+)/.exec(stderr)?.[1] ?? null
  return { durationSeconds, container, videoCodec, audioCodec }
}
