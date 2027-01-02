import type { Messages } from "@marnikit/i18n"
import {
  alertClock,
  type CalendarEvent,
  eventOccurrence,
  maxEvents,
  maxEventTitle,
  serverDate,
  serverWeekday,
  validCalendarEvent,
} from "@marnikit/portraits"
import { Bell, BellOff, ChevronRight, Plus, Trash2, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { reminderTimes, TimeChoices } from "./boss-alerts"
import { ClockInput, MuteControls, muteProblem } from "./mute-controls"
import "./calendar-events.css"

export type EventView = { list: true } | { at: number } | { event: CalendarEvent }
type Props = {
  t: Messages
  view: EventView
  events: CalendarEvent[]
  show: (view?: EventView) => void
  saved: (events: CalendarEvent[], at?: number) => void
}

export function EventDialog(props: Props) {
  const { t, events, view, show } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, wait] = useState(false)
  const s = t.calendar
  useEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    return () => modal?.close()
  }, [])
  const editing = "event" in view ? view.event : undefined
  const title =
    "list" in view
      ? s.myEvents
      : editing
        ? editing.days.length
          ? s.series
          : s.editEvent
        : s.addEvent
  return (
    <dialog
      className="event-dialog boss-alerts"
      ref={dialog}
      aria-labelledby="event-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) show()
      }}
    >
      <div className="settings-head">
        <h2 id="event-title">{title}</h2>
        <button type="button" disabled={busy} onClick={() => show()} aria-label={t.organize.close}>
          <X />
        </button>
      </div>
      {"list" in view ? (
        <>
          <div className="event-list">
            {events.map((event) => (
              <button type="button" key={event.id} onClick={() => show({ event })}>
                {event.minutes.length ? <Bell /> : <BellOff />}
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    {event.days.length
                      ? `${s.weekly} ${event.days.map((day) => s.weekdays[day]).join(", ")}`
                      : event.date}
                    {"  "}
                    {event.time} KST
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
          <div className="alarm-footer">
            <span>{events.length >= maxEvents ? s.full : ""}</span>
            <button
              type="button"
              className="primary"
              disabled={events.length >= maxEvents}
              onClick={() => show({ at: defaultEventTime(Date.now()) })}
            >
              <Plus />
              {s.addEvent}
            </button>
          </div>
        </>
      ) : (
        <EditEvent
          {...props}
          busy={busy}
          wait={wait}
          at={"at" in view ? view.at : 0}
          original={editing}
        />
      )}
    </dialog>
  )
}

export function defaultEventTime(now: number) {
  return (Math.floor(now / 1_800_000) + 1) * 1_800_000
}

function EditEvent({
  t,
  events,
  at,
  original,
  busy,
  wait,
  show,
  saved,
}: Props & {
  at: number
  original?: CalendarEvent
  busy: boolean
  wait: (value: boolean) => void
}) {
  const s = t.calendar
  const [draft, set] = useState<CalendarEvent>(
    () =>
      original ?? {
        id: crypto.randomUUID(),
        title: "",
        date: serverDate(at),
        time: alertClock(at),
        minutes: [5],
        days: [],
      },
  )
  const [weekly, repeat] = useState(!!draft.days.length)
  const [enabled, notify] = useState(!original || !!original.minutes.length)
  const [custom, input] = useState("")
  const [error, report] = useState(false)
  const [confirm, ask] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  useEffect(() => {
    title.current?.focus()
  }, [])
  const { minutes, invalid } = reminderTimes(draft.minutes, custom)
  const candidate = {
    ...draft,
    title: draft.title.trim(),
    minutes: enabled ? minutes : [],
    days: weekly ? draft.days : [],
  }
  const valid = validCalendarEvent(candidate)
  const mute = draft.mute ?? { excludedDays: [], quiet: [] }
  const rulesError = muteProblem(mute, s)
  const problem = rulesError
    ? rulesError
    : weekly && !draft.days.length
      ? s.missingDay
      : enabled && invalid
        ? s.inputError
        : enabled && !minutes.length
          ? s.missingTime
          : !weekly && valid && eventOccurrence(candidate, Date.now() + 1) === undefined
            ? s.past
            : ""
  function edit(patch: Partial<CalendarEvent>) {
    ask(false)
    report(false)
    set({ ...draft, ...patch })
  }
  async function save(remove = false) {
    if (busy) return
    const nextAt = valid ? eventOccurrence(candidate, Date.now() + 1) : undefined
    if (!remove && (!valid || problem || nextAt === undefined)) return
    const next = remove
      ? events.filter((e) => e.id !== draft.id)
      : original
        ? events.map((e) => (e.id === draft.id ? candidate : e))
        : [...events, candidate]
    wait(true)
    try {
      if (!(await window.portraits.saveEvents(next))) {
        report(true)
        ask(false)
        return
      }
      saved(next, remove ? undefined : nextAt)
    } catch {
      report(true)
      ask(false)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="alarm-columns event-fields">
        <label>
          {s.title}
          <input
            ref={title}
            type="text"
            maxLength={maxEventTitle}
            value={draft.title}
            placeholder={s.example}
            onChange={(e) => edit({ title: e.target.value })}
          />
        </label>
        <div className="event-when">
          <label>
            {weekly ? s.from : s.date}
            <input
              type="date"
              value={draft.date}
              max="9999-12-31"
              onChange={(e) => edit({ date: e.target.value })}
            />
          </label>
          <div className="event-clock">
            {s.timeKst}
            <ClockInput label={s.eventUnit} value={draft.time} change={(time) => edit({ time })} />
          </div>
        </div>
        <div className="repeat-line">
          <span>{s.repeat}</span>
          <div>
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={value === weekly}
                onClick={() => {
                  repeat(value)
                  const start = Date.parse(`${draft.date}T00:00:00+09:00`)
                  edit(
                    value && !draft.days.length && Number.isFinite(start)
                      ? { days: [serverWeekday(start)] }
                      : {},
                  )
                }}
              >
                {value ? s.weekly : s.once}
              </button>
            ))}
          </div>
        </div>
        {weekly && (
          <fieldset className="repeat-days" aria-label={s.days}>
            {s.weekdays.map((day, index) => (
              <button
                type="button"
                key={day}
                aria-pressed={draft.days.includes(index)}
                onClick={() =>
                  edit({
                    days: draft.days.includes(index)
                      ? draft.days.filter((i) => i !== index)
                      : [...draft.days, index].sort(),
                  })
                }
              >
                {day}
              </button>
            ))}
          </fieldset>
        )}
        <div className="event-notify">
          <div className="event-flags">
            <label className="alarm-enable">
              <input
                type="checkbox"
                role="switch"
                aria-checked={enabled}
                checked={enabled}
                onChange={(e) => {
                  notify(e.target.checked)
                  edit(e.target.checked && !draft.minutes.length ? { minutes: [5] } : {})
                }}
              />
              {s.reminders}
            </label>
            {enabled && (
              <label>
                <input
                  type="checkbox"
                  checked={draft.sound ?? true}
                  onChange={(e) => edit({ sound: e.target.checked })}
                />
                {t.settings.sound}
              </label>
            )}
          </div>
          {enabled && (
            <TimeChoices
              event
              s={s}
              selected={draft.minutes}
              custom={custom}
              input={(v) => {
                ask(false)
                input(v)
              }}
              onChange={(minutes) => edit({ minutes })}
            />
          )}
          {(enabled || rulesError) && (
            <details className="event-mute">
              <summary>
                {s.exclusions}
                {mute.quiet.length + mute.excludedDays.length > 0 && (
                  <span>{mute.quiet.length + mute.excludedDays.length}</span>
                )}
              </summary>
              <MuteControls s={s} rules={mute} change={(value) => edit({ mute: value })} />
            </details>
          )}
        </div>
      </div>
      <div className="alarm-footer">
        {original && !confirm && (
          <button
            className="remove-event"
            type="button"
            disabled={busy}
            onClick={() => ask(true)}
            aria-label={original.days.length ? s.removeSeries : s.remove}
          >
            <Trash2 />
            {s.remove}
          </button>
        )}
        <span role="status">
          {confirm
            ? original?.days.length
              ? s.confirmSeries
              : s.confirmDelete
            : error
              ? t.settings.problem
              : problem}
        </span>
        <button type="button" disabled={busy} onClick={() => (confirm ? ask(false) : show())}>
          {t.organize.cancel}
        </button>
        {confirm ? (
          <button
            type="button"
            className="confirm-event"
            disabled={busy}
            onClick={() => save(true)}
          >
            {s.remove}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !valid || !!problem}
            className="primary"
            onClick={() => save()}
          >
            {t.organize.save}
          </button>
        )}
      </div>
    </>
  )
}
