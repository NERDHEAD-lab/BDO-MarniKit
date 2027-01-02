import type { Boss } from "./boss-list.ts"
import { bossSpawnsOn, dayMs, isIndependentBoss, koreanDay, koreanMonday } from "./bosses.ts"

export type QuietHours = { start: string; end: string; days?: number[] }
export interface MuteRules {
  // Monday = 0. An overnight range belongs to the weekday it starts on.
  excludedDays: number[]
  quiet: QuietHours[]
}

export interface BossOverride {
  id: string
  minutes?: number[]
  mute?: MuteRules
}
export interface BossAlerts extends MuteRules {
  enabled: boolean
  bossIds: string[]
  minutes: number[]
  sound: boolean
  overrides?: BossOverride[]
}

export const maxAlertTimes = 24
export const maxQuietHours = 12
const time = /^([01]\d|2[0-3]):[0-5]\d$/
function unique(values: unknown[], max: number) {
  return (
    Array.isArray(values) &&
    values.length <= max &&
    values.length === new Set(values).size &&
    !values.includes(undefined)
  )
}
function validDays(days: number[]) {
  return unique(days, 7) && days.every((x) => Number.isInteger(x) && x >= 0 && x < 7)
}
function validTimes(minutes: number[]) {
  return (
    unique(minutes, maxAlertTimes) &&
    minutes.every((x) => Number.isInteger(x) && x >= 0 && x <= 1440)
  )
}
export function validMute({ excludedDays, quiet }: MuteRules) {
  return (
    validDays(excludedDays) &&
    Array.isArray(quiet) &&
    quiet.length <= maxQuietHours &&
    Array.from(quiet).every(
      (range) =>
        range &&
        Object.keys(range).length === (range.days === undefined ? 2 : 3) &&
        (range.days === undefined || (validDays(range.days) && range.days.length > 0)) &&
        typeof range.start === "string" &&
        typeof range.end === "string" &&
        time.test(range.start) &&
        time.test(range.end) &&
        range.start !== range.end,
    )
  )
}
export function validBossAlerts(input: unknown): input is BossAlerts {
  if (!input || typeof input !== "object") return false
  const alerts = input as BossAlerts
  const { enabled, bossIds, minutes, excludedDays, sound, overrides } = alerts
  return (
    Object.keys(input).length === (overrides === undefined ? 6 : 7) &&
    typeof enabled === "boolean" &&
    typeof sound === "boolean" &&
    unique(bossIds, 500) &&
    bossIds.every((id) => typeof id === "string" && /^[a-z][A-Za-z0-9_-]{0,199}$/.test(id)) &&
    validTimes(minutes) &&
    validMute(alerts) &&
    (!enabled || (bossIds.length > 0 && minutes.length > 0 && excludedDays.length < 7)) &&
    (overrides === undefined ||
      (Array.isArray(overrides) &&
        overrides.length <= bossIds.length &&
        Array.from(overrides).every(
          (rule) =>
            rule &&
            bossIds.includes(rule.id) &&
            Object.keys(rule).every((k) => ["id", "minutes", "mute"].includes(k)) &&
            (rule.minutes !== undefined || rule.mute !== undefined) &&
            (rule.minutes === undefined || (validTimes(rule.minutes) && rule.minutes.length > 0)) &&
            (rule.mute === undefined ||
              (rule.mute &&
                Object.keys(rule.mute).length === 2 &&
                validMute(rule.mute) &&
                rule.mute.excludedDays.length < 7)),
        ) &&
        new Set(overrides.map((o) => o.id)).size === overrides.length))
  )
}
export function alertBosses(bosses: Boss[], now: number) {
  return bosses.filter(
    (b) =>
      !b.retired &&
      (!b.end || Date.parse(b.end) > now) &&
      isIndependentBoss(b) &&
      b.schedule?.length,
  )
}
// Drop only known replacements from old selections. Never subscribe to their possible hosts.
export function withoutReplacementAlerts(bosses: Boss[], saved: BossAlerts): BossAlerts {
  const excluded = new Set(bosses.filter((b) => !isIndependentBoss(b)).map((b) => b.id))
  const bossIds = saved.bossIds.filter((id) => !excluded.has(id))
  if (bossIds.length === saved.bossIds.length) return saved
  const retained = saved.overrides?.filter((o) => bossIds.includes(o.id))
  return {
    ...saved,
    ...(retained ? { overrides: retained } : {}),
    bossIds,
    enabled: saved.enabled && bossIds.length > 0,
  }
}
export function alertClock(at: number) {
  const minutes = Math.floor((at - koreanDay(at)) / 60_000)
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":")
}
export function quietAt(settings: MuteRules, at: number) {
  const day = (koreanDay(at) - koreanMonday(at)) / dayMs
  if (settings.excludedDays.includes(day)) return true
  const now = alertClock(at)
  return settings.quiet.some(({ start, end, days }) => {
    const overnight = start > end
    if (overnight ? now < start && now >= end : now < start || now >= end) return false
    const startDay = overnight && now < end ? (day + 6) % 7 : day
    return !days || days.includes(startDay)
  })
}

// Apply the boss-specific rules before grouping simultaneous spawns into one banner.
export function dueBossAlerts(bosses: Boss[], settings: BossAlerts, now: number) {
  if (!settings.enabled) return []
  const minute = Math.floor(now / 60_000) * 60_000
  const today = koreanDay(minute)
  const selected = new Set(settings.bossIds)
  const overrides = new Map(settings.overrides?.map((rule) => [rule.id, rule]))
  const slots = [...bossSpawnsOn(bosses, today), ...bossSpawnsOn(bosses, today + dayMs)]
  return slots.flatMap((slot) => {
    const before = (slot.at - minute) / 60_000
    const targets = slot.bosses.filter((b) => {
      if (!selected.has(b.id)) return false
      const rule = overrides.get(b.id)
      return (
        (rule?.minutes ?? settings.minutes).includes(before) &&
        !quietAt(rule?.mute ?? settings, now)
      )
    })
    return targets.length ? [{ at: slot.at, before, bosses: targets }] : []
  })
}
