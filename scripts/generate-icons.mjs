import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="32" y1="8" x2="224" y2="248" gradientUnits="userSpaceOnUse">
      <stop stop-color="#2a3034"/>
      <stop offset="1" stop-color="#0c0e11"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.58" cy="0.42" r="0.55">
      <stop stop-color="#b7f3df" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#b7f3df" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="256" height="256" rx="58" fill="url(#bg)"/>
  <rect width="256" height="256" rx="58" fill="url(#glow)"/>
  <rect x="10" y="10" width="236" height="236" rx="50" fill="none" stroke="#d7f6ec" stroke-opacity="0.28" stroke-width="2"/>
  <polygon points="108,78 108,178 182,128" fill="#e9fff7" stroke="#e9fff7" stroke-width="18" stroke-linejoin="round" stroke-linecap="round"/>
</svg>`

const sizes = [16, 24, 32, 48, 64, 128, 256]
const tempDir = path.resolve('build/.icon-src')
fs.mkdirSync(tempDir, { recursive: true })
fs.mkdirSync(path.resolve('public'), { recursive: true })
fs.mkdirSync(path.resolve('build'), { recursive: true })

const pngs = []
for (const size of sizes) {
  const file = path.join(tempDir, `${size}.png`)
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file)
  pngs.push(file)
}

fs.copyFileSync(path.join(tempDir, '256.png'), path.resolve('build/icon.png'))
fs.copyFileSync(path.join(tempDir, '256.png'), path.resolve('public/icon.png'))
const ico = await pngToIco(pngs)
fs.writeFileSync(path.resolve('build/icon.ico'), ico)
fs.rmSync(tempDir, { recursive: true, force: true })
console.log('已生成 build/icon.png、build/icon.ico 和 public/icon.png')
