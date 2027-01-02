import type { Messages } from "@marnikit/i18n"
import {
  adjacentCalendar,
  type Boss,
  type BossCatalog,
  type BossSpawn,
  bossName,
  type CalendarEvent,
  calendarWeek,
  dayMs,
  koreanDay,
  koreanMonday,
  maxEvents,
  serverDate,
} from "@marnikit/portraits"
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  List,
  Plus,
} from "lucide-react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import { AlertSettings } from "./boss-alerts"
import { BossIcon } from "./boss-icon"
import { defaultEventTime, EventDialog, type EventView } from "./calendar-events"
import "./boss-calendar.css"

const pad = (value: number) => String(value).padStart(2, "0")
function clock(ms: number, seconds = false) {
  const time = Math.floor(ms / 1000)
  return [Math.floor(time / 3600), Math.floor(time / 60) % 60, ...(seconds ? [time % 60] : [])]
    .map(pad)
    .join(":")
}
const hour = (at: number) => clock(at - koreanDay(at))

function useClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const id = setInterval(refresh, 1000)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])
  return now
}

type Name = (boss: Boss) => string

function SpawnNames({ slot, name }: { slot: BossSpawn; name: Name }) {
  return (
    <div className="spawn-names" title={slot.bosses.map(name).join(", ")}>
      {slot.bosses.map((boss) => (
        <span key={boss.id} className="spawn-name">
          <BossIcon id={boss.id} />
          <span>{name(boss)}</span>
        </span>
      ))}
    </div>
  )
}

