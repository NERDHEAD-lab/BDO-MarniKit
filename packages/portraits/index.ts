import type { BossAlerts } from "./boss-alerts.ts"
import type { BossCatalog } from "./boss-list.ts"
import type { CalendarEvent } from "./calendar-events.ts"

export * from "./archive.ts"
export * from "./boss-alerts.ts"
export * from "./boss-calendar.ts"
export * from "./boss-list.ts"
export * from "./bosses.ts"
export * from "./calendar-events.ts"
export * from "./files.ts"
export * from "./images.ts"
export * from "./labels.ts"
export * from "./links.ts"
export * from "./sync.ts"
export * from "./tags.ts"

export interface Character {
  id: string
  order: number | null
  name: string | null
  hasPortrait: boolean
}

export interface Profile {
  key: string
  family: string | null
  characters: Character[]
  history?: Record<string, PortraitState>
}

export type AppliedPortrait = {
  file: string
  base: string
  tag: string
  stamp: string
  name: string | null
}
export type PortraitState = {
  current: string
  first?: string
  latest?: string
  applied?: AppliedPortrait
}
export type PortraitChange = {
  id: string
  expected: string
  name: string | null
  edit?: { tag: string; stamp: string; base: Uint8Array; pixels: Uint8Array }
}
export type PortraitRequest = {
  family: string
  revision: number
  action: "backup" | "apply" | "first" | "latest"
  changes: PortraitChange[]
}
export type WriteResult = "ok" | "changed" | "failed" | "recovery"

export interface Library {
  profiles: Profile[]
  partial: boolean
  revision: number
}

export type BossArt = { icons: Record<string, string>; portraits: Record<string, string> }

export interface PortraitAPI {
  bossList: (previous: BossCatalog) => Promise<{ list: BossCatalog; art: BossArt }>
  onBossArt: (listener: (art: BossArt) => void) => () => void
  onBossList: (listener: (catalog: BossCatalog) => void) => () => void
  getEvents: () => Promise<CalendarEvent[]>
  saveEvents: (events: CalendarEvent[]) => Promise<boolean>
  getAlerts: () => Promise<BossAlerts | null>
  saveAlerts: (settings: BossAlerts) => Promise<boolean>
  authorIcon: (url: string) => Promise<string | null>
  openAuthorLink: (url: string) => Promise<boolean>
  classes: (familyKey: string, url: string) => Promise<ClassResult>
  writePortraits: (request: PortraitRequest) => Promise<WriteResult>
  onFilesChanged: (listener: () => void) => () => void
  library: () => Promise<Library>
  reload: () => Promise<Library>
  image: (id: string, revision: number) => Promise<Uint8Array<ArrayBuffer> | null>
}

export type ClassResult =
  { error: "url" | "family" | "unavailable" | "empty" } | { matches: Record<string, string> }
