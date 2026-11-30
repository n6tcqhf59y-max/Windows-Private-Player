import path from 'node:path'
import type { DefaultAppDecision, EffectiveObservation, WrittenChoice } from './defaultAppCheck.ts'
import { progIdFor } from './windowsApp.ts'

export interface HandlerSnapshot {
  ext: string
  progId: string
  friendlyApp: string
  executable: string
}

export interface DefaultAppSnapshot {
  version: 1
  formats: HandlerSnapshot[]
}

export interface RestoreStep {
  ext: string
  action: 'write' | 'clear'
  progId: string
}

export function defaultAppSnapshotPath(localAppData: string): string {
  return path.win32.join(localAppData, 'Windows Private Player', 'default-app-snapshot.json')
}

export function isOurHandler(ext: string, handler: { progId: string; friendlyApp: string; executable: string }): boolean {
  const normalized = ext.startsWith('.') ? ext.slice(1) : ext
  if (handler.progId.trim().toLowerCase() === progIdFor(normalized).toLowerCase()) return true
  const executable = handler.executable.replaceAll('/', '\\').toLowerCase()
  return handler.friendlyApp.trim() === 'Windows Private Player' && executable.endsWith('\\windowsprivateplayer.exe')
}

export function isOpenWithHandler(handler: { progId: string; friendlyApp: string; executable: string }): boolean {
  const executable = handler.executable.replaceAll('/', '\\').toLowerCase()
  if (executable.endsWith('\\openwith.exe')) return true
  if (handler.friendlyApp.trim() === '选取应用') return true
  const progId = handler.progId.trim().toLowerCase()
  return progId === 'applications\\openwith.exe' || progId.endsWith('\\openwith.exe')
}

export function mergeHandlerSnapshot(
  existing: DefaultAppSnapshot | null,
  current: EffectiveObservation[],
  extensions: string[],
): DefaultAppSnapshot {
  const previous = new Map((existing?.formats ?? []).map((item) => [item.ext.toLowerCase(), item]))
  const formats: HandlerSnapshot[] = []
  for (const ext of extensions) {
    const observed = current.find((item) => item.ext.toLowerCase() === ext.toLowerCase())
    const saved = previous.get(ext.toLowerCase())
    if (!observed || observed.error || isOurHandler(ext, observed)) {
      if (saved && !isOurHandler(ext, saved)) formats.push(saved)
      continue
    }
    formats.push({
      ext,
      progId: observed.progId.trim(),
      friendlyApp: observed.friendlyApp.trim(),
      executable: observed.executable.trim(),
    })
  }
  return { version: 1, formats }
}

export function parseDefaultAppSnapshot(text: string): DefaultAppSnapshot | null {
  try {
    const parsed = JSON.parse(text) as { version?: unknown; formats?: unknown }
    if (parsed.version !== 1 || !Array.isArray(parsed.formats)) return null
    const formats: HandlerSnapshot[] = []
    for (const item of parsed.formats) {
      if (!item || typeof item !== 'object') return null
      const record = item as Record<string, unknown>
      if (typeof record.ext !== 'string' || !record.ext.startsWith('.')) return null
      if (typeof record.progId !== 'string') return null
      if (typeof record.friendlyApp !== 'string') return null
      if (typeof record.executable !== 'string') return null
      if (isOurHandler(record.ext, { progId: record.progId, friendlyApp: record.friendlyApp, executable: record.executable })) continue
      formats.push({
        ext: record.ext,
        progId: record.progId,
        friendlyApp: record.friendlyApp,
        executable: record.executable,
      })
    }
    return { version: 1, formats }
  } catch {
    return null
  }
}

export function serializeDefaultAppSnapshot(snapshot: DefaultAppSnapshot): string {
  return `${JSON.stringify({ version: 1, formats: snapshot.formats }, null, 2)}\n`
}

export function restorePlan(snapshot: DefaultAppSnapshot | null, extensions: string[]): RestoreStep[] {
  const saved = new Map((snapshot?.formats ?? []).map((item) => [item.ext.toLowerCase(), item]))
  return extensions.map((ext) => {
    const entry = saved.get(ext.toLowerCase())
    if (!entry || !entry.progId.trim() || isOurHandler(ext, entry) || isOpenWithHandler(entry)) {
      return { ext, action: 'clear' as const, progId: '' }
    }
    return { ext, action: 'write' as const, progId: entry.progId.trim() }
  })
}

export function restoreAccepted(steps: RestoreStep[], observations: EffectiveObservation[]): boolean {
  if (steps.length === 0) return false
  return steps.every((step) => {
    const found = observations.find((item) => item.ext.toLowerCase() === step.ext.toLowerCase())
    if (!found || found.error) return false
    if (step.action === 'write') return found.progId.trim().toLowerCase() === step.progId.toLowerCase()
    return !isOurHandler(step.ext, found)
  })
}

