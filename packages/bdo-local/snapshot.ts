// Opt-in integration tests only. Keep the game's record layout but discard unrelated rows.
import { mkdir, utimes, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { maxBytes } from "@marnikit/portraits"
import { characterId, layouts, readNames, readOrder } from "./formats.ts"
import type { Locations } from "./scan.ts"
import { contents, copyFileBytes } from "./storage.ts"

async function numericDirs(path: string) {
  return (await contents(path))
    .filter((d) => d.isDirectory() && characterId.test(d.name))
    .map((d) => d.name)
}

async function copyNames(from: string, to: string, kind: keyof typeof layouts, ids: Set<string>) {
  const file = await copyFileBytes(from, 32 * 1024 * 1024)
  if (!file) return
  const bytes = file.bytes
  const names = readNames(bytes, kind, ids)
  if (!names) return
  const { stride, nameLimit } = layouts[kind]
  const masked = Buffer.alloc(bytes.length)
  bytes.copy(masked, 0, 0, 20)
  for (let offset = 20; offset + stride <= bytes.length; offset += stride) {
    const name = names.get(bytes.readBigUInt64LE(offset).toString())
    if (!name) continue
    bytes.copy(masked, offset, offset, offset + 8)
    const start = offset + 12
    bytes.copy(
      masked,
      start,
      start,
      start + Math.min(nameLimit, Buffer.byteLength(name, "utf16le")),
    )
  }
  await writeFile(to, masked, { flag: "wx" })
}

// The caller owns a fresh private temporary directory and removes it on every exit.
export async function copyRoster({ documents, installation }: Locations, target: string) {
  const game = join(documents, "Black Desert")
  const user = join(game, "UserCache")
  const dest = join(target, "Documents")
  await mkdir(dest)
  const cache = join(target, "Game")
  await mkdir(cache)
  const copied = join(dest, "Black Desert")
  const accounts = new Set(await numericDirs(user))
  const characters = new Set<string>()
  const regions = new Set<string>()
  for (const account of accounts) {
    const source = join(user, account)
    const folder = join(copied, "UserCache", account)
    await mkdir(folder, { recursive: true })
    const xml = (await contents(source)).find(
      (f) => f.isFile() && f.name.toLowerCase() === "gamevariable.xml",
    )
    const data = xml && (await copyFileBytes(join(source, xml.name), 8 * 1024 * 1024))
    if (data) {
      const tags = data.bytes.toString("utf8").match(/<CharacterOrderList\b[^>]*>/g) ?? []
      const order = tags.join("\n")
      for (const id of readOrder(order)?.keys() ?? []) characters.add(id)
      const file = join(folder, "gamevariable.xml")
      await writeFile(file, order, { flag: "wx" })
      const time = new Date(data.modified)
      await utimes(file, time, time)
    }
    for (const region of await numericDirs(source)) {
      regions.add(region)
      await mkdir(join(folder, region))
      for (const id of await numericDirs(join(source, region))) {
        characters.add(id)
        await mkdir(join(folder, region, id))
      }
    }
  }
  await mkdir(join(copied, "FaceTexture"), { recursive: true })
  for (const photo of await contents(join(game, "FaceTexture"))) {
    if (!photo.isFile() || !/\.bmp$/i.test(photo.name) || !characters.has(photo.name.slice(0, -4)))
      continue
    const file = await copyFileBytes(join(game, "FaceTexture", photo.name), maxBytes)
    if (file) await writeFile(join(copied, "FaceTexture", photo.name), file.bytes, { flag: "wx" })
  }
  if (!installation) return
  const root = join(installation, "Cache")
  for (const region of await numericDirs(root)) {
    if (!regions.has(region)) continue
    const folder = join(cache, "Cache", region)
    await mkdir(folder, { recursive: true })
    for (const [name, kind, ids] of [
      ["Character_PcBasic.bcf", "character", characters],
      ["UserBasic.bcf", "family", accounts],
    ] as const) {
      await copyNames(join(root, region, name), join(folder, name), kind, ids)
    }
  }
}
