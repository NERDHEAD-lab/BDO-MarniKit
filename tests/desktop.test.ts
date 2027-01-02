import assert from "node:assert/strict"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type TestContext, test } from "node:test"
import { createLibrary, validGameFolder } from "@marnikit/bdo-local"
import {
  closeBehavior,
  defaults,
  preferences,
  type UpdateStatus,
  validSetting,
} from "@marnikit/desktop"
import {
  downloadCache,
  folderBytes,
  logStore,
  readConfig,
  writeAtomic,
} from "@marnikit/desktop/storage"
import { interval, latestRelease, newer, updateService } from "@marnikit/desktop/updates"
import { createIconLookup } from "@marnikit/portraits/favicon"
import { first, makeGame, makeTable } from "./fixture.ts"

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "marnikit-desktop-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}
test("only supported settings survive migration; defaults are recoverable after damage", async (t) => {
  const path = join(await fixture(t), "settings.json")
  assert.deepEqual(readConfig(path).settings, defaults)
  assert.equal(defaults.auto, false)
  assert.equal(preferences({ sound: true }).alertTone, "windows")
  assert.equal(preferences({ alertTone: "other", alertVolume: 0 }).alertVolume, 85)
  for (const value of [-1, 0, 0.5, "50", 101])
    assert.equal(validSetting("alertVolume", value), false)
  for (const value of [1, 50, 100]) assert.equal(validSetting("alertVolume", value), true)
  assert.equal(validSetting("alertTone", "other"), false)
  assert.equal(preferences({ sound: true }).notifyWhileFocused, true)
  assert.equal(preferences({ notifyWhileFocused: "false" }).notifyWhileFocused, true)
  assert.equal(preferences({ notifyWhileFocused: false }).notifyWhileFocused, false)
  assert.equal(preferences({ sound: true }).bannerTimed, false)
  assert.equal(defaults.bannerSeconds, 10)
  assert.equal(validSetting("bannerTimed", 1), false)
  for (const value of [0, -1, 1.5, 3601, true, "5", Number.NaN, Infinity])
    assert.equal(validSetting("bannerSeconds", value), false)
  for (const value of [1, 17, 3600]) assert.equal(validSetting("bannerSeconds", value), true)
  assert.equal(validSetting("__proto__", true), false)
  assert.equal(validSetting("family", "unknown"), false)
  assert.equal(validSetting("remember", "false"), false)
  assert.deepEqual(preferences({ scale: 250, watch: false }), { ...defaults, watch: false })
  writeAtomic(
    path,
    JSON.stringify({
      size: { width: 1100, height: 700 },
      settings: { auto: true, scale: 110 },
      folders: { installation: "../" },
    }),
  )
  assert.deepEqual(readConfig(path), {
    settings: { ...defaults, auto: true, scale: 110 },
    size: { width: 1100, height: 700 },
    folders: {},
  })
  writeAtomic(path, "[")
  assert.deepEqual(readConfig(path).settings, defaults)
})
test("tray close always leaves an exit path; busy writes cannot be interrupted", () => {
  assert.equal(closeBehavior(true, true, false, false), "hide")
  assert.equal(closeBehavior(false, true, false, false), "exit")
  assert.equal(closeBehavior(true, true, true, false), "exit")
  assert.equal(closeBehavior(true, false, false, false), "exit")
  assert.equal(closeBehavior(true, true, true, true), "wait")
  assert.equal(closeBehavior(true, true, false, true), "hide")
})
test("an independent Cache override is read by the same profile index", async (t) => {
  const root = await fixture(t)
  const game = await makeGame(root)
  const alternate = join(root, "Other")
  await mkdir(join(alternate, "91"), { recursive: true })
  assert.equal(await validGameFolder("cache", alternate), false)
  await writeFile(join(alternate, "91", "Character_PcBasic.bcf"), makeTable([[first, "별명변경"]]))
  assert.equal(await validGameFolder("cache", alternate), true)
  assert.equal(await validGameFolder("installation", alternate), false)
  await writeFile(join(game.installation, "BlackDesertLauncher.exe"), "fixture")
  assert.equal(await validGameFolder("installation", game.installation), true)
  const paths = { ...game, cacheRoot: alternate as string | undefined }
  const roster = createLibrary(async () => paths)
  assert.equal((await roster.library()).profiles[0]?.characters[0]?.name, "별명변경")
  paths.cacheRoot = undefined
  assert.equal((await roster.library(true)).profiles[0]?.characters[0]?.name, "달그림자")
})
test("log retention uses local days and a size cap, and ignores unrelated files", async (t) => {
  const root = await fixture(t)
  const logs = logStore(root, "0.0.0", 165, 420)
  const date = new Date(2026, 2, 6)
  await writeFile(join(root, "notes.txt"), "keep")
  logs.record("start", "ok", date)
  logs.record("update", "failed", date)
  assert.equal(logs.today(date).length, 2)
  const next = new Date(2026, 2, 20)
  logs.record("start", "ok", next)
  assert.equal(logs.today(date).length, 0)
  for (let i = 0; i < 7; i++) logs.record("renderer", "failed", next)
  assert((await folderBytes(root)) <= 424)
  assert.equal(await readFile(join(root, "notes.txt"), "utf8"), "keep")
  for (const f of logs.today(next))
    assert.deepEqual(Object.keys(JSON.parse(await readFile(f.path, "utf8"))), [
      "at",
      "version",
      "event",
      "result",
    ])
})
test("download cleanup touches only reproducible assets, not staged updates, backups or game data", async (t) => {
  const root = await fixture(t)
  await mkdir(join(root, "pending"))
  const keep = [
    "pending/MarniKit-Setup-1.2.3-x64.exe",
    "pending/update-info.json",
    "pending/current.blockmap",
    "pending/temp-other.exe",
    "Character_PcBasic.bcf",
    "index.json",
  ]
  for (const file of [
    ...keep,
    "installer.exe",
    "current.blockmap",
    "pending/temp-MarniKit-Setup-1.2.3-x64.exe",
  ])
    await writeFile(join(root, file), "abc")
  assert.equal(downloadCache(root), 9)
  downloadCache(root, true)
  assert.equal(downloadCache(root), 0)
  for (const file of keep) assert.equal(await readFile(join(root, file), "utf8"), "abc")
  assert.equal((await readdir(root)).length, 3)
})
test("icons release memory and fetch again on demand", async () => {
  let hits = 0
  const look = createIconLookup(async () => {
    hits++
    return { status: 200, data: Buffer.from("89504e470d0a1a0a", "hex") }
  })
  await look("https://example.org/a")
  await look("https://example.org/b")
  assert(look.bytes() > 0)
  assert.equal(hits, 1)
  look.clear()
  assert.equal(look.bytes(), 0)
  await look("https://example.org/a")
  assert.equal(hits, 2)
})
test("release lookup handles first publish, malformed data and numeric semver", async () => {
  assert.equal(interval, 14400000)
  assert.equal(newer("1.10.1", "1.9.9"), true)
  assert.equal(newer("1.2.0", "1.2.0"), false)
  assert.equal(newer("0.1.9", "1.0.0"), false)
  assert.equal(await latestRelease(async () => new Response(null, { status: 404 })), null)
  await assert.rejects(latestRelease(async () => Response.json({ tag_name: "v1.0.2" })))
  await assert.rejects(latestRelease(async () => new Response(null, { status: 403 })))
  assert.deepEqual(
    await latestRelease(async () => Response.json({ tag_name: "1.2.3", body: "  fix " })),
    { version: "1.2.3", notes: "fix" },
  )
})
test("one update at a time, failed downloads retry and install waits for ongoing work", async () => {
  let checks = 0,
    attempt = 0,
    installs = 0,
    blocked = true
  const history: UpdateStatus[] = []
  const service = updateService(
    "0.1.0",
    {
      latest: async () => {
        checks++
        return { version: "0.2.0", notes: "changes" }
      },
      prepare: async (v) => v === "0.2.0",
      download: async (progress) => {
        progress(35.4)
        if (!attempt++) throw Error("offline")
      },
      install: () => {
        installs++
      },
    },
    () => false,
    () => blocked,
    (s) => history.push(s),
  )
  await Promise.all([service.command("check"), service.command("check")])
  assert.equal(checks, 1)
  assert.equal(service.current().phase, "available")
  assert.equal((await service.command("download")).retry, "download")
  assert.equal((await service.command("download")).phase, "ready")
  assert(history.some((s) => s.progress === 35))
  await service.command("install")
  assert.equal(installs, 0)
  blocked = false
  await service.command("install")
  await service.command("install")
  assert.equal(installs, 1)
  service.installError()
  assert.equal(service.current().retry, "install")
})
test("automatic mode downloads but never restarts on its own; feed/asset mismatch fails closed", async () => {
  let ready = false,
    count = 0
  const service = updateService(
    "0.0.0",
    {
      latest: async () => ({ version: "0.1.0", notes: "notes" }),
      prepare: async () => ready,
      download: async () => {
        count++
      },
    },
    () => true,
    () => false,
    () => {},
  )
  assert.equal((await service.command("check")).retry, "check")
  assert.equal(count, 0)
  ready = true
  assert.equal((await service.command("check")).phase, "ready")
  assert.equal(count, 1)
})
