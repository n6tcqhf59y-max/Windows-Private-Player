import path from 'node:path'

export interface WrittenChoice {
  ext: string
  progId: string
  classicHash: string
  latestHash: string
}

/** What Windows reports after the registry write. Hash fields are diagnostic only. */
export interface EffectiveObservation {
  ext: string
  progId: string
  friendlyApp: string
  executable: string
  choiceProgId: string
  classicHash: string
  latestProgId: string
  latestHash: string
  error: string
}

export interface DefaultAppDecision {
  ok: boolean
  openSettings: boolean
  stage: 'success' | 'effective' | 'write' | 'query'
  attempts: number
  log: string
}

export function defaultAppCheckLogPath(localAppData: string): string {
  return path.win32.join(localAppData, 'Windows Private Player', 'default-app-check.log')
}

export function defaultAppAccepted(rows: { ext: string; progId: string }[], observations: EffectiveObservation[]): boolean {
  if (rows.length === 0) return false
  return rows.every((row) => {
    const found = observations.find((item) => item.ext.toLowerCase() === row.ext.toLowerCase())
    if (!found || found.error) return false
    return found.progId.trim().toLowerCase() === row.progId.trim().toLowerCase()
  })
}

export function parseEffectiveQuery(stdout: string): EffectiveObservation[] {
  const observations: EffectiveObservation[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const [ext, progId, friendlyApp, executable, choiceProgId, classicHash, latestProgId, latestHash, error] = trimmed.split('\t')
    if (!ext?.startsWith('.')) continue
    observations.push({
      ext,
      progId: progId ?? '',
      friendlyApp: friendlyApp ?? '',
      executable: executable ?? '',
      choiceProgId: choiceProgId ?? '',
      classicHash: classicHash ?? '',
      latestProgId: latestProgId ?? '',
      latestHash: latestHash ?? '',
      error: error ?? '',
    })
  }
  return observations
}

export function formatDefaultAppCheck(input: {
  ok: boolean
  openSettings: boolean
  stage: DefaultAppDecision['stage']
  attempts: number
  rows: WrittenChoice[]
  observations: EffectiveObservation[]
  error?: string
  now?: string
}): string {
  const when = input.now ?? new Date().toISOString()
  const lines = [
    `${when} result=${input.ok ? 'success' : 'failed'} stage=${input.stage} attempts=${input.attempts} openSettings=${input.openSettings ? 'yes' : 'no'}`,
  ]
  if (input.error) lines.push(`error=${input.error.replace(/\s+/g, ' ').slice(0, 300)}`)
  for (const row of input.rows) {
    const found = input.observations.find((item) => item.ext.toLowerCase() === row.ext.toLowerCase())
    const classic = !found ? 'missing' : found.classicHash === row.classicHash ? 'match' : 'mismatch'
    const latest = !found ? 'missing' : found.latestHash === row.latestHash ? 'match' : 'mismatch'
    const parts = [
      row.ext,
      `progId=${found?.progId ?? ''}`,
      `expected=${row.progId}`,
      `friendly=${found?.friendlyApp ?? ''}`,
      `exe=${found?.executable ?? ''}`,
      `classic=${classic}`,
      `latest=${latest}`,
    ]
    if (found?.error) parts.push(`error=${found.error.replace(/\s+/g, ' ').slice(0, 180)}`)
    lines.push(parts.join(' '))
  }
  return `${lines.join('\n')}\n`
}

export async function confirmVideoDefaults(input: {
  write: () => Promise<WrittenChoice[]>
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
  let written: WrittenChoice[] = []
  let observations: EffectiveObservation[] = []
  let queryError = ''
  for (let writeIndex = 0; writeIndex < writes; writeIndex += 1) {
    try {
      written = await input.write()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'write'
      return {
        ok: false,
        openSettings: true,
        stage: 'write',
        attempts,
        log: formatDefaultAppCheck({
          ok: false,
          openSettings: true,
          stage: 'write',
          attempts,
          rows: written,
          observations,
          error: message,
          now: input.now?.(),
        }),
      }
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
      if (defaultAppAccepted(written, observations)) {
        return {
          ok: true,
          openSettings: false,
          stage: 'success',
          attempts,
          log: formatDefaultAppCheck({
            ok: true,
            openSettings: false,
            stage: 'success',
            attempts,
            rows: written,
            observations,
            now: input.now?.(),
          }),
        }
      }
    }
  }
  const stage = queryError && observations.length === 0 ? 'query' : 'effective'
  return {
    ok: false,
    openSettings: true,
    stage,
    attempts,
    log: formatDefaultAppCheck({
      ok: false,
      openSettings: true,
      stage,
      attempts,
      rows: written,
      observations,
      error: queryError || undefined,
      now: input.now?.(),
    }),
  }
}
