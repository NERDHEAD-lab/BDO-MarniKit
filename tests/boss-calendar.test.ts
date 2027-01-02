import assert from "node:assert/strict"
import test from "node:test"
import { adjacentSpawns, calendarWeek, includedBosses } from "@marnikit/portraits"

test("a week spans Monday to Sunday in Korea and only includes event slots on eligible dates", () => {
  const lastSunday = Date.parse("2026-12-27T14:59:59Z")
  const week = calendarWeek(includedBosses, lastSunday)
  assert.equal(week.days[0]?.date, Date.parse("2026-12-21T00:00+09:00"))
  const next = calendarWeek(includedBosses, lastSunday + 1000)
  assert.equal(next.days[6]?.date, Date.parse("2027-01-03T00:00+09:00"))
  assert.deepEqual(
    next.days.map((day) => day.slots.get(12 * 3600000)?.bosses[0]?.id ?? null),
    ["kr-125c-10zg-122p-13f4", "kr-125c-10zg-122p-13f4", null, null, null, null, null],
  )
  assert(!next.times.includes((17 * 60 + 25) * 60000))
})

test("the next slot rolls past midnight and at the spawn instant without double counting", () => {
  const at = Date.parse("2027-01-03T00:15+09:00")
  const before = adjacentSpawns(includedBosses, at - 1)
  assert.equal(before.previous?.at, Date.parse("2027-01-02T19:30+09:00"))
  assert.equal(before.next?.at, at)
  assert.deepEqual(
    before.next?.bosses.map((b) => b.id),
    ["garmoth"],
  )
  const after = adjacentSpawns(includedBosses, at)
  assert.equal(after.previous?.at, at)
  assert.deepEqual(
    after.next?.bosses.map((b) => b.id),
    ["nouver", "sangoon"],
  )
  assert.equal(after.next?.at, Date.parse("2027-01-03T02:00+09:00"))
  assert.equal(adjacentSpawns([], at).next, undefined)
})

test("event-only catalogs can have a longer break than a week", () => {
  const events = includedBosses.filter((b) => b.start && b.schedule?.length)
  const first = adjacentSpawns(events, Date.parse("2026-12-01T17:00+09:00"))
  assert.equal(first.next?.at, Date.parse("2026-12-16T12:00+09:00"))
  const last = adjacentSpawns(events, Date.parse("2027-01-15T17:00+09:00"))
  assert.equal(last.previous?.at, Date.parse("2026-12-29T23:25+09:00"))
  assert.equal(last.next, undefined)
})
