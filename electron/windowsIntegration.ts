import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  confirmVideoDefaults,
  defaultAppCheckLogPath,
  parseEffectiveQuery,
  type EffectiveObservation,
  type WrittenChoice,
} from '../shared/defaultAppCheck.ts'
import {
  confirmRestore,
  defaultAppSnapshotPath,
  parseDefaultAppSnapshot,
  preservePreviousHandlers,
  restorePlan,
  serializeDefaultAppSnapshot,
  type DefaultAppSnapshot,
  type RestoreStep,
} from '../shared/defaultAppSnapshot.ts'
import { FILE_ASSOCIATIONS } from '../shared/formats.ts'
import { userChoiceHash } from '../shared/userChoiceHash.ts'
import { userChoiceLatestCanonical, userChoiceLatestHash } from '../shared/userChoiceLatest.ts'
import { associationRegistryPlan, defaultAppsSettingsUri, progIdFor, type RegEntry } from '../shared/windowsApp.ts'

export function defaultAppsUri(): string {
  return defaultAppsSettingsUri()
}

export function windowsSystemRoot(): string {
  return process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
}

export function windowsPowerShellPath(): string {
  return path.join(windowsSystemRoot(), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

export function buildRegistryScript(entries: RegEntry[]): string {
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    '$base = [Microsoft.Win32.Registry]::CurrentUser',
    'function Set-Reg([string]$SubKey, [string]$Name, [string]$Data) {',
    '  $key = $base.CreateSubKey($SubKey)',
    '  if ($null -eq $key) { throw "Cannot create $SubKey" }',
    '  $key.SetValue($Name, $Data)',
    '  $key.Close()',
    '}',
  ]
  for (const entry of entries) {
    lines.push(`Set-Reg ${psQuote(entry.key)} ${psQuote(entry.valueName ?? '')} ${psQuote(entry.data)}`)
  }
  return lines.join('\n')
}

export function chunkRegistryEntries(entries: RegEntry[], maxScriptChars = 6000): RegEntry[][] {
  const chunks: RegEntry[][] = []
  let current: RegEntry[] = []
  for (const entry of entries) {
    const next = [...current, entry]
    if (current.length > 0 && buildRegistryScript(next).length > maxScriptChars) {
      chunks.push(current)
      current = [entry]
    } else {
      current = next
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

export async function writeAssociationRegistry(exePath: string): Promise<void> {
  if (!exePath.trim()) throw new Error('missing exe')
  for (const chunk of chunkRegistryEntries(associationRegistryPlan(exePath))) {
    const code = await runPowerShell(buildRegistryScript(chunk))
    if (code !== 0) throw new Error('registry')
  }
  await notifyAssociationsChanged()
}

/**
 * Separate argv entries, passed verbatim.
 * Putting `start "" "uri"` in one /c string makes Node emit \" and cmd.exe never exits.
 */
export function defaultAppsCmdArgs(uri: string = defaultAppsUri()): string[] {
  return ['/c', 'start', '""', `"${uri}"`]
}

export function userChoiceKey(ext: string): string {
  return `Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${ext}\\UserChoice`
}

export interface ChoiceRow {
  ext: string
  progId: string
  classicHash: string
}

export function choiceRowsFor(sid: string, timestamp: Date): ChoiceRow[] {
  return choiceRowsForProgIds(
    sid,
    timestamp,
    FILE_ASSOCIATIONS.map((item) => ({ ext: `.${item.ext}`, progId: progIdFor(item.ext) })),
  )
}

export function choiceRowsForProgIds(sid: string, timestamp: Date, items: { ext: string; progId: string }[]): ChoiceRow[] {
  return items.map((item) => ({
    ext: item.ext,
    progId: item.progId,
    classicHash: userChoiceHash({ ext: item.ext, sid, progId: item.progId, timestamp }),
  }))
}

export function videoExtensions(): string[] {
  return FILE_ASSOCIATIONS.map((item) => `.${item.ext}`)
}

export function buildClearChoiceScript(extensions: string[]): string {
  const body = extensions
    .map(
      (ext) => `
$parent = $base.OpenSubKey(${psQuote(`Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${ext}`)}, $true)
if ($null -ne $parent) {
  try { $parent.DeleteSubKeyTree('UserChoice', $false) } catch {}
  try { $parent.DeleteSubKeyTree('UserChoiceLatest', $false) } catch {}
  $parent.Close()
}
`,
    )
    .join('\n')
  return `$ErrorActionPreference = 'Stop'\n$base = [Microsoft.Win32.Registry]::CurrentUser\n${body}`
}

export function buildPrepareChoiceScript(rows: ChoiceRow[]): string {
  const body = rows
    .map(
      (row) => `
$parent = $base.CreateSubKey(${psQuote(`Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${row.ext}`)})
try { $parent.DeleteSubKeyTree('UserChoice', $false) } catch {}
try { $parent.DeleteSubKeyTree('UserChoiceLatest', $false) } catch {}
$choice = $parent.CreateSubKey('UserChoice')
$choice.SetValue('ProgId', ${psQuote(row.progId)})
$choice.SetValue('Hash', ${psQuote(row.classicHash)})
$choice.Close()
$latest = $parent.CreateSubKey('UserChoiceLatest')
$prog = $latest.CreateSubKey('ProgId')
$prog.SetValue('ProgId', ${psQuote(row.progId)})
$prog.Close()
$latest.Close()
$parent.Close()
$stampKey = $base.OpenSubKey(${psQuote(`Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${row.ext}\\UserChoiceLatest\\ProgId`)})
if ($null -eq $stampKey) { throw 'stamp-missing' }
$hex = [WppFt]::Stamp($stampKey.Handle)
$stampKey.Close()
Write-Output (${psQuote(row.ext)} + '|' + $hex)
`,
    )
    .join('\n')
  return `$ErrorActionPreference = 'Stop'\n${KEY_TIME_HELPER}\n$base = [Microsoft.Win32.Registry]::CurrentUser\n${body}`
}

export function chunkQueryExtensions(extensions: string[], maxEncoded = 24000): string[][] {
  const chunks: string[][] = []
  let current: string[] = []
  for (const ext of extensions) {
    const next = [...current, ext]
    const encoded = Buffer.from(buildEffectiveQueryScript(next), 'utf16le').toString('base64').length
    if (current.length > 0 && encoded > maxEncoded) {
      chunks.push(current)
      current = [ext]
    } else {
      current = next
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

export function buildEffectiveQueryScript(extensions: string[]): string {
  const checks = extensions
    .map(
      (ext) => `
try {
  $choiceProg = ''
  $classic = ''
  $latestProgId = ''
  $latestHash = ''
  $choice = $base.OpenSubKey(${psQuote(userChoiceKey(ext))})
  if ($null -ne $choice) {
    $choiceProg = [string]$choice.GetValue('ProgId')
    $classic = [string]$choice.GetValue('Hash')
    $choice.Close()
  }
  $latestProg = $base.OpenSubKey(${psQuote(`${userChoiceKey(ext).replace(/\\UserChoice$/, '')}\\UserChoiceLatest\\ProgId`)})
  if ($null -ne $latestProg) {
    $latestProgId = [string]$latestProg.GetValue('ProgId')
    $latestProg.Close()
  }
  $latest = $base.OpenSubKey(${psQuote(`${userChoiceKey(ext).replace(/\\UserChoice$/, '')}\\UserChoiceLatest`)})
  if ($null -ne $latest) {
    $latestHash = [string]$latest.GetValue('Hash')
    $latest.Close()
  }
  $progId = [WppAssoc]::Query(20, ${psQuote(ext)})
  $friendly = [WppAssoc]::Query(4, ${psQuote(ext)})
  $exe = [WppAssoc]::Query(2, ${psQuote(ext)})
  Write-Output ((${psQuote(ext)}) + "\`t" + $progId + "\`t" + $friendly + "\`t" + $exe + "\`t" + $choiceProg + "\`t" + $classic + "\`t" + $latestProgId + "\`t" + $latestHash + "\`t")
} catch {
  Write-Output ((${psQuote(ext)}) + "\`t\`t\`t\`t\`t\`t\`t\`t" + (($_.Exception.Message) -replace "\\s+", ' '))
}
`,
    )
    .join('\n')
  return `$ErrorActionPreference = 'Stop'\n${ASSOC_HELPER}\n$base = [Microsoft.Win32.Registry]::CurrentUser\n${checks}`
}

export async function setPerUserVideoDefaults(): Promise<void> {
  const snapshotNote = await rememberPreviousHandlers()
  const context = await readChoiceContext()
  const decision = await confirmVideoDefaults({
    write: () => writeVideoChoiceKeys(context),
    notify: () => notifyAssociationsChanged(),
    query: () => queryEffectiveObservations(),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
  writeCheckLog(`${decision.log.trimEnd()}\nsnapshot=${snapshotNote}\n`)
  if (!decision.ok) throw new Error(decision.stage)
}

export async function restorePerUserVideoDefaults(): Promise<'snapshot' | 'clear'> {
  const snapshot = loadSnapshot()
  const steps = restorePlan(snapshot, videoExtensions())
  const mode = snapshot && snapshot.formats.length > 0 ? 'snapshot' : 'clear'
  const context = await readChoiceContext()
  const decision = await confirmRestore({
    mode,
    write: async () => ({ steps, written: await applyRestoreSteps(context, steps) }),
    notify: () => notifyAssociationsChanged(),
    query: () => queryEffectiveObservations(),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
  writeCheckLog(decision.log)
  if (!decision.ok) throw new Error(decision.stage)
  return mode
}

async function rememberPreviousHandlers(): Promise<'saved' | 'kept' | 'skipped'> {
  const root = process.env.LOCALAPPDATA
  if (!root) return 'skipped'
  return preservePreviousHandlers({
    existing: loadSnapshot(),
    extensions: videoExtensions(),
    query: async () => {
      try {
        return await queryEffectiveObservations()
      } catch {
        return queryEffectiveObservations()
      }
    },
    save: (snapshot) => saveSnapshot(root, snapshot),
  })
}

async function applyRestoreSteps(context: { sid: string; machineId: string }, steps: RestoreStep[]): Promise<WrittenChoice[]> {
  const clearing = steps.filter((step) => step.action === 'clear').map((step) => step.ext)
  const writing = steps.filter((step) => step.action === 'write')
  if (clearing.length > 0) {
    const code = await runPowerShell(buildClearChoiceScript(clearing))
    if (code !== 0) throw new Error('clear')
  }
  if (writing.length === 0) return []
  return writeChoiceKeys(context, writing.map((step) => ({ ext: step.ext, progId: step.progId })))
}

function loadSnapshot(): DefaultAppSnapshot | null {
  const root = process.env.LOCALAPPDATA
  if (!root) return null
  try {
    return parseDefaultAppSnapshot(fs.readFileSync(defaultAppSnapshotPath(root), 'utf8'))
  } catch {
    return null
  }
}

function saveSnapshot(root: string, snapshot: DefaultAppSnapshot): void {
  const file = defaultAppSnapshotPath(root)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, serializeDefaultAppSnapshot(snapshot), 'utf8')
}

function writeCheckLog(body: string): void {
  try {
    const root = process.env.LOCALAPPDATA
    if (!root) return
    const file = defaultAppCheckLogPath(root)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, body, 'utf8')
  } catch {
    // A missing diagnostic file must not change the result the user sees.
  }
}

async function writeVideoChoiceKeys(context: { sid: string; machineId: string }): Promise<WrittenChoice[]> {
  return writeChoiceKeys(
    context,
    FILE_ASSOCIATIONS.map((item) => ({ ext: `.${item.ext}`, progId: progIdFor(item.ext) })),
  )
}

async function writeChoiceKeys(context: { sid: string; machineId: string }, items: { ext: string; progId: string }[]): Promise<WrittenChoice[]> {
  const prepared = await prepareChoiceKeys(choiceRowsForProgIds(context.sid, new Date(), items))
  const latest = prepared.map((row) => ({
    ext: row.ext,
    progId: row.progId,
    classicHash: row.classicHash,
    latestHash: userChoiceLatestHash(
      userChoiceLatestCanonical({
        ext: row.ext,
        sid: context.sid,
        progId: row.progId,
        machineIdTrimmed: context.machineId,
        timestampHex: row.timestampHex,
      }),
    ),
  }))
  await writeLatestHashes(latest)
  return latest
}

async function queryEffectiveObservations(): Promise<EffectiveObservation[]> {
  const extensions = FILE_ASSOCIATIONS.map((item) => `.${item.ext}`)
  let stdout = ''
  for (const chunk of chunkQueryExtensions(extensions)) {
    stdout += await runPowerShellCapture(buildEffectiveQueryScript(chunk))
  }
  return parseEffectiveQuery(stdout)
}

async function readChoiceContext(): Promise<{ sid: string; machineId: string }> {
  const script = `
$ErrorActionPreference = 'Stop'
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value.ToLower()
$raw = [string](Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\SQMClient' -Name MachineID).MachineID
$mid = $raw.Trim()
if ($mid.StartsWith('{') -and $mid.EndsWith('}')) { $mid = $mid.Substring(1, $mid.Length - 2) }
Write-Output $sid
Write-Output $mid
`
  const output = await runPowerShellCapture(script)
  const [sid, machineId] = output.trim().split(/\r?\n/).map((line) => line.trim())
  if (!sid?.startsWith('s-1-') || !machineId) throw new Error('choice-context')
  return { sid, machineId }
}

const KEY_TIME_HELPER = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class WppFt {
  [StructLayout(LayoutKind.Sequential)]
  public struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }
  [StructLayout(LayoutKind.Sequential)]
  public struct SYSTEMTIME {
    public ushort wYear; public ushort wMonth; public ushort wDayOfWeek; public ushort wDay;
    public ushort wHour; public ushort wMinute; public ushort wSecond; public ushort wMilliseconds;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
  public static extern int RegQueryInfoKey(SafeRegistryHandle hKey, IntPtr lpClass, IntPtr lpcchClass, IntPtr lpReserved, IntPtr lpcSubKeys, IntPtr lpcbMaxSubKeyLen, IntPtr lpcbMaxClassLen, IntPtr lpcValues, IntPtr lpcbMaxValueNameLen, IntPtr lpcbMaxValueLen, IntPtr lpcbSecurityDescriptor, out FILETIME lpftLastWriteTime);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool FileTimeToSystemTime(ref FILETIME ft, out SYSTEMTIME st);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool SystemTimeToFileTime(ref SYSTEMTIME st, out FILETIME ft);
  public static string Stamp(SafeRegistryHandle handle) {
    FILETIME ft;
    int rc = RegQueryInfoKey(handle, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out ft);
    if (rc != 0) throw new System.ComponentModel.Win32Exception(rc);
    SYSTEMTIME st;
    if (!FileTimeToSystemTime(ref ft, out st)) throw new InvalidOperationException("filetime");
    FILETIME back;
    if (!SystemTimeToFileTime(ref st, out back)) throw new InvalidOperationException("systemtime");
    return back.dwHighDateTime.ToString("x8") + back.dwLowDateTime.ToString("x8");
  }
}
'@ -ErrorAction Stop
`

const ASSOC_HELPER = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class WppAssoc {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode, EntryPoint = "AssocQueryStringW")]
  public static extern int AssocQueryString(int flags, int str, string assoc, string extra, StringBuilder outBuffer, ref int cch);
  public static string Query(int kind, string assoc) {
    int size = 1024;
    StringBuilder buffer = new StringBuilder(size);
    int hr = AssocQueryString(0, kind, assoc, null, buffer, ref size);
    if (hr == 0) return buffer.ToString();
    if (size <= 1 || size > 8192) return "";
    buffer = new StringBuilder(size);
    int again = size;
    hr = AssocQueryString(0, kind, assoc, null, buffer, ref again);
    if (hr != 0) return "";
    return buffer.ToString();
  }
}
'@ -ErrorAction Stop
`

export function chunkChoiceRows(rows: ChoiceRow[], maxEncoded = 24000): ChoiceRow[][] {
  const chunks: ChoiceRow[][] = []
  let current: ChoiceRow[] = []
  for (const row of rows) {
    const next = [...current, row]
    const encoded = Buffer.from(buildPrepareChoiceScript(next), 'utf16le').toString('base64').length
    if (current.length > 0 && encoded > maxEncoded) {
      chunks.push(current)
      current = [row]
    } else {
      current = next
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

async function prepareChoiceKeys(rows: ChoiceRow[]): Promise<Array<ChoiceRow & { timestampHex: string }>> {
  let output = ''
  for (const chunk of chunkChoiceRows(rows)) {
    output += `${await runPowerShellCapture(buildPrepareChoiceScript(chunk))}\n`
  }
  const stamps = new Map(
    output
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [ext, timestampHex] = line.split('|')
        return [ext, timestampHex] as const
      }),
  )
  return rows.map((row) => {
    const timestampHex = stamps.get(row.ext)
    if (!timestampHex || !/^[0-9a-f]{16}$/.test(timestampHex)) throw new Error('timestamp')
    return { ...row, timestampHex }
  })
}

async function writeLatestHashes(rows: { ext: string; latestHash: string }[]): Promise<void> {
  const body = rows
    .map(
      (row) => `
$key = $base.CreateSubKey(${psQuote(`Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${row.ext}\\UserChoiceLatest`)})
$key.SetValue('Hash', ${psQuote(row.latestHash)})
$key.Close()
`,
    )
    .join('\n')
  const code = await runPowerShell(`$ErrorActionPreference = 'Stop'\n$base = [Microsoft.Win32.Registry]::CurrentUser\n${body}`)
  if (code !== 0) throw new Error('latest-hash')
}

export async function openDefaultAppsSettings(): Promise<void> {
  const root = windowsSystemRoot()
  const cmd = path.join(root, 'System32', 'cmd.exe')
  const started = await run(cmd, defaultAppsCmdArgs(), { windowsVerbatimArguments: true })
  if (started === 0) return
  const explorer = path.join(root, 'explorer.exe')
  await new Promise<void>((resolve, reject) => {
    const child = spawn(explorer, [defaultAppsUri()], { windowsHide: true, stdio: 'ignore', detached: true })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

async function notifyAssociationsChanged(): Promise<void> {
  const script = `
$signature = @'
[DllImport("shell32.dll")]
public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
'@
try {
  Add-Type -Namespace Wpp -Name ShellNotify -MemberDefinition $signature -ErrorAction Stop
  [Wpp.ShellNotify]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}
`
  try {
    await runPowerShell(script)
  } catch {
    // The registry write already succeeded. Explorer will pick it up.
  }
}

function psQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}

function runPowerShell(script: string): Promise<number> {
  return run(windowsPowerShellPath(), ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodePowerShell(script)])
}

function runPowerShellCapture(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      windowsPowerShellPath(),
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodePowerShell(script)],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let stdout = ''
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve(stdout)
      else reject(new Error('powershell'))
    })
  })
}

function run(file: string, args: string[], options: { windowsVerbatimArguments?: boolean } = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      windowsHide: true,
      stdio: 'ignore',
      windowsVerbatimArguments: options.windowsVerbatimArguments,
    })
    child.on('error', reject)
    child.on('exit', (code) => resolve(code ?? 1))
  })
}
