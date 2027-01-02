import { createHash } from "node:crypto"
import { lstat, readFile, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { validateBossCatalog } from "../packages/portraits/boss-list.ts"
import {
  parsePublicJson,
  publicDataLimit,
  validateBossMessages,
} from "../packages/portraits/public-data.ts"

const grace = 30 * 86_400_000
const formats = [
  ["icons", "png"],
  ["portraits", "webp"],
]

async function json(file) {
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > publicDataLimit) throw Error("Invalid staged JSON")
  return parsePublicJson(await readFile(file, "utf8"))
}

// Work only on the fresh Pages staging directory, after dispatch updates and image indexing.
// The sibling art directory is the previous gh-pages snapshot, never a deletion target.
export async function expireBosses(site, now) {
  if (!Number.isFinite(now)) throw Error("Invalid expiry time")
  for (const dir of [".", "i18n", "images", "images/icons", "images/portraits", "../art"]) {
    const path = join(site, dir)
    if (!(await lstat(path)).isDirectory()) throw Error("Invalid staging directory")
  }
  const read = (name) => json(join(site, name))
  const { bosses } = validateBossCatalog({
    bosses: await read("bosses.json"),
    i18n: { ko: await read("i18n/ko.json"), en: await read("i18n/en.json") },
  })
  const messages = await read("boss-messages.json")
  validateBossMessages(messages)
  const manifest = await read("images/manifest.json")
  if (manifest.version !== 1) throw Error("Invalid image manifest")
  const previous = await read("../art/manifest.json").catch((error) => {
    if (error.code !== "ENOENT") throw error
  })

  const updates = new Map()
  const files = []
  const managed = []
  for (const boss of bosses) {
    const { id, end, archived } = boss
    if (archived !== undefined && (archived !== true || !end)) throw Error("Invalid archive marker")
    if (!end || boss.mayReplace || Date.parse(end) > now - grace) {
      // updateBoss retains unknown fields when the same ID returns for a new season.
      if (archived) {
        delete boss.archived
        updates.set("bosses.json", bosses)
      }
      continue
    }

    // Keep the ID, translations and exclusive dates for saved tags. An omitted schedule
    // would let mergeBosses reinstate a bundled timetable.
    if (!archived || boss.schedule?.length !== 0) {
      boss.archived = true
      boss.schedule = []
      updates.set("bosses.json", bosses)
    }
    if (Object.hasOwn(messages, id)) {
      delete messages[id]
      updates.set("boss-messages.json", messages)
    }
    for (const [kind, extension] of formats) {
      if (!Object.hasOwn(manifest[kind], id)) continue
      const file = `images/${kind}/${id}.${extension}`
      const path = join(site, file)
      if (!(await lstat(path)).isFile()) throw Error("Invalid staged image")
      const hash = createHash("sha256")
        .update(await readFile(path))
        .digest("hex")
      if (hash !== manifest[kind][id]) throw Error("Staged image changed")
      // Withhold expired art from the site, but preserve new, replaced or unindexed
      // files on gh-pages. Only the previous publication can establish ownership.
      if (previous?.version === 1 && previous[kind]?.[id] === hash) managed.push(file)
      files.push(path)
      delete manifest[kind][id]
      updates.set("images/manifest.json", manifest)
    }
  }

  const output = Array.from(updates, ([file, data]) => {
    const body = `${JSON.stringify(data, null, 2)}\n`
    if (Buffer.byteLength(body) > publicDataLimit) throw Error("Feed exceeds size limit")
    return [join(site, file), body]
  })
  for (const [path, body] of output) await writeFile(path, body)
  for (const path of files) await unlink(path)
  return managed
}

if (import.meta.main) {
  if (process.argv[2] !== "site") throw Error("Expected site staging directory")
  for (const file of await expireBosses("site", Date.now())) console.log(file)
}
