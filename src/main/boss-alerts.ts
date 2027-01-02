import { existsSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { writeAtomic } from "@marnikit/desktop/storage"
import { type Language, messages } from "@marnikit/i18n"
import {
  alertBosses,
  alertClock,
  type BossAlerts,
  bossName,
  type CalendarEvent,
  dueBossAlerts,
  dueCalendarAlerts,
  includedCatalog,
  isIndependentBoss,
  mergeBosses,
  validBossAlerts,
  validCalendarEvents,
  withoutReplacementAlerts,
} from "@marnikit/portraits"
import { bossArtCache } from "@marnikit/portraits/boss-art"
import { fetchBosses } from "@marnikit/portraits/boss-feed"
import { type BrowserWindow, type IpcMainInvokeEvent, ipcMain, powerMonitor } from "electron"

import { decodeBossArt } from "./sandbox-media.ts"

function read(path: string) {
  try {
    const file = lstatSync(path)
    if (file.isFile() && file.size <= 1024 * 1024) return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    // A first run or a damaged file uses the bundled schedule and no subscriptions.
  }
}

export function attachAlerts(
  win: BrowserWindow,
  allow: (e: IpcMainInvokeEvent) => void,
  home: string,
  locale: () => Language,
  deliver: (title: string, body: string, sound: boolean, icon?: string) => void,
  failure: () => void,
  options: {
    offline: boolean
    notifyWhileFocused: () => boolean
    gameFocused: () => Promise<boolean>
  },
) {
  const catalogFile = join(home, "boss-catalog.json")
  const file = join(home, "boss-alerts.json")
  const saved = read(file)
  // User events stay local and independent of both boss subscriptions and catalog refreshes.
  const eventFile = join(home, "calendar-events.json")
  const local = read(eventFile)
  let events: CalendarEvent[] | null = validCalendarEvents(local?.events)
    ? local.events
    : existsSync(eventFile)
      ? null
      : []
  let reminded: string[] = Array.isArray(local?.reminded)
    ? local.reminded
        .filter(
          (v: unknown) => typeof v === "string" && /^[a-z0-9_-]{1,64}:-?\d{1,15}:\d{1,4}$/i.test(v),
        )
        .slice(-1024)
    : []
  let settings: BossAlerts | null = validBossAlerts(saved?.settings) ? saved.settings : null
  let sent: string[] = Array.isArray(saved?.sent)
    ? saved.sent
        .filter((id: unknown) => typeof id === "string" && /^\d{10,14}-\d{1,4}$/.test(id))
        .slice(-128)
    : []
  let catalog = includedCatalog
  const art = bossArtCache(home, writeAtomic, (kind, bytes) => decodeBossArt(win, kind, bytes))
  const ids = () => catalog.bosses.filter(isIndependentBoss).map((b) => b.id)
  const stop = new AbortController()
  let initialized = false
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let refresh: ReturnType<typeof setInterval> | undefined
  let fetching = false
  let focusCheck: { minute: number; result: Promise<boolean> } | undefined
  async function tick() {
    clearTimeout(timer)
    const previous = focusCheck
    focusCheck = undefined
    if (closed || !initialized) return
    if (settings) settings = withoutReplacementAlerts(catalog.bosses, settings)
    if (!settings?.enabled && !events?.some((e) => e.minutes.length)) return
    const now = Date.now()
    timer = setTimeout(tick, 60_000 - (now % 60_000))
    const personal = dueCalendarAlerts(events ?? [], now).filter(
      ({ key }) => !reminded.includes(key),
    )
    const bosses = settings
      ? dueBossAlerts(catalog.bosses, settings, now).filter(
          ({ at, before }) => !sent.includes(`${at}-${before}`),
        )
      : []
    if (!personal.length && !bosses.length) return
    let muted = false
    if (!options.notifyWhileFocused()) {
      // A save can reuse this minute's in-flight probe, but only the latest batch may send.
      const minute = Math.floor(now / 60_000)
      const result =
        previous?.minute === minute ? previous.result : options.gameFocused().catch(() => false)
      const batch = { minute, result }
      focusCheck = batch
      const focused = await result
      if (closed || focusCheck !== batch) return
      focusCheck = undefined
      if (Math.floor(Date.now() / 60_000) !== minute) return
      muted = focused && !options.notifyWhileFocused()
    }
    const lang = locale()
    const text = messages[lang].calendar
    if (events) {
      let changed = false
      for (const { event, at, before, key } of personal) {
        try {
          if (!muted)
            deliver(event.title, text.eventBody(alertClock(at), before), event.sound ?? true)
          reminded.push(key)
          changed = true
        } catch {
          failure()
        }
      }
      if (changed) {
        reminded = reminded.slice(-1024)
        try {
          writeAtomic(eventFile, JSON.stringify({ events, reminded }))
        } catch {
          failure()
        }
      }
    }
    if (!settings?.enabled) return
    const name = (b: { id: string }) => bossName(catalog.i18n, b.id, lang)
    for (const due of bosses) {
      const id = `${due.at}-${due.before}`
      try {
        if (!muted)
          deliver(
            due.bosses.map(name).join(", "),
            text.alertBody(alertClock(due.at), due.before),
            settings.sound,
            due.bosses.map((b) => art.icon(b.id)).find(Boolean),
          )
        // Submitted and intentionally skipped reminders both count, even after a restart.
        sent = [...sent, id].slice(-128)
        writeAtomic(file, JSON.stringify({ settings, sent }))
      } catch {
        failure()
      }
    }
  }
  let syncingArt = false
  let queued = false
  async function updateArt() {
    if (syncingArt) {
      queued = true
      return
    }
    syncingArt = true
    do {
      queued = false
      try {
        if ((await art.refresh(ids(), fetch, stop.signal)) && !closed)
          win.webContents.send("bosses:art", art.snapshot())
      } catch {
        // A wake-up may have queued a fresh attempt while the network was offline.
      }
    } while (queued && !closed)
    syncingArt = false
  }
  async function update() {
    if (options.offline || fetching || closed) return
    fetching = true
    try {
      const result = await fetchBosses()
      if (closed) return
      catalog = mergeBosses(result, catalog)
      win.webContents.send("bosses:changed", catalog)
      tick()
      writeAtomic(catalogFile, JSON.stringify(catalog))
    } catch {
      // Stay on the last validated catalog while offline.
    } finally {
      fetching = false
    }
    if (!closed) void updateArt()
  }
  function start(previous?: unknown) {
    if (initialized || closed) return
    initialized = true
    // Migrate the previous renderer cache once, then keep the timer independent of the renderer.
    for (const data of [read(catalogFile), previous]) {
      if (!data) continue
      try {
        catalog = mergeBosses(data)
        break
      } catch {}
    }
    art.load(ids())
    tick()
    void update()
    if (!options.offline) refresh = setInterval(update, 3_600_000)
  }
  ipcMain.handle("bosses:list", (e, previous) => {
    allow(e)
    start(previous)
    return { list: catalog, art: art.snapshot() }
  })
  ipcMain.handle("calendar:events", (e) => {
    allow(e)
    if (!events) throw Error("Unable to read events")
    return events
  })
  ipcMain.handle("calendar:save", (e, value: unknown) => {
    allow(e)
    if (!events || !validCalendarEvents(value)) return false
    try {
      writeAtomic(eventFile, JSON.stringify({ events: value, reminded }))
    } catch {
      failure()
      return false
    }
    events = value
    tick()
    return true
  })
  ipcMain.handle("bosses:get-alerts", (e) => {
    allow(e)
    return settings && withoutReplacementAlerts(catalog.bosses, settings)
  })
  ipcMain.handle("bosses:save-alerts", (e, value: unknown) => {
    allow(e)
    if (!validBossAlerts(value)) return false
    const allowed = new Set(alertBosses(catalog.bosses, Date.now()).map((b) => b.id))
    if (value.bossIds.some((id) => !allowed.has(id))) return false
    try {
      writeAtomic(file, JSON.stringify({ settings: value, sent }))
    } catch {
      failure()
      return false
    }
    settings = value
    tick()
    return true
  })
  const fallback = setTimeout(() => start(), 5000)
  function resume() {
    // The foreground window may have changed while asleep, even in the same minute.
    focusCheck = undefined
    tick()
    if (initialized) void update()
  }
  powerMonitor.on("resume", resume)
  win.once("closed", () => {
    closed = true
    stop.abort()
    clearTimeout(fallback)
    clearTimeout(timer)
    clearInterval(refresh)
    powerMonitor.off("resume", resume)
  })
}
