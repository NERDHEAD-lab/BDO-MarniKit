import assert from "node:assert/strict"
import test from "node:test"
import {
  adjacentCalendar,
  type CalendarEvent,
  calendarWeek,
  dueCalendarAlerts,
  includedBosses,
  validCalendarEvents,
} from "@marnikit/portraits"

const raid: CalendarEvent = {
  id: "raid",
  title: "길드 레이드",
  date: "2026-12-31",
  time: "20:00",
  days: [0, 3],
  minutes: [0, 15],
}
const once: CalendarEvent = { ...raid, id: "arena", title: "푸전", days: [] }

test("a one-off and recurring raid share the actual boss slot without becoming boss subscriptions", () => {
  const at = Date.parse("2026-12-31T11:00:00Z")
  const events = [raid, once]
  const { days } = calendarWeek(includedBosses, at, events)
  assert.deepEqual(days[3]?.slots.get(72_000_000)?.events, events)
  assert.deepEqual(days[0]?.slots.get(72_000_000)?.events ?? [], [])
  const live = adjacentCalendar(includedBosses, events, at - 1)
  assert.deepEqual(
    live.next?.bosses.map((b) => b.id),
    ["nouver", "uturi"],
  )
  assert.deepEqual(live.next?.events, events)
  const after = adjacentCalendar([], events, at)
  assert.equal(after.previous, at)
  assert.equal(after.next?.at, Date.parse("2027-01-04T20:00+09:00"))
  assert.deepEqual(after.next?.events, [raid])
  assert.equal(adjacentCalendar([], [once], Date.parse("2026-10-01T00:00Z")).next?.at, at)
})

test("Monday reminders can be due Sunday and a full day early alongside a current occurrence", () => {
  const midnight = {
    ...raid,
    date: "2027-01-03",
    time: "00:05",
    days: [0, 6],
    minutes: [0, 10, 1440],
  }
  const alerts = (time: string) => dueCalendarAlerts([midnight], Date.parse(`${time}+09:00`))
  assert.deepEqual(
    alerts("2027-01-03T23:55:30").map((x) => x.before),
    [10],
  )
  assert.deepEqual(
    alerts("2027-01-03T00:05").map((x) => x.before),
    [0, 1440],
  )
  assert.deepEqual(alerts("2027-01-03T23:56"), [])
  const silent = {
    ...midnight,
    mute: { excludedDays: [], quiet: [{ days: [6], start: "23:50", end: "01:00" }] },
  }
  assert.deepEqual(dueCalendarAlerts([silent], Date.parse("2027-01-04T00:05+09:00")), [])
  assert.deepEqual(dueCalendarAlerts([silent], Date.parse("2027-01-03T23:55+09:00")), [])
  assert.deepEqual(
    dueCalendarAlerts([{ ...once, minutes: [] }], Date.parse("2026-12-31T20:00+09:00")),
    [],
  )
})

test("invalid dates, clock values, duplicate identifiers and invalid reminders cannot replace the saved list", () => {
  assert(validCalendarEvents([raid, once]))
  assert(!validCalendarEvents([raid, raid]))
  for (const patch of [
    { date: "2027-02-29" },
    { time: "24:00" },
    { title: " " },
    { title: "a\nb" },
    { days: [-1] },
    { days: [1, 1] },
    { minutes: [1441] },
    { minutes: [0, 0] },
  ]) {
    assert(!validCalendarEvents([{ ...raid, ...patch }]))
  }
})
