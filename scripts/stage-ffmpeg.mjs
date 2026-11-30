import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

if (process.platform !== 'win32') {
  console.error('请在 Windows 上执行 npm run dist。')
  console.error('安装包需要打进 Windows 版 ffmpeg。在 Linux 或 macOS 上打包会放进错误的二进制。')
  process.exit(1)
}

function exists(candidate) {
  try {
    return Boolean(candidate) && fs.existsSync(candidate)
  } catch {
    return false
  }
}

function findBinary() {
  if (exists(process.env.WPP_FFMPEG)) return process.env.WPP_FFMPEG
  const vendor = path.resolve('vendor/ffmpeg.exe')
  if (exists(vendor)) return vendor
  try {
    const require = createRequire(import.meta.url)
    const bundled = require('ffmpeg-static')
    if (exists(bundled)) return bundled
  } catch {
    // Fall through to a system install.
  }
  try {
    const output = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true })
    const line = output
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find(Boolean)
    if (exists(line)) return line
  } catch {
    return null
  }
  return null
}

const binary = findBinary()
if (!binary) {
  console.error('找不到 ffmpeg.exe。')
  console.error('可以先执行 npm install。若 ffmpeg-static 没能下载二进制，把 ffmpeg.exe 放到 vendor\\ffmpeg.exe，或设置环境变量 WPP_FFMPEG 指向它，然后重新执行 npm run dist。')
  process.exit(1)
}

const outDir = path.resolve('build/ffmpeg-bin')
fs.mkdirSync(outDir, { recursive: true })
const destination = path.join(outDir, 'ffmpeg.exe')
fs.copyFileSync(binary, destination)
console.log(`已准备 ${destination}`)
