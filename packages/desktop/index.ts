export const repository = "NERDHEAD-lab/BDO-MarniKit"
export const pages = {
  github: `https://github.com/${repository}`,
  issue: `https://github.com/${repository}/issues/new`,
  releases: `https://github.com/${repository}/releases`,
}
export const scales = [90, 100, 110, 125] as const
export const maxBannerSeconds = 3600
export const alertTones = ["windows", "chime", "custom"] as const
export type AlertTone = (typeof alertTones)[number]
export const maxToneSeconds = 10
export const maxToneMB = 2
export interface Preferences {
  launch: boolean
  hidden: boolean
  tray: boolean
  remember: boolean
  scale: number
  family: string
  watch: boolean
  photo: boolean
  nickname: boolean
  pack: boolean
  sound: boolean
  alertTone: AlertTone
  alertVolume: number
  notifyWhileFocused: boolean
  bannerTimed: boolean
  bannerSeconds: number
  auto: boolean
}
export const defaults: Preferences = {
  launch: false,
  hidden: false,
  tray: true,
  remember: true,
  scale: 100,
  family: "",
  watch: true,
  photo: true,
  nickname: true,
  pack: true,
  sound: false,
  alertTone: "windows",
  alertVolume: 85,
  notifyWhileFocused: true,
  bannerTimed: false,
  bannerSeconds: 10,
  auto: false,
}
export function validSetting(key: unknown, value: unknown): key is keyof Preferences {
  if (typeof key !== "string" || !Object.hasOwn(defaults, key)) return false
  if (key === "scale") return scales.some((s) => s === value)
  if (key === "alertTone") return alertTones.some((tone) => tone === value)
  if (key === "alertVolume")
    return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100
  if (key === "bannerSeconds")
    return (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= maxBannerSeconds
    )
  if (key === "family")
    return typeof value === "string" && (value === "" || /^[a-f0-9]{64}$/.test(value))
  return typeof value === "boolean"
}
export function preferences(input: unknown) {
  const result = { ...defaults }
  if (input && typeof input === "object")
    for (const [key, value] of Object.entries(input)) {
      if (validSetting(key, value)) Object.assign(result, { [key]: value })
    }
  return result
}
export type Folder = "installation" | "cache"
export type FolderView = { path: string; custom: boolean; available: boolean }
export type Overview = Record<Folder, FolderView> & {
  face: FolderView
  backup: string
  bytes: number
  version: string
  startupAvailable: boolean
  trayAvailable: boolean
  canUpdate: boolean
  customTone?: string
}
export type UpdatePhase =
  | "idle"
  | "checking"
  | "current"
  | "empty"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "error"
export interface UpdateStatus {
  phase: UpdatePhase
  next?: string
  notes?: string
  progress?: number
  retry?: "check" | "download" | "install"
}
export type UpdateCommand = "check" | "download" | "install"
export type Destination = keyof typeof pages | "logs" | "licenses" | "backup" | "face" | "exportLog"
export interface DesktopAPI {
  windowAction: (action: "minimize" | "toggleMaximize" | "close") => void
  onMaximized: (fn: (maximized: boolean) => void) => () => void
  initial: Preferences
  locale: (locale: string) => void
  save: (key: keyof Preferences, value: boolean | number | string) => Promise<Preferences | null>
  overview: () => Promise<Overview>
  chooseTone: () => Promise<string | false | null>
  folder: (key: Folder, reset: boolean) => Promise<Overview | null>
  open: (target: Destination) => Promise<boolean>
  updates: (command?: UpdateCommand) => Promise<UpdateStatus>
  onUpdate: (fn: (snapshot: UpdateStatus) => void) => () => void
  onSettings: (fn: (target: "general" | "updates" | "game") => void) => () => void
  notify: () => void
  cache: (
    target?: "icons" | "downloads",
  ) => Promise<{ icons: number; downloads: number; locked: boolean }>
  busy: (value: boolean, modal: boolean) => void
}
export function closeBehavior(
  trayAvailable: boolean,
  toTray: boolean,
  quitting: boolean,
  busy: boolean,
) {
  if (!quitting && toTray && trayAvailable) return "hide"
  return busy ? "wait" : "exit"
}
