import type { Tag, TagGroup } from "./tags.ts"

export const labelFields = ["boss", "name", "job"] as const
export const labelPositions = ["top", "middle", "bottom", "custom"] as const
export const labelAlignments = ["left", "center", "right"] as const
export const labelBottom = 804 - 144
export const labelFonts = {
  gothic: '"Malgun Gothic", sans-serif',
  serif: "Georgia, Batang, serif",
  dotum: "Dotum, sans-serif",
  gulim: "Gulim, sans-serif",
}
type Builtin = (typeof labelFields)[number]
export type LabelField = Builtin | `extra:${string}`
export type LabelSource = Tag["kind"] | TagGroup["id"]
export type LabelPosition = (typeof labelPositions)[number]
export type LabelText = Partial<Record<Builtin, string>> & {
  sources?: Partial<Record<LabelSource, string>>
}
export type LabelStyle = {
  theme: "desert" | "custom"
  gradient: boolean
  font: keyof typeof labelFonts
  size: number
  fit: boolean
  color: string
  background: string
  opacity: number
  height: number
}
export type LabelSettings = LabelStyle & {
  order?: LabelField[]
  customStyle?: LabelStyle
  fields: Record<
    LabelField,
    {
      enabled: boolean
      source?: LabelSource
      template?: string
      position: LabelPosition
      align?: (typeof labelAlignments)[number]
      offset?: number
    }
  >
}
// Sampled from the 7-column character selector. The slider controls the lower edge.
export const desertStyle: LabelStyle = {
  theme: "desert",
  font: "gothic",
  size: 62,
  fit: true,
  color: "#ffedd4",
  background: "#26262a",
  gradient: true,
  opacity: 50,
  height: 96,
}

export function labelFill({
  background,
  gradient,
  opacity,
}: Pick<LabelStyle, "background" | "gradient" | "opacity">) {
  const start = gradient ? Math.round((opacity * 18) / 50) : opacity
  const stop = (percent: number) =>
    background +
    Math.round((255 * percent) / 100)
      .toString(16)
      .padStart(2, "0")
  return { start, top: stop(start), bottom: stop(opacity) }
}

export function chooseLabelTheme(
  current: LabelSettings,
  theme: LabelStyle["theme"],
): LabelSettings {
  if (theme === current.theme) return current
  const { fields, order, customStyle, ...active } = current
  const layout = order ? { fields, order } : { fields }
  return theme === "desert"
    ? { ...desertStyle, ...layout, customStyle: active }
    : { ...(customStyle ?? desertStyle), theme, ...layout }
}

type SavedLabels = Omit<LabelSettings, "theme" | "gradient"> & {
  theme: LabelStyle["theme"] | "gray"
  gradient?: boolean
}

export function restoreLabels(saved: SavedLabels): LabelSettings {
  if (saved.theme !== "gray" && saved.gradient !== undefined) {
    return { ...saved, theme: saved.theme, gradient: saved.gradient }
  }
  // Upgrade only the unchanged brown preset. Retain old colours and layout on edited profiles.
  if (
    saved.theme === "desert" &&
    saved.color === "#fff1ce" &&
    saved.background === "#493521" &&
    saved.opacity === 100 &&
    saved.font === "gothic" &&
    saved.size === 62 &&
    saved.height === 96 &&
    saved.fit
  ) {
    return { ...desertStyle, fields: saved.fields }
  }
  return { ...saved, theme: "custom", gradient: false }
}

export function defaultLabels(previous?: { name?: boolean; job?: boolean }): LabelSettings {
  return {
    ...desertStyle,
    fields: {
      boss: { enabled: true, position: "top" },
      name: { enabled: previous?.name ?? false, position: "bottom" },
      job: { enabled: previous?.job ?? false, position: "bottom" },
    },
  }
}

