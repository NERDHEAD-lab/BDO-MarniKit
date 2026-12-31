export const bossCategories = ["world", "field", "hunting", "event", "guild"] as const
export type BossCategory = (typeof bossCategories)[number]

export function validCategories(value: unknown): value is BossCategory[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= bossCategories.length &&
    new Set(value).size === value.length &&
    value.every((item) => bossCategories.includes(item))
  )
}

export const bossWeekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
export type BossSchedule = {
  days: (typeof bossWeekdays)[number][]
  times: string[]
}

export type Boss = {
  categories?: BossCategory[]
  id: string
  retired?: boolean
  start?: string
  end?: string
  source?: string
  schedule?: BossSchedule[]
  mayReplace?: string[]
}

type BossLabel = { name: string; aliases?: string[] }
export type BossTranslations = {
  ko: Record<string, BossLabel>
  en: Record<string, BossLabel | null>
}
export type BossCatalog = { bosses: Boss[]; i18n: BossTranslations }

export function bossName(i18n: BossTranslations, id: string, language: keyof BossTranslations) {
  return i18n[language][id]?.name ?? i18n.ko[id]?.name ?? id
}

export function bossNames(i18n: BossTranslations, id: string) {
  return Object.values(i18n).flatMap((table) => {
    const entry = table[id]
    return entry ? [entry.name, ...(entry.aliases ?? [])] : []
  })
}

function validateSchedule(value: unknown) {
  if (!Array.isArray(value) || value.length > 64) throw Error("Expected a weekly schedule array")
  const slots = new Set<string>()
  for (const rule of value) {
    if (
      !rule ||
      Object.keys(rule).some((field) => field !== "days" && field !== "times") ||
      !Array.isArray(rule.days) ||
      !rule.days.length ||
      rule.days.length > 7 ||
      !Array.isArray(rule.times) ||
      !rule.times.length ||
      rule.times.length > 64
    )
      throw Error("Each rule requires days and times")
    for (const day of rule.days) {
      if (!bossWeekdays.includes(day)) throw Error("Invalid weekday")
      for (const time of rule.times) {
        if (typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))
          throw Error("Expected HH:mm KST")
        const slot = `${day} ${time}`
        if (slots.has(slot)) throw Error("Duplicate boss time")
        slots.add(slot)
      }
    }
  }
}

export function nameKey(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "")
}
function label(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !!value &&
    value === value.trim() &&
    value.length <= 40 &&
    !/[\p{Cc}\p{Cf}<>]/u.test(value)
  )
}

// The dispatch and the published file both use Korean time. End is exclusive.
export function koreanTime(input: string) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::00)?(?:\+09:00)?)?$/.exec(input)
  if (!m) throw Error("Expected YYYY-MM-DD HH:mm KST")
  const local = `${m[1]}T${m[2] ?? "00:00"}:00`
  const date = new Date(`${local}Z`)
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 19) !== local)
    throw Error("Invalid date")
  return `${local}+09:00`
}

function validateBosses(data: unknown): Boss[] {
  if (!Array.isArray(data) || !data.length || data.length > 500) throw Error("Invalid boss list")
  const byId = new Map<string, Boss>()
  for (const b of data) {
    if (
      !b ||
      typeof b.id !== "string" ||
      !/^[a-z][A-Za-z0-9_-]{0,199}$/.test(b.id) ||
      byId.has(b.id) ||
      (b.categories !== undefined &&
        (!validCategories(b.categories) || b.categories.includes("event") !== !!b.start)) ||
      "ko" in b ||
      "en" in b ||
      "aliases" in b ||
      (b.retired !== undefined && b.retired !== true)
    )
      throw Error("Invalid boss")
    byId.set(b.id, b)
    if (b.schedule !== undefined) validateSchedule(b.schedule)
    if (b.retired && b.schedule?.length) throw Error("Retired boss cannot have a schedule")
    if (
      b.source !== undefined &&
      (typeof b.source !== "string" ||
        b.source.length > 512 ||
        !/^https:\/\/www\.kr\.playblackdesert\.com\/ko-kr\/(?:News\/Detail|Wiki)\?\S+$/i.test(
          b.source,
        ))
    )
      throw Error("Expected a KR announcement URL")
    if (b.start !== undefined || b.end !== undefined) {
      if (
        b.retired ||
        typeof b.start !== "string" ||
        typeof b.end !== "string" ||
        koreanTime(b.start) !== b.start ||
        koreanTime(b.end) !== b.end ||
        b.start >= b.end
      )
        throw Error("Invalid time range")
    }
  }
  for (const b of data) {
    if (b.mayReplace === undefined) continue
    const ids = b.mayReplace
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > data.length ||
      new Set(ids).size !== ids.length ||
      b.retired ||
      b.schedule?.length ||
      ids.some((id) => {
        const target = byId.get(id)
        return !target || target === b || target.retired || target.mayReplace
      })
    )
      throw Error("Invalid conditional boss targets")
  }
  return data
}

