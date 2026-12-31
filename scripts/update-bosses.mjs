import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { migrateBosses, updateBoss, validateBossCatalog } from "../packages/portraits/boss-list.ts"

const read = async (file) => JSON.parse(await readFile(`site/${file}.json`, "utf8"))
const bosses = await read("bosses")
const current =
  existsSync("site/i18n/ko.json") || existsSync("site/i18n/en.json")
    ? validateBossCatalog({
        bosses,
        i18n: { ko: await read("i18n/ko"), en: await read("i18n/en") },
      })
    : migrateBosses(bosses)
const env = process.env
const list = updateBoss(current, {
  id: env.BOSS_ID,
  name: env.BOSS_NAME ?? "",
  category: env.BOSS_CATEGORY,
  start: env.BOSS_START,
  end: env.BOSS_END,
  en: env.BOSS_EN,
  source: env.BOSS_SOURCE,
  schedule: env.BOSS_SCHEDULE,
  mayReplace: env.BOSS_MAY_REPLACE,
})
const files = Object.entries({
  bosses: list.bosses,
  "i18n/ko": list.i18n.ko,
  "i18n/en": list.i18n.en,
}).map(([file, data]) => {
  const json = `${JSON.stringify(data, null, 2)}\n`
  if (Buffer.byteLength(json) > 256 * 1024) throw Error("Boss list exceeds the feed size limit")
  return [`site/${file}.json`, json]
})
await mkdir("site/i18n", { recursive: true })
for (const [path, json] of files) await writeFile(path, json)
console.log("Boss list and translations verified", list.bosses.length)
