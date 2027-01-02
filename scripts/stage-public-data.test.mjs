import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { preparePublicData, stagePublicData } from "./stage-public-data.mjs"

async function fixture(t) {
  const site = await mkdtemp(join(tmpdir(), "pages-feeds-"))
  t.after(() => rm(site, { recursive: true }))
  const read = (name) => readFile(join(site, name), "utf8")
  const write = (name, data) => writeFile(join(site, name), data)
  const seed = new URL("../packages/portraits/bosses.json", import.meta.url)
  const bosses = JSON.parse(await readFile(seed, "utf8"))
  await write("bosses.json", JSON.stringify([...bosses, { id: "newBoss" }]))
  await mkdir(join(site, "i18n"))
  await write("i18n/ko.json", "{}")
  await write("i18n/en.json", "{}")
  return {
    read,
    write,
    prepare: (first) => preparePublicData(site, first),
    run: (edits) => stagePublicData(site, edits),
  }
}

const row = { code: 777, ko: "새 직업", en: "New Class" }
const message = {
  ko: { theme: "새로운", spawn: "등장!" },
  en: { theme: "at sea", spawn: 'Alert: "New Boss"' },
}

test("seed missing feeds together, upsert by stable keys and preserve later Pages edits verbatim", async (t) => {
  const { read, write, prepare, run } = await fixture(t)
  await prepare(true)
  await run()
  const classes = JSON.parse(await read("classes.json"))
  const messages = JSON.parse(await read("boss-messages.json"))
  const first = { ...classes[0], en: "Renamed Class" }
  const edit = JSON.stringify({ classes: [row, first], messages: { newBoss: message } })
  await run(edit)
  assert.deepEqual(JSON.parse(await read("classes.json")), [first, ...classes.slice(1), row])
  assert.deepEqual(JSON.parse(await read("boss-messages.json")), { ...messages, newBoss: message })
  const customClasses = JSON.stringify([row, first])
  const customMessages = JSON.stringify({ newBoss: message })
  await write("classes.json", customClasses)
  await write("boss-messages.json", customMessages)
  await run()
  await run(edit)
  assert.equal(await read("classes.json"), customClasses)
  assert.equal(await read("boss-messages.json"), customMessages)
})

test("ambiguous, unsafe or incomplete edits leave both staged feeds intact", async (t) => {
  const { read, write, prepare, run } = await fixture(t)
  await prepare(false)
  await assert.rejects(run())
  const classes = JSON.stringify([row])
  await write("classes.json", classes)
  await assert.rejects(run())
  const messages = JSON.stringify({ newBoss: message })
  await write("boss-messages.json", messages)
  const next = { code: 778, ko: "다른 직업", en: "Another Class" }
  for (const input of [
    { classes: [next, next] },
    { classes: [{ ...next, en: "NEWclass" }] },
    { classes: [{ ...next, code: Number.MAX_SAFE_INTEGER + 1 }] },
    { classes: [next], messages: { unknown: message } },
    { messages: { newBoss: { ...message, color: "red" } } },
    { messages: { newBoss: { ...message, ko: { theme: "x", spawn: "{spawn}" } } } },
    { messages: { newBoss: { ...message, en: { theme: "x", spawn: "a\nb" } } } },
    { classes: [next], extra: {} },
  ])
    await assert.rejects(run(JSON.stringify(input)))
  await assert.rejects(run('{"messages":{},"messag\\u0065s":{}}'))
  assert.equal(await read("classes.json"), classes)
  assert.equal(await read("boss-messages.json"), messages)
  await write("i18n/ko.json", '{"newBoss":{},"newBoss":{}}')
  await assert.rejects(prepare(false))
  await write("classes.json", classes.padEnd(256 * 1024, " "))
  await assert.rejects(run())
})
