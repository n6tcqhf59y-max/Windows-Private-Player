import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildFfmpegArgs } from '../shared/ffmpegArgs.ts'
import { extractVideoPath, firstVideoPath } from '../shared/fileArg.ts'
import { resolveFfmpegPath } from '../shared/ffmpegResolve.ts'
import { SUMMARY_NEED_VIDEO, SUMMARY_PENDING } from '../shared/messages.ts'
import { parseFfmpegProbe } from '../shared/probeParse.ts'
import { snapSpeed } from '../shared/speed.ts'
import { decideStrategy, fallbackStrategy } from '../shared/strategy.ts'
import { buildSummaryJob } from '../shared/summaryJob.ts'
import { clampPlaybackTime } from '../shared/seek.ts'
import { shortcutForKey } from '../shared/shortcuts.ts'
import { FILE_ASSOCIATIONS } from '../shared/formats.ts'
import { formatRate, formatTime } from '../shared/time.ts'
import { DEFAULT_APP_FAILED, DEFAULT_APP_RESTORE_FAILED, DEFAULT_APP_RESTORED, DEFAULT_APP_RESTORED_UNTRACKED, DEFAULT_APP_SET } from '../shared/messages.ts'
import { confirmRestore, defaultAppSnapshotPath, mergeHandlerSnapshot, parseDefaultAppSnapshot, preservePreviousHandlers, restoreAccepted, restorePlan, serializeDefaultAppSnapshot, type DefaultAppSnapshot } from '../shared/defaultAppSnapshot.ts'
import { userChoiceHash } from '../shared/userChoiceHash.ts'
import { USER_CHOICE_LATEST_SAMPLE, userChoiceLatestCanonical, userChoiceLatestHash, userChoiceLatestModClass } from '../shared/userChoiceLatest.ts'
import { buildPreviewFrameArgs, clampPreviewBox, nearestCachedTime, previewInterval, previewSampleTimes, seekBarEnlarged } from '../shared/preview.ts'
import { associationRegistryPlan, defaultAppsSettingsUri, progIdFor } from '../shared/windowsApp.ts'
import { confirmVideoDefaults, defaultAppAccepted, defaultAppCheckLogPath, parseEffectiveQuery, type EffectiveObservation, type WrittenChoice } from '../shared/defaultAppCheck.ts'
import { buildClearChoiceScript, buildEffectiveQueryScript, buildPrepareChoiceScript, buildRegistryScript, chunkChoiceRows, chunkQueryExtensions, chunkRegistryEntries, choiceRowsFor, defaultAppsCmdArgs, userChoiceKey, videoExtensions } from '../electron/windowsIntegration.ts'
import { nodeWindowsCommandLine, quoteCmdArg } from '../shared/windowsCommandLine.ts'
import { writeSummaryJob } from '../electron/summaryStore.ts'

const MP4_PROBE = `
Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'C:\\\\影片\\\\示例.mp4':
  Duration: 00:01:30.04, start: 0.000000, bitrate: 800 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p, 1280x720, 30 fps
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo
`

const MKV_PROBE = `
Input #0, matroska,webm, from 'D:\\\\Films\\\\clip.mkv':
  Duration: 00:00:02.00, start: 0.000000, bitrate: 123 kb/s
  Stream #0:0: Video: h264 (High), yuv420p, 320x240, 30 fps
  Stream #0:1: Audio: aac (LC), 48000 Hz, stereo, fltp
`

