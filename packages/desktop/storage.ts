import { randomUUID } from "node:crypto"
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { lstat, readdir } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import { type Folder, type Preferences, preferences } from "./index.ts"

export type Configuration = {
  settings: Preferences
  folders: Partial<Record<Folder, string>>
  size?: { width: number; height: number }
}
export function readConfig(path: string): Configuration {
  let raw: Partial<Configuration> = {}
  try {
    const file = lstatSync(path)
    if (file.isFile() && file.size < 32768) raw = JSON.parse(readFileSync(path, "utf8")) ?? {}
  } catch {
    /* First launch or damaged settings. */
  }
  const folders: Configuration["folders"] = {}
  for (const key of ["installation", "cache"] as const) {
    const value = raw.folders?.[key]
    if (typeof value === "string" && isAbsolute(value) && !value.includes("\0"))
      folders[key] = value
  }
  const size = raw.size
  return {
    settings: preferences(raw.settings),
    folders,
    size:
      size &&
      Number.isInteger(size.width) &&
      Number.isInteger(size.height) &&
      size.width >= 1040 &&
      size.height >= 680 &&
      size.width <= 16384 &&
      size.height <= 16384
        ? { width: size.width, height: size.height }
        : undefined,
  }
}
export function writeAtomic(path: string, data: string | Uint8Array) {
  const temp = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(temp, data, { flag: "wx", flush: true })
    renameSync(temp, path)
  } catch (e) {
    try {
      unlinkSync(temp)
    } catch {}
    throw e
  }
}
export async function folderBytes(folder: string, depth = 0): Promise<number> {
  const entry = await lstat(folder).catch(() => null)
  if (!entry?.isDirectory() || depth > 3) return 0
  let size = 0
  for (const item of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    const path = join(folder, item.name)
    if (item.isDirectory()) size += await folderBytes(path, depth + 1)
    else if (item.isFile()) size += (await lstat(path).catch(() => null))?.size ?? 0
  }
  return size
}
export type EventName =
  | "start"
  | "exit"
  | "tray"
  | "roster"
  | "settings"
  | "folders"
  | "apply"
  | "backup"
  | "restore"
  | "update"
  | "renderer"
  | "load"
  | "notification"
  | "export"
export type Result =
  | "ok"
  | "changed"
  | "failed"
  | "recovery"
  | "partial"
  | "checking"
  | "current"
  | "empty"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "error"
  | "idle"
const logName = /^marnikit-(\d{4}-\d{2}-\d{2})-\d{4}\.jsonl$/
export const logDay = (time: Date) =>
  new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export function logStore(
  root: string,
  version: string,
  limit = 10 * 1024 * 1024,
  total = 100 * 1024 * 1024,
) {
  function files() {
    mkdirSync(root, { recursive: true })
    if (!lstatSync(root).isDirectory()) throw Error("logs")
    return readdirSync(root, { withFileTypes: true })
      .flatMap((item) => {
        if (!item.isFile() || !logName.test(item.name)) return []
        const path = join(root, item.name)
        return [{ path, name: item.name, size: lstatSync(path).size }]
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  // Only fixed event/result codes. Never serialize exception messages, requests or paths.
  function record(event: EventName, result: Result = "ok", now = new Date()) {
    try {
      const line = `${JSON.stringify({ at: now.toISOString(), version, event, result })}\n`
      const length = Buffer.byteLength(line)
      const today = logDay(now)
      const start = new Date(now)
      start.setDate(start.getDate() - 13)
      const list = files()
      let used = list.reduce((n, f) => n + f.size, length)
      while (list[0] && (list[0].name.slice(9, 19) < logDay(start) || used > total)) {
        const file = list.shift()
        if (!file) break
        unlinkSync(file.path)
        used -= file.size
      }
      const last = list.filter((item) => item.name.slice(9, 19) === today).at(-1)
      const index = last ? Number(last.name.slice(20, 24)) + Number(last.size + length > limit) : 0
      if (index > 9999) return
      const path = join(root, `marnikit-${today}-${String(index).padStart(4, "0")}.jsonl`)
      appendFileSync(path, line, { flag: last?.path === path ? "a" : "ax" })
    } catch {
      /* A full disk must not block portrait recovery. */
    }
  }
  function today(now = new Date()) {
    return files().filter((item) => item.name.slice(9, 19) === logDay(now) && item.size <= limit)
  }
  return { record, today }
}
// Only the installed version's differential base and abandoned temporary downloads.
// Completed installers and their pending metadata are never cleanup candidates.
export function downloadCache(root: string, clear = false) {
  let bytes = 0
  if (!root) return 0
  const directory = (dir: string) => {
    try {
      return lstatSync(dir).isDirectory()
    } catch {
      return false
    }
  }
  if (!directory(root)) return 0
  for (const dir of [root, join(root, "pending")]) {
    if (!directory(dir)) continue
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (!item.isFile()) continue
      const eligible =
        dir === root
          ? ["installer.exe", "current.blockmap"].includes(item.name)
          : /^(?:[0-9]+-)?temp-MarniKit-Setup-[0-9]+[.][0-9]+[.][0-9]+-x64[.]exe$/.test(item.name)
      if (!eligible) continue
      const path = join(dir, item.name)
      const info = lstatSync(path)
      if (!info.isFile() || info.nlink !== 1) continue
      if (clear) unlinkSync(path)
      else bytes += info.size
    }
  }
  return bytes
}
