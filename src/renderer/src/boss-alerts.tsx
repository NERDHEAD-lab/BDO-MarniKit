import type { Messages } from "@marnikit/i18n"
import {
  alertBosses,
  type BossAlerts,
  type BossCatalog,
  type BossOverride,
  bossName,
  maxAlertTimes,
  validBossAlerts,
} from "@marnikit/portraits"
import { ArrowLeft, Bell, BellRing, Check, Plus, SlidersHorizontal, X } from "lucide-react"
import { memo, useEffect, useRef, useState } from "react"
import { BossIcon } from "./boss-icon"
import { MuteControls, muteProblem } from "./mute-controls"
import "./boss-alerts.css"

const presets = [0, 1, 3, 5, 10, 15, 30]
const toggle = <T,>(items: T[], value: T) =>
  items.includes(value) ? items.filter((item) => item !== value) : [...items, value]

export function reminderTimes(selected: number[], custom: string) {
  const customTime = Number(custom)
  const max = selected.length >= maxAlertTimes
  const invalid = custom !== "" && (!/^\d+$/.test(custom) || customTime < 1 || customTime > 1440)
  const times = [...new Set([...presets, ...selected])].sort((a, b) => a - b)
  const minutes =
    custom && !max && !invalid && !selected.includes(customTime)
      ? [...selected, customTime]
      : selected
  return { customTime, max, invalid, times, minutes }
}

export function TimeChoices({
  s,
  selected,
  custom,
  input,
  onChange,
  event = false,
}: {
  s: Messages["calendar"]
  selected: number[]
  custom: string
  input: (v: string) => void
  onChange: (minutes: number[]) => void
  event?: boolean
}) {
  const { times, customTime, max, invalid, minutes } = reminderTimes(selected, custom)
  function add() {
    if (!invalid && custom && !max) {
      onChange(minutes)
      input("")
    }
  }
  return (
    <>
      {" "}
      <div className="alarm-times">
        {times.map((min) => (
          <button
            key={min}
            type="button"
            data-min={min}
            disabled={
              (max || (selected.length === maxAlertTimes - 1 && custom !== "")) &&
              !selected.includes(min)
            }
            aria-pressed={selected.includes(min)}
            onClick={() => {
              if (custom && min === customTime) input("")
              onChange(toggle(selected, min))
            }}
          >
            {event && min === 0 ? s.atStart : s.offset(min)}
            {!presets.includes(min) && <X />}
          </button>
        ))}
      </div>
      <div className="alarm-add-time">
        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          aria-label={s.custom}
          value={custom}
          placeholder={s.custom}
          disabled={max}
          onKeyDown={(e) => {
            if (e.key === "Enter") add()
          }}
          onChange={(e) => input(e.target.value)}
        />
        {s.minutes}
        <button
          type="button"
          className="secondary"
          disabled={!custom || invalid || max}
          onClick={add}
        >
          <Plus />
          {s.addTime}
        </button>
      </div>
    </>
  )
}

const initial: BossAlerts = {
  enabled: true,
  bossIds: [],
  minutes: [5],
  excludedDays: [],
  quiet: [],
  sound: true,
}
type Props = { list: BossCatalog; t: Messages; now: number }