describe('playback decisions', () => {
  it('parses duration and codecs from ffmpeg output', () => {
    const parsed = parseFfmpegProbe(MP4_PROBE)
    expect(parsed.videoCodec).toBe('h264')
    expect(parsed.audioCodec).toBe('aac')
    expect(parsed.durationSeconds).toBeCloseTo(90.04, 2)
  })

  it('plays common browser files directly and remuxes or transcodes the rest', () => {
    expect(decideStrategy({ ext: '.mp4', videoCodec: 'h264', audioCodec: 'aac' })).toBe('native')
    expect(decideStrategy({ ext: '.m4v', videoCodec: 'h264', audioCodec: 'aac' })).toBe('native')
    expect(decideStrategy({ ext: '.webm', videoCodec: 'vp9', audioCodec: 'opus' })).toBe('native')
    expect(decideStrategy({ ext: '.mkv', videoCodec: 'h264', audioCodec: 'aac' })).toBe('remux-mp4')
    expect(decideStrategy({ ext: '.mkv', videoCodec: 'vp9', audioCodec: 'opus' })).toBe('remux-webm')
    expect(decideStrategy({ ext: '.avi', videoCodec: 'mpeg4', audioCodec: 'mp3' })).toBe('transcode')
    expect(decideStrategy({ ext: '.wmv', videoCodec: 'wmv3', audioCodec: 'wmav2' })).toBe('transcode')
    expect(decideStrategy({ ext: '.mp4', videoCodec: 'hevc', audioCodec: 'aac' })).toBe('transcode')
    expect(parseFfmpegProbe(MKV_PROBE).videoCodec).toBe('h264')
  })

  it('falls back from direct playback to a stream, then stops at transcode', () => {
    expect(
      fallbackStrategy({ ext: '.mp4', videoCodec: 'h264', audioCodec: 'aac', current: 'native' }),
    ).toBe('remux-mp4')
    expect(
      fallbackStrategy({ ext: '.mkv', videoCodec: 'h264', audioCodec: 'aac', current: 'remux-mp4' }),
    ).toBe('transcode')
    expect(
      fallbackStrategy({ ext: '.wmv', videoCodec: 'wmv3', audioCodec: null, current: 'transcode' }),
    ).toBeNull()
  })

  it('streams through a pipe and does not write a copy of the video', () => {
    const args = buildFfmpegArgs({
      strategy: 'transcode',
      filePath: 'D:\\影片\\示例.mkv',
      startSec: 12.5,
      hasAudio: true,
    })
    expect(args.at(-1)).toBe('pipe:1')
    expect(args).toContain('libx264')
    expect(args).toContain('12.500')
    expect(args.join(' ')).not.toMatch(/\s-y\s/)
    const remux = buildFfmpegArgs({
      strategy: 'remux-mp4',
      filePath: '/tmp/clip.mkv',
      startSec: 0,
      hasAudio: false,
    })
    expect(remux).toContain('copy')
    expect(remux).not.toContain('0:a:0')
  })
})

describe('ten second skip', () => {
  it('maps arrow keys to a 10 second skip even with no focused control', () => {
    expect(shortcutForKey({ key: 'ArrowRight', code: 'ArrowRight' })).toEqual({ type: 'seek', seconds: 10 })
    expect(shortcutForKey({ key: 'ArrowLeft', code: 'ArrowLeft' })).toEqual({ type: 'seek', seconds: -10 })
    expect(shortcutForKey({ key: 'Unidentified', code: 'ArrowRight' })).toEqual({ type: 'seek', seconds: 10 })
  })

  it('keeps play, volume, mute, and fullscreen on their own keys', () => {
    expect(shortcutForKey({ key: ' ', code: 'Space' })?.type).toBe('toggle-play')
    expect(shortcutForKey({ key: 'ArrowUp', code: 'ArrowUp' })).toEqual({ type: 'volume', delta: 0.05 })
    expect(shortcutForKey({ key: 'm', code: 'KeyM' })?.type).toBe('mute')
    expect(shortcutForKey({ key: 'f', code: 'KeyF' })?.type).toBe('fullscreen')
    expect(shortcutForKey({ key: 'Escape', code: 'Escape', speedOpen: true })?.type).toBe('close-speed')
    expect(shortcutForKey({ key: 'ArrowLeft', code: 'ArrowLeft', settingsOpen: true })).toEqual({ type: 'seek', seconds: -10 })
    expect(shortcutForKey({ key: 'Escape', code: 'Escape', settingsOpen: true, fullscreen: true })?.type).toBe('close-settings')
  })

  it('clamps a skip to the start and the end of the video', () => {
    expect(clampPlaybackTime(0 - 10, 90)).toBe(0)
    expect(clampPlaybackTime(85 + 10, 90)).toBe(90)
    expect(clampPlaybackTime(12.5 + 10, 90)).toBe(22.5)
  })
})

describe('controls', () => {
  it('formats time and makes 1x easy to land on', () => {
    expect(formatTime(0)).toBe('00:00')
    expect(formatTime(65)).toBe('01:05')
    expect(formatTime(3661)).toBe('1:01:01')
    expect(formatTime(Number.NaN)).toBe('00:00')
    expect(formatRate(1)).toBe('1×')
    expect(formatRate(1.25)).toBe('1.25×')
    expect(formatRate(0.1)).toBe('0.1×')
    expect(snapSpeed(1.02)).toBe(1)
    expect(snapSpeed(0.1)).toBe(0.1)
    expect(snapSpeed(4.4)).toBe(4)
    expect(snapSpeed(1.5)).toBe(1.5)
  })
})

