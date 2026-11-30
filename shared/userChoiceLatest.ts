import { createHash } from 'node:crypto'
import {
  kByteClassTableHex,
  kFallbackTokenCodeTableHex,
  kLongRewindTableHex,
  kShortRewindTableHex,
  kTokenBitWidthTableHex,
  kTokenRegionHex,
} from './userChoiceLatestTables.ts'

const REPEAT_SENTINEL = 0xfbffffffffffffffn
const REPEAT_A = 0xfe00000000000000n
const REPEAT_B = 0xfe00800000000000n
const REPEAT_C = 0xff00000000000000n
const REPEAT_D = 0xfe007dffffffffffn
const REPEAT_E = 0xfe00801f7fffffffn
const SEEN_MODULO = 0x2803n

const SALT = [
  'Copyright (C) Microsoft. All rights reserved {3822B7CA-C2F4-4889-B8CC-4CE39A8FB81C}',
  'Copyright (C) Microsoft. All rights reserved {D185E0A1-E265-4724-AA21-3A17B038D72E}',
  'Copyright (C) Microsoft. All rights reserved {97B6BCF4-C367-4577-95BE-73BD3053A5E0}',
] as const

const SEED_A = [0x69fb0000, 0x79f8a395, 0x3ce8ec25, 0x10fa9605]
const SEED_B = [0x12ceb96d, 0x2b890000, 0x5b9f0000, 0x2c7c6901]

function decodeHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let index = 0; index < out.length; index += 1) {
    out[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  }
  return out
}

const byteClass = decodeHex(kByteClassTableHex)
const tokenRegion = decodeHex(kTokenRegionHex)
const fallback = decodeHex(kFallbackTokenCodeTableHex)
const bitWidth = decodeHex(kTokenBitWidthTableHex)
const shortRewind = decodeHex(kShortRewindTableHex)
const longRewind = decodeHex(kLongRewindTableHex)

type State = {
  entries: bigint[]
  seen: bigint[]
  count: bigint
  last: bigint
  repeat: number
  total: number
}

function lowMul(left: number, right: number): number {
  return Number((BigInt(left >>> 0) * BigInt(right >>> 0)) & 0xffffffffn)
}

function seenTest(state: State, value: bigint): boolean {
  const index = Number(value % SEEN_MODULO)
  return (state.seen[index >> 6] & (1n << BigInt(index & 63))) !== 0n
}

function seenMark(state: State, value: bigint): void {
  const index = Number(value % SEEN_MODULO)
  const slot = index >> 6
  state.seen[slot] = (state.seen[slot] ?? 0n) | (1n << BigInt(index & 63))
}

function push(state: State, value: bigint): void {
  if (state.count >= BigInt(state.entries.length)) state.entries.push(...Array.from({ length: 1024 }, () => 0n))
  state.entries[Number(state.count)] = value
  state.count += 1n
}

function previous(state: State, value: bigint): bigint | null {
  if (!seenTest(state, value) || state.count === 0n) return null
  const start = state.count > 0x400n ? state.count - 0x400n : 0n
  for (let index = state.count - 1n; ; index -= 1n) {
    if (state.entries[Number(index)] === value) return state.count - index
    if (index === start) return null
  }
}

function classOf(ch: number): number {
  const hi = (ch >>> 8) & 0xff
  if (hi !== 0) return (byteClass[hi] ?? 0) + 8
  return byteClass[ch & 0xff] ?? 0
}

function tokenFirst(input: Uint16Array, cursor: number, end: number): { token: bigint; kind: number; len: number } | null {
  if (cursor >= end) return null
  let code = tokenRegion[classOf(input[cursor] ?? 0) + 256] ?? 0
  let tokenLen = tokenRegion[code] ?? 0
  if (cursor + tokenLen > end) return null
  let base = 168 * code
  for (;;) {
    if (tokenLen === 0) break
    let pos = 0
    let probe = cursor
    let done = false
    while ((BigInt(input[probe] ?? 0)) < (1n << BigInt(bitWidth[base + pos] ?? 0))) {
      pos += 1
      probe += 1
      if (pos >= tokenLen) {
        done = true
        break
      }
    }
    if (done) break
    code += 1
    base = 168 * code
    tokenLen = tokenRegion[code] ?? 0
    if (tokenLen > end - cursor) break
  }
  let token = BigInt(code & 0xff) << 56n
  let shift = 56
  for (let index = 0; index < (tokenLen & 0xff); index += 1) {
    shift -= bitWidth[base + index] ?? 0
    token |= BigInt(input[cursor + index] ?? 0) << BigInt(shift)
  }
  return { token, kind: code & 0xff, len: tokenLen & 0xff }
}

