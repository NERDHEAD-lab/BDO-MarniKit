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

export type Boss = {
  categories?: BossCategory[]
  id: string
  ko: string
  en: string
  aliases?: string[]
  retired?: boolean
  start?: string
  end?: string
  source?: string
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

export function validateBosses(data: unknown): Boss[] {
  if (!Array.isArray(data) || !data.length || data.length > 500) throw Error("Invalid boss list")
  const keys = new Set<string>(),
    names = new Map<string, string>()
  for (const b of data) {
    if (
      !b ||
      typeof b.id !== "string" ||
      !/^[a-z][A-Za-z0-9_-]{0,199}$/.test(b.id) ||
      keys.has(b.id) ||
      (b.categories !== undefined &&
        (!validCategories(b.categories) || b.categories.includes("event") !== !!b.start)) ||
      !label(b.ko) ||
      !label(b.en) ||
      (b.retired !== undefined && b.retired !== true) ||
      (b.aliases !== undefined && (!Array.isArray(b.aliases) || b.aliases.length > 10))
    )
      throw Error("Invalid boss")
    keys.add(b.id)
    for (const s of [b.ko, b.en, ...(b.aliases ?? [])]) {
      if (!label(s)) throw Error("Invalid name")
      const key = nameKey(s)
      if (names.has(key) && names.get(key) !== b.id) throw Error("Duplicate name")
      names.set(key, b.id)
    }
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
  return data
}

export function statusOf(b: Boss, now: number) {
  if (b.retired) return "retired"
  if (!b.start || !b.end) return "permanent"
  return now < Date.parse(b.start) ? "upcoming" : now < Date.parse(b.end) ? "active" : "ended"
}

export function updateBoss(
  list: Boss[],
  input: {
    name: string
    category?: string
    en?: string
    start?: string
    end?: string
    source?: string
  },
) {
  validateBosses(list)
  const ko = input.name.trim().normalize("NFKC"),
    start = input.start?.trim(),
    end = input.end?.trim()
  if (!label(ko) || !!start !== !!end)
    throw Error("Provide a name and either both dates or neither")
  const previous = list.find((b) =>
    [b.ko, b.en, ...(b.aliases ?? [])].some((s) => nameKey(s) === nameKey(ko)),
  )
  if (previous && (previous.retired || !!previous.start !== !!start))
    throw Error("Conflicting boss type")
  const entry: Boss = previous
    ? { ...previous }
    : {
        id: `kr-${Array.from(nameKey(ko), (s) => s.codePointAt(0)?.toString(36)).join("-")}`,
        ko,
        en: ko,
      }

  if (input.category?.trim()) {
    const categories = input.category.split(",").map((c) => c.trim())
    if (start && !categories.includes("event")) categories.push("event")
    if (!validCategories(categories)) throw Error("Invalid boss category")
    entry.categories = categories
  } else if (start && !entry.categories) {
    entry.categories = ["event"]
  }
  if (input.en?.trim()) entry.en = input.en.trim()
  if (input.source?.trim()) entry.source = input.source.trim()
  if (start && end) {
    entry.start = koreanTime(start)
    entry.end = koreanTime(end)
  }
  return validateBosses(previous ? list.map((b) => (b === previous ? entry : b)) : [...list, entry])
}
