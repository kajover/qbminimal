import { foldCase } from './collate'

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  return value
})
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}

// File names no system refuses, each only once, also where capitals don't count: "a.torrent", "a (2).torrent".
export function uniqueFileNames(names: string[], ending: string): string[] {
  const used = new Set<string>()
  return names.map(name => {
    const clean = name.replace(/[\\/:*?"<>|]/g, '_')
    let unique = clean
    for (let n = 2; used.has(foldCase(unique)); n++) unique = `${clean} (${n})`
    used.add(foldCase(unique))
    return unique + ending
  })
}

// Packs files into one .zip as they are: .torrent files hardly get smaller.
export function zipFiles(files: { name: string; bytes: Uint8Array<ArrayBuffer> }[], now = new Date()): Blob {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const index: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const { name, bytes } of files) {
    const encoded = new TextEncoder().encode(name)
    // What a file's own header and its line in the index share: version 2.0, UTF-8 name, not compressed.
    const shared = new DataView(new ArrayBuffer(26))
    shared.setUint16(0, 20, true)
    shared.setUint16(2, 0x0800, true)
    shared.setUint16(6, time, true)
    shared.setUint16(8, date, true)
    shared.setUint32(10, crc32(bytes), true)
    shared.setUint32(14, bytes.length, true)
    shared.setUint32(18, bytes.length, true)
    shared.setUint16(22, encoded.length, true)
    const common = new Uint8Array(shared.buffer)
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), common, encoded, bytes)
    const rest = new DataView(new ArrayBuffer(14))
    rest.setUint32(10, offset, true)
    index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), common, new Uint8Array(rest.buffer), encoded)
    offset += 30 + encoded.length + bytes.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, index.reduce((sum, part) => sum + part.length, 0), true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: 'application/zip' })
}
