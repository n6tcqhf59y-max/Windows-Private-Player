import type { ProbeErrorCode } from './types.ts'

export const SUMMARY_PENDING = '正在生成总结，完成后会放到桌面'
export const SUMMARY_NEED_VIDEO = '请先打开一个视频'
export const SUMMARY_WRITE_FAILED = '无法写入总结任务，请检查是否有权限创建文件夹。'
export const SUMMARY_FILE_GONE = '视频文件已经不存在，无法创建总结任务。'
export const SUMMARY_NO_PATH = '请先打开一个视频'

export const ERR_MISSING = '找不到该文件。它可能已被移动或删除。'
export const ERR_NOT_FILE = '这不是一个可以播放的文件。'
export const ERR_NO_VIDEO = '这个文件里没有可播放的视频画面。'
export const ERR_PROBE = '无法读取这个视频。文件可能已损坏。'
export const ERR_FFMPEG =
  '缺少解码组件，暂时不能播放这种格式。请确认已安装 ffmpeg，或在 Windows 上重新打包安装。'
export const ERR_PLAYBACK = '无法播放此视频。编码可能不受支持，或文件已损坏。'

export const DEFAULT_APP_SET =
  '已将 Windows Private Player 设为这些视频格式的默认打开方式。之后双击这些文件会用本播放器打开。'
export const DEFAULT_APP_DEV =
  '现在是开发运行，还没有安装。请先在 Windows 上执行 npm run dist，安装 1.0.9。开发运行不会修改系统默认应用。'
export const DEFAULT_APP_UNSUPPORTED = '设置默认播放器只在 Windows 上可用。'
export const DEFAULT_APP_FAILED =
  '没能直接设为默认播放器，系统的校验可能已经变化。已打开「默认应用」页面，请在其中选择 Windows Private Player。'
export const DEFAULT_APP_RESTORED =
  '已将这些视频格式恢复为设置本播放器之前的默认打开方式。'
export const DEFAULT_APP_RESTORED_UNTRACKED =
  '没有找到设置前的记录，已取消本播放器的默认关联，交回系统原来的打开方式。'
export const DEFAULT_APP_RESTORE_FAILED =
  '没能恢复原来的默认播放器。已打开「默认应用」页面，请在其中重新选择。'

export const LOADING_OPEN = '正在打开'
export const LOADING_REMUX = '正在准备播放'
export const LOADING_TRANSCODE = '正在转码，马上开始'

export function probeErrorMessage(code: ProbeErrorCode): string {
  switch (code) {
    case 'missing':
      return ERR_MISSING
    case 'not-file':
      return ERR_NOT_FILE
    case 'no-video':
      return ERR_NO_VIDEO
    case 'ffmpeg-missing':
      return ERR_FFMPEG
    case 'probe-failed':
      return ERR_PROBE
  }
}
