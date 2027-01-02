import { type BossCatalog, type BossCategory, nameKey, validCategories } from "./boss-list.ts"
import { bossTag, includedCatalog, isIndependentBoss } from "./bosses.ts"
import { authorLink, linkLength, linkLimit, uniqueLinks } from "./links.ts"

export const simpleKinds = ["custom", "boss", "class"] as const
export const kinds = ["custom", "boss", "specClass", "class"] as const
export const resourceKinds = ["boss", "class", "specClass", "custom"] as const
const specs = ["awakening", "succession"] as const
export type Kind = (typeof kinds)[number]
export type TagGroup = { id: `group:${string}`; title: string; members: string[] }
export interface Tag {
  id: string
  kind: Kind | "spec"
  group?: Pick<TagGroup, "id" | "title">
  period?: string
  compact?: string
  categories?: BossCategory[]
  state?: ReturnType<typeof bossTag>["state"]
  aliases?: string[]
  lookupOnly?: boolean
  requires?: [string, string]
  title: string
}
export interface Rule {
  tag: string
  image: string
  source?: number
}
export const infoLimits = { author: 60, version: 32, url: linkLength, comment: 600 } as const
export type PackInfo = Partial<Record<keyof typeof infoLimits, string>> & { links?: string[] }
export function authorLinks(info: PackInfo) {
  return info.links ?? (info.url ? [info.url] : [])
}
export function packInfo(value: unknown): PackInfo | undefined {
  if (value === undefined) return
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("info")
  const info: PackInfo = {}
  for (const key of Object.keys(infoLimits) as (keyof typeof infoLimits)[]) {
    const text = (value as PackInfo)[key]
    if (text === undefined) continue
    if (
      typeof text !== "string" ||
      text.length > infoLimits[key] ||
      /[\p{Cc}\p{Cf}]/u.test(key === "comment" ? text.replace(/[\r\n]/g, "") : text)
    )
      throw Error("info")
    if (text.trim()) info[key] = text.trim()
  }
  if (info.url) authorLink(info.url)
  const links = (value as PackInfo).links
  if (links !== undefined) {
    if (!Array.isArray(links) || links.length > linkLimit) throw Error("links")
    const ordered = uniqueLinks(links)
    if (ordered.length) {
      info.links = ordered
      info.url = ordered[0] // Older readers only show the first address.
    } else delete info.url
  }
  if (Object.keys(info).length) return info
}
export interface Preset {
  info?: PackInfo
  kind: Kind
  name: string
  rules: Rule[]
}
export type Catalog = Map<string, Tag>
export const packLimit = 48 * 1024 * 1024
// The transport message also carries Base64 padding and a JSON envelope.
const messageLimit = 4 * Math.ceil(packLimit / 3) + 256 * 1024
export function pngSize(uri: string) {
  const encodedLength = uri.length - "data:image/png;base64,".length
  return Math.max(
    0,
    Math.floor((encodedLength * 3) / 4) - (uri.endsWith("==") ? 2 : uri.endsWith("=") ? 1 : 0),
  )
}
export const classNumbers = [
  0, 4, 8, 12, 16, 20, 21, 24, 25, 26, 28, 31, 27, 19, 23, 11, 29, 17, 5, 1, 9, 2, 10, 7, 30, 15, 6,
  33, 34, 3, 32, 35,
] as const
export type ClassNumber = (typeof classNumbers)[number]
export const activityKeys = [
  "horse",
  "fish",
  "cook",
  "gather",
  "train",
  "sail",
  "alchemy",
  "farm",
  "main",
  "hunt",
  "store",
  "enhance",
] as const
export interface Labels {
  spec: Record<(typeof specs)[number], string>
  class: Record<ClassNumber, string>
  boss: "ko" | "en"
  custom: Record<(typeof activityKeys)[number], string>
}
function pairs(tags: Catalog, job: Tag) {
  if (job.kind !== "class") return
  for (const key of specs) {
    const spec = tags.get(`spec:${key}`)
    if (!spec) continue
    const id = `specClass:${key}:${job.id}`
    tags.set(id, {
      id,
      kind: "specClass",
      requires: [spec.id, job.id],
      title: `${spec.title} ${job.title}`,
    })
  }
}
function baseTag(tag: string) {
  return tag.replace(/^specClass:(awakening|succession):/, "")
}
export function catalog(
  names: Labels,
  extra: Tag[] = [],
  list: BossCatalog = includedCatalog,
  now = Date.now(),
  groups: TagGroup[] = [],
  mode: "default" | "lookup" = "default",
): Catalog {
  const tags: Catalog = new Map()
  const add = (kind: Tag["kind"], key: string | number, title: string) => {
    const id = `${kind}:${key}`
    tags.set(id, { id, kind, title })
  }
  for (const id of classNumbers) add("class", id, names.class[id])
  for (const b of list.bosses) {
    // Old archives store only the ID of a built-in tag. Resolve those IDs for import and
    // existing user data without offering replacement bosses as default parking locations.
    const replacement = !isIndependentBoss(b)
    if (replacement && mode === "default") continue
    const tag = bossTag(b, list.i18n, names.boss, now)
    tags.set(tag.id, replacement ? { ...tag, lookupOnly: true, aliases: [] } : tag)
  }
  for (const key of activityKeys) add("custom", key, names.custom[key])
  for (const tag of extra) tags.set(tag.id, tag)
  for (const { id, title, members } of groups) {
    for (const key of members) {
      const tag = tags.get(key)
      if (tag?.kind === "custom") tags.set(key, { ...tag, group: { id, title } })
    }
  }
  for (const key of specs) add("spec", key, names.spec[key])
  for (const tag of tags.values()) pairs(tags, tag)
  return tags
}
// Show a legacy ID only to let its owner inspect or change an existing assignment.
export function tagChoices(tags: Catalog, kind: Tag["kind"], selected?: string) {
  return Array.from(tags.values()).filter(
    (tag) => tag.kind === kind && (!tag.lookupOnly || tag.id === selected),
  )
}
export function normalize(label: string) {
  return label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase()
}
export function validTitle(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !!value.trim() &&
    value.length <= 40 &&
    !/[\p{Cc}\p{Cf}]/u.test(value)
  )
}

