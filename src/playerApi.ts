import type { OpenPlaybackRequest, ProbeResult, SummaryCreateResult } from '../shared/types.ts'

export interface PlayerApi {
  probe(filePath: string): Promise<ProbeResult>
  openPlayback(request: OpenPlaybackRequest): Promise<{ url: string }>
  takeInitialFile(): Promise<string | null>
  openDialog(): Promise<string | null>
  getPathForFile(file: File): string
  createSummary(input: {
    videoPath: string
    timestampSeconds: number
    durationSeconds: number | null
  }): Promise<SummaryCreateResult>
  minimize(): Promise<void>
  toggleMaximize(): Promise<boolean>
  close(): Promise<void>
  toggleFullscreen(): Promise<boolean>
  getAppInfo(): Promise<{ version: string; packaged: boolean; platform: string }>
  makeDefaultPlayer(): Promise<{ ok: boolean; message: string }>
  restoreDefaultPlayer(): Promise<{ ok: boolean; message: string }>
  grabPreviewFrame(filePath: string, time: number): Promise<{ ok: true; jpeg: ArrayBuffer } | { ok: false }>
  cancelPreviewFrame(): Promise<void>
  windowChrome: 'overlay' | 'custom'
  onOpenFile(callback: (filePath: string) => void): () => void
  onFullscreen(callback: (value: boolean) => void): () => void
  onMaximized(callback: (value: boolean) => void): () => void
}

declare global {
  interface Window {
    player?: PlayerApi
  }
}

export {}
