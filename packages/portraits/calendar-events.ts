import { type MuteRules, maxAlertTimes, quietAt, validMute } from "./boss-alerts.ts"
import { dayMs, koreanDay, koreanMonday } from "./bosses.ts"

// Dates and clocks are Korean server time. An empty days list is a one-off event.
export interface CalendarEvent {
  id: string
  title: string
  date: string
  time: string
  days: number[]
  minutes: number[]
  sound?: boolean
  mute?: MuteRules
}

export const maxEvents = 256
export const maxEventTitle = 60
export const serverDate = (at: number) =>
  new Date(koreanDay(at) + dayMs / 2).toISOString().slice(0, 10)
export const serverWeekday = (at: number) => (koreanDay(at) - koreanMonday(at)) / dayMs
export const eventStart = (event: CalendarEvent) =>
  Date.parse(`${event.date}T${event.time}:00+09:00`)

function integers(input: unknown, limit: number, max: number) {
  return (
    Array.isArray(input) &&
    input.length <= limit &&
    new Set(input).size === input.length &&
    Array.from(input).every((n) => Number.isInteger(n) && n >= 0 && n <= max)
  )
}
export function validCalendarEvent(value: unknown): value is CalendarEvent {
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).some(
      (key) => !["id", "title", "date", "time", "days", "minutes", "sound", "mute"].includes(key),
    )
  )
    return false
  const event = value as CalendarEvent
  const { id, title, date, time, days, minutes } = event
  if (
    (event.sound !== undefined && typeof event.sound !== "boolean") ||
    (event.mute !== undefined &&
      (!event.mute ||
        Object.keys(event.mute).length !== 2 ||
        !validMute(event.mute) ||
        event.mute.excludedDays.length === 7)) ||
    typeof id !== "string" ||
    !/^[a-z0-9_-]{1,64}$/i.test(id) ||
    typeof title !== "string" ||
    !title ||
    title !== title.trim() ||
    title.length > maxEventTitle ||
    /\p{Cc}/u.test(title) ||
    typeof date !== "string" ||
    !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) ||
    typeof time !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    return false
  const at = eventStart(event)
  return (
    Number.isFinite(at) &&
    serverDate(at) === date &&
    integers(days, 7, 6) &&
    integers(minutes, maxAlertTimes, 1440)
  )
}

export function validCalendarEvents(input: unknown): input is CalendarEvent[] {
  return (
    Array.isArray(input) &&
    input.length <= maxEvents &&
    Array.from(input).every(validCalendarEvent) &&
    new Set(input.map((e) => e.id)).size === input.length
  )
}

// First valid occurrence at or after the supplied instant, including a future start date.
export function eventOccurrence(event: CalendarEvent, from: number) {
  const first = eventStart(event)
  if (!event.days.length) return first >= from ? first : undefined
  const at = first + Math.max(0, Math.ceil((from - first) / dayMs)) * dayMs
  const weekday = serverWeekday(at)
  return at + Math.min(...event.days.map((day) => (day - weekday + 7) % 7)) * dayMs
}

export function eventsOn(events: CalendarEvent[], at: number) {
  const day = koreanDay(at)
  return events.flatMap((event) => {
    const start = eventOccurrence(event, day)
    return start !== undefined && start < day + dayMs ? [{ at: start, event }] : []
  })
}

export function dueCalendarAlerts(events: CalendarEvent[], now: number) {
  const minute = Math.floor(now / 60_000) * 60_000
  // A reminder 24 hours early can coincide with the start of today's recurring event.
  return [...eventsOn(events, minute), ...eventsOn(events, minute + dayMs)].flatMap(
    ({ event, at }) => {
      const before = (at - minute) / 60_000
      return event.minutes.includes(before) && (!event.mute || !quietAt(event.mute, minute))
        ? [{ event, at, before, key: `${event.id}:${at}:${before}` }]
        : []
    },
  )
}