describe('opening files', () => {
  it('reads a video path from Windows launch arguments and ignores flags', () => {
    expect(
      extractVideoPath(['WindowsPrivatePlayer.exe', '--allow-file-access-from-files', 'D:\\影片\\示例.mkv']),
    ).toBe('D:\\影片\\示例.mkv')
    expect(extractVideoPath(['electron', '.', '--no-sandbox'])).toBeNull()
    expect(firstVideoPath(['notes.txt', 'C:\\a.mp4', 'C:\\b.mkv'])).toBe('C:\\a.mp4')
  })

  it('resolves a packaged ffmpeg without keeping the copy inside app.asar', () => {
    const resolved = resolveFfmpegPath({
      platform: 'win32',
      resourcesPath: 'C:\\Program Files\\Windows Private Player\\resources',
      staticPath: 'C:\\app\\app.asar\\node_modules\\ffmpeg-static\\ffmpeg.exe',
      exists: (candidate) => candidate.includes('app.asar.unpacked') || candidate.includes('ffmpeg-bin'),
    })
    expect(resolved).toContain(`${path.sep}ffmpeg-bin${path.sep}ffmpeg.exe`)
  })
})

describe('summary jobs', () => {
  it('uses the handoff wording and writes only the job json', () => {
    expect(SUMMARY_PENDING).toBe('正在生成总结，完成后会放到桌面')
    expect(SUMMARY_NEED_VIDEO).toBe('请先打开一个视频')
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpp-jobs-'))
    const videoPath = path.join(directory, '示例.mkv')
    const job = writeSummaryJob(path.join(directory, 'out'), {
      id: '2f1c0e4a-0b7a-4f1e-9c2d-6a5b4c3d2e1f',
      videoPath,
      fileName: '示例.mkv',
      durationSeconds: 3720.5,
      timestampSeconds: 128.2,
      createdAt: '2026-11-27T21:40:00.000Z',
    })
    const written = fs.readFileSync(path.join(directory, 'out', `${job.id}.json`), 'utf8')
    const parsed = JSON.parse(written) as ReturnType<typeof buildSummaryJob>
    expect(parsed).toEqual(job)
    expect(Object.keys(parsed).sort()).toEqual([
      'createdAt',
      'durationSeconds',
      'fileName',
      'id',
      'timestampSeconds',
      'version',
      'videoPath',
    ])
    expect(written.length).toBeLessThan(2000)
    expect(fs.readdirSync(path.join(directory, 'out')).filter((name) => !name.endsWith('.json'))).toEqual([])
  })
})

function observed(ext: string, progId: string, hashNote = 'stored'): EffectiveObservation {
  return {
    ext,
    progId,
    friendlyApp: 'Windows Private Player',
    executable: 'C:\\Users\\zy\\AppData\\Local\\Programs\\WindowsPrivatePlayer\\WindowsPrivatePlayer.exe',
    choiceProgId: progId,
    classicHash: hashNote,
    latestProgId: progId,
    latestHash: hashNote,
    error: '',
  }
}

