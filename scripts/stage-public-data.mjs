import { lstat, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import {
  parsePublicJson,
  publicDataLimit,
  validateBossMessages,
  validateClasses,
} from "../packages/portraits/public-data.ts"

async function read(file) {
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > publicDataLimit) throw Error("Invalid feed file")
  const text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(file))
  return parsePublicJson(text)
}

// Check the raw JSON before update-bosses can normalize duplicate dates or dictionary keys.
// Only a Pages history with neither feed ever published can enter the seed path.
export async function preparePublicData(site, firstPublication) {
  await read(join(site, "bosses.json"))
  const translations = await lstat(join(site, "i18n")).catch((error) => {
    if (error.code !== "ENOENT") throw error
  })
  if (translations) {
    if (!translations.isDirectory()) throw Error("Invalid translation directory")
    for (const language of ["ko", "en"]) await read(join(site, "i18n", `${language}.json`))
  }
  if (firstPublication) {
    for (const file of ["classes.json", "boss-messages.json"]) {
      const source = new URL(`../packages/portraits/${file}`, import.meta.url)
      await writeFile(join(site, file), await readFile(source), { flag: "wx" })
    }
  }
}

// A dispatch replaces complete bilingual rows by stable code or ID. Never patch by name.
// {"classes":[{"code":0,"ko":"워리어","en":"Warrior"}]}
// {"messages":{"vell":{"ko":{"theme":"대양의","spawn":"벨이 출현합니다."},"en":{"theme":"at sea","spawn":"Vell rises."},"color":"#51bfc3"}}}
export async function stagePublicData(site, input = "") {
  const classesFile = join(site, "classes.json")
  const messagesFile = join(site, "boss-messages.json")
  const previousClasses = await read(classesFile)
  const previousMessages = await read(messagesFile)
  const classes = validateClasses(previousClasses)
  const messages = validateBossMessages(previousMessages)

  if (input.trim()) {
    const edits = parsePublicJson(input)
    if (
      !edits ||
      typeof edits !== "object" ||
      Array.isArray(edits) ||
      !Object.keys(edits).length ||
      Object.keys(edits).some((key) => key !== "classes" && key !== "messages")
    )
      throw Error("Expected classes or messages")
    if (Object.hasOwn(edits, "classes")) {
      for (const entry of validateClasses(edits.classes)) {
        const index = classes.findIndex(({ code }) => code === entry.code)
        if (index < 0) classes.push(entry)
        else classes[index] = entry
      }
      validateClasses(classes)
    }
    if (Object.hasOwn(edits, "messages")) {
      Object.assign(messages, validateBossMessages(edits.messages))
      validateBossMessages(messages)
    }
  }

  // The preceding image indexing step validates the staged catalog and both dictionaries.
  const ids = new Set((await read(join(site, "bosses.json"))).map(({ id }) => id))
  if (Object.keys(messages).some((id) => !ids.has(id)))
    throw Error("Message refers to an unknown boss ID")

  const changes = []
  for (const [file, previous, next] of [
    [classesFile, previousClasses, classes],
    [messagesFile, previousMessages, messages],
  ]) {
    if (isDeepStrictEqual(previous, next)) continue
    const text = `${JSON.stringify(next, null, 2)}\n`
    if (Buffer.byteLength(text) > publicDataLimit) throw Error("Feed exceeds size limit")
    changes.push([file, text])
  }
  for (const [file, text] of changes) await writeFile(file, text)
}

if (import.meta.main) {
  if (process.argv[2] === "--prepare") await preparePublicData("site", process.argv[3] === "--seed")
  else await stagePublicData("site", process.env.PUBLIC_RESOURCES)
}
