/** A small ZIP file made in the browser, without compression: enough for a few small files. */
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (data: Uint8Array): number => {
  let c = 0xffffffff
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export interface ZipEntry { name: string; data: Uint8Array }

export function zip(entries: ZipEntry[], when = new Date()): Uint8Array<ArrayBuffer> {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()
  const files = entries.map((e) => ({ name: new TextEncoder().encode(e.name), data: e.data, crc: crc32(e.data), at: 0 }))
  const size = files.reduce((n, f) => n + 30 + 46 + 2 * f.name.length + f.data.length, 22)
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  let p = 0
  const u16 = (...v: number[]) => { for (const x of v) { view.setUint16(p, x, true); p += 2 } }
  const u32 = (...v: number[]) => { for (const x of v) { view.setUint32(p, x, true); p += 4 } }
  const bytes = (b: Uint8Array) => { out.set(b, p); p += b.length }
  /** What a file's own header and its line in the directory have in common. Bit 11: names are UTF-8. */
  const common = (f: (typeof files)[number]) => { u16(20, 0x0800, 0, time, date); u32(f.crc, f.data.length, f.data.length); u16(f.name.length, 0) }
  for (const f of files) { f.at = p; u32(0x04034b50); common(f); bytes(f.name); bytes(f.data) }
  const start = p
  for (const f of files) { u32(0x02014b50); u16(20); common(f); u16(0, 0, 0); u32(0, f.at); bytes(f.name) }
  const length = p - start
  u32(0x06054b50); u16(0, 0, files.length, files.length); u32(length, start); u16(0)
  return out
}