function dictionary(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function validLabel(entry: unknown) {
  if (!dictionary(entry) || !label(entry.name)) return false
  const aliases = entry.aliases
  return (
    aliases === undefined ||
    (Array.isArray(aliases) && aliases.length <= 10 && aliases.every(label))
  )
}

export function validateBossCatalog(input: unknown): BossCatalog {
  if (!dictionary(input) || !dictionary(input.i18n)) throw Error("Invalid boss catalog")
  const bosses = validateBosses(input.bosses)
  const { ko, en } = input.i18n
  if (
    !dictionary(ko) ||
    !dictionary(en) ||
    Object.keys(ko).length !== bosses.length ||
    Object.keys(en).length !== bosses.length
  )
    throw Error("Incomplete boss translations")
  const i18n = { ko, en } as BossTranslations
  const names = new Map<string, string>()
  for (const { id } of bosses) {
    if (
      !Object.hasOwn(ko, id) ||
      !Object.hasOwn(en, id) ||
      !validLabel(ko[id]) ||
      (en[id] !== null && !validLabel(en[id]))
    )
      throw Error("Invalid boss translation")
    for (const text of bossNames(i18n, id)) {
      const key = nameKey(text)
      if (names.has(key) && names.get(key) !== id) throw Error("Duplicate name")
      names.set(key, id)
    }
  }
  return { bosses, i18n }
}

// One-way conversion for pre-split Pages data and offline v1 caches.
export function migrateBosses(rows: unknown): BossCatalog {
  if (!Array.isArray(rows) || rows.length > 500) throw Error("Invalid legacy list")
  const i18n: BossTranslations = { ko: {}, en: {} }
  const bosses = rows.map(({ ko, en, aliases, ...boss }) => {
    if (!label(ko) || !label(en) || typeof boss.id !== "string" || !/^[a-z]/.test(boss.id))
      throw Error("Invalid legacy boss")
    i18n.ko[boss.id] = aliases === undefined ? { name: ko } : { name: ko, aliases }
    i18n.en[boss.id] = en === ko ? null : { name: en }
    return boss
  })
  return validateBossCatalog({ bosses, i18n })
}

export function statusOf(b: Boss, now: number) {
  if (b.retired) return "retired"
  if (!b.start || !b.end) return "permanent"
  return now < Date.parse(b.start) ? "upcoming" : now < Date.parse(b.end) ? "active" : "ended"
}

export function updateBoss(
  catalog: BossCatalog,
  input: {
    id?: string
    name: string
    category?: string
    en?: string
    start?: string
    end?: string
    source?: string
    schedule?: string
    mayReplace?: string
  },
) {
  const { bosses: list, i18n } = validateBossCatalog(catalog)
  const ko = input.name.trim().normalize("NFKC"),
    start = input.start?.trim(),
    end = input.end?.trim()
  if (!label(ko) || !!start !== !!end)
    throw Error("Provide a name and either both dates or neither")
  const requestedId = input.id?.trim()
  const previous = list.find((b) => bossNames(i18n, b.id).some((s) => nameKey(s) === nameKey(ko)))
  if (requestedId && previous?.id !== requestedId) throw Error("Boss ID and name do not match")
  if (previous && (previous.retired || !!previous.start !== !!start))
    throw Error("Conflicting boss type")
  const entry: Boss = previous
    ? { ...previous }
    : {
        id: `kr-${Array.from(nameKey(ko), (s) => s.codePointAt(0)?.toString(36)).join("-")}`,
        schedule: [],
      }

  if (input.category?.trim()) {
    const categories = input.category.split(",").map((c) => c.trim())
    if (start && !categories.includes("event")) categories.push("event")
    if (!validCategories(categories)) throw Error("Invalid boss category")
    entry.categories = categories
  } else if (start && !entry.categories) {
    entry.categories = ["event"]
  }
  const translations: BossTranslations = { ko: { ...i18n.ko }, en: { ...i18n.en } }
  if (!previous) {
    translations.ko[entry.id] = { name: ko }
    translations.en[entry.id] = null
  }
  if (input.en?.trim())
    translations.en[entry.id] = { ...translations.en[entry.id], name: input.en.trim() }
  if (input.source?.trim()) entry.source = input.source.trim()
  if (start && end) {
    entry.start = koreanTime(start)
    entry.end = koreanTime(end)
    // A returning event must not inherit the previous season's alarm times.
    if (entry.start !== previous?.start || entry.end !== previous?.end) {
      entry.schedule = []
      delete entry.mayReplace
    }
  }
  if (input.schedule?.trim()) entry.schedule = JSON.parse(input.schedule)
  if (input.mayReplace?.trim()) {
    const ids = JSON.parse(input.mayReplace)
    entry.schedule ??= []
    if (Array.isArray(ids) && ids.length === 0) delete entry.mayReplace
    else entry.mayReplace = ids
  }
  const bosses = previous ? list.map((b) => (b === previous ? entry : b)) : [...list, entry]
  return validateBossCatalog({ bosses, i18n: translations })
}