describe('default app confirmation', () => {
  const written: WrittenChoice[] = [
    { ext: '.mp4', progId: 'WindowsPrivatePlayer.mp4', classicHash: 'computed-classic', latestHash: 'computed-latest' },
    { ext: '.mkv', progId: 'WindowsPrivatePlayer.mkv', classicHash: 'computed-classic', latestHash: 'computed-latest' },
  ]

  it('reports success when the effective handler is this app even if the hash text differs', async () => {
    const calls: string[] = []
    let queries = 0
    const decision = await confirmVideoDefaults({
      writes: 2,
      queriesPerWrite: 4,
      now: () => '2026-11-28T20:20:52.000Z',
      write: async () => {
        calls.push('write')
        return written
      },
      notify: async () => {
        calls.push('notify')
      },
      pause: async () => {
        calls.push('pause')
      },
      query: async () => {
        calls.push('query')
        queries += 1
        if (queries === 1) return written.map((row) => observed(row.ext, 'AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs'))
        return written.map((row) => observed(row.ext, row.progId, 'different-hash'))
      },
    })
    expect(decision.ok).toBe(true)
    expect(decision.openSettings).toBe(false)
    expect(decision.stage).toBe('success')
    expect(calls.indexOf('notify')).toBeLessThan(calls.indexOf('query'))
    expect(calls.filter((call) => call === 'write')).toEqual(['write'])
    expect(decision.log).toContain('result=success')
    expect(decision.log).toContain('openSettings=no')
    expect(decision.log).toContain('classic=mismatch')
    expect(decision.log).toContain('latest=mismatch')
    expect(decision.log).not.toContain('没能直接设为默认播放器')
    expect(defaultAppAccepted(written, written.map((row) => observed(row.ext, row.progId, 'different-hash')))).toBe(true)
  })

  it('asks for Settings only when the effective handler stays something else', async () => {
    const decision = await confirmVideoDefaults({
      writes: 2,
      queriesPerWrite: 1,
      now: () => '2026-11-28T20:20:52.000Z',
      write: async () => written,
      notify: async () => undefined,
      pause: async () => undefined,
      query: async () => written.map((row) => observed(row.ext, 'AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs')),
    })
    expect(decision.ok).toBe(false)
    expect(decision.openSettings).toBe(true)
    expect(decision.stage).toBe('effective')
    expect(decision.attempts).toBe(2)
    expect(decision.log).toContain('result=failed')
    expect(decision.log).toContain('stage=effective')
    expect(decision.log).toContain('progId=AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs')
    expect(decision.log).not.toContain('result=success')
  })

  it('parses the handler query and keeps the diagnostic log beside LocalAppData', () => {
    const parsed = parseEffectiveQuery(
      '.mp4\tWindowsPrivatePlayer.mp4\tWindows Private Player\tC:\\Users\\zy\\AppData\\Local\\Programs\\WindowsPrivatePlayer\\WindowsPrivatePlayer.exe\tWindowsPrivatePlayer.mp4\tAAAAAAAAAAAA\tWindowsPrivatePlayer.mp4\tBBBBBBBBBBBB\t\n',
    )
    expect(parsed[0]).toMatchObject({
      ext: '.mp4',
      progId: 'WindowsPrivatePlayer.mp4',
      friendlyApp: 'Windows Private Player',
      classicHash: 'AAAAAAAAAAAA',
      latestHash: 'BBBBBBBBBBBB',
      error: '',
    })
    expect(defaultAppCheckLogPath('C:\\Users\\zy\\AppData\\Local')).toBe(
      'C:\\Users\\zy\\AppData\\Local\\Windows Private Player\\default-app-check.log',
    )
  })
})

function foreign(ext: string, progId: string, friendlyApp: string, executable: string): EffectiveObservation {
  return {
    ext,
    progId,
    friendlyApp,
    executable,
    choiceProgId: progId,
    classicHash: 'previous-classic',
    latestProgId: progId,
    latestHash: 'previous-latest',
    error: '',
  }
}

const MEDIA_PLAYER = 'AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs'

