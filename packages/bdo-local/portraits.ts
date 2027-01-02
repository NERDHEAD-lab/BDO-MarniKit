import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import { dirname, join } from "node:path"
import {
  type Library,
  maxBytes,
  type PortraitRequest,
  type PortraitState,
  type WriteResult,
} from "@marnikit/portraits"
import { characterId } from "./formats.ts"
import { type Locations, scan } from "./scan.ts"
import { copyFileBytes, isDirectory } from "./storage.ts"

const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex")
const valid = (s: string) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s)
const width = 624,
  height = 804
export function encodePortrait(pixels: Uint8Array) {
  if (!(pixels instanceof Uint8Array) || pixels.length !== width * height * 4) throw Error("pixels")
  const bmp = Buffer.alloc(54 + pixels.length)
  bmp.write("BM")
  bmp.writeUInt32LE(bmp.length, 2)
  bmp.writeUInt32LE(54, 10)
  bmp.writeUInt32LE(40, 14)
  bmp.writeInt32LE(width, 18)
  bmp.writeInt32LE(height, 22)
  bmp.writeUInt16LE(1, 26)
  bmp.writeUInt16LE(32, 28)
  bmp.writeUInt32LE(pixels.length, 34)
  for (let y = 0; y < height; y++) {
    let pos = 54 + (height - y - 1) * width * 4
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4, pos += 4) {
      bmp[pos] = pixels[i + 2] ?? 0
      bmp[pos + 1] = pixels[i + 1] ?? 0
      bmp[pos + 2] = pixels[i] ?? 0
      bmp[pos + 3] = 255
    }
  }
  return bmp
}

