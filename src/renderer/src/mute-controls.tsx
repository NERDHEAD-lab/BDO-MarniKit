import type { Messages } from "@marnikit/i18n"
import { type MuteRules, maxQuietHours } from "@marnikit/portraits"
import { Clock3, Plus, Trash2 } from "lucide-react"
import { useRef, useState } from "react"

export function muteProblem(rules: MuteRules, s: Messages["calendar"]) {
  if (rules.excludedDays.length === 7) return s.dayError
  if (rules.quiet.some((r) => r.days?.length === 0)) return s.chooseDay
  if (rules.quiet.some((r) => r.start === r.end)) return s.hoursError
  return ""
}

export function MuteControls({
  s,
  rules,
  change,
}: {
  s: Messages["calendar"]
  rules: MuteRules
  change: (value: MuteRules) => void
}) {
  const [tab, select] = useState<"days" | "hours" | "custom">("days")
  const [keys, identify] = useState(() => rules.quiet.map(() => crypto.randomUUID()))
  const root = useRef<HTMLDivElement>(null)
  const custom = tab === "custom"
  const ranges = rules.quiet
    .map((range, i) => ({ range, i }))
    .filter(({ range }) => !!range.days === custom)
  const tabs = [
    ["days", s.dayTab, rules.excludedDays.length],
    ["hours", s.hoursTab, rules.quiet.filter((r) => !r.days).length],
    ["custom", s.customTab, rules.quiet.filter((r) => r.days).length],
  ] as const
  function edit(patch: Partial<MuteRules>) {
    change({ excludedDays: rules.excludedDays, quiet: rules.quiet, ...patch })
  }
  function days(values: number[], set: (value: number[]) => void) {
    return (
      <fieldset className="alarm-days" aria-label={s.dayLabel}>
        {s.weekdays.map((day, index) => (
          <button
            key={day}
            type="button"
            data-day={index}
            aria-pressed={values.includes(index)}
            onClick={() =>
              set(values.includes(index) ? values.filter((n) => n !== index) : [...values, index])
            }
          >
            {day}
          </button>
        ))}
      </fieldset>
    )
  }
  function addRange() {
    identify([...keys, crypto.randomUUID()])
    edit({
      quiet: [...rules.quiet, { start: "23:00", end: "07:00", ...(custom ? { days: [] } : {}) }],
    })
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>(
          custom ? ".quiet-row:last-child [data-day]" : ".quiet-row:last-child select",
        )
        ?.focus(),
    )
  }
  return (
    <div className="mute-controls" ref={root}>
      <div className="mute-tabs">
        {tabs.map(([key, label, n]) => (
          <button
            key={key}
            data-mode={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => select(key)}
          >
            {label}
            {n > 0 && <b>{n}</b>}
          </button>
        ))}
      </div>
      {tab === "days" ? (
        days(rules.excludedDays, (excludedDays) => edit({ excludedDays }))
      ) : (
        <>
          <div className="alarm-line alarm-hours">
            <strong>{s.hours}</strong>
            <button
              className="text-action add-hours"
              type="button"
              disabled={rules.quiet.length >= maxQuietHours}
              onClick={addRange}
            >
              <Plus />
              {s.addHours}
            </button>
          </div>
          {ranges.map(({ range, i }) => (
            <div className="quiet-row" key={keys[i]}>
              {range.days &&
                days(range.days, (days) =>
                  edit({
                    quiet: rules.quiet.map((item, j) => (i === j ? { ...item, days } : item)),
                  }),
                )}
              <div className="alarm-range">
                {(["start", "end"] as const).map((key) => (
                  <ClockInput
                    key={key}
                    value={range[key]}
                    label={(unit) => s.timeUnit(s[key], unit, i + 1)}
                    change={(value) =>
                      edit({
                        quiet: rules.quiet.map((item, j) =>
                          j === i ? { ...item, [key]: value } : item,
                        ),
                      })
                    }
                  />
                ))}
                {range.start > range.end && range.end && <small>{s.nextDay}</small>}
                <button
                  type="button"
                  aria-label={s.removeHours}
                  onClick={() => {
                    identify(keys.filter((_, j) => i !== j))
                    edit({ quiet: rules.quiet.filter((_, j) => i !== j) })
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export function ClockInput({
  value,
  change,
  label,
}: {
  value: string
  change: (time: string) => void
  label: (unit: "hours" | "minutes") => string
}) {
  return (
    <div className="alarm-clock">
      <Clock3 />
      {(["hours", "minutes"] as const).map((unit, part) => (
        <select
          key={unit}
          aria-label={label(unit)}
          value={value.split(":")[part]}
          onChange={(event) => {
            const components = value.split(":")
            components[part] = event.target.value
            change(components.join(":"))
          }}
        >
          {Array.from({ length: part ? 60 : 24 }, (_, n) => String(n).padStart(2, "0")).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      ))}
    </div>
  )
}
