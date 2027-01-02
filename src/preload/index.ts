import type { DesktopAPI, Preferences } from "@marnikit/desktop"
import type { PortraitAPI } from "@marnikit/portraits"
import { contextBridge, ipcRenderer } from "electron"
import "./alert-audio"

// Private main-to-preload request. Do not expose a file or download API through contextBridge.
ipcRenderer.on("bosses:decode", async (event, { kind, bytes }) => {
  const [port] = event.ports
  if (!port) return
  try {
    const icon = kind === "icons"
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: icon ? "image/png" : "image/webp" }),
    )
    const valid = bitmap.width === (icon ? 96 : 624) && bitmap.height === (icon ? 96 : 804)
    bitmap.close()
    port.postMessage(valid)
  } catch {
    port.postMessage(false)
  } finally {
    port.close()
  }
})

const api: PortraitAPI = {
  bossList: (previous) => ipcRenderer.invoke("bosses:list", previous),
  onBossArt: (listener) => listen("bosses:art", listener),
  onBossList: (listener) => listen("bosses:changed", listener),
  getEvents: () => ipcRenderer.invoke("calendar:events"),
  saveEvents: (events) => ipcRenderer.invoke("calendar:save", events),
  getAlerts: () => ipcRenderer.invoke("bosses:get-alerts"),
  saveAlerts: (settings) => ipcRenderer.invoke("bosses:save-alerts", settings),
  authorIcon: (url) => ipcRenderer.invoke("author:icon", url),
  openAuthorLink: (url) => ipcRenderer.invoke("author:open", url),
  classes: (key, url) => ipcRenderer.invoke("roster:classes", key, url),
  writePortraits: (request) => ipcRenderer.invoke("roster:write", request),
  onFilesChanged: (listener) => {
    const notify = () => listener()
    ipcRenderer.on("roster:changed", notify)
    return () => {
      ipcRenderer.removeListener("roster:changed", notify)
    }
  },
  library: () => ipcRenderer.invoke("roster:read"),
  reload: () => ipcRenderer.invoke("roster:refresh"),
  image: (id, revision) => ipcRenderer.invoke("roster:image", id, revision),
}
contextBridge.exposeInMainWorld("portraits", api)

const languagePrefix = "--marnikit-system="
contextBridge.exposeInMainWorld(
  "systemLanguage",
  process.argv.find((arg) => arg.startsWith(languagePrefix))?.slice(languagePrefix.length) ?? "en",
)

const prefix = "--marnikit-preferences="
const initial = JSON.parse(
  decodeURIComponent(
    process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) ?? "{}",
  ),
) as Preferences
function listen<T>(channel: string, fn: (value: T) => void) {
  const listener = (_e: Electron.IpcRendererEvent, value: T) => fn(value)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}
const desktop: DesktopAPI = {
  windowAction: (action) => ipcRenderer.send("app:window", action),
  onMaximized: (fn) => {
    const off = listen("app:maximized", fn)
    ipcRenderer.send("app:window", "state")
    return off
  },
  initial,
  locale: (value) => ipcRenderer.send("app:locale", value),
  save: (key, value) => ipcRenderer.invoke("app:save", key, value),
  overview: () => ipcRenderer.invoke("app:overview"),
  chooseTone: () => ipcRenderer.invoke("app:choose-tone"),
  folder: (key, reset) => ipcRenderer.invoke("app:folder", key, reset),
  open: (target) => ipcRenderer.invoke("app:open", target),
  cache: (target) => ipcRenderer.invoke("app:cache", target),
  updates: (command) => ipcRenderer.invoke("app:updates", command),
  onUpdate: (fn) => listen("app:update", fn),
  onSettings: (fn) => listen("app:settings", fn),
  notify: () => ipcRenderer.send("app:notify"),
  busy: (value, modal) => ipcRenderer.send("app:busy", value, modal),
}
contextBridge.exposeInMainWorld("desktop", desktop)
