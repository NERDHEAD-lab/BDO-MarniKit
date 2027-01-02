/// <reference lib="es2026.typedarrays" />
import {
  BlobReader,
  BlobWriter,
  TextReader,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from "@zip.js/zip.js/index-native.js"
import { type Catalog, packLimit, unpack } from "./tags.ts"

const manifestName = "manifest.json"
const prefix = "data:image/png;base64,"
const filePattern = /^images\/[A-Za-z0-9_-]{1,80}\.png$/
const manifestMax = 256 * 1024

// Consume only the allow-listed payload in memory. Never extract user-controlled paths.
export async function writePack(json: string) {
  const manifest = JSON.parse(json)
  const files = new Map<string, Uint8Array>()
  for (const [index, rule] of manifest.rules.entries()) {
    const file = `images/${String(index + 1).padStart(3, "0")}.png`
    if (!rule.image.startsWith(prefix)) throw Error("image")
    files.set(file, Uint8Array.fromBase64(rule.image.slice(prefix.length)))
    rule.image = file
  }
  const archive = new ZipWriter(new BlobWriter("application/zip"), {
    useWebWorkers: false,
    level: 0,
  })
  const data = JSON.stringify(manifest, null, 2)
  if (new TextEncoder().encode(data).length > manifestMax) throw Error("manifest")
  await archive.add(manifestName, new TextReader(data))
  for (const [file, bytes] of files) await archive.add(file, new Uint8ArrayReader(bytes))
  const result = await archive.close()
  if (result.size > packLimit) throw Error("size")
  return result
}

export async function readPack(file: Blob, existing: Catalog, alternate: Catalog) {
  if (file.size > packLimit) throw Error("size")
  const archive = new ZipReader(new BlobReader(file), {
    useWebWorkers: false,
    checkSignature: true,
    checkOverlappingEntry: true,
  })
  try {
    let total = 0
    const files = new Map<string, Uint8Array>()
    let folder = false
    for await (const entry of archive.getEntriesGenerator()) {
      const key = entry.filename
      if (entry.encrypted) throw Error("encrypted")
      if (entry.directory) {
        if (key !== "images/" || folder || entry.uncompressedSize) throw Error("folder")
        folder = true
        continue
      }
      if (files.size >= 97 || files.has(key) || (key !== manifestName && !filePattern.test(key)))
        throw Error("entry")
      const limit = key === manifestName ? manifestMax : 2400000
      total += entry.uncompressedSize
      if (!entry.uncompressedSize || entry.uncompressedSize > limit || total > packLimit)
        throw Error("size")
      const bytes = await entry.getData(new Uint8ArrayWriter())
      if (bytes.length !== entry.uncompressedSize) throw Error("length")
      files.set(key, bytes)
    }
    const data = files.get(manifestName)
    if (!data) throw Error("missing manifest")
    files.delete(manifestName)
    const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data))
    if (
      !Array.isArray(manifest?.rules) ||
      !manifest.rules.length ||
      manifest.rules.length !== files.size
    )
      throw Error("rules")
    for (const rule of manifest.rules) {
      const bytes = files.get(rule.image)
      if (!bytes) throw Error("missing image")
      files.delete(rule.image)
      rule.image = prefix + bytes.toBase64()
    }
    return unpack(JSON.stringify(manifest), existing, alternate)
  } finally {
    await archive.close()
  }
}