// Membership is local. Group edits never rename tags or break pack rule IDs.
export function saveTagGroup(groups: TagGroup[], draft: TagGroup) {
  const title = draft.title.trim()
  if (
    !validTitle(title) ||
    groups.some((g) => g.id !== draft.id && normalize(g.title) === normalize(title))
  )
    return
  const members = new Set(draft.members)
  const saved = { ...draft, title, members: [...members] }
  const next = groups.map((g) =>
    g.id === draft.id ? saved : { ...g, members: g.members.filter((id) => !members.has(id)) },
  )
  if (!next.includes(saved)) next.push(saved)
  return next
}

export function groupTags(tags: Tag[]) {
  const groups = new Map<string, { id: string; title?: string; tags: Tag[] }>()
  for (const tag of tags) {
    const id = tag.group?.id ?? ""
    const group = groups.get(id) ?? { id, title: tag.group?.title, tags: [] as Tag[] }
    group.tags.push(tag)
    groups.set(id, group)
  }
  return [...groups.values()].sort((a, b) => Number(!a.id) - Number(!b.id))
}
export function userTag(kind: Kind, text: string, categories?: BossCategory[]): Tag {
  const title = text.trim()
  if (kind === "specClass" || !kinds.includes(kind) || !validTitle(title)) throw Error("tag")
  if (categories !== undefined && (kind !== "boss" || !validCategories(categories)))
    throw Error("category")
  return { id: `user:${kind}:${normalize(title)}`, title, kind, ...(categories && { categories }) }
}
export function builtinAlias(tags: Catalog, candidate: Tag) {
  return candidate.kind === "boss"
    ? Array.from(tags.values()).find(
        (t) => t.kind === "boss" && t.aliases?.includes(nameKey(candidate.title)),
      )?.id
    : undefined
}
// Preserve distinct artwork if two legacy spellings occur together in one pack.
export function bossAliases(tags: Catalog, candidates: Tag[], packs: Pick<Preset, "rules">[]) {
  const result = new Map<string, string>()
  for (const t of candidates) {
    const id = builtinAlias(tags, t)
    if (id) result.set(t.id, id)
  }
  const blocked = new Set<string>()
  for (const pack of packs) {
    const seen = new Set<string>()
    for (const r of pack.rules) {
      const target = result.get(r.tag) ?? r.tag
      if (seen.has(target)) blocked.add(target)
      seen.add(target)
    }
  }
  for (const [key, id] of result) if (blocked.has(id)) result.delete(key)
  return result
}
export function duplicate(tags: Catalog, candidate: Tag) {
  return (
    !!builtinAlias(tags, candidate) ||
    Array.from(tags.values()).some(
      (t) =>
        !t.lookupOnly &&
        t.kind === candidate.kind &&
        normalize(t.title) === normalize(candidate.title),
    )
  )
}
// Composite entries are derived. Only custom tags can coexist within one type.
export function assign(ids: string[], kind: Tag["kind"], id: string, tags: Catalog) {
  if (kind === "specClass" || (id && tags.get(id)?.kind !== kind)) return ids
  if (kind === "custom") return !id || ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]
  const kept = ids.filter((v) => tags.get(v)?.kind !== kind)
  return id ? [...kept, id] : kept
}
export function moveKind(order: Kind[], kind: Kind, target: Kind | "end" | "off") {
  if (target === kind) return order
  const next = order.filter((k) => k !== kind)
  if (target === "off") return next
  const at = target === "end" ? next.length : order.indexOf(target)
  next.splice(at < 0 ? next.length : at, 0, kind)
  return next
}
// Disabled rules and resource order belong to this installation, not the shared pack.
export interface Resource extends Preset {
  builtin?: boolean
  disabled?: boolean
  muted?: string[]
  single?: boolean
}

