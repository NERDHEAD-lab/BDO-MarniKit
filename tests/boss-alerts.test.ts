import assert from "node:assert/strict"
import test from "node:test"
import {
  alertBosses,
  alertClock,
  type Boss,
  type BossAlerts,
  dueBossAlerts,
  includedBosses,
  quietAt,
  validBossAlerts,
  withoutReplacementAlerts,
} from "@marnikit/portraits"

const config: BossAlerts = {
  enabled: true,
  bossIds: ["uturi", "nouver"],
  minutes: [0, 5, 15],
  sound: true,
  quiet: [],
  excludedDays: [],
}
const stamp = (value: string) => Date.parse(`${value}+09:00`)
const at = (time: string) => stamp(`2026-12-31T${time}`)

test("valid subscriptions require opt-in and bounded distinct choices", () => {
  assert(validBossAlerts(config))
  assert(validBossAlerts({ ...config, enabled: false, bossIds: [], minutes: [] }))
  for (const change of [
    { bossIds: [] },
    { bossIds: ["../file"] },
    { bossIds: ["uturi", "uturi"] },
    { minutes: [1, 1] },
    { minutes: [] },
    { minutes: [-1] },
    { minutes: [1.5] },
    { minutes: [1441] },
    { minutes: Array.from({ length: 25 }, (_, i) => i) },
    { quiet: [{ start: "07:00", end: "07:00" }] },
    { quiet: [{ start: "25:00", end: "13:30" }] },
    { quiet: [null] },
    { excludedDays: [0, 1, 2, 3, 4, 5, 6] },
    { excludedDays: [7] },
    { command: "file" },
  ])
    assert(!validBossAlerts({ ...config, ...change }))
  assert.deepEqual(dueBossAlerts(includedBosses, { ...config, enabled: false }, at("19:55")), [])
})

test("one reminder per selected simultaneous group and offset, never late catch-up", () => {
  for (const [time, before] of [
    ["19:45", 15],
    ["19:55:59", 5],
    ["20:00", 0],
  ] as const) {
    const slots = dueBossAlerts(includedBosses, config, at(time))
    assert.deepEqual(
      slots.map((s) => [alertClock(s.at), s.before, s.bosses.map((b) => b.id)]),
      [["20:00", before, ["nouver", "uturi"]]],
    )
  }
  assert.deepEqual(dueBossAlerts(includedBosses, config, at("19:56")), [])
})

test("a replacement has no alarm, even in subscriptions saved by an earlier version", () => {
  const now = at("19:55")
  const ids = alertBosses(includedBosses, now).map((b) => b.id)
  assert(!ids.includes("blackPhoenix"))
  for (const id of ["sangoon", "goldenPig", "uturi", "bulgasal"]) assert(ids.includes(id))
  const old = { ...config, bossIds: ["blackPhoenix"] }
  assert.deepEqual(dueBossAlerts(includedBosses, old, now), [])
  assert.deepEqual(withoutReplacementAlerts(includedBosses, old), {
    ...old,
    enabled: false,
    bossIds: [],
  })
  const mixed = { ...config, bossIds: ["blackPhoenix", "uturi"] }
  assert.deepEqual(withoutReplacementAlerts(includedBosses, mixed), {
    ...config,
    bossIds: ["uturi"],
  })
  const due = dueBossAlerts(includedBosses, mixed, now)
  assert.equal(due.length, 1)
  assert.deepEqual(
    due[0]?.bosses.map((b) => b.id),
    ["uturi"],
  )
})

test("quiet hours are KST, inclusive start and exclusive end across midnight", () => {
  const prefs = {
    ...config,
    quiet: [
      { start: "23:00", end: "07:00" },
      { start: "12:00", end: "12:30" },
    ],
  }
  for (const time of ["23:00", "23:59", "00:00", "06:59", "12:00", "12:29"])
    assert(quietAt(prefs, at(time)))
  for (const time of ["07:00", "12:30", "22:59"]) assert(!quietAt(prefs, at(time)))
})