function tokenSecond(input: Uint16Array, cursor: number, end: number): { token: bigint; kind: number; len: number } | null {
  if (cursor >= end) return null
  const remain = end - cursor
  let code = tokenRegion[classOf(input[cursor] ?? 0) + 256] ?? 0
  let tokenLen = tokenRegion[code] ?? 0
  if (tokenLen > remain) {
    code = fallback[remain] ?? 0
    tokenLen = tokenRegion[code] ?? 0
  }
  let base = 168 * code
  let again = true
  while (again) {
    again = false
    if (tokenLen === 0) break
    let pos = 0
    let probe = cursor
    while (probe < end) {
      if (BigInt(input[probe] ?? 0) >= (1n << BigInt(bitWidth[base + pos] ?? 0))) {
        code += 1
        base = 168 * code
        tokenLen = tokenRegion[code] ?? 0
        if (tokenLen <= remain) again = true
        break
      }
      pos += 1
      probe += 1
      if (pos >= tokenLen) break
    }
  }
  let token = BigInt(code & 0xff) << 56n
  let shift = 56
  const count = tokenLen & 0xff
  for (let index = 0; index < count && cursor + index < end; index += 1) {
    shift -= bitWidth[base + index] ?? 0
    token |= BigInt(input[cursor + index] ?? 0) << BigInt(shift)
  }
  return { token, kind: code & 0xff, len: count }
}

function emitRepeat(state: State, token: bigint, distance: bigint): bigint {
  const rep = state.repeat - 1
  if (distance >= 0x800n) {
    const packed = (token >> 17n) | (BigInt(rep) << 48n) | REPEAT_A
    seenMark(state, packed)
    push(state, packed)
    return state.last
  }
  const packedDistance = (Number(distance) - 1) & 0x03ff
  return (token >> 27n) | (BigInt(packedDistance | (rep << 11)) << 37n) | REPEAT_B
}

function emitFirst(state: State, cursor: { i: number }, end: number, input: Uint16Array, token: bigint, kind: number): void {
  if (token === state.last && state.repeat < 0xff) {
    state.repeat += 1
    return
  }
  if (state.repeat !== 0) {
    const distance = previous(state, state.last)
    if (distance !== null) {
      const entry = emitRepeat(state, token, distance)
      seenMark(state, entry)
      push(state, entry)
      state.last = REPEAT_SENTINEL
      state.repeat = 0
      cursor.i -= distance >= 0x800n ? longRewind[kind] ?? 0 : shortRewind[kind] ?? 0
      return
    }
  } else {
    const distance = previous(state, token)
    if (distance !== null && cursor.i < end) {
      const nextKind = tokenRegion[classOf(input[cursor.i] ?? 0) + 256] ?? 0
      const entry = distance >= 0x800n ? token : (token >> 18n) | ((distance - 1n) << 46n) | REPEAT_C
      seenMark(state, entry)
      push(state, entry)
      if (distance < 0x800n) cursor.i -= shortRewind[nextKind + 256] ?? 0
      state.last = token
      return
    }
  }
  seenMark(state, token)
  push(state, token)
  state.last = token
}

function emitSecond(state: State, cursor: { i: number }, token: bigint, kind: number): void {
  if (token === state.last && state.repeat < 0xff) {
    state.repeat += 1
    return
  }
  if (state.repeat !== 0) {
    const distance = previous(state, state.last)
    if (distance !== null) {
      const entry = emitRepeat(state, token, distance)
      seenMark(state, entry)
      push(state, entry)
      state.last = REPEAT_SENTINEL
      state.repeat = 0
      cursor.i -= distance >= 0x800n ? longRewind[kind] ?? 0 : shortRewind[kind] ?? 0
      return
    }
  }
  seenMark(state, token)
  push(state, token)
  state.last = token
}

function flushSecond(state: State): void {
  if (state.repeat === 0) return
  let entry = 0n
  if (state.last === REPEAT_SENTINEL) entry = (BigInt(state.repeat) << 48n) | REPEAT_D
  else {
    const distance = previous(state, state.last)
    if (distance !== null && distance !== 0n) {
      const packed = ((Number(distance) - 1) & 0x03ff) | ((state.repeat - 1) << 11)
      entry = (BigInt(packed) << 37n) | REPEAT_E
    } else {
      const repeatToken = (BigInt(state.repeat) << 48n) | REPEAT_D
      seenMark(state, repeatToken)
      push(state, repeatToken)
      entry = state.last
    }
  }
  seenMark(state, entry)
  push(state, entry)
  state.repeat = 0
  state.last = REPEAT_SENTINEL
}

