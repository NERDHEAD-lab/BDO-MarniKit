import {
  type Boss,
  type BossCatalog,
  type BossTranslations,
  bossName,
  bossNames,
  bossWeekdays,
  nameKey,
  statusOf,
  validateBossCatalog,
} from "./boss-list.ts"
import rows from "./bosses.json" with { type: "json" }
import en from "./i18n/en.json" with { type: "json" }
import ko from "./i18n/ko.json" with { type: "json" }

export const includedCatalog = validateBossCatalog({ bosses: rows, i18n: { ko, en } })
export const includedBosses = includedCatalog.bosses
// A replacement shares another boss's spawn. Field and guild bosses can have their own
// parking locations even without a fixed timetable, so schedule alone cannot decide this.
export function isIndependentBoss(boss: Boss) {
  return !boss.mayReplace?.length
}
export const bossKeys = includedBosses.filter(isIndependentBoss).map((b) => b.id)

export function mergeBosses(remote: unknown, base: BossCatalog = includedCatalog) {
  const { bosses, i18n } = validateBossCatalog(remote)
  const byId = new Map(bosses.map((b) => [b.id, b]))
  const mergedNames = { ko: { ...base.i18n.ko, ...i18n.ko }, en: { ...base.i18n.en, ...i18n.en } }
  for (const b of base.bosses) {
    const match = byId.get(b.id)
    if (!match) byId.set(b.id, b)
    else if (
      nameKey(bossName(i18n, b.id, "ko")) !== nameKey(bossName(base.i18n, b.id, "ko")) ||
      !!match.start !== !!b.start
    )
      throw Error("Conflicting identity")
    else {
      const merged = { ...match }
      if (!merged.categories && b.categories) merged.categories = b.categories
      // An old cache lacks both fields. An explicit [] disables the built-in timetable.
      if (
        !match.retired &&
        match.start === b.start &&
        match.end === b.end &&
        match.schedule === undefined &&
        match.mayReplace === undefined
      ) {
        if (b.schedule) merged.schedule = b.schedule
        if (b.mayReplace) merged.mayReplace = b.mayReplace
      }
      byId.set(b.id, merged)
    }
  }
  return validateBossCatalog({ bosses: [...byId.values()], i18n: mergedNames })
}

export type BossSpawn = { at: number; bosses: Boss[] }

export const dayMs = 86_400_000
const kst = 9 * 3_600_000
export function koreanDay(at: number) {
  return Math.floor((at + kst) / dayMs) * dayMs - kst
}
function koreanWeekday(at: number) {
  return (new Date(at + kst).getUTCDay() + 6) % 7
}
export function koreanMonday(at: number) {
  return koreanDay(at) - koreanWeekday(at) * dayMs
}

// One alarm per instant on the Korean calendar day containing the supplied epoch milliseconds.
export function bossSpawnsOn(list: Boss[], timestamp: number): BossSpawn[] {
  const midnight = koreanDay(timestamp)
  const day = bossWeekdays[koreanWeekday(timestamp)]
  if (!day) throw Error("Invalid timestamp")
  const slots = new Map<number, BossSpawn>()
  for (const boss of list) {
    if (!isIndependentBoss(boss)) continue
    for (const rule of boss.schedule ?? []) {
      if (!rule.days.includes(day)) continue
      for (const time of rule.times) {
        const at = midnight + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60_000
        const state = statusOf(boss, at)
        if (state !== "active" && state !== "permanent") continue
        const slot = slots.get(at) ?? { at, bosses: [] }
        slot.bosses.push(boss)
        slots.set(at, slot)
      }
    }
  }
  return [...slots.values()].sort((a, b) => a.at - b.at)
}

export function bossTag(
  b: Boss,
  i18n: BossTranslations,
  language: keyof BossTranslations,
  now: number,
) {
  const format = (s: string) => s.slice(0, 16).replace("T", " ").replaceAll("-", ".")
  const period = b.start && b.end ? `${format(b.start)} – ${format(b.end)} KST` : undefined
  const compact =
    b.start && b.end
      ? `${b.start.slice(5, 10).replace("-", ".")} – ${b.end.slice(5, 10).replace("-", ".")}`
      : undefined
  return {
    id: `boss:${b.id}`,
    kind: "boss" as const,
    title: bossName(i18n, b.id, language),
    categories: b.categories ?? (b.start ? ["event" as const] : undefined),
    period,
    compact,
    state: statusOf(b, now) as ReturnType<typeof statusOf>,
    aliases: bossNames(i18n, b.id).map(nameKey),
  }
}
