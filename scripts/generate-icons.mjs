// Generates the PWA app icons into public/. No image library is installed and
// none is warranted for this: the mark is pure geometry (rounded square + cat
// silhouette), so it's drawn analytically and encoded straight to PNG.
//
// Run:  node scripts/generate-icons.mjs
//
// Colors track the app's own tokens in src/index.css — zinc-950 ground, the
// rarity-super amber for the cat. Edit MARK/BG below and re-run to restyle.
// The maskable variant keeps the mark inside the 80% safe zone Android crops to.

import { deflateSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')

const BG = [9, 9, 11] //  zinc-950
const BG2 = [24, 24, 27] // zinc-900, for a subtle diagonal lift
const MARK = [251, 191, 36] // --color-rarity-super

// ---- PNG encoding ---------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** rgba: Uint8Array of size w*h*4 */
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  ihdr[10] = 0 // deflate
  ihdr[11] = 0 // adaptive filtering
  ihdr[12] = 0 // no interlace

  // Each scanline gets a leading filter byte (0 = None).
  const raw = Buffer.alloc(h * (w * 4 + 1))
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- geometry -------------------------------------------------------------

const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
  const a = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / d
  const b = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / d
  const c = 1 - a - b
  return a >= 0 && b >= 0 && c >= 0
}

/** Rounded square covering the full tile. */
function inRoundedSquare(x, y, r) {
  if (x < r && y < r) return inCircle(x, y, r, r, r)
  if (x > 1 - r && y < r) return inCircle(x, y, 1 - r, r, r)
  if (x < r && y > 1 - r) return inCircle(x, y, r, 1 - r, r)
  if (x > 1 - r && y > 1 - r) return inCircle(x, y, 1 - r, 1 - r, r)
  return true
}

/**
 * The mark, in unit space. `s` scales it about the centre so the maskable
 * variant can pull it inside the safe zone.
 */
function inCat(x, y, s) {
  const px = (x - 0.5) / s + 0.5
  const py = (y - 0.5) / s + 0.5

  // Ears first — drawn behind the head, so overlap is harmless.
  const earL = inTriangle(px, py, 0.26, 0.5, 0.3, 0.16, 0.52, 0.36)
  const earR = inTriangle(px, py, 0.74, 0.5, 0.7, 0.16, 0.48, 0.36)
  const head = inCircle(px, py, 0.5, 0.58, 0.29)
  if (!(earL || earR || head)) return false

  // Eyes and nose are punched out of the mark.
  if (inCircle(px, py, 0.4, 0.54, 0.052)) return false
  if (inCircle(px, py, 0.6, 0.54, 0.052)) return false
  if (inTriangle(px, py, 0.5, 0.72, 0.455, 0.655, 0.545, 0.655)) return false

  // Whiskers: thin horizontal slots either side.
  for (const wy of [0.66, 0.72]) {
    if (py > wy - 0.011 && py < wy + 0.011) {
      if (px > 0.155 && px < 0.335) return false
      if (px > 0.665 && px < 0.845) return false
    }
  }
  return true
}

const SS = 4 // supersampling factor per axis

function render(size, { maskable }) {
  const rgba = new Uint8Array(size * size * 4)
  const corner = maskable ? 0 : 0.22 // maskable icons are cropped by the OS
  const scale = maskable ? 0.78 : 1

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inBg = 0
      let inMark = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const ux = (x + (sx + 0.5) / SS) / size
          const uy = (y + (sy + 0.5) / SS) / size
          if (!inRoundedSquare(ux, uy, corner)) continue
          inBg++
          if (inCat(ux, uy, scale)) inMark++
        }
      }
      const n = SS * SS
      const i = (y * size + x) * 4
      if (inBg === 0) continue // transparent outside the rounded square

      // Diagonal lift so the ground isn't dead flat.
      const t = (x / size + y / size) / 2
      const ground = BG.map((c, k) => Math.round(c + (BG2[k] - c) * t))

      const markA = inMark / n
      const bgA = inBg / n
      for (let k = 0; k < 3; k++) {
        rgba[i + k] = Math.round(ground[k] * (1 - markA) + MARK[k] * markA)
      }
      rgba[i + 3] = Math.round(255 * bgA)
    }
  }
  return encodePng(size, size, rgba)
}

await mkdir(OUT_DIR, { recursive: true })

const targets = [
  ['icon-192.png', 192, { maskable: false }],
  ['icon-512.png', 512, { maskable: false }],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { maskable: false }],
  ['favicon-32.png', 32, { maskable: false }],
]

for (const [name, size, opts] of targets) {
  const png = render(size, opts)
  await writeFile(path.join(OUT_DIR, name), png)
  console.log(`  ${name.padEnd(24)} ${size}x${size}  ${(png.length / 1024).toFixed(1)} kB`)
}
console.log(`Wrote ${targets.length} icons to ${OUT_DIR}`)
