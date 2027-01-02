import { join } from "node:path"
import type { Character, Profile } from "@marnikit/portraits"
import { characterId, readNames, readOrder } from "./formats.ts"
import { contents, copyFileBytes, directoryEntries } from "./storage.ts"

export interface Locations {
  documents: string // Windows Documents, including redirected / OneDrive folders
  installation?: string
  cacheRoot?: string
}

interface Account {
  id: string
  modified: number
  order: Map<string, number>
  regions: Map<string, Set<string>>
}

async function scanAccount(root: string, id: string): Promise<Account | null> {
  const folder = join(root, id)
  const files = await contents(folder)
  const xml = files.find((f) => f.isFile() && f.name.toLowerCase() === "gamevariable.xml")
  const source = xml ? await copyFileBytes(join(folder, xml.name), 8 * 1024 * 1024) : null
  const order = source && readOrder(source.bytes.toString("utf8"))
  const regions = new Map<string, Set<string>>()
  for (const region of files.filter((f) => f.isDirectory() && characterId.test(f.name))) {
    const dirs = await contents(join(folder, region.name))
    regions.set(
      region.name,
      new Set(dirs.filter((d) => d.isDirectory() && characterId.test(d.name)).map((d) => d.name)),
    )
  }
  if (!order?.size && !regions.size) return null
  return { id, modified: source?.modified ?? 0, order: order ?? new Map(), regions }
}

async function readRegion(folder: string, chars: Set<string>, accounts: Set<string>) {
  const [pcs, users] = await Promise.all([
    copyFileBytes(join(folder, "Character_PcBasic.bcf"), 32 * 1024 * 1024),
    copyFileBytes(join(folder, "UserBasic.bcf"), 32 * 1024 * 1024),
  ])
  return {
    names: pcs && readNames(pcs.bytes, "character", chars),
    families: users && readNames(users.bytes, "family", accounts),
  }
}

export async function scan(locations: Locations, keyFor: (id: string) => string) {
  const game = join(locations.documents, "Black Desert")
  const root = join(game, "UserCache")
  const face = join(game, "FaceTexture")
  const [entries, photos] = await Promise.all([directoryEntries(root), directoryEntries(face)])
  const available = new Map<string, string>()
  for (const p of photos ?? []) {
    const id = /^([1-9]\d{0,19})\.bmp$/i.exec(p.name)?.[1]
    if (p.isFile() && id) available.set(id, join(face, p.name))
  }

  const accounts: Account[] = []
  for (const dir of entries ?? []) {
    if (!dir.isDirectory() || !characterId.test(dir.name)) continue
    const account = await scanAccount(root, dir.name)
    if (account) accounts.push(account)
  }
  accounts.sort((a, b) => b.modified - a.modified || a.id.localeCompare(b.id))
  const owners = new Map<string, Set<string>>()
  for (const account of accounts) {
    for (const id of [
      ...account.order.keys(),
      ...Array.from(account.regions.values()).flatMap((set) => [...set]),
    ]) {
      const registered = owners.get(id) ?? new Set<string>()
      registered.add(account.id)
      owners.set(id, registered)
    }
  }

  const regions = new Map<string, Awaited<ReturnType<typeof readRegion>>>()
  const accountIds = new Set(accounts.map((account) => account.id))
  const wanted = new Set(owners.keys())
  const cache =
    locations.cacheRoot ??
    (locations.installation ? join(locations.installation, "Cache") : undefined)
  if (cache && accounts.length) {
    const requested = new Set(accounts.flatMap((a) => Array.from(a.regions.keys())))
    for (const dir of await contents(cache)) {
      if (!dir.isDirectory() || !characterId.test(dir.name) || !requested.has(dir.name)) continue
      regions.set(dir.name, await readRegion(join(cache, dir.name), wanted, accountIds))
    }
  }

  const pictures = new Map<string, string>()
  const profiles: Profile[] = []
  let partial = false
  for (const account of accounts) {
    const characters: Character[] = []
    const ids = new Set(account.order.keys())
    const familyNames = new Set<string>()
    for (const [region, locals] of account.regions) {
      const family = regions.get(region)?.families?.get(account.id)
      if (family) familyNames.add(family)
      for (const id of locals) ids.add(id)
    }
    for (const id of ids) {
      // Deleted characters can outlive their BMP in both XML and the name cache.
      const image = available.get(id)
      if (!image) continue
      if (owners.get(id)?.size !== 1) {
        partial = true
        continue
      }
      const found = new Set<string>()
      for (const [region, locals] of account.regions) {
        if (!locals.has(id) && account.regions.size > 1) continue
        const name = regions.get(region)?.names?.get(id)
        if (name) found.add(name)
      }
      const name = found.size === 1 ? ([...found][0] ?? null) : null
      const order = account.order.get(id) ?? null
      pictures.set(id, image)
      characters.push({ id, name, order, hasPortrait: true })
    }
    if (!characters.length) continue
    characters.sort(
      (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id),
    )
    if (!account.order.size || characters.some((c) => !c.name)) partial = true
    profiles.push({
      key: keyFor(account.id),
      family: familyNames.size === 1 ? ([...familyNames][0] ?? null) : null,
      characters,
    })
  }
  return {
    profiles,
    pictures,
    unavailable: entries === null || photos === null,
    partial: partial || (!profiles.length && available.size > 0),
  }
}
