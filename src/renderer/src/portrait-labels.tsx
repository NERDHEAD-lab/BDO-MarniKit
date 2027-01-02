import {
  addLabel,
  chooseLabelTheme,
  defaultLabels,
  desertStyle,
  isBuiltin,
  type LabelField,
  type LabelSettings,
  type LabelSource,
  type LabelStyle,
  type LabelText,
  labelAlignments,
  labelBottom,
  labelFill,
  labelHeight,
  labelKeys,
  labelOption,
  labelPanelOrder,
  labelPositions,
  labelRows,
  labelToken,
  moveLabel,
  paintLabels,
  placement,
  removeLabel,
  reorderLabels,
} from "@marnikit/portraits"
import {
  GripVertical,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
} from "lucide-react"
import { type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { Modal } from "./inspector"
import type { Studio } from "./workspace"

const counterFill = labelFill(desertStyle)
const counterBackground = `linear-gradient(${counterFill.top}, ${counterFill.bottom})`
function Counters() {
  return (
    <span
      className="game-counters"
      aria-hidden="true"
      style={{ top: percent(labelBottom), background: counterBackground }}
    >
      <svg viewBox="0 0 123 28" fill="currentColor" aria-hidden="true">
        <path d="M4.3 15.2 6.6 12.7 Q7.8 11.8 9.1 13L11.1 14.8Q14.6 11.4 16.6 15.1L17.5 16.9L15.6 10.2L14.1 8.3L12.2 11Q11.4 11.9 10.1 10.3L8.5 8.6Q8 7.8 9.7 5.9Q11.4 3.8 13 4H15.1Q16 4 16.9 5.2L21 10L23.7 17.6L19.7 19.2L12.6 22.8Q10.4 24.4 8.8 22.7L4.5 16.8Q3.9 16 4.3 15.2Z" />
        <path
          fillRule="evenodd"
          d="M108 1.6Q110 6.5 106.6 10.7C102.1 15.8 102 23.4 109.3 23.4C115.2 23.5 116.2 16.8 112.8 11.9Q109 6.5 114.5 4Q113 8.6 115.8 12.5L117.9 10.4Q118.1 13.7 116.8 15.4C118 22.5 113.3 25.6 109.4 25.6C102.9 25.6 100.2 20.9 101.8 14.6L100.4 12Q104.1 9.1 104 5L105.7 8.7Q108.4 6.3 108 1.6ZM109.2 11.7C104.1 12.1 102.9 21.6 108 21.9L108.8 19.7L110.5 22.1C114.6 20.2 113.5 11.5 109.2 11.7ZM106.3 15.5A1 1 0 1 0 108.3 15.5A1 1 0 1 0 106.3 15.5ZM109.7 18.7A1 1 0 1 0 111.7 18.7A1 1 0 1 0 109.7 18.7Z"
        />
        {[28, 85].map((x) => (
          <text key={x} x={x} y="21" fill={desertStyle.color}>
            0
          </text>
        ))}
      </svg>
    </span>
  )
}

const alignIcons = { left: TextAlignStart, center: TextAlignCenter, right: TextAlignEnd }
const percent = (pixels: number) => `${(pixels * 100) / 804}%`

function DragLabel({
  label,
  field,
  top,
  height,
  free,
  move,
}: {
  label: string
  field: LabelField
  top: number
  height: number
  free: boolean
  move: (offset: number, snap: boolean) => void
}) {
  const drag = useRef<{ id: number; start: number; y: number; scale: number } | null>(null)
  const max = labelBottom - height
  const place = (value: number, snap = true) =>
    move(Math.max(0, Math.min(max, Math.round(value))), snap)
  return (
    <button
      type="button"
      className="label-drag"
      data-drag={field}
      data-free={free}
      style={{ top: percent(top), height: percent(height) }}
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return
        const node = e.currentTarget
        node.setPointerCapture(e.pointerId)
        drag.current = {
          id: e.pointerId,
          start: e.clientY,
          y: top,
          scale: height / node.getBoundingClientRect().height,
        }
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (start?.id === e.pointerId) place(start.y + (e.clientY - start.start) * start.scale)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 1
        if (e.key === "ArrowUp") place(top - step, false)
        else if (e.key === "ArrowDown") place(top + step, false)
        else if (e.key === "Home") place(0)
        else if (e.key === "End") place(max)
        else return
        e.preventDefault()
      }}
    >
      <GripVertical />
    </button>
  )
}