function firstPass(state: State, input: Uint16Array): number {
  const end = input.length
  const cursor = { i: 0 }
  let consumed = 0
  let result = Number((2249744775n * BigInt(input.length)) >> 32n)
  let quota = (result + ((input.length - result) >> 1)) >> 7
  while (quota > 1) {
    const limit = quota - 1
    let processed = 0
    while (processed < limit) {
      const built = tokenFirst(input, cursor.i, end)
      if (!built) break
      consumed += built.len
      cursor.i += built.len
      emitFirst(state, cursor, end, input, built.token, built.kind)
      processed += 1
    }
    const remain = end - cursor.i
    result = Number((2249744775n * BigInt(remain >>> 0)) >> 32n)
    quota = (result + ((remain - result) >> 1)) >> 7
  }
  return consumed
}

function secondPass(state: State, input: Uint16Array, start: number): void {
  const end = input.length
  const cursor = { i: start }
  while (cursor.i < end) {
    const built = tokenSecond(input, cursor.i, end)
    if (!built) break
    state.total += built.len
    cursor.i += built.len
    emitSecond(state, cursor, built.token, built.kind)
  }
  flushSecond(state)
}

function mixA(words: number[], count: number, md5: number[], seed: number[]): [number, number] {
  const md0 = (md5[0] ?? 0) | 1
  const md1 = lowMul(1, ((md5[1] ?? 0) | 1) + 0x13db0000)
  const seed0 = seed[0] ?? 0
  const seed1 = seed[1] ?? 0
  const seed2 = seed[2] ?? 0
  const seed3 = seed[3] ?? 0
  let sum = 0
  let acc = 0
  let index = 0
  let remaining = count
  let loops = (((remaining >>> 0) - 2) >>> 1) + 1
  let mul = (md0 + seed0) >>> 0
  while (loops !== 0) {
    loops = (loops - 1) >>> 0
    acc = (acc + (words[index] ?? 0)) >>> 0
    remaining -= 2
    const hi = acc >>> 16
    index += 2
    const t = (lowMul(acc, mul) - lowMul(hi, seed3)) >>> 0
    mul = (md0 + seed0) >>> 0
    const s = (lowMul(t, seed1) + lowMul(t >>> 16, 0x689b6b9f)) >>> 0
    const part1 = (lowMul(s, 0xea970001) - lowMul(s >>> 16, 0x3c101569)) >>> 0
    const w = ((words[index - 1] ?? 0) + part1) >>> 0
    const t2 = (lowMul(w, md1) - lowMul(w >>> 16, seed2)) >>> 0
    const temp = (lowMul(t2, 0x59c3af2d) - lowMul(t2 >>> 16, 0x2232e0f1)) >>> 0
    acc = (lowMul(temp >>> 16, 0x35bd1ec9) + lowMul(temp, 0x1ec90001)) >>> 0
    sum = (sum + part1 + acc) >>> 0
  }
  return [acc, sum]
}

function mixB(words: number[], count: number, md5: number[], seed: number[]): [number, number] {
  const seed0 = seed[0] ?? 0
  const seed1 = seed[1] ?? 0
  const seed2 = seed[2] ?? 0
  const seed3 = seed[3] ?? 0
  const md1 = (md5[1] ?? 0) | 1
  const md0 = (md5[0] ?? 0) | 1
  let sum = 0
  let acc = 0
  let index = 0
  let remaining = count
  let loops = (((remaining >>> 0) - 2) >>> 1) + 1
  while (loops !== 0) {
    loops = (loops - 1) >>> 0
    const x = ((words[index] ?? 0) + acc) >>> 0
    remaining -= 2
    index += 2
    const t = lowMul(x, md0)
    const a = (lowMul(t, 0xb1110000) - lowMul(t >>> 16, 0x30674eef)) >>> 0
    const b = lowMul(a, seed2)
    let c = (b - lowMul(a >>> 16, 0x78f7a461)) >>> 0
    c = (lowMul(c >>> 16, seed0) - lowMul(a >>> 16, 0x164d0000) - lowMul(b, 0x46930000)) >>> 0
    const d = (lowMul(c >>> 16, 0x257e1d83) + lowMul(c, 0x1d830000)) >>> 0
    const e = ((words[index - 1] ?? 0) + d) >>> 0
    const f = lowMul(e, md1)
    const g = (lowMul(f, 0x16f50000) - lowMul(f >>> 16, 0x5d8be90b)) >>> 0
    const h = lowMul(g >>> 16, seed3)
    const i = (lowMul(g, 0x69010000) + h) >>> 0
    const j = lowMul(i, seed1)
    const k = (((0 - h) - lowMul(g, 0x69010000)) >>> 0) >>> 16
    const m = (lowMul(k, 0x7c932b89) - j) >>> 0
    let n = (lowMul(k, 0xf2310000) - lowMul(m >>> 16, 0x405b6097)) >>> 0
    n = (n + lowMul(j, 0x60970000)) >>> 0
    acc = n
    sum = (sum + d + acc) >>> 0
  }
  return [acc, sum]
}