describe('default app restore', () => {
  const extensions = ['.mp4', '.webm']

  it('snapshots another player and does not overwrite that snapshot with this app', async () => {
    const calls: string[] = []
    const first = await preservePreviousHandlers({
      existing: null,
      extensions,
      query: async () => {
        calls.push('query')
        return [
          foreign('.mp4', MEDIA_PLAYER, '媒体播放器', 'C:\\Windows\\System32\\ApplicationFrameHost.exe'),
          foreign('.webm', '', '选取应用', 'C:\\Windows\\System32\\OpenWith.exe'),
        ]
      },
      save: (snapshot) => {
        calls.push('save')
        expect(snapshot.formats.map((item) => item.progId)).toEqual([MEDIA_PLAYER, ''])
        expect(JSON.stringify(snapshot)).not.toMatch(/videoPath|watch|resume/)
      },
    })
    expect(first).toBe('saved')
    expect(calls).toEqual(['query', 'save'])

    const saved: DefaultAppSnapshot = {
      version: 1,
      formats: [
        { ext: '.mp4', progId: MEDIA_PLAYER, friendlyApp: '媒体播放器', executable: 'C:\\Windows\\System32\\ApplicationFrameHost.exe' },
        { ext: '.webm', progId: '', friendlyApp: '选取应用', executable: 'C:\\Windows\\System32\\OpenWith.exe' },
      ],
    }
    const again = mergeHandlerSnapshot(saved, extensions.map((ext) => observed(ext, `WindowsPrivatePlayer${ext}`)), extensions)
    expect(again.formats).toEqual(saved.formats)
    const kept = await preservePreviousHandlers({
      existing: saved,
      extensions,
      query: async () => extensions.map((ext) => observed(ext, `WindowsPrivatePlayer${ext}`)),
      save: () => {
        throw new Error('should not replace the saved handlers')
      },
    })
    expect(kept).toBe('kept')
  })

  it('restores a saved handler without opening Settings when the effective ProgId matches', async () => {
    const snapshot: DefaultAppSnapshot = {
      version: 1,
      formats: [
        { ext: '.mp4', progId: MEDIA_PLAYER, friendlyApp: '媒体播放器', executable: 'C:\\Windows\\System32\\ApplicationFrameHost.exe' },
        { ext: '.mkv', progId: 'VLC.mkv', friendlyApp: 'VLC media player', executable: 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe' },
      ],
    }
    const steps = restorePlan(snapshot, ['.mp4', '.mkv', '.webm'])
    expect(steps).toEqual([
      { ext: '.mp4', action: 'write', progId: MEDIA_PLAYER },
      { ext: '.mkv', action: 'write', progId: 'VLC.mkv' },
      { ext: '.webm', action: 'clear', progId: '' },
    ])
    const decision = await confirmRestore({
      mode: 'snapshot',
      writes: 2,
      queriesPerWrite: 2,
      now: () => '2026-11-28T20:36:00.000Z',
      write: async () => ({
        steps,
        written: steps
          .filter((step) => step.action === 'write')
          .map((step) => ({ ext: step.ext, progId: step.progId, classicHash: 'computed', latestHash: 'computed-latest' })),
      }),
      notify: async () => undefined,
      pause: async () => undefined,
      query: async () => [
        foreign('.mp4', MEDIA_PLAYER, '媒体播放器', 'C:\\Windows\\System32\\ApplicationFrameHost.exe'),
        { ...foreign('.mkv', 'VLC.mkv', 'VLC media player', 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe'), classicHash: 'different' },
        foreign('.webm', '', '选取应用', 'C:\\Windows\\System32\\OpenWith.exe'),
      ],
    })
    expect(decision.ok).toBe(true)
    expect(decision.openSettings).toBe(false)
    expect(decision.log).toContain('action=restore')
    expect(decision.log).toContain('mode=snapshot')
    expect(decision.log).toContain('openSettings=no')
    expect(decision.log).toContain(`expected=${MEDIA_PLAYER}`)
    expect(decision.log).toContain('classic=mismatch')
    expect(decision.log).not.toContain('没能恢复')
    expect(restoreAccepted(steps, [
      foreign('.mp4', MEDIA_PLAYER, '媒体播放器', 'C:\\Windows\\System32\\ApplicationFrameHost.exe'),
      foreign('.mkv', 'VLC.mkv', 'VLC media player', 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe'),
      foreign('.webm', '', '选取应用', 'C:\\Windows\\System32\\OpenWith.exe'),
    ])).toBe(true)
  })

  it('clears this app when there is no snapshot and only succeeds once Windows stops using it', async () => {
    const steps = restorePlan(null, videoExtensions())
    expect(steps).toHaveLength(17)
    expect(steps.every((step) => step.action === 'clear')).toBe(true)
    expect(parseDefaultAppSnapshot('')).toBeNull()
    const stillOurs = await confirmRestore({
      mode: 'clear',
      writes: 1,
      queriesPerWrite: 1,
      now: () => '2026-11-28T20:36:00.000Z',
      write: async () => ({ steps: steps.slice(0, 1), written: [] }),
      notify: async () => undefined,
      pause: async () => undefined,
      query: async () => [observed('.mp4', 'WindowsPrivatePlayer.mp4')],
    })
    expect(stillOurs.ok).toBe(false)
    expect(stillOurs.openSettings).toBe(true)
    expect(stillOurs.log).toContain('action=restore')
    expect(stillOurs.log).toContain('mode=clear')
    const cleared = await confirmRestore({
      mode: 'clear',
      writes: 1,
      queriesPerWrite: 1,
      now: () => '2026-11-28T20:36:00.000Z',
      write: async () => ({ steps, written: [] }),
      notify: async () => undefined,
      pause: async () => undefined,
      query: async () => steps.map((step) => foreign(step.ext, MEDIA_PLAYER, '媒体播放器', 'C:\\Windows\\System32\\ApplicationFrameHost.exe')),
    })
    expect(cleared.ok).toBe(true)
    expect(cleared.openSettings).toBe(false)
    expect(cleared.log).toContain('expected=system')
    expect(cleared.log).toContain('classic=cleared')
    const roundTrip = parseDefaultAppSnapshot(serializeDefaultAppSnapshot({
      version: 1,
      formats: [{ ext: '.mp4', progId: MEDIA_PLAYER, friendlyApp: '媒体播放器', executable: 'C:\\Windows\\System32\\ApplicationFrameHost.exe' }],
    }))
    expect(roundTrip?.formats[0]?.progId).toBe(MEDIA_PLAYER)
    expect(serializeDefaultAppSnapshot(roundTrip ?? { version: 1, formats: [] })).not.toMatch(/videoPath/)
    expect(defaultAppSnapshotPath('C:\\Users\\zy\\AppData\\Local')).toBe(
      'C:\\Users\\zy\\AppData\\Local\\Windows Private Player\\default-app-snapshot.json',
    )
    const clearing = buildClearChoiceScript(videoExtensions())
    expect(clearing).toContain("DeleteSubKeyTree('UserChoice'")
    expect(clearing).toContain("DeleteSubKeyTree('UserChoiceLatest'")
    expect(clearing).not.toMatch(/\.pdf|\.txt|\.mp3|HKLM|OpenWithProgids/)
    expect(Buffer.from(clearing, 'utf16le').toString('base64').length).toBeLessThan(24000)
    expect(DEFAULT_APP_RESTORED).not.toMatch(/默认应用/)
    expect(DEFAULT_APP_RESTORED_UNTRACKED).toContain('没有找到设置前的记录')
    expect(DEFAULT_APP_RESTORE_FAILED).toContain('默认应用')
  })
})

describe('seek preview', () => {
  it('keeps a sparse in-memory sample list and enlarges the bar while hovering or dragging', () => {
    expect(previewInterval(10)).toBe(2)
    expect(previewInterval(600)).toBeCloseTo(600 / 160, 5)
    expect(previewSampleTimes(7200).length).toBeLessThanOrEqual(160)
    expect(previewSampleTimes(600).length).toBeGreaterThan(20)
    expect(nearestCachedTime(12, [0, 10, 20])).toBe(10)
    expect(nearestCachedTime(4, [])).toBeNull()
    expect(seekBarEnlarged({ hovering: false, dragging: false })).toBe(false)
    expect(seekBarEnlarged({ hovering: true, dragging: false })).toBe(true)
    expect(seekBarEnlarged({ hovering: false, dragging: true })).toBe(true)
    const start = clampPreviewBox({
      pointerX: 4,
      anchorTop: 400,
      width: 200,
      height: 120,
      viewportWidth: 800,
      viewportHeight: 600,
    })
    expect(start.left).toBeGreaterThanOrEqual(10)
    const end = clampPreviewBox({
      pointerX: 790,
      anchorTop: 20,
      width: 200,
      height: 120,
      viewportWidth: 800,
      viewportHeight: 600,
    })
    expect(end.left).toBeLessThanOrEqual(800 - 200 - 10)
    expect(end.top).toBeGreaterThanOrEqual(10)
    expect(end.top + 120).toBeLessThanOrEqual(600)
  })

  it('grabs one preview frame from ffmpeg stdout without a thumbnail file', () => {
    const args = buildPreviewFrameArgs('C:\\Videos\\Holiday.mkv', 12.25)
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'))
    expect(args.at(-1)).toBe('pipe:1')
    expect(args.join('\n')).not.toMatch(/\.jpe?g|\.png|thumbnail|sprite/i)
    const bar = fs.readFileSync(path.resolve('src/components/ControlBar.tsx'), 'utf8')
    expect(bar).toContain('enlarged={seekBarEnlarged({ hovering: hoverTime != null, dragging })}')
    expect(bar).toContain('hoverScale={false}')
    expect(bar).not.toMatch(/onValueChange=\{[^}]*onSeek/)
    const preview = fs.readFileSync(path.resolve('electron/previewFrame.ts'), 'utf8')
    expect(preview).not.toMatch(/writeFile|createWriteStream|tmpdir|localStorage/)
  })
})

describe('packaging and privacy', () => {
  it('registers the common video extensions on the Windows installer', () => {
    const config = fs.readFileSync(path.resolve('electron-builder.json5'), 'utf8')
    for (const ext of ['mp4', 'mkv', 'mov', 'webm', 'avi', 'wmv', 'm4v']) {
      expect(config).toContain(`ext: "${ext}"`)
    }
    expect(config).toContain('target: "nsis"')
    expect(config).toContain('Windows Private Player')
    expect(config).toContain('shortcutName: "Windows Private Player"')
    expect(config).toContain('output: "release"')
    const installer = fs.readFileSync(path.resolve('build/installer.nsh'), 'utf8')
    expect(installer).toContain('Software\\RegisteredApplications')
    expect(installer).toContain('Capabilities\\FileAssociations')
    expect(installer).toContain('ApplicationName" "Windows Private Player"')
    expect(installer).toContain('私密播放器.lnk')
    expect(installer).not.toContain('Delete "$DESKTOP\\Windows Private Player.lnk"')
    expect(installer).not.toContain('Delete "$SMPROGRAMS\\Windows Private Player.lnk"')
    for (const item of FILE_ASSOCIATIONS) {
      expect(installer).toContain(`".${item.ext}"`)
      expect(installer).toContain(`"${progIdFor(item.ext)}"`)
    }
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as { version: string }
    expect(pkg.version).toBe('1.0.9')
  })

  it('builds a default-app registration that Windows can list, without touching the user default', () => {
    const exe = 'C:\\Users\\me\\AppData\\Local\\Programs\\WindowsPrivatePlayer\\WindowsPrivatePlayer.exe'
    const plan = associationRegistryPlan(exe)
    const joined = JSON.stringify(plan)
    expect(joined).not.toMatch(/UserChoice/)
    expect(plan.some((entry) => entry.key === 'Software\\RegisteredApplications' && entry.valueName === 'Windows Private Player')).toBe(true)
    expect(plan.some((entry) => entry.valueName === 'ApplicationName' && entry.data === 'Windows Private Player')).toBe(true)
    const script = buildRegistryScript(plan)
    expect(script).toContain('CreateSubKey')
    expect(script).toContain('Windows Private Player')
    expect(script).not.toMatch(/UserChoice/)
    for (const chunk of chunkRegistryEntries(plan)) {
      const encoded = Buffer.from(buildRegistryScript(chunk), 'utf16le').toString('base64')
      expect(encoded.length).toBeLessThan(24000)
    }
    for (const item of FILE_ASSOCIATIONS) {
      expect(plan).toContainEqual({
        key: 'Software\\Windows Private Player\\Capabilities\\FileAssociations',
        valueName: `.${item.ext}`,
        data: progIdFor(item.ext),
      })
      expect(plan).toContainEqual({
        key: `Software\\Classes\\${progIdFor(item.ext)}\\shell\\open\\command`,
        valueName: null,
        data: `"${exe}" "%1"`,
      })
    }
    expect(defaultAppsSettingsUri()).toBe('ms-settings:defaultapps?registeredAppUser=Windows%20Private%20Player')
    const cmd = 'C:\\Windows\\System32\\cmd.exe'
    const uri = defaultAppsSettingsUri()
    const launched = nodeWindowsCommandLine(cmd, defaultAppsCmdArgs(uri), true)
    expect(launched).toBe(`${cmd} /c start "" "${uri}"`)
    expect(launched).not.toContain('\\"')
    const broken = nodeWindowsCommandLine(cmd, ['/d', '/s', '/c', `start "" "${uri}"`], false)
    expect(broken).toContain('\\"')
    expect(quoteCmdArg('hello"world')).toBe('"hello\\"world"')
    expect(quoteCmdArg('')).toBe('""')
    expect(userChoiceLatestHash(USER_CHOICE_LATEST_SAMPLE)).toBe('JOBZ2dl4dKM=')
    const classic = userChoiceHash({
      ext: '.mp4',
      sid: 's-1-5-21-1-2-3-1000',
      progId: 'WindowsPrivatePlayer.mp4',
      timestamp: new Date(Date.UTC(2026, 0, 15, 12, 30, 45)),
    })
    expect(classic).toBe(userChoiceHash({
      ext: '.mp4',
      sid: 's-1-5-21-1-2-3-1000',
      progId: 'WindowsPrivatePlayer.mp4',
      timestamp: new Date(Date.UTC(2026, 0, 15, 12, 30, 1)),
    }))
    expect(classic).toBe('Lxw5/Vyiqfk=')
    const rows = choiceRowsFor('s-1-5-21-1-2-3-1000', new Date(Date.UTC(2026, 0, 15, 12, 30, 45)))
    expect(rows.map((row) => row.ext)).toEqual(FILE_ASSOCIATIONS.map((item) => `.${item.ext}`))
    const prepare = buildPrepareChoiceScript(rows)
    expect(prepare).toContain('RegQueryInfoKey')
    expect(prepare).toContain('FileTimeToSystemTime')
    expect(prepare).not.toContain('-shr')
    expect(prepare).not.toContain('.pdf')
    for (const row of rows) {
      expect(prepare).toContain(`FileExts\\${row.ext}\\UserChoice`)
      expect(prepare).toContain(row.classicHash)
    }
    for (const chunk of chunkChoiceRows(rows)) {
      expect(Buffer.from(buildPrepareChoiceScript(chunk), 'utf16le').toString('base64').length).toBeLessThan(24000)
    }
    const extensions = rows.map((row) => row.ext)
    const verify = buildEffectiveQueryScript(extensions.slice(0, 1))
    expect(verify).toContain('Query(20,')
    expect(verify).toContain('Query(4,')
    expect(verify).toContain('Query(2,')
    expect(verify).not.toMatch(/throw 'classic'|throw 'latest'|throw 'effective'/)
    const queried: string[] = []
    for (const chunk of chunkQueryExtensions(extensions)) {
      const script = buildEffectiveQueryScript(chunk)
      expect(Buffer.from(script, 'utf16le').toString('base64').length).toBeLessThan(24000)
      expect(script).not.toContain('.pdf')
      queried.push(...chunk)
    }
    expect(queried).toEqual(extensions)
    expect(userChoiceLatestModClass('ABC9')).toBe(0)
    expect(userChoiceLatestModClass('AAAA')).not.toBe(userChoiceLatestModClass('aaaa'))
    expect(userChoiceLatestCanonical({
      ext: '.mp4',
      sid: 's-1-5-21-1',
      progId: 'WindowsPrivatePlayer.mp4',
      machineIdTrimmed: 'ABC9',
      timestampHex: '01dc000000000000',
    })).toMatch(/^Copyright \(C\) Microsoft. All rights reserved \{3822B7CA-C2F4-4889-B8CC-4CE39A8FB81C\}\.mp4/)
    expect(DEFAULT_APP_SET).not.toMatch(/确认/)
    expect(DEFAULT_APP_FAILED).toContain('默认应用')
    const panel = fs.readFileSync(path.resolve('src/components/SettingsPanel.tsx'), 'utf8')
    expect(panel).toContain('不用再逐个格式确认')
    expect(panel).toContain('正在设置…')
    expect(panel).toContain('恢复系统默认播放器')
    expect(panel).toContain('正在恢复…')
    expect(panel).not.toMatch(/桌面快捷方式|窗口标题仍是|仍要|逐个选择/)
    const main = fs.readFileSync(path.resolve('electron/main.ts'), 'utf8')
    expect(main).toContain("ipcMain.handle('windows:restoreDefault'")
    expect(main).toContain('if (!app.isPackaged) return { ok: false as const, message: DEFAULT_APP_DEV }')
    for (const item of FILE_ASSOCIATIONS) {
      expect(userChoiceKey(`.${item.ext}`)).toBe(
        `Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.${item.ext}\\UserChoice`,
      )
    }
    expect(userChoiceKey('.mp4')).not.toContain('.pdf')
  })

  it('does not keep playback records in the app source', () => {
    const roots = ['src', 'electron', 'shared']
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) files.push(full)
      }
    }
    roots.forEach(walk)
    const writers = files.filter((file) => /writeFile|appendFile|createWriteStream/.test(fs.readFileSync(file, 'utf8')))
    expect(writers.map((file) => path.basename(file)).sort()).toEqual(['summaryStore.ts', 'windowsIntegration.ts'])
    const integration = fs.readFileSync(path.resolve('electron/windowsIntegration.ts'), 'utf8')
    const check = fs.readFileSync(path.resolve('shared/defaultAppCheck.ts'), 'utf8')
    expect(check).toContain('default-app-check.log')
    expect(integration).toContain('defaultAppCheckLogPath')
    expect(integration).not.toMatch(/videoPath/)
    expect(check).not.toMatch(/videoPath/)
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8')
      expect(source).not.toMatch(/localStorage|sessionStorage|electron-store|私密播放器|createDesktopShortcut/)
    }
  })
})
