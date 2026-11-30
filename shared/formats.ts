/** Extensions registered by the installer and accepted when opening a file. */
export const VIDEO_EXTENSIONS = [
  'mp4',
  'mkv',
  'mov',
  'webm',
  'avi',
  'wmv',
  'm4v',
  'flv',
  'mpeg',
  'mpg',
  'ts',
  'm2ts',
  '3gp',
  'ogv',
  'vob',
  'm2v',
  'asf',
] as const

export type VideoExtension = (typeof VIDEO_EXTENSIONS)[number]

export const VIDEO_EXT_SET = new Set(VIDEO_EXTENSIONS.map((ext) => `.${ext}`))

export const FILE_ASSOCIATIONS: { ext: VideoExtension; mimeType: string; description: string }[] = [
  { ext: 'mp4', mimeType: 'video/mp4', description: 'MP4 视频' },
  { ext: 'mkv', mimeType: 'video/x-matroska', description: 'MKV 视频' },
  { ext: 'mov', mimeType: 'video/quicktime', description: 'MOV 视频' },
  { ext: 'webm', mimeType: 'video/webm', description: 'WebM 视频' },
  { ext: 'avi', mimeType: 'video/x-msvideo', description: 'AVI 视频' },
  { ext: 'wmv', mimeType: 'video/x-ms-wmv', description: 'WMV 视频' },
  { ext: 'm4v', mimeType: 'video/x-m4v', description: 'M4V 视频' },
  { ext: 'flv', mimeType: 'video/x-flv', description: 'FLV 视频' },
  { ext: 'mpeg', mimeType: 'video/mpeg', description: 'MPEG 视频' },
  { ext: 'mpg', mimeType: 'video/mpeg', description: 'MPEG 视频' },
  { ext: 'ts', mimeType: 'video/mp2t', description: 'MPEG-TS 视频' },
  { ext: 'm2ts', mimeType: 'video/mp2t', description: 'M2TS 视频' },
  { ext: '3gp', mimeType: 'video/3gpp', description: '3GP 视频' },
  { ext: 'ogv', mimeType: 'video/ogg', description: 'OGV 视频' },
  { ext: 'vob', mimeType: 'video/dvd', description: 'VOB 视频' },
  { ext: 'm2v', mimeType: 'video/mpeg', description: 'M2V 视频' },
  { ext: 'asf', mimeType: 'video/x-ms-asf', description: 'ASF 视频' },
]
