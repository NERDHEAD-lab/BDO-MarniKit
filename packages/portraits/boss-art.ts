import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, readFileSync, unlinkSync } from "node:fs"
import { join } from "node:path"
import { readFeed, readJson, root } from "./boss-feed.ts"
import type { BossArt } from "./index.ts"

const formats = {
  icons: { ext: "png", limit: 128 * 1024 },
  portraits: { ext: "webp", limit: 1024 * 1024 },
} as const
type Kind = keyof BossArt
const kinds = ["icons", "portraits"] as const
const maxBytes = 32 * 1024 * 1024
const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
const keyPattern = /^[a-z][A-Za-z0-9_-]{0,199}$/
const hashPattern = /^[a-f0-9]{64}$/

function validIndex(value: unknown): value is BossArt {
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1)
    return false
  return kinds.every((kind) => {
    const table = (value as unknown as BossArt)[kind]
    return (
      table &&
      typeof table === "object" &&
      !Array.isArray(table) &&
      Object.keys(table).length <= 500 &&
      Object.entries(table).every(
        ([id, hash]) => keyPattern.test(id) && typeof hash === "string" && hashPattern.test(hash),
      )
    )
  })
}

// Only static 96px PNG icons and game-sized still WebP portraits can enter this cache.
function matches(kind: Kind, data: Buffer) {
  if (data.length < 32 || data.length > formats[kind].limit) return false
  if (kind === "icons") {
    if (
      data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      data.readUInt32BE(8) !== 13 ||
      data.toString("ascii", 12, 16) !== "IHDR" ||
      data.readUInt32BE(16) !== 96 ||
      data.readUInt32BE(20) !== 96
    )
      return false
    for (let at = 33; at + 12 <= data.length; ) {
      const name = data.toString("ascii", at + 4, at + 8)
      if (name === "acTL") return false
      if (name === "IEND") return at + 12 === data.length && data.readUInt32BE(at) === 0
      at += 12 + data.readUInt32BE(at)
    }
    return false
  }
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.readUInt32LE(4) + 8 !== data.length ||
    data.toString("ascii", 8, 12) !== "WEBP"
  )
    return false
  const type = data.toString("ascii", 12, 16)
  if (type === "VP8X")
    return (
      !(data.readUInt8(20) & 2) && data.readUIntLE(24, 3) === 623 && data.readUIntLE(27, 3) === 803
    )
  if (type === "VP8L")
    return (
      data[20] === 47 &&
      (data.readUInt32LE(21) & 16383) === 623 &&
      ((data.readUInt32LE(21) >>> 14) & 16383) === 803
    )
  return type === "VP8 " && data.readUInt16LE(26) === 624 && data.readUInt16LE(28) === 804
}

type Entry = { hash: string; url: string; size: number }

export function bossArtCache(
  home: string,
  write: (path: string, data: Uint8Array) => void,
  decode: (kind: Kind, data: Buffer) => Promise<boolean>,
) {
  const dir = join(home, "boss-art-v1")
  const maps = { icons: new Map<string, Entry>(), portraits: new Map<string, Entry>() }
  let size = 0
  const file = (kind: Kind, id: string) => join(dir, `${digest(`${kind}/${id}`)}.bin`)
  const safe = () => lstatSync(dir).isDirectory()
  function put(kind: Kind, id: string, hash: string, data: Buffer, persist: boolean) {
    const bytes = size + data.length - (maps[kind].get(id)?.size ?? 0)
    if (bytes > maxBytes) return false
    if (persist) {
      mkdirSync(dir, { recursive: true })
      if (!safe()) return false
      // Header and payload move into place together. An interrupted refresh keeps the old file.
      write(file(kind, id), Buffer.concat([Buffer.from(hash, "hex"), data]))
    }
    maps[kind].set(id, {
      hash,
      size: data.length,
      url: `data:image/${formats[kind].ext};base64,${data.toString("base64")}`,
    })
    size = bytes
    return true
  }
  function load(ids: string[]) {
    try {
      if (!safe()) return
    } catch {
      return
    }
    for (const id of ids)
      for (const kind of kinds) {
        try {
          const path = file(kind, id)
          const meta = lstatSync(path)
          if (!meta.isFile() || meta.size > formats[kind].limit + 32) continue
          const bytes = readFileSync(path)
          const hash = bytes.toString("hex", 0, 32)
          const data = bytes.subarray(32)
          if (digest(data) === hash && matches(kind, data)) put(kind, id, hash, data, false)
        } catch {
          /* Missing or damaged files fall back to the bundled art. */
        }
      }
  }
  function snapshot(): BossArt {
    const urls = (kind: Kind) =>
      Object.fromEntries(Array.from(maps[kind], ([id, entry]) => [id, entry.url]))
    return { icons: urls("icons"), portraits: urls("portraits") }
  }
  async function refresh(ids: string[], request: typeof fetch = fetch, signal?: AbortSignal) {
    const index = await readJson(request, `${root}images/manifest.json`)
    if (signal?.aborted) return false
    if (!validIndex(index)) throw Error("Invalid image index")
    const jobs: { kind: Kind; id: string; hash: string }[] = []
    let changed = false
    for (const kind of kinds)
      for (const id of ids) {
        if (!keyPattern.test(id)) continue
        const hash = Object.hasOwn(index[kind], id) ? index[kind][id] : undefined
        const old = maps[kind].get(id)
        if (hash === old?.hash) continue
        if (hash) jobs.push({ kind, id, hash })
        else if (old) {
          maps[kind].delete(id)
          size -= old.size
          changed = true
          try {
            if (safe()) unlinkSync(file(kind, id))
          } catch {
            /* No cached image on disk. */
          }
        }
      }
    async function worker() {
      while (!signal?.aborted) {
        const job = jobs.shift()
        if (!job) return
        const { kind, id, hash } = job
        const { ext, limit } = formats[kind]
        try {
          const url = `${root}images/${kind}/${id}.${ext}?v=${hash}`
          const data = await readFeed(request, url, `image/${ext}`, limit)
          if (signal?.aborted || digest(data) !== hash || !matches(kind, data)) continue
          // A valid header and checksum alone do not prove a replacement is decodable.
          if ((await decode(kind, data)) && !signal?.aborted && put(kind, id, hash, data, true))
            changed = true
        } catch {
          /* A failed download must not evict the last good image or stop other IDs. */
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    return changed
  }
  return { load, refresh, snapshot, icon: (id: string) => maps.icons.get(id)?.url }
}
