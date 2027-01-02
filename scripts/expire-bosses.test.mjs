import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { updateBoss } from "../packages/portraits/boss-list.ts"
import { expireBosses } from "./expire-bosses.mjs"

const event = {
  id: "gift",
  categories: ["event"],
  start: "2026-12-16T09:00:00+09:00",
  end: "2026-12-30T05:00:00+09:00",
  schedule: [{ days: ["fri"], times: ["12:00"] }],
}
const cutoff = Date.parse("2027-01-28T20:00:00Z")
const message = {
  ko: { theme: "시험", spawn: "등장" },
  en: { theme: "Test", spawn: "Spawn" },
}
const hash = (data) => createHash("sha256").update(data).digest("hex")

async function stage(t, bosses) {
  const root = await mkdtemp(join(tmpdir(), "expiry-"))
  t.after(() => rm(root, { recursive: true }))
  const site = join(root, "site")
  for (const dir of ["i18n", "images/icons", "images/portraits", "../art"]) {
    await mkdir(join(site, dir), { recursive: true })
  }
  const put = (file, value) => writeFile(join(site, file), JSON.stringify(value))
  const read = async (file) => JSON.parse(await readFile(join(site, file), "utf8"))
  const entries = (value) => Object.fromEntries(bosses.map(({ id }) => [id, value(id)]))
  const i18n = { ko: entries((name) => ({ name })), en: entries(() => null) }
  await put("bosses.json", bosses)
  await put("i18n/ko.json", i18n.ko)
  await put("i18n/en.json", i18n.en)
  await put(
    "boss-messages.json",
    entries(() => message),
  )
  await put("images/manifest.json", { version: 1, icons: {}, portraits: {} })
  return { site, put, read, i18n }
}

test("archive exactly 30 days after the KST end, retaining assignments and unrelated bosses", async (t) => {
  const others = [
    { id: "permanent", schedule: event.schedule },
    { id: "retired", retired: true },
    {
      ...event,
      id: "future",
      start: "2027-02-02T00:00:00+09:00",
      end: "2027-02-08T00:00:00+09:00",
    },
    { ...event, id: "active", end: "2027-02-01T00:00:00+09:00" },
    { ...event, id: "replacement", schedule: [], mayReplace: ["permanent"] },
  ]
  const { site, put, read, i18n } = await stage(t, [event, ...others])
  const manifest = {
    version: 1,
    icons: { gift: hash("icon"), permanent: hash("other") },
    portraits: { gift: hash("art") },
  }
  await put("../art/manifest.json", manifest)
  await put("images/manifest.json", manifest)
  const files = ["images/icons/gift.png", "images/portraits/gift.webp"]
  await writeFile(join(site, files[0]), "icon")
  await writeFile(join(site, files[1]), "art")
  await writeFile(join(site, "images/icons/permanent.png"), "other")
  const snapshots = () =>
    Promise.all(
      ["bosses.json", "boss-messages.json", "images/manifest.json"].map((path) =>
        readFile(join(site, path), "utf8"),
      ),
    )
  const original = await snapshots()
  assert.deepEqual(await expireBosses(site, cutoff - 1), [])
  assert.deepEqual(await snapshots(), original)
  assert.deepEqual(await expireBosses(site, cutoff), files)
  assert.deepEqual(await read("bosses.json"), [
    { ...event, archived: true, schedule: [] },
    ...others,
  ])
  assert.deepEqual(await read("i18n/ko.json"), i18n.ko)
  assert.deepEqual(await read("i18n/en.json"), i18n.en)
  assert.deepEqual(
    await read("boss-messages.json"),
    Object.fromEntries(others.map(({ id }) => [id, message])),
  )
  assert.deepEqual(await read("images/manifest.json"), {
    version: 1,
    icons: { permanent: hash("other") },
    portraits: {},
  })
  for (const path of files) await assert.rejects(readFile(join(site, path)), { code: "ENOENT" })
  assert.equal(await readFile(join(site, "images/icons/permanent.png"), "utf8"), "other")
  const archived = await snapshots()
  assert.deepEqual(await expireBosses(site, cutoff), [])
  assert.deepEqual(await snapshots(), archived)
})

test("withhold new and changed images without authorizing their deletion, then allow renewal", async (t) => {
  const { site, put, read, i18n } = await stage(t, [event])
  const changed = { version: 1, icons: { gift: hash("new") }, portraits: { gift: hash("added") } }
  const stageImages = async () => {
    await put("images/manifest.json", changed)
    await writeFile(join(site, "images/icons/gift.png"), "new")
    await writeFile(join(site, "images/portraits/gift.webp"), "added")
  }
  await put("../art/manifest.json", { version: 1, icons: { gift: hash("old") }, portraits: {} })
  await stageImages()
  assert.deepEqual(await expireBosses(site, cutoff), [])
  assert.deepEqual(await read("images/manifest.json"), { version: 1, icons: {}, portraits: {} })
  const renewed = updateBoss(
    { bosses: await read("bosses.json"), i18n },
    {
      name: "gift",
      start: "2027-02-02 09:00",
      end: "2027-02-27 05:00",
      schedule: JSON.stringify(event.schedule),
    },
  )
  await put("bosses.json", renewed.bosses)
  await put("boss-messages.json", { gift: message })
  await stageImages()
  assert.deepEqual(await expireBosses(site, cutoff), [])
  assert.deepEqual(await read("bosses.json"), [
    { ...event, start: "2027-02-02T09:00:00+09:00", end: "2027-02-27T05:00:00+09:00" },
  ])
  assert.deepEqual(await read("boss-messages.json"), { gift: message })
  assert.deepEqual(await read("images/manifest.json"), changed)
})

test("reject invalid periods or an image mismatch before mutating staged files", async (t) => {
  const invalid = { ...event, end: "2026-12-32T05:00:00+09:00" }
  const { site, put, read } = await stage(t, [invalid])
  await assert.rejects(expireBosses(site, cutoff))
  assert.deepEqual(await read("bosses.json"), [invalid])
  const ambiguous = JSON.stringify([event]).replace(
    '"end":',
    '"end":"2027-02-14T05:00:00+09:00","end":',
  )
  await writeFile(join(site, "bosses.json"), ambiguous)
  await assert.rejects(expireBosses(site, cutoff))
  assert.equal(await readFile(join(site, "bosses.json"), "utf8"), ambiguous)
  await put("bosses.json", [event])
  await put("images/manifest.json", {
    version: 1,
    icons: { gift: hash("expected") },
    portraits: {},
  })
  await writeFile(join(site, "images/icons/gift.png"), "drift")
  await assert.rejects(expireBosses(site, cutoff))
  assert.deepEqual(await read("bosses.json"), [event])
  assert.deepEqual(await read("boss-messages.json"), { gift: message })
})