export function labelText(name: string | null, tags: Tag[]): LabelText {
  const sources: NonNullable<LabelText["sources"]> = {}
  for (const tag of tags) {
    const append = (key: LabelSource) => {
      const prior = sources[key]
      sources[key] = prior ? `${prior}, ${tag.title}` : tag.title
    }
    append(tag.kind)
    if (tag.kind === "custom" && tag.group) append(tag.group.id)
  }
  if (sources.spec && sources.class) sources.specClass = `${sources.spec} ${sources.class}`
  return { boss: sources.boss, name: name ?? undefined, job: sources.class, sources }
}

export function labelOption(settings: LabelSettings, field: LabelField) {
  const option = settings.fields[field]
  if (!option) throw Error("Unknown label")
  return option
}
export function labelToken(field: LabelField) {
  return field === "name" ? "{name}" : "{tagName}"
}
function output(settings: LabelSettings, field: LabelField, values: LabelText) {
  const option = labelOption(settings, field)
  const key = option.source
  const matched =
    key === "boss"
      ? values.boss
      : key === "class"
        ? values.job
        : key
          ? values.sources?.[key]
          : isBuiltin(field)
            ? values[field]
            : undefined
  if (!matched?.trim()) return ""
  const template = option.template?.trim() || labelToken(field)
  return template
    .replace(/\{(tagName|name)\}/g, (_, token) =>
      token === "name" ? (values.name ?? "") : matched,
    )
    .trim()
}
export function isBuiltin(field: LabelField): field is Builtin {
  return field === "boss" || field === "name" || field === "job"
}
export function labelKeys(settings: LabelSettings) {
  return Object.keys(settings.fields) as LabelField[]
}
export function addLabel(
  settings: LabelSettings,
  id: `extra:${string}`,
  source: LabelSource,
): LabelSettings {
  const fields = { ...settings.fields, [id]: { enabled: true, position: "top" as const, source } }
  return { ...settings, fields, order: [...fieldOrder(settings), id] }
}
export function removeLabel(settings: LabelSettings, field: LabelField): LabelSettings {
  if (isBuiltin(field)) return settings
  const fields = { ...settings.fields }
  delete fields[field]
  return { ...settings, fields, order: fieldOrder(settings).filter((k) => k !== field) }
}

// Use the nearest free position without moving fixed labels. When slots are scarce,
// leave room in the gap for the remaining custom rows, even at maximum label height.
function nearestFree(rows: { y: number }[], height: number, wanted: number, remaining: number) {
  const gaps = [...rows, { y: labelBottom }].map(({ y }, index) => {
    const start = index === 0 ? 0 : (rows[index - 1]?.y ?? 0) + height
    return { start, end: y, count: Math.floor((y - start) / height) }
  })
  const slots = gaps.reduce((total, gap) => total + gap.count, 0)
  let best = 0
  let distance = Infinity
  for (const { start, end, count } of gaps) {
    if (count === 0) continue
    const reserve = slots === remaining ? count - 1 : 0
    for (let before = 0; before <= reserve; before++) {
      const low = start + before * height
      const high = end - (reserve - before + 1) * height
      const y = Math.min(high, Math.max(low, wanted))
      if (Math.abs(y - wanted) < distance) {
        best = y
        distance = Math.abs(y - wanted)
      }
    }
  }
  return best
}

function fieldOrder(settings: LabelSettings): LabelField[] {
  const order = settings.order ?? []
  const keys = labelKeys(settings)
  return [...new Set([...order.filter((field) => keys.includes(field)), ...keys])]
}

export function labelHeight(settings: LabelSettings, values?: LabelText) {
  const count = labelKeys(settings).filter(
    (k) => settings.fields[k]?.enabled && (!values || output(settings, k, values)),
  ).length
  return Math.max(1, Math.min(settings.height, Math.floor(labelBottom / Math.max(count, 1))))
}