export const AlertSettings = memo(function AlertSettings({ list, t, now }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [saved, setSaved] = useState<BossAlerts | null>()
  const [draft, set] = useState(initial)
  const [session, resetDialog] = useState(0)
  const [scope, focusBoss] = useState<string>()
  const [busy, wait] = useState(false)
  const [error, report] = useState(false)
  const [custom, input] = useState("")
  const s = t.calendar
  const choices = alertBosses(list.bosses, now)
  const ids = choices.map((b) => b.id)
  const selected = draft.bossIds.filter((id) => ids.includes(id))
  const all = ids.length > 0 && selected.length === ids.length
  const target = scope && selected.includes(scope) ? scope : undefined
  const rule = draft.overrides?.find((o) => o.id === target)
  const currentMinutes = rule?.minutes ?? draft.minutes
  const { invalid, minutes } = reminderTimes(currentMinutes, custom)
  const mute = rule?.mute ?? draft
  function withRule(patch: Partial<BossOverride>): BossAlerts {
    if (!target) return draft
    const next = { id: target, ...rule, ...patch }
    const overrides = (draft.overrides ?? []).filter((o) => o.id !== target)
    if (next.minutes || next.mute)
      overrides.push({
        id: target,
        ...(next.minutes ? { minutes: next.minutes } : {}),
        ...(next.mute ? { mute: next.mute } : {}),
      })
    return { ...draft, overrides }
  }
  const applied = target
    ? minutes === currentMinutes
      ? draft
      : withRule({ minutes })
    : { ...draft, minutes }
  const candidate = {
    ...applied,
    bossIds: selected,
    overrides: applied.overrides?.filter((o) => selected.includes(o.id)) ?? [],
  }
  const problem = invalid
    ? s.inputError
    : !minutes.length && (target || draft.enabled)
      ? s.missingTime
      : muteProblem(mute, s)
  const ready = !problem && validBossAlerts(candidate)
  const message = error
    ? t.settings.problem
    : problem || (draft.enabled && !selected.length ? s.choose : !ready ? s.hoursError : "")
  function updateRule(patch: Partial<BossOverride>) {
    edit(withRule(patch))
  }
  function switchScope(id?: string, ids = selected) {
    if (problem && (!target || ids.includes(target))) return
    edit({ ...applied, bossIds: ids })
    input("")
    focusBoss(id)
    dialog.current?.querySelector(".alarm-columns")?.scrollTo(0, 0)
  }
  useEffect(() => {
    void window.portraits
      .getAlerts()
      .then(setSaved)
      .catch(() => report(true))
  }, [])
  function show() {
    resetDialog((n) => n + 1)
    set(saved ?? initial)
    focusBoss(undefined)
    input("")
    report(false)
    dialog.current?.showModal()
    dialog.current?.querySelector(".alarm-columns")?.scrollTo(0, 0)
  }
  function edit(patch: Partial<BossAlerts>) {
    report(false)
    set({ ...draft, ...patch })
  }
  async function commit() {
    if (!ready || busy) return
    wait(true)
    try {
      if (!(await window.portraits.saveAlerts(candidate))) return report(true)
      setSaved(candidate)
      dialog.current?.close()
    } catch {
      report(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <button
        className="secondary alarm-trigger"
        type="button"
        onClick={show}
        data-enabled={!!saved?.enabled}
        disabled={saved === undefined && !error}
      >
        {saved?.enabled ? <BellRing /> : <Bell />}
        {s.configure}
      </button>
      <dialog
        ref={dialog}
        className="boss-alerts"
        aria-labelledby="alerts-title"
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
      >
        <div className="settings-head">
          <h2 id="alerts-title">{s.configure}</h2>
          <label className="alarm-enable">
            <input
              type="checkbox"
              role="switch"
              aria-checked={draft.enabled}
              checked={draft.enabled}
              onChange={(e) => edit({ enabled: e.target.checked })}
            />
            {s.enabled}
          </label>
          <button
            type="button"
            aria-label={t.organize.close}
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <div className="alarm-columns">
          <section>
            <div className="alarm-line">
              <h3>
                {s.bosses}{" "}
                <small>
                  {selected.length} / {ids.length}
                </small>
              </h3>
              <button
                type="button"
                className="text-action select-bosses"
                onClick={() => switchScope(undefined, all ? [] : ids)}
              >
                {all ? s.clearAll : s.selectAll}
              </button>
            </div>
            <div className="alarm-bosses">
              {choices.map((b) => {
                const chosen = selected.includes(b.id)
                const active = target === b.id
                const individual = draft.overrides?.some((o) => o.id === b.id)
                const label = s.customizeBoss(bossName(list.i18n, b.id, t.labels.boss))
                return (
                  <div className="boss-choice" key={b.id} data-focused={active || undefined}>
                    <button
                      type="button"
                      data-boss={b.id}
                      aria-pressed={chosen}
                      onClick={() =>
                        active
                          ? switchScope(undefined, toggle(selected, b.id))
                          : edit({ bossIds: toggle(selected, b.id) })
                      }
                    >
                      <BossIcon id={b.id} />
                      <span>
                        {bossName(list.i18n, b.id, t.labels.boss)}
                        {b.start && <small>{t.bosses.categories.event}</small>}
                      </span>
                      {chosen && <Check />}
                    </button>
                    {chosen && (
                      <button
                        type="button"
                        className="tune-boss"
                        aria-label={label}
                        title={label}
                        data-override={individual || undefined}
                        data-tune={b.id}
                        aria-expanded={active}
                        onClick={() => switchScope(active ? undefined : b.id)}
                      >
                        <SlidersHorizontal />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
          <section>
            <div className="alarm-line scope-title">
              {target ? (
                <>
                  <button
                    type="button"
                    className="scope-back"
                    onClick={() => switchScope()}
                    aria-label={s.shared}
                  >
                    <ArrowLeft />
                  </button>
                  <h3>{s.customizeBoss(bossName(list.i18n, target, t.labels.boss))}</h3>
                </>
              ) : (
                <h3>{s.shared}</h3>
              )}
            </div>
            <div className="alarm-line">
              <strong>{s.timing}</strong>
              {rule?.minutes && (
                <button
                  type="button"
                  className="text-action reset-timing"
                  onClick={() => {
                    input("")
                    updateRule({ minutes: undefined })
                  }}
                >
                  {s.resetTiming}
                </button>
              )}
            </div>
            <TimeChoices
              s={s}
              selected={currentMinutes}
              custom={custom}
              input={input}
              onChange={(minutes) => (target ? updateRule({ minutes }) : edit({ minutes }))}
            />
            <div className="alarm-line alarm-mute">
              <h3>{s.exclusions}</h3>
              {target ? (
                <label>
                  <input
                    type="checkbox"
                    checked={!rule?.mute}
                    onChange={(e) =>
                      updateRule({
                        mute: e.target.checked
                          ? undefined
                          : { excludedDays: draft.excludedDays, quiet: draft.quiet },
                      })
                    }
                  />
                  {s.useShared}
                </label>
              ) : (
                <small>{s.clock}</small>
              )}
            </div>
            {(!target || rule?.mute) && (
              <MuteControls
                key={`${session}:${target ?? "global"}`}
                s={s}
                rules={mute}
                change={(rules) => (target ? updateRule({ mute: rules }) : edit(rules))}
              />
            )}
          </section>
        </div>
        <div className="alarm-footer">
          <label>
            <input
              type="checkbox"
              checked={draft.sound}
              onChange={(e) => edit({ sound: e.target.checked })}
            />
            {s.commonSound}
          </label>
          <span role="status">{message}</span>
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
            {t.organize.cancel}
          </button>
          <button type="button" className="primary" disabled={!ready || busy} onClick={commit}>
            {t.organize.save}
          </button>
        </div>
      </dialog>
    </>
  )
})
