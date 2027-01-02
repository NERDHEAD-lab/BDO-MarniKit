import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { once } from "node:events"
import { readFile, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay, setImmediate } from "node:timers/promises"
import { writeAtomic } from "@marnikit/desktop/storage"
import { bossArtCache } from "@marnikit/portraits/boss-art"
import { app, dialog, Notification, nativeImage, powerMonitor } from "electron"
import { decodeBossArt } from "../src/main/sandbox-media.ts"
import { runOffscreen } from "./offscreen.mjs"

const root = process.env.MARNIKIT_TEST_DIR
app.commandLine.appendSwitch("mute-audio")
const phase = process.env.MARNIKIT_TEST_PHASE
const alerts = []
app.once("browser-window-created", (_e, win) => {
  win.on("offscreen-boss-alert", (details) => alerts.push(details))
})
const at = (time) => Date.parse(`2026-12-31T${time}+09:00`)
const raid = {
  id: "raid",
  title: "길드 레이드",
  date: "2026-12-31",
  time: "20:00",
  days: [3],
  minutes: [5, 4, 3, 2, 0],
}
const restart = phase === "alerts-restart"
let now = restart ? at("19:58:30") : at("19:44")
Date.now = () => now
const settings = {
  enabled: true,
  bossIds: ["uturi", "nouver"],
  minutes: [15, 5, 3, 2, 0],
  excludedDays: [6],
  quiet: [{ start: "23:00", end: "07:00" }],
  sound: false,
}

// Simulate a subscription saved before replacement bosses left the list.
if (restart) {
  const file = join(root, "boss-alerts.json")
  const legacy = JSON.parse(await readFile(file, "utf8"))
  legacy.settings.bossIds.push("blackPhoenix")
  await writeFile(file, JSON.stringify(legacy))
}

