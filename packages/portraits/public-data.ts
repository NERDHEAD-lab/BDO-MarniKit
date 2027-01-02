import { nameKey } from "./boss-list.ts"

export type ClassEntry = { code: number; ko: string; en: string }
type Message = { theme: string; spawn: string }
export type BossMessage = { ko: Message; en: Message; color?: string }
export type BossMessages = Record<string, BossMessage>

export const publicDataLimit = 256 * 1024

// JSON.parse silently keeps the last value of duplicate keys, including escaped IDs.
// In valid JSON every colon outside a string must produce one own property.
export function parsePublicJson(text: string): unknown {
  if (new TextEncoder().encode(text).length > publicDataLimit)
    throw Error("Public feed exceeds size limit")
  let keys = 0
  const data = JSON.parse(text, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value))
      keys += Object.keys(value).length
    return value
  })
  const outside = text.replace(/"(?:[^"\\]|\\.)*"/g, "")
  if (outside.split(":").length - 1 !== keys) throw Error("Duplicate public data key")
  return data
}

function bounded<T>(data: T): T {
  if (new TextEncoder().encode(JSON.stringify(data)).length > publicDataLimit)
    throw Error("Public feed exceeds size limit")
  return data
}

function record(value: unknown, fields?: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    (fields && Object.keys(value).some((key) => !fields.includes(key)))
  )
    throw Error("Invalid public data entry")
  return value as Record<string, unknown>
}

// Feed text is always literal. Only local user templates can contain placeholders.
function literal(value: unknown, max: number) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > max ||
    value.trim() !== value ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>{}]/u.test(value.normalize("NFKC"))
  )
    throw Error("Invalid public text")
  return value
}

export function validateClasses(input: unknown): ClassEntry[] {
  if (!Array.isArray(input) || !input.length || input.length > 500)
    throw Error("Invalid class list")
  const names = new Map<string, number>()
  const codes = new Set<number>()
  const entries: ClassEntry[] = []
  for (const item of input) {
    const row = record(item, ["code", "ko", "en"])
    const code = row.code
    if (typeof code !== "number" || !Number.isSafeInteger(code) || code < 0 || codes.has(code))
      throw Error("Invalid or duplicate class code")
    codes.add(code)
    const ko = literal(row.ko, 40)
    const en = literal(row.en, 40)
    for (const text of [ko, en]) {
      const name = nameKey(text)
      if (!name || (names.has(name) && names.get(name) !== code))
        throw Error("Duplicate class name")
      names.set(name, code)
    }
    entries.push({ code, ko, en })
  }
  return bounded(entries)
}

function message(value: unknown): Message {
  const row = record(value, ["theme", "spawn"])
  return { theme: literal(row.theme, 80), spawn: literal(row.spawn, 240) }
}

export function validateBossMessages(input: unknown): BossMessages {
  const entries = Object.entries(record(input))
  if (entries.length > 500) throw Error("Too many boss messages")
  const messages: BossMessages = {}
  for (const [id, value] of entries) {
    if (!/^[a-z][A-Za-z0-9_-]{0,199}$/.test(id) || Object.hasOwn(Object.prototype, id))
      throw Error("Invalid boss message ID")
    const row = record(value, ["ko", "en", "color"])
    const entry: BossMessage = { ko: message(row.ko), en: message(row.en) }
    if (Object.hasOwn(row, "color")) {
      if (typeof row.color !== "string" || !/^#[a-fA-F0-9]{6}$/.test(row.color))
        throw Error("Invalid boss color")
      entry.color = row.color
    }
    messages[id] = entry
  }
  return bounded(messages)
}