export function BossCalendar({ list, t }: { list: BossCatalog; t: Messages }) {
  const now = useClock()
  const today = koreanDay(now)
  const elapsed = now - today
  const [chosen, setWeek] = useState<number>()
  const current = koreanMonday(now)
  const monday = chosen ?? current
  const [events, setEvents] = useState<CalendarEvent[]>()
  const [failed, fail] = useState(false)
  const [view, show] = useState<EventView>()
  const grid = useRef<HTMLDivElement>(null)
  const scrollTarget = useRef<number>(undefined)
  useEffect(() => {
    void window.portraits
      .getEvents()
      .then(setEvents)
      .catch(() => fail(true))
  }, [])
  const { days, times } = useMemo(
    () => calendarWeek(list.bosses, monday, events),
    [list, monday, events],
  )
  useEffect(() => {
    if (scrollTarget.current !== undefined) {
      grid.current
        ?.querySelector(`[data-at="${scrollTarget.current}"]`)
        ?.scrollIntoView({ block: "center" })
      scrollTarget.current = undefined
    }
  })
  const canAdd = events !== undefined && events.length < maxEvents
  const addAt = monday > current ? monday + 20 * 3_600_000 : defaultEventTime(now)
  const minute = Math.floor(now / 60_000) * 60_000
  const { previous, next } = useMemo(
    () => adjacentCalendar(list.bosses, events ?? [], minute),
    [list, events, minute],
  )
  const text = t.calendar
  const lang = t.labels.boss
  const name: Name = (b) => bossName(list.i18n, b.id, lang)
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === "ko" ? "ko-KR" : "en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "Asia/Seoul",
      }),
    [lang],
  )
  const weekLabel = format.formatRange(monday, monday + 6 * dayMs).replace(/\s*~\s*/, " ~ ")
  const rows: (number | null)[] = [...times]
  const index = times.filter((ms) => ms <= elapsed).length
  const start = times[index - 1] ?? 0
  const end = times[index] ?? dayMs
  const fraction = (elapsed - start) / (end - start)
  if (monday === current) rows.splice(index, 0, null)
  const progress = previous !== undefined && next ? (now - previous) / (next.at - previous) : 0
  const nextDay = next && koreanDay(next.at)
  const when =
    nextDay === today
      ? text.today
      : nextDay === today + dayMs
        ? text.tomorrow
        : nextDay !== undefined
          ? format.format(nextDay)
          : ""
  function move(week: number) {
    setWeek(week === current ? undefined : week)
  }
  return (
    <section className="boss-calendar" aria-label={t.sidebar.alarms}>
      <header className="page-header">
        <h1>{t.sidebar.alarms}</h1>
        <span className="server-clock">
          <Clock3 />
          {text.clock} <time>{clock(elapsed, true)}</time>
        </span>
        <AlertSettings list={list} t={t} now={minute} />
        <button
          type="button"
          disabled={!canAdd}
          className="primary event-add"
          onClick={() => show({ at: addAt })}
        >
          <Plus />
          {text.addEvent}
        </button>
      </header>
      <div className="calendar-content">
        {failed && <span role="alert">{t.settings.problem}</span>}
        {next ? (
          <div className="next-spawn">
            <div className="spawn-when">
              <small>{text.next}</small>
              <strong>
                {when} {hour(next.at)}
              </strong>
            </div>
            <div className="spawn-bosses">
              {next.bosses.map((b) => (
                <div key={b.id} className="spawn-feature">
                  <BossIcon id={b.id} />
                  <strong>{name(b)}</strong>
                </div>
              ))}
              {next.events.map((event) => (
                <button
                  type="button"
                  key={event.id}
                  className="spawn-feature personal-feature"
                  title={event.title}
                  onClick={() => show({ event })}
                >
                  <CalendarDays />
                  <strong>{event.title}</strong>
                </button>
              ))}
            </div>
            <div className="spawn-remaining">
              <small>{text.remaining}</small>
              <time role="timer">{clock(Math.ceil((next.at - now) / 1000) * 1000, true)}</time>
            </div>
            {previous !== undefined && (
              <div aria-hidden="true" className="spawn-track">
                <span style={{ width: `${progress * 100}%` }} />
              </div>
            )}
          </div>
        ) : (
          <p>{text.none}</p>
        )}
        <div className="week-toolbar">
          <h2>{weekLabel}</h2>
          {!!events?.length && (
            <button type="button" className="my-events" onClick={() => show({ list: true })}>
              <List />
              {text.myEvents}
            </button>
          )}
          <button type="button" className="secondary" onClick={() => setWeek(undefined)}>
            {text.today}
          </button>
          <button
            type="button"
            aria-label={text.previousWeek}
            onClick={() => move(monday - 7 * dayMs)}
          >
            <ChevronLeft />
          </button>
          <button type="button" aria-label={text.nextWeek} onClick={() => move(monday + 7 * dayMs)}>
            <ChevronRight />
          </button>
        </div>
        {times.length ? (
          <div className="week-grid" ref={grid}>
            <table aria-label={text.week}>
              <thead>
                <tr>
                  <th scope="col">{text.time}</th>
                  {days.map(({ date }, i) => (
                    <th key={date} scope="col" aria-current={date === today ? "date" : undefined}>
                      <span>{text.weekdays[i]}</span>{" "}
                      <b>{new Date(date + dayMs / 2).getUTCDate()}</b>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((ms) =>
                  ms === null ? (
                    <tr
                      key="now"
                      className="calendar-now"
                      style={{ "--line-y": `${15 + 70 * fraction}%` } as CSSProperties}
                    >
                      <th scope="row" aria-label={`${text.current} ${clock(elapsed)}`}>
                        <time>{clock(elapsed)}</time>
                      </th>
                      {days.map(({ date }) => (
                        <td key={date} className={date === today ? "current-day" : undefined}>
                          {date === today && <div className="now-line" />}
                        </td>
                      ))}
                    </tr>
                  ) : (
                    <tr key={ms}>
                      <th scope="row">{clock(ms)}</th>
                      {days.map(({ date, slots }) => {
                        const slot = slots.get(ms)
                        const isNext = slot && slot.at === next?.at
                        return (
                          <td
                            key={date}
                            data-at={date + ms}
                            className={date === today ? "current-day" : undefined}
                            data-past={(monday === current && date + ms <= now) || undefined}
                            data-next={isNext || undefined}
                          >
                            {!!slot?.bosses.length && <SpawnNames slot={slot} name={name} />}
                            {slot?.events.map((event) => (
                              <button
                                key={event.id}
                                type="button"
                                className="personal-slot"
                                title={event.title}
                                onClick={() => show({ event })}
                              >
                                <CalendarDays />
                                <span>{event.title}</span>
                              </button>
                            ))}
                            {!slot && canAdd && date + ms > now && (
                              <button
                                type="button"
                                className="add-here"
                                aria-label={`${text.addEvent} ${serverDate(date)} ${clock(ms)}`}
                                onClick={() => show({ at: date + ms })}
                              >
                                <CalendarPlus />
                              </button>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <p>{text.noSpawns}</p>
        )}
      </div>
      {events && view && (
        <EventDialog
          view={view}
          show={show}
          events={events}
          t={t}
          saved={(updated, at) => {
            setEvents(updated)
            show(undefined)
            if (at !== undefined) {
              scrollTarget.current = at
              move(koreanMonday(at))
            }
          }}
        />
      )}
    </section>
  )
}