// Keep the lower 144 pixels clear for energy and enhancement counters.
export function labelRows(settings: LabelSettings, values?: LabelText) {
  const order = fieldOrder(settings)
  const groups = labelPositions.map((position) =>
    order.flatMap((field) => {
      const option = labelOption(settings, field)
      const text = values ? output(settings, field, values) : field
      return option.enabled && option.position === position && text ? [{ field, text }] : []
    }),
  )
  const h = labelHeight(settings, values)
  const [top = [], center = [], bottom = [], custom = []] = groups
  const end = labelBottom - bottom.length * h
  let mid = Math.max(
    top.length * h,
    Math.min(end - center.length * h, Math.round((804 - center.length * h) / 2)),
  )
  const firstGap = mid - top.length * h
  const lastGap = end - mid - center.length * h
  if (center.length && Math.floor(firstGap / h) + Math.floor(lastGap / h) < custom.length)
    mid -= firstGap % h
  const fixed = (entries: typeof top, origin: number) =>
    entries.map((row, index) => ({ ...row, y: origin + index * h }))
  const placed = [...fixed(top, 0), ...fixed(center, mid), ...fixed(bottom, end)]
  for (const [index, row] of custom.entries()) {
    const wanted = settings.fields[row.field]?.offset ?? Math.round((804 - h) / 2)
    const y = nearestFree(placed, h, wanted, custom.length - index)
    placed.push({ ...row, y })
    placed.sort((a, b) => a.y - b.y)
  }
  return placed.map((row) => {
    const width = row.y < 100 ? 450 : 568
    const align = settings.fields[row.field]?.align ?? "center"
    const inset = (624 - width) / 2
    return {
      ...row,
      width,
      align,
      x: align === "left" ? inset : align === "right" ? 624 - inset : 312,
    }
  })
}

// The editor can still arrange a field when the chosen character lacks that tag.
export function labelPanelOrder(settings: LabelSettings, values: LabelText) {
  const order = fieldOrder(settings)
  const all = labelRows(settings).map((row) => row.field)
  const shown = labelRows(settings, values).map((row) => row.field)
  let index = 0
  return [
    ...all.map((field) => (shown.includes(field) ? (shown[index++] ?? field) : field)),
    ...order.filter((field) => !settings.fields[field]?.enabled),
  ]
}

// The position belongs to the slot, the alignment and enabled state to the field.
export function reorderLabels(
  settings: LabelSettings,
  values: LabelText,
  field: LabelField,
  target: number,
) {
  const layout = labelPanelOrder(settings, values)
  const start = layout.indexOf(field)
  const enabled = layout.filter((k) => settings.fields[k]?.enabled)
  const end = Math.max(0, Math.min(enabled.length - 1, target))
  if (!settings.fields[field]?.enabled || start === end) return settings
  const order = [...layout]
  order.splice(start, 1)
  order.splice(end, 0, field)
  const fields = { ...settings.fields }
  // Two manual offsets can coincide after resizing. Transfer the resolved slots,
  // not their old targets, or collision resolution can invert a user's reorder.
  const slots = new Map(
    [...labelRows(settings), ...labelRows(settings, values)].map((row) => [row.field, row]),
  )
  for (const [index, original] of enabled.entries()) {
    const slot = slots.get(original)
    const key = order[index]
    if (!key || !slot || (key === original && !output(settings, key, values))) continue
    const { position } = labelOption(settings, slot.field)
    fields[key] = {
      ...labelOption(settings, key),
      position,
      offset: position === "custom" ? slot.y : undefined,
    }
  }
  return { ...settings, order, fields }
}

// Distances in the original 624×804 frame. A wider release zone prevents flicker.
const snapDistance = 22
const releaseDistance = 36
const switchMargin = 6