export function LabelLayer({
  settings,
  values,
  report,
}: {
  settings: LabelSettings
  values: LabelText
  report?: (truncated: boolean) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const rows = labelRows(settings, values)
  const visible = rows.length > 0
  useLayoutEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext("2d")
    if (!visible || !c || !ctx) {
      report?.(false)
      return
    }
    ctx.clearRect(0, 0, c.width, c.height)
    const result = paintLabels(ctx, settings, values)
    report?.(result.some((row) => row.truncated))
  }, [settings, values, visible, report])
  return (
    <>
      {visible && (
        <canvas
          className="portrait-labels"
          width={624}
          height={804}
          ref={canvas}
          role="img"
          aria-label={rows.map((row) => row.text).join(", ")}
        />
      )}
      <Counters />
    </>
  )
}

export function savePortrait(frame: HTMLElement | null, name: string) {
  const source = frame?.querySelector("img")
  if (!source?.naturalWidth || !source.naturalHeight) return
  const canvas = document.createElement("canvas")
  canvas.width = 624
  canvas.height = 804
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const rect = placement(source.naturalWidth, source.naturalHeight)
  ctx.drawImage(source, rect.x * 624, rect.y * 804, rect.w * 624, rect.h * 804)
  const layer = frame?.querySelector("canvas")
  if (layer) ctx.drawImage(layer, 0, 0)
  const a = document.createElement("a")
  a.href = canvas.toDataURL("image/png")
  a.download = `${name.replace(/[\\/:*?"<>|]/g, "_")}.png`
  a.click()
}

export function LabelButton({ studio, open }: { studio: Studio; open: () => void }) {
  const title = studio.t.portrait.title
  return (
    <button
      className="secondary label-settings"
      disabled={!studio.ready}
      type="button"
      onClick={open}
      title={title}
      aria-label={title}
    >
      <SlidersHorizontal />
      <span>{title}</span>
    </button>
  )
}

