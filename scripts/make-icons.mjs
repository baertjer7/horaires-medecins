// Génère des icônes PWA neutres (carré arrondi bleu-gris avec un cercle blanc).
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}

function png(size, { maskable }) {
  const bg = [0x3b, 0x5b, 0x8c, 255]
  const fg = [255, 255, 255, 255]
  const radius = maskable ? 0 : size * 0.22
  const circle = size * (maskable ? 0.2 : 0.28)
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const px = x + 0.5
      const py = y + 0.5
      // coin arrondi
      const dx = Math.max(radius - px, px - (size - radius), 0)
      const dy = Math.max(radius - py, py - (size - radius), 0)
      const inside = dx * dx + dy * dy <= radius * radius
      const inCircle = (px - size / 2) ** 2 + (py - size / 2) ** 2 <= circle * circle
      const col = !inside ? [0, 0, 0, 0] : inCircle ? fg : bg
      raw.set(col, y * (size * 4 + 1) + 1 + x * 4)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync('public', { recursive: true })
writeFileSync('public/icon-192.png', png(192, { maskable: false }))
writeFileSync('public/icon-512.png', png(512, { maskable: false }))
writeFileSync('public/icon-maskable-512.png', png(512, { maskable: true }))
writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#3b5b8c"/><circle cx="32" cy="32" r="18" fill="#fff"/></svg>\n`,
)