export function resolveResources(kind: Kind, items: Resource[], tags?: Catalog): Preset {
  const winners = new Map<string, Rule>()
  for (const [source, resource] of items.entries()) {
    if (resource.kind !== kind || resource.disabled) continue
    const muted = new Set(resource.muted)
    for (const { tag, image } of resource.rules) {
      const state = tags?.get(tag)?.state
      if (state && state !== "active" && state !== "permanent") continue
      if (winners.has(tag) || muted.has(tag)) continue
      winners.set(tag, { tag, image, source })
    }
  }
  return { kind, name: "", rules: [...winners.values()] }
}

export interface Shelf {
  items: Resource[]
  index: number
}

export function reorder(shelf: Shelf, from: number, to: number): Shelf {
  const { items, index } = shelf
  const selected = items[index]
  const resource = items[from]
  if (!selected || !resource || !items[to] || from === to) return shelf
  const next = [...items]
  next.splice(from, 1)
  next.splice(to, 0, resource)
  return { items: next, index: next.indexOf(selected) }
}

// Return every matching tag in the winning type for explicit tie resolution.
export type Packs = Partial<Record<Kind, Preset>>
export function matchingRules(ids: string[], priority: Kind[], packs: Packs, tags: Catalog) {
  for (const kind of priority) {
    const pack = packs[kind]
    if (pack?.kind !== kind) continue
    const hits = pack.rules.filter((r) => {
      const tag = tags.get(r.tag)
      return (
        tag?.kind === kind &&
        (tag.requires ? tag.requires.every((id) => ids.includes(id)) : ids.includes(r.tag))
      )
    })
    if (hits.length) return hits.sort((a, b) => a.tag.localeCompare(b.tag))
  }
  return []
}
export function share(preset: Preset, extra: Tag[]) {
  if (!validTitle(preset.name) || preset.rules.length > 96) throw Error("format")
  const used = new Set(preset.rules.map((r) => r.tag))
  if (
    !kinds.includes(preset.kind) ||
    used.size !== preset.rules.length ||
    preset.rules.some(
      ({ tag }) =>
        !tag.startsWith(`${preset.kind}:`) &&
        !extra.some((item) => item.id === tag && item.kind === preset.kind),
    )
  )
    throw Error("mixed pack")
  const bases = new Set([...used].map(baseTag))
  const data = JSON.stringify({
    format: "marnikit/1",
    kind: preset.kind,
    name: preset.name,
    info: packInfo(preset.info),
    tags: extra
      .filter((t) => bases.has(t.id))
      .map(({ title, kind, categories }) => ({ title, kind, categories })),
    rules: preset.rules.map(({ tag, image }) => ({ tag, image })),
  })
  if (
    data.length > messageLimit ||
    preset.rules.reduce((n, r) => n + pngSize(r.image), 0) > packLimit
  )
    throw Error("size")
  return data
}
// A pack can supply a missing category for a tag saved before categories existed.
export function mergeUserTags(local: Tag[], incoming: Tag[]) {
  const byId = new Map(local.map((tag) => [tag.id, tag]))
  for (const tag of incoming) {
    const current = byId.get(tag.id)
    if (!current) byId.set(tag.id, tag)
    else if (!current.categories && tag.categories)
      byId.set(tag.id, { ...current, categories: tag.categories })
  }
  return [...byId.values()]
}