export const USER_CHOICE_LATEST_SAMPLE =
  'copyright (c) microsoft. all rights reserved {3822b7ca-c2f4-4889-b8cc-4ce39a8fb81c}.pdd01dcb06ea49f32a0b4deb148-0249-44c4-a8d3-5409e822c599msedgepdfs-1-5-21-673349297-2269585490-1023937497-500'

export function userChoiceLatestHash(canonical: string): string {
  const lowered = canonical.toLowerCase()
  const input = Uint16Array.from(lowered, (char) => char.charCodeAt(0))
  const state = {
    entries: Array.from({ length: 4096 }, () => 0n),
    seen: Array.from({ length: 161 }, () => 0n),
    count: 1n,
    last: REPEAT_SENTINEL,
    repeat: 0,
    total: 0,
  }
  const consumed = firstPass(state, input)
  secondPass(state, input, consumed)
  state.entries[0] = BigInt(state.total >>> 0) | (state.count << 32n)
  const packed: number[] = []
  for (let index = 0n; index < state.count; index += 1n) {
    const value = state.entries[Number(index)] ?? 0n
    for (let shift = 0; shift < 64; shift += 16) {
      const part = Number((value >> BigInt(shift)) & 0xffffn)
      if (part !== 0) packed.push(part)
    }
  }
  packed.push(0)
  const packedBytes = Buffer.alloc(packed.length * 2)
  packed.forEach((part, index) => packedBytes.writeUInt16LE(part, index * 2))
  const md5 = createHash('md5').update(packedBytes).digest()
  const md5Words = [0, 1, 2, 3].map((index) => md5.readUInt32LE(index * 4))
  const byteLen = packed.length * 2
  const dwordLen = byteLen >> 2
  const mixCount = (byteLen & 4) === 0 ? dwordLen : dwordLen - 1
  const dwords: number[] = []
  for (let index = 0; index < Math.ceil(packed.length / 2); index += 1) {
    const lo = packed[index * 2] ?? 0
    const hi = packed[index * 2 + 1] ?? 0
    dwords.push((lo | (hi << 16)) >>> 0)
  }
  const pairA = mixCount >= 2 ? mixA(dwords, mixCount, md5Words, SEED_A) : [0, 0]
  const pairB = mixCount >= 2 ? mixB(dwords, mixCount, md5Words, SEED_B) : [0, 0]
  const low = (pairA[0] ^ pairB[0]) >>> 0
  const high = (pairA[1] ^ pairB[1]) >>> 0
  const finalBytes = Buffer.alloc(8)
  finalBytes.writeUInt32LE(low, 0)
  finalBytes.writeUInt32LE(high, 4)
  return finalBytes.toString('base64')
}

export function userChoiceLatestModClass(machineIdTrimmed: string): number {
  const last = machineIdTrimmed.charCodeAt(machineIdTrimmed.length - 1)
  return last % 3
}

export function userChoiceLatestCanonical(input: {
  ext: string
  sid: string
  progId: string
  machineIdTrimmed: string
  timestampHex: string
}): string {
  const mod = userChoiceLatestModClass(input.machineIdTrimmed)
  const salt = SALT[mod] ?? SALT[2]
  if (mod === 0) return `${salt}${input.ext}${input.timestampHex}${input.machineIdTrimmed}${input.progId}${input.sid}`
  if (mod === 1) return `${salt}${input.timestampHex}${input.ext}${input.sid}${input.machineIdTrimmed}${input.progId}`
  return `${input.sid}${input.timestampHex}${salt}${input.ext}${input.machineIdTrimmed}${input.progId}`
}