type Entry = Omit<PortraitState, "current">
type Ledger = {
  entries: Record<string, Entry>
  pending?: Record<string, { next: Entry; hash: string }>
}
type Target = { file: string; before: Buffer; after: Buffer }
const conflict = () => Error("changed")
async function regular(path: string) {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error("file")
}
async function live(path: string) {
  if (!(await isDirectory(dirname(path))) || !(await isDirectory(dirname(dirname(path)))))
    throw Error("folder")
  await regular(path)
  const b = (await copyFileBytes(path, maxBytes))?.bytes
  if (!b || b.length < 54 || b.toString("ascii", 0, 2) !== "BM") throw Error("photo")
  const w = b.readInt32LE(18),
    h = Math.abs(b.readInt32LE(22)),
    bits = b.readUInt16LE(28)
  if (
    w < 1 ||
    h < 1 ||
    w * h > 24 * 1024 * 1024 ||
    ![24, 32].includes(bits) ||
    b.readUInt32LE(10) + Math.ceil((w * bits) / 32) * 4 * h > b.length
  )
    throw Error("dimensions")
  return b
}
async function exclusive(path: string, bytes: Buffer) {
  const file = await open(path, "wx")
  try {
    await file.writeFile(bytes)
    await file.sync()
  } finally {
    await file.close()
  }
}
async function replace(path: string, bytes: Buffer, expected?: Buffer) {
  const tmp = join(dirname(path), `.marnikit-${randomUUID()}.tmp`)
  try {
    await exclusive(tmp, bytes)
    if (!(await copyFileBytes(tmp, bytes.length))?.bytes.equals(bytes)) throw Error("stage")
    if (expected && !(await live(path)).equals(expected)) throw conflict()
    await rename(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}
async function exists(file: string) {
  try {
    await lstat(file)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false
    throw error
  }
}
function validate(entry: Entry) {
  if ((entry.first && !valid(entry.first)) || (entry.latest && !valid(entry.latest)))
    throw Error("record")
  const e = entry.applied
  if (
    e &&
    (!valid(e.file) ||
      !valid(e.base) ||
      !valid(e.stamp) ||
      typeof e.tag !== "string" ||
      !entry.first)
  )
    throw Error("record")
  return entry
}

export function createPortraitStore(root: string, locate: () => Promise<Locations>) {
  let writing = false
  const base = new Map<string, { file: string; key: string; hash: string }>()
  async function folder(key: string, create = false) {
    if (!valid(key)) throw Error("key")
    const dir = join(root, key)
    for (const path of [root, dir]) {
      if (!(await exists(path))) {
        if (!create) return null
        await mkdir(path)
      }
      if (!(await isDirectory(path))) throw Error("links")
    }
    return dir
  }
  async function ledger(dir: string | null): Promise<Ledger> {
    if (!dir) return { entries: {} }
    const path = join(dir, "index.json")
    if (!(await exists(path))) return { entries: {} }
    await regular(path)
    const json = (await copyFileBytes(path, 4 * 1024 * 1024))?.bytes
    if (!json) throw Error("index")
    const data = JSON.parse(json.toString("utf8"))
    if (!data.entries || typeof data.entries !== "object" || Array.isArray(data.entries))
      throw Error("index")
    return data
  }
  // After an interruption the bytes on disk determine which entry was committed.
  function entryFor(data: Ledger, id: string, current: string) {
    const pending = data.pending?.[id]
    return validate(pending?.hash === current ? pending.next : (data.entries[id] ?? {}))
  }
  async function read(dir: string, hash: string) {
    if (!valid(hash)) throw Error("hash")
    const file = join(dir, `${hash}.bmp`)
    await regular(file)
    const b = (await copyFileBytes(file, maxBytes))?.bytes
    if (!b || digest(b) !== hash) throw Error("damaged backup")
    return b
  }
  async function keep(dir: string, bytes: Buffer) {
    const hash = digest(bytes)
    const path = join(dir, `${hash}.bmp`)
    if (!(await exists(path))) await exclusive(path, bytes)
    await read(dir, hash)
    return hash
  }
  async function inspect(snapshot: Library, target: (id: string) => string | undefined) {
    const profiles = []
    base.clear()
    let partial = snapshot.partial
    for (const p of snapshot.profiles) {
      const history: Record<string, PortraitState> = {}
      try {
        const data = await ledger(await folder(p.key))
        for (const c of p.characters) {
          const file = target(c.id)
          if (!file) continue
          try {
            const current = digest(await live(file))
            const entry = entryFor(data, c.id, current)
            history[c.id] = { ...entry, current }
            if (entry.applied?.file === current)
              base.set(c.id, { file: current, key: p.key, hash: entry.applied.base })
          } catch {
            partial = true
          }
        }
      } catch {
        partial = true
      }
      profiles.push({ ...p, history })
    }
    return { ...snapshot, profiles, partial }
  }
  async function image(id: string, bytes: Uint8Array<ArrayBuffer> | null) {
    const source = base.get(id)
    if (!bytes || !source || digest(bytes) !== source.file) return bytes
    const dir = await folder(source.key)
    return dir ? Uint8Array.from(await read(dir, source.hash)) : null
  }
  async function write(request: PortraitRequest, snapshot: Library): Promise<WriteResult> {
    if (writing) return "changed"
    writing = true
    const written: Target[] = []
    try {
      const { family, action, changes } = request
      const previous = snapshot.profiles.find((p) => p.key === family)
      if (
        !previous ||
        snapshot.revision !== request.revision ||
        !["backup", "apply", "first", "latest"].includes(action) ||
        !Array.isArray(changes) ||
        !changes.length ||
        changes.length > 96
      )
        throw conflict()
      const fresh = await scan(await locate(), (id) => digest(`MarniKit/family/${id}`))
      const profile = fresh.profiles.find((p) => p.key === family)
      if (!profile || fresh.unavailable) throw conflict()
      const dir = await folder(family, true)
      if (!dir) throw Error("folder")
      const data = await ledger(dir)
      const entries = { ...data.entries }
      const pending = { ...data.pending }
      const queue: Target[] = []
      const ids = new Set<string>()
      for (const { id, name, expected, edit } of changes) {
        const file = fresh.pictures.get(id)
        const character = profile.characters.find((c) => c.id === id)
        if (
          !file ||
          typeof id !== "string" ||
          !characterId.test(id) ||
          ids.has(id) ||
          !character ||
          character.name !== name ||
          previous.history?.[id]?.current !== expected
        )
          throw conflict()
        ids.add(id)
        const before = await live(file)
        if (digest(before) !== expected) throw conflict()
        const prior = entryFor(data, id, expected)
        delete pending[id]
        const stored = await keep(dir, before)
        const first = prior.first ?? stored
        if (prior.first) await read(dir, first)
        const latest =
          prior.applied?.file === stored || stored === first ? (prior.latest ?? first) : stored
        // Preserve the original even if another photo replaces a pending write before restart.
        entries[id] = { ...prior, first, latest }
        if (action === "backup") continue
        let after: Buffer
        let next: Entry = { first, latest }
        if (action === "apply") {
          if (
            !edit ||
            typeof edit.tag !== "string" ||
            !edit.tag ||
            edit.tag.length > 256 ||
            !valid(edit.stamp)
          )
            throw Error("edit")
          after = encodePortrait(edit.pixels)
          const base = await keep(dir, encodePortrait(edit.base))
          next = {
            first,
            latest,
            applied: { base, file: digest(after), name, tag: edit.tag, stamp: edit.stamp },
          }
        } else {
          const hash = prior[action]
          if (!hash) throw conflict()
          after = await read(dir, hash)
        }
        pending[id] = { next, hash: digest(after) }
        queue.push({ file, before, after })
      }
      const save = (ledger: Ledger) =>
        replace(join(dir, "index.json"), Buffer.from(JSON.stringify(ledger)))
      // Do not touch a game file until every original and the recovery record are durable.
      await save({ entries, pending })
      for (const row of queue) {
        await replace(row.file, row.after, row.before)
        written.push(row)
        if (!(await live(row.file)).equals(row.after)) throw conflict()
      }
      if (queue.length) {
        for (const id of ids) {
          const applied = pending[id]
          if (applied) entries[id] = applied.next
          delete pending[id]
        }
        await save({ entries, pending })
      }
      return "ok"
    } catch (error) {
      let failed = false
      for (const row of written.reverse()) {
        try {
          await replace(row.file, row.before, row.after)
        } catch {
          failed = true
        }
      }
      return failed
        ? "recovery"
        : error instanceof Error && error.message === "changed"
          ? "changed"
          : "failed"
    } finally {
      writing = false
    }
  }
  return { inspect, image, write }
}