export function moveLabel(
  settings: LabelSettings,
  values: LabelText,
  field: LabelField,
  y: number,
  snap = true,
): LabelSettings {
  const option = labelOption(settings, field)
  if (!option.enabled || !output(settings, field, values)) return settings
  const height = labelHeight(settings, values)
  const offset = Math.max(0, Math.min(labelBottom - height, Math.round(y)))
  const place = (position: LabelPosition): LabelSettings => ({
    ...settings,
    fields: { ...settings.fields, [field]: { ...option, position, offset } },
  })
  if (!snap) return place("custom")
  // Include the moving row when measuring each stack. The center shifts as rows join
  // and the bottom grows upward. At large heights their snap ranges can overlap.
  const candidates = (["top", "middle", "bottom"] as const).flatMap((position) => {
    const next = place(position)
    const stack = labelRows(next, values).filter(
      (row) => next.fields[row.field]?.position === position,
    )
    const first = stack[0],
      last = stack.at(-1)
    if (!first || !last) return []
    const held = position === option.position
    const distance = Math.max(first.y - offset, offset - last.y, 0)
    if (distance > (held ? releaseDistance : snapDistance)) return []
    const slots = stack.map((row) => row.field)
    const current = slots.indexOf(field)
    const index = Math.round((offset - first.y) / height)
    const stay = held && Math.abs(offset - first.y - current * height) < height / 2 + switchMargin
    const dest = stay ? current : Math.max(0, Math.min(slots.length - 1, index))
    // Keep an existing stack through minor jitter, but never override an exact drop.
    const score = distance === 0 ? 0 : Math.max(1, distance - (held ? switchMargin : 0))
    return [{ next, slots, current, dest, score, held }]
  })
  const best = candidates.sort(
    (a, b) =>
      a.score - b.score || Number(b.held) - Number(a.held) || b.slots.length - a.slots.length,
  )[0]
  if (!best) return place("custom")
  const { next, slots, current, dest } = best
  slots.splice(current, 1)
  slots.splice(dest, 0, field)
  let index = 0
  const order = fieldOrder(next).map((key) => (slots.includes(key) ? (slots[index++] ?? key) : key))
  return { ...next, order }
}

type Measure = (size: number, text: string) => { width: number; height: number }
export function fitLabel(text: string, width: number, style: LabelStyle, measure: Measure) {
  const fits = (size: number, value: string) => {
    const metric = measure(size, value)
    return metric.width <= width && metric.height <= style.height - 12
  }
  if (fits(style.size, text)) return { size: style.size, text }
  if (style.fit) {
    let low = 1
    let high = style.size
    while (low + 1 < high) {
      const size = Math.floor((low + high) / 2)
      if (fits(size, text)) low = size
      else high = size
    }
    return { size: low, text }
  }
  const letters = Array.from(new Intl.Segmenter().segment(text), (part) => part.segment)
  while (letters.length) {
    letters.pop()
    const shortened = `${letters.join("")}…`
    if (fits(style.size, shortened)) return { size: style.size, text: shortened }
  }
  return { size: style.size, text: "…" }
}

export function paintLabels(
  ctx: CanvasRenderingContext2D,
  settings: LabelSettings,
  values: LabelText,
) {
  const h = labelHeight(settings, values)
  const style = h === settings.height ? settings : { ...settings, height: h, fit: true }
  const font = (size: number) => `bold ${size}px ${labelFonts[style.font]}`
  const measure = (size: number, text: string) => {
    ctx.font = font(size)
    const m = ctx.measureText(text)
    return {
      width: Math.max(m.width, 2 * m.actualBoundingBoxLeft, 2 * m.actualBoundingBoxRight),
      height: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
    }
  }
  ctx.save()
  ctx.textBaseline = "alphabetic"
  const rows = labelRows(settings, values)
  const result = rows.map(({ field, x, y, align, width, text }) => {
    ctx.textAlign = "center"
    ctx.save()
    const { top, bottom } = labelFill(style)
    if (style.gradient) {
      const shade = ctx.createLinearGradient(0, y, 0, y + h)
      shade.addColorStop(0, top)
      shade.addColorStop(1, bottom)
      ctx.fillStyle = shade
    } else ctx.fillStyle = bottom
    ctx.fillRect(0, y, 624, h)
    ctx.restore()
    const scaled = fitLabel(text, width, style, measure)
    ctx.font = font(scaled.size)
    const m = ctx.measureText(scaled.text)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, 624, h)
    ctx.clip()
    ctx.fillStyle = style.color
    ctx.shadowColor = "#000b"
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 4
    const baseline = y + (h + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    ctx.textAlign = align
    ctx.fillText(scaled.text, x, Math.round(baseline))
    ctx.restore()
    return { field, size: scaled.size, truncated: scaled.text !== text }
  })
  ctx.restore()
  return result
}
