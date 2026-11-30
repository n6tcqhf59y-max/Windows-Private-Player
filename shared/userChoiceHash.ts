import { createHash } from 'node:crypto'

const USER_EXPERIENCE =
  'User Choice set via Windows User Experience {D18B6DD5-6124-4341-9318-804003BAFA0B}'

const FILETIME_EPOCH_DIFF = 116444736000000000n

export interface UserChoiceInput {
  ext: string
  sid: string
  progId: string
  /** UTC time; seconds and milliseconds are ignored, matching Windows. */
  timestamp: Date
}

function u32(value: number): number {
  return value >>> 0
}

function wordSwap(value: number): number {
  const v = u32(value)
  return u32((v >>> 16) | (v << 16))
}

function fileTimeParts(timestamp: Date): { hi: number; lo: number } {
  const utc = Date.UTC(
    timestamp.getUTCFullYear(),
    timestamp.getUTCMonth(),
    timestamp.getUTCDate(),
    timestamp.getUTCHours(),
    timestamp.getUTCMinutes(),
    0,
    0,
  )
  const fileTime = BigInt(utc) * 10000n + FILETIME_EPOCH_DIFF
  return {
    hi: Number((fileTime >> 32n) & 0xffffffffn),
    lo: Number(fileTime & 0xffffffffn),
  }
}

export function formatUserChoiceString(input: UserChoiceInput): string {
  const { hi, lo } = fileTimeParts(input.timestamp)
  const hiHex = hi.toString(16).padStart(8, '0')
  const loHex = lo.toString(16).padStart(8, '0')
  return `${input.ext}${input.sid}${input.progId}${hiHex}${loHex}${USER_EXPERIENCE}`.toLowerCase()
}

export function hashUserChoiceString(input: string): string {
  const bytes = Buffer.from(`${input}\0`, 'utf16le')
  const blockCount = Math.floor(bytes.length / 8)
  if (blockCount === 0) throw new Error('userchoice input too short')
  const md5 = createHash('md5').update(bytes).digest()
  const md0 = md5.readUInt32LE(0)
  const md1 = md5.readUInt32LE(4)
  const c0s = [
    [u32(md0 | 1), 0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83],
    [u32(md1 | 1), 0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69],
  ]
  const c1s = [
    [u32(md0 | 1), 0xef0569fb, 0x689b6b9f, 0x79f8a395, 0xc3efea97],
    [u32(md1 | 1), 0xc31713db, 0xddcd1f0f, 0x59c3af2d, 0x35bd1ec9],
  ]
  const mul = (left: number, right: number) => u32(Math.imul(u32(left), u32(right)))
  let h0 = 0
  let h1 = 0
  let h0Acc = 0
  let h1Acc = 0
  for (let block = 0; block < blockCount; block += 1) {
    for (let word = 0; word < 2; word += 1) {
      const c0 = c0s[word] ?? []
      const c1 = c1s[word] ?? []
      const inputWord = bytes.readUInt32LE((block * 2 + word) * 4)
      h0 = u32(h0 + inputWord)
      h0 = mul(h0, c0[0] ?? 0)
      h0 = mul(wordSwap(h0), c0[1] ?? 0)
      h0 = mul(wordSwap(h0), c0[2] ?? 0)
      h0 = mul(wordSwap(h0), c0[3] ?? 0)
      h0 = mul(wordSwap(h0), c0[4] ?? 0)
      h0Acc = u32(h0Acc + h0)

      h1 = u32(h1 + inputWord)
      h1 = u32(mul(wordSwap(h1), c1[1] ?? 0) + mul(h1, c1[0] ?? 0))
      h1 = u32(mul(h1 >>> 16, c1[2] ?? 0) + mul(h1, c1[3] ?? 0))
      h1 = u32(mul(wordSwap(h1), c1[4] ?? 0) + h1)
      h1Acc = u32(h1Acc + h1)
    }
  }
  const out = Buffer.alloc(8)
  out.writeUInt32LE(u32(h0 ^ h1), 0)
  out.writeUInt32LE(u32(h0Acc ^ h1Acc), 4)
  return out.toString('base64')
}

export function userChoiceHash(input: UserChoiceInput): string {
  return hashUserChoiceString(formatUserChoiceString(input))
}