await runOffscreen(async ({ run, win, until }) => {
  const probes = []
  win.on("offscreen-game-focus", (resolve, reject) => {
    probes.push({ resolve, reject })
  })
  await until("document.querySelectorAll('.card').length>0")
  const get = () => run("window.portraits.getAlerts()")
  const save = async (value) =>
    assert(await run(`window.portraits.saveAlerts(${JSON.stringify(value)})`))
  const resume = (time) => {
    now = at(time)
    powerMonitor.emit("resume")
  }
  assert(!win.isVisible())
  if (process.platform === "win32") {
    assert.equal(typeof Notification.handleActivation, "function")
    assert.equal(typeof app.setToastActivatorCLSID, "function")
  }
  assert.equal(await run("!!document.querySelector('.boss-calendar')"), false)
  assert.equal(alerts.length, 0)
  if (restart) {
    assert.deepEqual(await get(), settings)
    assert.deepEqual(await run("window.portraits.getEvents()"), [raid])
    assert.equal(await run("window.desktop.initial.notifyWhileFocused"), false)
    resume("19:58:45")
    await setImmediate()
    assert.equal(alerts.length, 0)
    assert.equal(probes.length, 0)
    await run('window.desktop.locale("en")')
    assert(await run('window.desktop.save("alertTone", "chime")'))
    assert(await run('window.desktop.save("alertVolume", 65)'))
    assert(win.webContents.isAudioMuted())
    const playing = once(win, "offscreen-alert-audio", { signal: AbortSignal.timeout(6000) })
    resume("20:00")
    assert.equal(probes.length, 1)
    probes[0].resolve(false)
    await setImmediate()
    assert.deepEqual(alerts.map((a) => a.title).sort(), ["Nouver, Uturi", "길드 레이드"])
    assert(alerts.every((a) => a.body.includes("20:00") && a.seconds === 17))
    assert.equal(alerts.find((a) => a.title === raid.title).sound, true)
    assert.equal(alerts.find((a) => a.title === raid.title).iconSize, undefined)
    assert.deepEqual(alerts.find((a) => a.title === "Nouver, Uturi").iconSize, {
      width: 96,
      height: 96,
    })
    assert.equal(alerts.find((a) => a.title !== raid.title).sound, false)
    assert.match(alerts.find((a) => a.title === raid.title).body, /Starting now/)
    assert.deepEqual(await playing, [{ volume: 65, played: true }])
    console.log("Bundled alert chime started on the muted offscreen audio path")
    await save({ ...settings, enabled: false })
    resume("19:45")
    assert.equal(alerts.length, 2)
    const arena = { ...raid, id: "arena", title: "푸전", days: [], minutes: [15] }
    assert(await run(`window.portraits.saveEvents(${JSON.stringify([arena])})`))
    probes[1].resolve(false)
    await setImmediate()
    assert.equal(alerts.at(-1).title, "푸전")
    assert(await run("window.portraits.saveEvents([])"))
    resume("19:55")
    assert.equal(alerts.length, 3)
  } else {
    assert.equal(await get(), null)
    await run('window.desktop.locale("ko")')
    const start = performance.now()
    Date.now = () => at("19:44:59.650") + Math.floor(performance.now() - start)
    const reached = once(win, "offscreen-boss-alert", { signal: AbortSignal.timeout(3000) })
    await save(settings)
    await reached
    Date.now = () => now
    assert.deepEqual(alerts, [
      {
        title: "누베르, 우투리",
        body: "15분 후 출현 예정 (20:00 KST)",
        sound: false,
        seconds: undefined,
      },
    ])
    resume("19:45:20")
    resume("19:54:10")
    assert.equal(alerts.length, 1)
    await save({ ...settings, excludedDays: [3] })
    const sample = join(root, "raid.wav")
    const custom = await readFile(new URL("../assets/sounds/ding-dong.wav", import.meta.url))
    // Make the selected sound distinguishable from the built-in fallback.
    custom.writeUInt32LE(22050, 24)
    custom.writeUInt32LE(22050 * custom.readUInt16LE(32), 28)
    await writeFile(sample, custom)
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [sample] })
    assert.equal(await run("window.desktop.chooseTone()"), "raid.wav")
    await unlink(sample)
    assert(await run('window.desktop.save("alertTone", "custom")'))
    assert(win.webContents.isAudioMuted())
    const sent = []
    const post = win.webContents.postMessage.bind(win.webContents)
    win.webContents.postMessage = (channel, payload, ports) => {
      if (channel === "alerts:audio" && payload.volume) sent.push(payload.bytes)
      return post(channel, payload, ports)
    }
    const playing = once(win, "offscreen-alert-audio", { signal: AbortSignal.timeout(6000) })
    assert(await run(`window.portraits.saveEvents(${JSON.stringify([raid])})`))
    resume("19:55")
    assert.equal(alerts.length, 2)
    assert.equal(alerts[1].title, raid.title)
    assert.match(alerts[1].body, /5분 후 시작/)
    assert.deepEqual(await playing, [{ volume: 85, played: true }])
    win.webContents.postMessage = post
    assert.equal(sent.length, 1)
    assert(sent[0].equals(custom))
    console.log("Imported alert sound started after the source was removed, muted offscreen")
    await save({ ...settings, quiet: [{ start: "19:55", end: "20:00" }] })
    assert.equal(alerts.length, 2)
    assert(await run('window.desktop.save("bannerSeconds", 17)'))
    assert(await run('window.desktop.save("bannerTimed", true)'))
    await run('window.desktop.locale("en")')
    await save(settings)
    assert.equal(alerts.length, 3)
    assert.match(alerts[2].body, /5 min/)
    assert.equal(alerts[2].seconds, 17)
    resume("19:55:59")
    await save(settings)
    await delay(30)
    assert.equal(alerts.length, 3)
    assert.equal(probes.length, 0)
    assert(await run('window.desktop.save("notifyWhileFocused", false)'))
    resume("19:55:59")
    assert.equal(probes.length, 0)
    // A stale sample from before sleep must not mute the next minute's reminders.
    resume("19:56")
    resume("19:57")
    assert.equal(probes.length, 2)
    probes[0].resolve(true)
    probes[1].reject(Error("Focus unavailable"))
    await setImmediate()
    assert.deepEqual(
      alerts
        .slice(3)
        .map((a) => a.title)
        .sort(),
      ["Nouver, Uturi", raid.title],
    )
    // A save shares the probe. Waking up (even in the same minute) needs a fresh one.
    resume("19:58")
    await save(settings)
    assert.equal(probes.length, 3)
    resume("19:58:01")
    assert.equal(probes.length, 4)
    probes[2].resolve(false)
    probes[3].resolve(true)
    await setImmediate()
    assert.equal(alerts.length, 5)
    resume("19:58:05")
    await setImmediate()
    assert.equal(probes.length, 4)
    assert.equal(alerts.length, 5)
    console.log("Game focus suppressed both reminders without replay, errors failed open")
    // Download fixture images through the same isolated decoder and disk cache used at runtime.
    const cache = bossArtCache(root, writeAtomic, (kind, bytes) => decodeBossArt(win, kind, bytes))
    const png = nativeImage
      .createFromBitmap(Buffer.alloc(96 * 96 * 4, 255), { width: 96, height: 96 })
      .toPNG()
    const webp = await readFile(new URL("../assets/bosses/vell.webp", import.meta.url))
    const hash = (data) => createHash("sha256").update(data).digest("hex")
    const fetchArt = async (url) => {
      if (url.endsWith("/manifest.json"))
        return Response.json({
          version: 1,
          icons: { nouver: hash(png) },
          portraits: { vell: hash(webp) },
        })
      const icon = url.includes("/icons/")
      return new Response(icon ? png : webp, {
        headers: { "Content-Type": icon ? "image/png" : "image/webp" },
      })
    }
    assert(await cache.refresh(["nouver", "vell"], fetchArt))
    assert(cache.icon("nouver"))
    assert(cache.snapshot().portraits.vell)
    assert.equal(await decodeBossArt(win, "portraits", webp.subarray(0, 32)), false)
    console.log("Sandbox decoded PNG and WebP and rejected a truncated replacement")
  }
  await writeFile(join(root, phase), "ok")
  console.log("Hidden boss reminders", phase, "OK")
})
