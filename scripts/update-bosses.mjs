import { readFile, writeFile } from "node:fs/promises"
import { updateBoss } from "../packages/portraits/boss-list.ts"

const file = "site/bosses.json"
const env = process.env
const list = updateBoss(JSON.parse(await readFile(file, "utf8")), {
  name: env.BOSS_NAME ?? "",
  category: env.BOSS_CATEGORY,
  start: env.BOSS_START,
  end: env.BOSS_END,
  en: env.BOSS_EN,
  source: env.BOSS_SOURCE,
})
await writeFile(file, `${JSON.stringify(list, null, 2)}\n`)
console.log("Boss list verified", list.length)
