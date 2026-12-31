import { createHash } from "node:crypto"
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises"

import { validateBossCatalog } from "../packages/portraits/boss-list.ts"

// Only publish files for known independent bosses, not arbitrary files from the branch.
const json = async (name) => JSON.parse(await readFile(`site/${name}.json`, "utf8"))
const { bosses: list } = validateBossCatalog({
  bosses: await json("bosses"),
  i18n: { ko: await json("i18n/ko"), en: await json("i18n/en") },
})
const manifest = {
  version: 1,
  notice: {
    ko: "마르니의 도구함은 비공식 팬 프로젝트입니다. 검은사막 이미지와 상표의 권리는 펄어비스에 있습니다.",
    en: "MarniKit is an unofficial fan project. Black Desert artwork and trademarks belong to Pearl Abyss.",
  },
  icons: {},
  portraits: {},
}
let bytes = 0
for (const [kind, extension, max] of [
  ["icons", "png", 128 * 1024],
  ["portraits", "webp", 1024 * 1024],
]) {
  await mkdir(`site/images/${kind}`, { recursive: true })
  const folder = await lstat(`art/${kind}`).catch((e) => {
    if (e.code !== "ENOENT") throw e
  })
  if (!folder) continue
  if (!folder.isDirectory()) throw Error("Invalid image directory")
  for (const { id, mayReplace } of list) {
    if (mayReplace?.length) continue
    if (!/^[a-z][A-Za-z0-9_-]{0,199}$/.test(id)) throw Error("Invalid image ID")
    const file = `${kind}/${id}.${extension}`
    const source = `art/${file}`
    const info = await lstat(source).catch((e) => {
      if (e.code !== "ENOENT") throw e
    })
    if (!info) continue
    if (!info.isFile() || !info.size || info.size > max) throw Error(`Invalid image: ${file}`)
    const data = await readFile(source)
    bytes += data.length
    if (bytes > 32 * 1024 * 1024) throw Error("Image budget exceeded")
    manifest[kind][id] = createHash("sha256").update(data).digest("hex")
    await writeFile(`site/images/${file}`, data)
  }
}
const index = `${JSON.stringify(manifest, null, 2)}\n`
if (Buffer.byteLength(index) > 256 * 1024) throw Error("Manifest too large")
await writeFile("site/images/manifest.json", index)
console.log(
  "Boss images",
  Object.keys(manifest.icons).length,
  Object.keys(manifest.portraits).length,
  bytes,
)