export function formatRestoreCheck(input: {
  ok: boolean
  openSettings: boolean
  stage: DefaultAppDecision['stage']
  attempts: number
  mode: 'snapshot' | 'clear'
  steps: RestoreStep[]
  observations: EffectiveObservation[]
  written?: WrittenChoice[]
  error?: string
  now?: string
}): string {
  const when = input.now ?? new Date().toISOString()
  const lines = [
    `${when} result=${input.ok ? 'success' : 'failed'} stage=${input.stage} action=restore mode=${input.mode} attempts=${input.attempts} openSettings=${input.openSettings ? 'yes' : 'no'}`,
  ]
  if (input.error) lines.push(`error=${input.error.replace(/\s+/g, ' ').slice(0, 300)}`)
  for (const step of input.steps) {
    const found = input.observations.find((item) => item.ext.toLowerCase() === step.ext.toLowerCase())
    const row = input.written?.find((item) => item.ext.toLowerCase() === step.ext.toLowerCase())
    const classic =
      step.action === 'clear'
        ? 'cleared'
        : !found
          ? 'missing'
          : !row
            ? 'unchecked'
            : found.classicHash === row.classicHash
              ? 'match'
              : 'mismatch'
    const parts = [
      step.ext,
      `progId=${found?.progId ?? ''}`,
      `expected=${step.action === 'write' ? step.progId : 'system'}`,
      `friendly=${found?.friendlyApp ?? ''}`,
      `exe=${found?.executable ?? ''}`,
      `classic=${classic}`,
    ]
    if (found?.error) parts.push(`error=${found.error.replace(/\s+/g, ' ').slice(0, 180)}`)
    lines.push(parts.join(' '))
  }
  return `${lines.join('\n')}\n`
}

export async function preservePreviousHandlers(input: {
  existing: DefaultAppSnapshot | null
  extensions: string[]
  query: () => Promise<EffectiveObservation[]>
  save: (snapshot: DefaultAppSnapshot) => void
}): Promise<'saved' | 'kept' | 'skipped'> {
  let current: EffectiveObservation[]
  try {
    current = await input.query()
  } catch {
    return 'skipped'
  }
  const merged = mergeHandlerSnapshot(input.existing, current, input.extensions)
  const changed = serializeDefaultAppSnapshot(merged) !== serializeDefaultAppSnapshot(input.existing ?? { version: 1, formats: [] })
  if (!changed) return 'kept'
  try {
    input.save(merged)
  } catch {
    const recordsNewHandler = current.some((item) => {
      if (item.error || isOurHandler(item.ext, item)) return false
      const saved = input.existing?.formats.find((format) => format.ext.toLowerCase() === item.ext.toLowerCase())
      return !saved || saved.progId !== item.progId.trim()
    })
    if (recordsNewHandler) throw new Error('snapshot')
  }
  return 'saved'
}

export async function confirmRestore(input: {
  mode: 'snapshot' | 'clear'
  write: () => Promise<{ steps: RestoreStep[]; written: WrittenChoice[] }>
  notify: () => Promise<void>
  query: () => Promise<EffectiveObservation[]>
  pause: (ms: number) => Promise<void>
  writes?: number
  queriesPerWrite?: number
  now?: () => string
}): Promise<DefaultAppDecision> {
  const writes = input.writes ?? 2
  const queriesPerWrite = input.queriesPerWrite ?? 4
  let attempts = 0
  let steps: RestoreStep[] = []
  let written: WrittenChoice[] = []
  let observations: EffectiveObservation[] = []
  let queryError = ''
  for (let writeIndex = 0; writeIndex < writes; writeIndex += 1) {
    try {
      const applied = await input.write()
      steps = applied.steps
      written = applied.written
    } catch (error) {
      const message = error instanceof Error ? error.message : 'write'
      return restoreDecision({
        ok: false,
        openSettings: true,
        stage: 'write',
        attempts,
        mode: input.mode,
        steps,
        observations,
        written,
        error: message,
        now: input.now?.(),
      })
    }
    for (let queryIndex = 0; queryIndex < queriesPerWrite; queryIndex += 1) {
      attempts += 1
      try {
        await input.notify()
      } catch {
        // Flushing the shell cache is best-effort. The handler query decides.
      }
      await input.pause(queryIndex === 0 ? 200 : 400)
      try {
        observations = await input.query()
        queryError = ''
      } catch (error) {
        queryError = error instanceof Error ? error.message : 'query'
        observations = []
        continue
      }
      if (restoreAccepted(steps, observations)) {
        return restoreDecision({
          ok: true,
          openSettings: false,
          stage: 'success',
          attempts,
          mode: input.mode,
          steps,
          observations,
          written,
          now: input.now?.(),
        })
      }
    }
  }
  const stage = queryError && observations.length === 0 ? 'query' : 'effective'
  return restoreDecision({
    ok: false,
    openSettings: true,
    stage,
    attempts,
    mode: input.mode,
    steps,
    observations,
    written,
    error: queryError || undefined,
    now: input.now?.(),
  })
}

function restoreDecision(input: {
  ok: boolean
  openSettings: boolean
  stage: DefaultAppDecision['stage']
  attempts: number
  mode: 'snapshot' | 'clear'
  steps: RestoreStep[]
  observations: EffectiveObservation[]
  written: WrittenChoice[]
  error?: string
  now?: string
}): DefaultAppDecision {
  return {
    ok: input.ok,
    openSettings: input.openSettings,
    stage: input.stage,
    attempts: input.attempts,
    log: formatRestoreCheck(input),
  }
}