export function unpack(data: string, existing: Catalog, alternate: Catalog) {
  if (data.length > messageLimit) throw Error("size")
  const p = JSON.parse(data)
  if (
    p?.format !== "marnikit/1" ||
    !kinds.includes(p.kind) ||
    !validTitle(p.name) ||
    !Array.isArray(p.tags) ||
    !Array.isArray(p.rules) ||
    p.rules.length > 96 ||
    p.tags.length > p.rules.length
  )
    throw Error("format")
  const custom: Tag[] = p.tags.map((source: Pick<Tag, "title" | "categories"> & { kind: Kind }) =>
    userTag(source.kind, source.title, source.categories),
  )
  if (new Set(custom.map((t) => t.id)).size !== custom.length) throw Error("collision")
  const aliases = bossAliases(existing, custom, [p])
  const additions: Tag[] = []
  const available = new Map(Array.from(existing).filter(([id]) => !baseTag(id).startsWith("user:")))
  for (const tag of custom) {
    if (aliases.has(tag.id) && p.kind === "boss") continue
    const keepLegacy = p.kind === "boss" && !!builtinAlias(existing, tag)
    if (
      tag.kind !== (p.kind === "specClass" ? "class" : p.kind) ||
      available.has(tag.id) ||
      (!keepLegacy &&
        !existing.has(tag.id) &&
        (duplicate(existing, tag) || duplicate(alternate, tag)))
    )
      throw Error("collision")
    const current = existing.get(tag.id)
    if (!current || (!current.categories && tag.categories)) additions.push(tag)
    available.set(tag.id, tag)
    pairs(available, tag)
  }
  const seen = new Set<string>()
  const rules: Rule[] = p.rules.map((r: Rule) => {
    const mapped = aliases.get(r.tag)
    if (mapped) {
      aliases.delete(r.tag)
      r.tag = mapped
    }
    if (
      available.get(r.tag)?.kind !== p.kind ||
      seen.has(r.tag) ||
      typeof r.image !== "string" ||
      r.image.length > 3200000 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(r.image)
    )
      throw Error("rule")
    seen.add(r.tag)
    return { tag: r.tag, image: r.image }
  })
  if (aliases.size) throw Error("unused tag")
  const used = new Set([...seen].map(baseTag))
  if ([...available.keys()].some((id) => id.startsWith("user:") && !used.has(id)))
    throw Error("unused tag")
  const preset: Preset = { kind: p.kind, name: p.name.trim(), rules }
  const info = packInfo(p.info)
  if (info) preset.info = info
  return { preset, additions }
}