type Example = { id: string; values: LabelText; photo: ReactNode }
type SortDrag = {
  pointer: number
  field: LabelField
  start: number
  step: number
  index: number
  initial: LabelSettings
}
export function LabelDialog({
  studio,
  selected,
  close,
}: {
  studio: Studio
  selected?: Example
  close: () => void
}) {
  const t = studio.t.portrait
  const [draft, set] = useState(studio.local.labels)
  const [editing, edit] = useState<LabelField>()
  const input = useRef<HTMLInputElement>(null)
  const groups = studio.local.groups
  const sources = (["boss", "class", "spec", "specClass", "custom"] as const).map((id) => ({
    id,
    title: studio.t.organize[id],
  }))
  function fieldTitle(field: LabelField) {
    if (isBuiltin(field)) return t[field]
    const source = draft.fields[field]?.source
    return [...sources, ...groups].find((s) => s.id === source)?.title ?? t.custom
  }
  const active = editing && draft.fields[editing]
  useLayoutEffect(() => {
    if (editing && input.current) {
      input.current.focus({ preventScroll: true })
      input.current.select()
      input.current.closest(".label-expression")?.scrollIntoView({ block: "nearest" })
    }
  }, [editing])
  const [truncated, report] = useState(false)
  const [sorting, sort] = useState<SortDrag>()
  const sample = studio.shelves.boss.items
    .find((p) => p.builtin)
    ?.rules.find((r) => r.tag === "boss:karanda")
  const title = sample && studio.tags.get(sample.tag)?.title
  const item =
    selected ??
    (sample && title
      ? {
          id: sample.tag,
          values: { boss: title, name: t.exampleName, job: studio.t.labels.class["4"] },
          photo: <img src={sample.image} alt={title} />,
        }
      : undefined)
  const values = item?.values ?? {}
  const patch = (data: Partial<Omit<LabelStyle, "theme">>) =>
    set((prev) => {
      const next: LabelSettings = { ...prev, ...data, theme: "custom" }
      if (!next.fit) next.height = Math.max(next.height, next.size + 16)
      return next
    })
  const rows = labelRows(draft, values)
  const order = labelPanelOrder(draft, values)
  const height = labelHeight(draft, values)
  const count = order.filter((k) => draft.fields[k]?.enabled).length
  function updateField(field: LabelField, data: Partial<LabelSettings["fields"][LabelField]>) {
    set((prev) => ({
      ...prev,
      fields: { ...prev.fields, [field]: { ...labelOption(prev, field), ...data } },
    }))
  }
  const apply = () => {
    studio.setLocal({ labels: draft })
    close()
  }
  const range = (key: "size" | "height" | "opacity", min: number, max: number) => (
    <label className="label-slider">
      <span>{t[key]}</span>
      <input
        data-field={key}
        aria-label={t[key]}
        type="range"
        min={min}
        max={max}
        value={draft[key]}
        onChange={(e) => patch({ [key]: e.target.valueAsNumber })}
      />
      <output>
        {key === "opacity" && draft.gradient && draft.opacity > 0 && `${labelFill(draft).start}–`}
        {draft[key]}
        {key === "opacity" ? "%" : " px"}
      </output>
    </label>
  )
  const color = (key: "color" | "background") => (
    <label className="label-color">
      {t[key]}
      <span>
        <input
          type="color"
          aria-label={t[key]}
          data-field={key}
          value={draft[key]}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
        {draft[key].toUpperCase()}
      </span>
    </label>
  )
  return (
    <Modal studio={studio} title={t.title} close={close} wide>
      <div className="label-layout">
        <div className="label-options">
          <div className="label-themes">
            {(["desert", "custom"] as const).map((theme) => (
              <button
                type="button"
                key={theme}
                data-theme={theme}
                aria-pressed={draft.theme === theme}
                onClick={() => set((current) => chooseLabelTheme(current, theme))}
              >
                {theme === "desert" ? (
                  <span
                    aria-hidden="true"
                    style={{ color: desertStyle.color, backgroundImage: counterBackground }}
                  >
                    Aa
                  </span>
                ) : (
                  <span aria-hidden="true">
                    <Palette />
                  </span>
                )}
                {t[theme]}
              </button>
            ))}
          </div>
          <section className="label-controls">
            <div className="label-header">
              <h3>{t.template}</h3>
              <button
                type="button"
                className="text-action add-label"
                onClick={() => {
                  const key = `extra:${crypto.randomUUID()}` as const
                  set(addLabel(draft, key, "boss"))
                  edit(key)
                }}
              >
                <Plus />
                {t.addLabel}
              </button>
            </div>
            <div
              className="label-positions"
              onPointerMove={(e) => {
                if (!sorting || sorting.pointer !== e.pointerId) return
                const next = sorting.index + Math.round((e.clientY - sorting.start) / sorting.step)
                set(reorderLabels(sorting.initial, values, sorting.field, next))
              }}
              onPointerCancel={() => {
                if (sorting) set(sorting.initial)
              }}
              onLostPointerCapture={() => sort(undefined)}
            >
              {order.map((field, index) => {
                const current = labelOption(draft, field)
                const title = fieldTitle(field)
                const update = (change: Partial<typeof current>) => updateField(field, change)
                return (
                  <div
                    key={field}
                    data-source={field}
                    data-editing={editing === field}
                    data-sorting={sorting?.field === field}
                  >
                    <button
                      type="button"
                      className="label-grip"
                      data-reorder={field}
                      disabled={!current.enabled || count < 2}
                      title={t.reorder}
                      aria-label={`${title} ${t.reorder}`}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || !e.isPrimary) return
                        const parent = e.currentTarget.parentElement?.parentElement
                        if (!parent) return
                        const [a, b] = Array.from(parent.children)
                        if (!a || !b) return
                        // The grip itself may be moved in the DOM when a row changes rank.
                        parent.setPointerCapture(e.pointerId)
                        sort({
                          pointer: e.pointerId,
                          field,
                          start: e.clientY,
                          index,
                          initial: draft,
                          step: b.getBoundingClientRect().top - a.getBoundingClientRect().top,
                        })
                      }}
                      onKeyDown={(e) => {
                        const to =
                          e.key === "ArrowUp"
                            ? index - 1
                            : e.key === "ArrowDown"
                              ? index + 1
                              : e.key === "Home"
                                ? 0
                                : e.key === "End"
                                  ? count - 1
                                  : undefined
                        if (to === undefined) return
                        e.preventDefault()
                        const grip = e.currentTarget
                        set(reorderLabels(draft, values, field, to))
                        requestAnimationFrame(() => grip.focus({ preventScroll: true }))
                      }}
                    >
                      <GripVertical />
                    </button>
                    <label>
                      <input
                        type="checkbox"
                        checked={current.enabled}
                        onChange={(e) => update({ enabled: e.target.checked })}
                      />
                      <span title={title}>{title}</span>
                    </label>
                    <div className="position-picker">
                      {labelPositions.map((position) => (
                        <button
                          key={position}
                          disabled={!current.enabled}
                          type="button"
                          aria-label={`${title} ${t[position]}`}
                          data-position={position}
                          aria-pressed={current.position === position}
                          onClick={() => {
                            if (position === "custom") {
                              const offset =
                                rows.find((row) => row.field === field)?.y ?? current.offset
                              update({ position, offset })
                            } else update({ position })
                          }}
                        >
                          {t[position]}
                        </button>
                      ))}
                    </div>
                    <div className="position-picker label-align">
                      {labelAlignments.map((align) => {
                        const Icon = alignIcons[align]
                        return (
                          <button
                            key={align}
                            data-align={align}
                            disabled={!current.enabled}
                            type="button"
                            title={t[align]}
                            aria-label={`${title} ${t[align]}`}
                            aria-pressed={(current.align ?? "center") === align}
                            onClick={() => update({ align })}
                          >
                            <Icon />
                          </button>
                        )
                      })}
                    </div>
                    <button
                      type="button"
                      className="edit-label"
                      aria-expanded={editing === field}
                      aria-label={`${title} ${t.editText}`}
                      title={current.template || t.editText}
                      onClick={() => edit(editing === field ? undefined : field)}
                    >
                      <Pencil />
                    </button>
                  </div>
                )
              })}
            </div>
            {active && editing && (
              <div className="label-expression">
                {!isBuiltin(editing) && (
                  <label>
                    {t.condition}
                    <select
                      className="label-source"
                      value={active.source}
                      onChange={(e) =>
                        updateField(editing, { source: e.target.value as LabelSource })
                      }
                    >
                      <optgroup label={t.tagKind}>
                        {sources.map(({ id, title }) => (
                          <option key={id} value={id}>
                            {title}
                          </option>
                        ))}
                      </optgroup>
                      {groups.length > 0 && (
                        <optgroup label={t.category}>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                )}
                <label className="expression-text">
                  {isBuiltin(editing) ? fieldTitle(editing) : t.template}
                  <input
                    ref={input}
                    className="label-template"
                    maxLength={120}
                    value={active.template ?? labelToken(editing)}
                    placeholder={labelToken(editing)}
                    onChange={(e) => updateField(editing, { template: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="token"
                  title={`${t.insert} ${labelToken(editing)}`}
                  onClick={() => {
                    const el = input.current
                    if (!el) return
                    const token = labelToken(editing)
                    const from = el.selectionStart ?? el.value.length
                    const to = el.selectionEnd ?? from
                    const next = el.value.slice(0, from) + token + el.value.slice(to)
                    if (next.length > el.maxLength) return
                    updateField(editing, { template: next })
                    el.focus()
                    requestAnimationFrame(() =>
                      el.setSelectionRange(from + token.length, from + token.length),
                    )
                  }}
                >
                  {labelToken(editing)}
                </button>
                {!isBuiltin(editing) && (
                  <button
                    className="remove-label"
                    type="button"
                    aria-label={t.deleteLabel}
                    title={t.deleteLabel}
                    onClick={() => {
                      set(removeLabel(draft, editing))
                      edit(undefined)
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            )}
          </section>
          <div className="label-ink">
            <label>
              {t.font}
              <select
                data-field="font"
                value={draft.font}
                onChange={(e) => patch({ font: e.target.value as LabelSettings["font"] })}
              >
                {Object.entries(t.fonts).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {color("color")}
            {color("background")}
          </div>
          <div className="label-ranges">
            {range("size", 24, 108)}
            <label className="label-fit">
              <input
                data-field="fit"
                type="checkbox"
                checked={draft.fit}
                onChange={(e) => patch({ fit: e.target.checked })}
              />
              {t.fit}
            </label>
            {range("opacity", 0, 100)}
            <label className="label-fit">
              <input
                type="checkbox"
                data-field="gradient"
                checked={draft.gradient}
                onChange={(e) => patch({ gradient: e.target.checked })}
              />
              {t.gradient}
            </label>
            {range("height", draft.fit ? 80 : Math.max(80, draft.size + 16), 164)}
          </div>
        </div>
        <div className="label-proof">
          <h3>{studio.t.editor.preview}</h3>
          <div className="frame" key={item?.id}>
            {item?.photo}
            <LabelLayer values={values} settings={draft} report={report} />
            {/* Keep pointer capture when two labels cross by preserving handle order. */}
            {labelKeys(draft).map((field) => {
              const row = rows.find((r) => r.field === field)
              if (!row) return null
              return (
                <DragLabel
                  key={field}
                  label={`${fieldTitle(field)} ${t.drag}`}
                  field={field}
                  top={row.y}
                  height={height}
                  free={draft.fields[field]?.position === "custom"}
                  move={(offset, snap) =>
                    set((prev) => moveLabel(prev, values, field, offset, snap))
                  }
                />
              )
            })}
          </div>
          <p>{t.dragHint}</p>
        </div>
      </div>
      <div className="actions label-actions">
        <button
          type="button"
          className="reset-labels"
          onClick={() => {
            edit(undefined)
            set(defaultLabels())
          }}
        >
          <RotateCcw />
          {t.reset}
        </button>
        {truncated && <span role="alert">{t.cropped}</span>}
        <button className="cancel-labels" type="button" onClick={close}>
          {studio.t.organize.cancel}
        </button>
        <button className="primary save-labels" type="button" onClick={apply}>
          {t.apply}
        </button>
      </div>
    </Modal>
  )
}
