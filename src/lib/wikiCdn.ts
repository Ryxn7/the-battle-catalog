/**
 * Direct wiki-CDN URLs for file icons.
 *
 * The obvious URL, `/wiki/Special:Redirect/file/X.png`, is a **MediaWiki PHP
 * request** that 302s to the CDN. That's fine for one icon and awful for a
 * Collection page with ~875 of them: every icon costs a dynamic app-server hit
 * plus a redirect hop before a single byte of image is served, and Miraheze
 * throttles that volume. Measured cold: ~1.6s via the redirect vs ~0.19s
 * straight to the CDN.
 *
 * MediaWiki lays files out at `<base>/<h[0]>/<h[0..1]>/<filename>` where h is
 * the md5 of the *underscored* filename, so the final URL is derivable offline
 * and the app can skip MediaWiki entirely. Verified against cats, enemy icons,
 * ability icons, and material icons (all 200).
 *
 * Thumbnails are deliberately NOT used: these source images are already tiny
 * (a cat icon is ~7KB), and MediaWiki 400s on a thumb request wider than the
 * original rather than serving it back.
 */

const CDN_BASE = 'https://static.wikitide.net/battlecatswiki'

/* ---- md5 -----------------------------------------------------------------
 * SubtleCrypto has no md5 and won't ever add it, so this is the RFC 1321
 * reference algorithm. Inputs here are short ASCII filenames; correctness is
 * pinned by unit tests (src/lib/wikiCdn.test.ts) against both the RFC test
 * vectors and real known CDN paths.
 */

const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

// K[i] = floor(abs(sin(i + 1)) * 2^32)
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296))

const rotl = (x: number, c: number) => (x << c) | (x >>> (32 - c))

/** Hex md5 of a string. UTF-8 encoded; filenames here are ASCII regardless. */
export function md5(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const bitLen = bytes.length * 8

  // Pad to 56 mod 64, then append the 64-bit little-endian length.
  const paddedLen = (((bytes.length + 8) >>> 6) + 1) << 6
  const msg = new Uint8Array(paddedLen)
  msg.set(bytes)
  msg[bytes.length] = 0x80
  const view = new DataView(msg.buffer)
  view.setUint32(paddedLen - 8, bitLen >>> 0, true)
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 4294967296), true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const M = new Array<number>(16)
  for (let chunk = 0; chunk < paddedLen; chunk += 64) {
    for (let i = 0; i < 16; i++) M[i] = view.getUint32(chunk + i * 4, true)

    let A = a0
    let B = b0
    let C = c0
    let D = d0

    for (let i = 0; i < 64; i++) {
      let F: number
      let g: number
      if (i < 16) {
        F = (B & C) | (~B & D)
        g = i
      } else if (i < 32) {
        F = (D & B) | (~D & C)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        F = B ^ C ^ D
        g = (3 * i + 5) % 16
      } else {
        F = C ^ (B | ~D)
        g = (7 * i) % 16
      }
      F = (F + A + K[i] + M[g]) | 0
      A = D
      D = C
      C = B
      B = (B + rotl(F, S[i])) | 0
    }

    a0 = (a0 + A) | 0
    b0 = (b0 + B) | 0
    c0 = (c0 + C) | 0
    d0 = (d0 + D) | 0
  }

  const hex = (n: number) => {
    let s = ''
    for (let i = 0; i < 4; i++) s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')
    return s
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0)
}

/* ---- URL building -------------------------------------------------------- */

// Filenames are stable and the page asks for the same ones repeatedly (875 cats
// re-rendering on every ownership toggle), so hash once and keep it.
const cache = new Map<string, string>()

/**
 * Direct CDN URL for a wiki file, e.g. "Uni000 f00.png" ->
 * https://static.wikitide.net/battlecatswiki/5/58/Uni000_f00.png
 */
export function wikiCdnUrl(fileName: string): string {
  const cached = cache.get(fileName)
  if (cached) return cached

  // MediaWiki canonicalizes spaces to underscores and uppercases the first
  // letter before hashing; the hash is of that canonical name.
  const canonical = fileName.replace(/ /g, '_')
  const named = canonical.charAt(0).toUpperCase() + canonical.slice(1)
  const h = md5(named)
  const url = `${CDN_BASE}/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(named)}`

  cache.set(fileName, url)
  return url
}