test("Sunday notifications for a Monday spawn follow the day of delivery", () => {
  const monday: Boss[] = [{ id: "monday", schedule: [{ days: ["mon"], times: ["00:05"] }] }]
  const prefs = { ...config, bossIds: ["monday"], minutes: [0, 10, 1440] }
  const sunday = stamp("2027-01-03T23:55")
  const due = (time: number, excludedDays: number[] = []) =>
    dueBossAlerts(monday, { ...prefs, excludedDays }, time)
  assert.equal(due(sunday, [0])[0]?.before, 10)
  assert.deepEqual(due(sunday, [6]), [])
  assert.equal(due(stamp("2027-01-03T00:05"))[0]?.before, 1440)
  assert.equal(due(stamp("2027-01-04T00:05"), [6])[0]?.before, 0)
  assert.deepEqual(
    dueBossAlerts(monday, { ...prefs, quiet: [{ start: "23:00", end: "01:00" }] }, sunday),
    [],
  )
})

test("event subscriptions expire with the catalog, including an offset before start", () => {
  const catalog: Boss[] = [
    {
      id: "event",
      start: "2026-12-31T20:00+09:00",
      end: "2026-12-31T20:10+09:00",
      schedule: [{ days: ["thu"], times: ["20:00", "20:10"] }],
    },
    { id: "retired", retired: true },
    { id: "unscheduled" },
  ]
  const prefs = { ...config, bossIds: ["event"] }
  assert.deepEqual(
    alertBosses(catalog, at("19:00")).map((b) => b.id),
    ["event"],
  )
  assert.equal(dueBossAlerts(catalog, prefs, at("19:55")).length, 1)
  assert.equal(dueBossAlerts(catalog, prefs, at("20:05")).length, 0)
  assert.deepEqual(alertBosses(catalog, at("20:10")), [])
})

test("quiet ranges start only on their selected weekdays and cross the Sunday boundary", () => {
  const prefs = {
    ...config,
    quiet: [
      { days: [6, 3], start: "23:00", end: "07:00" },
      { days: [1], start: "12:00", end: "13:00" },
    ],
  }
  assert(validBossAlerts(prefs))
  for (const t of ["2027-01-03T23:00", "2027-01-04T06:59", "2027-01-05T12:30"])
    assert(quietAt(prefs, stamp(t)), t)
  for (const t of ["2027-01-03T00:30", "2027-01-04T07:00", "2027-01-04T12:30", "2027-01-05T13:00"])
    assert(!quietAt(prefs, stamp(t)), t)
  for (const days of [[], [0, 0], [7]])
    assert(!validBossAlerts({ ...prefs, quiet: [{ days, start: "12:00", end: "13:00" }] }))
})

test("an individual boss can inherit mute rules or replace them without changing a concurrent boss", () => {
  const prefs = {
    ...config,
    minutes: [5],
    quiet: [{ days: [3], start: "19:00", end: "20:00" }],
    overrides: [{ id: "uturi", minutes: [10] }],
  }
  assert(validBossAlerts(prefs))
  assert.deepEqual(dueBossAlerts(includedBosses, prefs, at("19:50")), [])
  const separate = {
    ...prefs,
    overrides: [{ id: "uturi", minutes: [10], mute: { excludedDays: [], quiet: [] } }],
  }
  assert(validBossAlerts(separate))
  assert.deepEqual(
    dueBossAlerts(includedBosses, separate, at("19:50"))[0]?.bosses.map((b) => b.id),
    ["uturi"],
  )
  assert.deepEqual(
    dueBossAlerts(includedBosses, { ...separate, quiet: [] }, at("19:55"))[0]?.bosses.map(
      (b) => b.id,
    ),
    ["nouver"],
  )
  for (const overrides of [
    [{ id: "unknown", minutes: [5] }],
    [{ id: "uturi", minutes: [] }],
    [...prefs.overrides, ...prefs.overrides],
  ])
    assert(!validBossAlerts({ ...prefs, overrides }))
})
