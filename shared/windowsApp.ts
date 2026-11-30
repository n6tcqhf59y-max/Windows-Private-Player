import { FILE_ASSOCIATIONS } from './formats.ts'

/** Window title, shortcut name, and the name Windows shows in 默认应用. */
export const PRODUCT_NAME = 'Windows Private Player'

/**
 * Value name under HKCU\Software\RegisteredApplications.
 * The ms-settings deep link uses this exact string.
 */
export const REGISTERED_APP_NAME = 'Windows Private Player'

export const CAPABILITIES_KEY = 'Software\\Windows Private Player\\Capabilities'

export function progIdFor(ext: string): string {
  return `WindowsPrivatePlayer.${ext}`
}

export interface RegEntry {
  /** Path under HKCU, using backslashes, without the hive. */
  key: string
  /** Null sets the key's default value. */
  valueName: string | null
  data: string
}

export function associationRegistryPlan(exePath: string): RegEntry[] {
  const command = `"${exePath}" "%1"`
  const icon = `${exePath},0`
  const entries: RegEntry[] = []
  for (const item of FILE_ASSOCIATIONS) {
    const progId = progIdFor(item.ext)
    entries.push(
      { key: `Software\\Classes\\${progId}`, valueName: null, data: item.description },
      { key: `Software\\Classes\\${progId}\\DefaultIcon`, valueName: null, data: icon },
      { key: `Software\\Classes\\${progId}\\shell`, valueName: null, data: 'open' },
      { key: `Software\\Classes\\${progId}\\shell\\open\\command`, valueName: null, data: command },
      { key: `Software\\Classes\\.${item.ext}\\OpenWithProgids`, valueName: progId, data: '' },
      { key: `${CAPABILITIES_KEY}\\FileAssociations`, valueName: `.${item.ext}`, data: progId },
    )
  }
  entries.push(
    { key: 'Software\\RegisteredApplications', valueName: REGISTERED_APP_NAME, data: CAPABILITIES_KEY },
    { key: CAPABILITIES_KEY, valueName: 'ApplicationName', data: PRODUCT_NAME },
    { key: CAPABILITIES_KEY, valueName: 'ApplicationDescription', data: '个人视频播放器，不保留播放记录。' },
    { key: CAPABILITIES_KEY, valueName: 'ApplicationIcon', data: icon },
  )
  return entries
}

export function defaultAppsSettingsUri(): string {
  return `ms-settings:defaultapps?registeredAppUser=${encodeURIComponent(REGISTERED_APP_NAME)}`
}
