import assert from "node:assert/strict"
import test from "node:test"
import { messages } from "@marnikit/i18n"
import {
  bossAliases,
  bossName,
  bossSpawnsOn,
  catalog,
  includedBosses,
  includedCatalog,
  matchingRules,
  mergeBosses,
  mergeUserTags,
  migrateBosses,
  resolveResources,
  share,
  statusOf,
  tagChoices,
  unpack,
  updateBoss,
  userTag,
  validateBossCatalog,
} from "@marnikit/portraits"
import { bossUrl, fetchBosses } from "@marnikit/portraits/boss-feed"

const gift = includedBosses.find((b) => b.id === "kr-125c-10zg-122p-13f4")
if (!gift) throw Error("Gift Box missing")
const start = Date.parse("2026-12-16T00:00:00Z"),
  end = Date.parse("2026-12-29T20:00:00Z")
test("Gift Box in KST includes start and excludes end, including pack overrides", () => {
  const tag = `boss:${gift.id}`
  const rule = { tag, image: "image" }
  for (const [clock, state] of [
    [start - 1, "upcoming"],
    [start, "active"],
    [end - 1, "active"],
    [end, "ended"],
  ] as const) {
    const tags = catalog(messages.ko.labels, [], includedCatalog, clock)
    assert.equal(tags.get(tag)?.state, state)
    assert.equal(tags.get(tag)?.period, "2026.12.16 09:00 – 2026.12.30 05:00 KST")
    assert.equal(
      resolveResources("boss", [{ kind: "boss", name: "custom", rules: [rule] }], tags).rules
        .length,
      state === "active" ? 1 : 0,
    )
  }
  assert.equal(catalog(messages.en.labels).get(tag)?.title, "Gift Box")
})
test("manual dispatch is idempotent, accepts permanent names and reschedules a returning event", () => {
  const a = updateBoss(includedCatalog, { name: "시험 보스" })
  const last = a.bosses.at(-1)
  assert(last)
  assert.equal(statusOf(last, end), "permanent")
  assert.deepEqual(updateBoss(a, { name: "시험보스" }), a)
  const event = { name: "선물 상자", start: "2027-12-15 09:00", end: "2027-12-31 05:00" }
  const b = updateBoss(a, event)
  assert.equal(b.bosses.find((row) => row.id === gift.id)?.start, "2027-12-15T09:00:00+09:00")
  assert.equal(b.bosses.length, a.bosses.length)
  assert.deepEqual(updateBoss(b, event), b)
  for (const bad of [
    { name: "" },
    { name: "x", start: "2027-01-01" },
    { name: "x", end: event.end },
    { ...event, end: event.start },
    { ...event, start: "2027-02-29" },
    { ...event, start: "2027-12-12 25:30" },
    { name: "선물상자" },
    { ...event, name: "카란다" },
    { name: "x", source: "file:///unsafe" },
  ])
    assert.throws(() => updateBoss(a, bad))
  assert.throws(() => validateBossCatalog({ ...a, bosses: [...a.bosses, ...a.bosses] }))
})
test("old custom boss packs reuse the same ID across languages", () => {
  const ko = catalog(messages.ko.labels),
    en = catalog(messages.en.labels)
  for (const [old, key] of [
    ["귄트", "quint"],
    ["진흙", "mudster"],
    ["베그", "begg"],
    ["선물 상자", gift.id],
  ] as const) {
    const t = userTag("boss", old)
    const packed = share(
      { name: "test", kind: "boss", rules: [{ tag: t.id, image: "data:image/png;base64,AAAA" }] },
      [t],
    )
    const result = unpack(packed, en, ko)
    assert.equal(result.preset.rules[0]?.tag, `boss:${key}`)
    assert.deepEqual(result.additions, [])
  }
})
test("Pages requires matching boss IDs in both translations before replacing the catalog", async () => {
  const list = updateBoss(includedCatalog, { name: "새 우두머리", en: "New Boss" })
  const files = {
    [bossUrl]: list.bosses,
    [new URL("i18n/ko.json", bossUrl).href]: list.i18n.ko,
    [new URL("i18n/en.json", bossUrl).href]: list.i18n.en,
  }
  const fetched = await fetchBosses(async (url, init) => {
    assert.equal(init?.redirect, "error")
    assert.equal(init?.credentials, "omit")
    assert(Object.hasOwn(files, String(url)))
    return Response.json(files[String(url)])
  })
  assert.deepEqual(fetched, list)
  assert.deepEqual(mergeBosses(includedCatalog, list), list)
  assert.throws(() =>
    mergeBosses({
      ...list,
      i18n: { ...list.i18n, ko: { ...list.i18n.ko, karanda: { name: "변경" } } },
    }),
  )
  for (const data of [
    Response.json(includedCatalog.i18n.en),
    Response.json({ ...list.i18n.en, karanda: { name: "Kzarka" } }),
    Response.json({ ...list.i18n.en, karanda: { name: "" } }),
    new Response("<html>"),
    new Response(JSON.stringify(list.i18n.en).padEnd(256 * 1024 + 1), {
      headers: { "content-type": "application/json" },
    }),
  ])
    await assert.rejects(
      fetchBosses(async (url) =>
        String(url).endsWith("/en.json") ? data : Response.json(files[String(url)]),
      ),
    )
})

test("offline names and aliases migrate by ID, with Korean fallback until an English name is known", () => {
  const old = migrateBosses([
    {
      id: "localBoss",
      ko: "작은 우두머리",
      en: "작은 우두머리",
      aliases: ["작은이"],
      categories: ["field"],
    },
  ])
  assert.deepEqual(old.bosses, [{ id: "localBoss", categories: ["field"] }])
  assert.equal(catalog(messages.en.labels, [], old).get("boss:localBoss")?.title, "작은 우두머리")
  const next = updateBoss(old, { id: "localBoss", name: "작은이", en: "Little Boss" })
  assert.deepEqual(next.bosses, old.bosses)
  assert.equal(catalog(messages.en.labels, [], next).get("boss:localBoss")?.title, "Little Boss")
  assert.equal(catalog(messages.ko.labels, [], next).get("boss:localBoss")?.title, "작은 우두머리")
  assert.throws(() => updateBoss(old, { id: "wrong", name: "작은이" }))
  assert.throws(() => validateBossCatalog({ ...next, bosses: [{ id: "localBoss", ko: "중복" }] }))
  assert.throws(() =>
    validateBossCatalog({
      ...next,
      i18n: { ...next.i18n, en: { wrong: { name: "Little Boss" } } },
    }),
  )
})

test("legacy short and long names in one pack keep separate rules and can still be exported", () => {
  const tags = [userTag("boss", "베그"), userTag("boss", "비겁한 베그")]
  const pack = {
    kind: "boss" as const,
    name: "Legacy",
    rules: tags.map((tag, i) => ({
      tag: tag.id,
      image: i ? "data:image/png;base64,BBBB" : "data:image/png;base64,AAAA",
    })),
  }
  const ko = catalog(messages.ko.labels)
  const json = share(pack, tags)
  const result = unpack(json, ko, catalog(messages.en.labels))
  assert.deepEqual(result.additions, tags)
  assert.equal(share(result.preset, result.additions), json)
  assert.equal(bossAliases(ko, tags, [pack]).size, 0)
  assert.equal(
    bossAliases(ko, tags, [
      { rules: pack.rules.map((r, i) => (i ? { ...r, tag: "boss:begg" } : r)) },
    ]).size,
    0,
  )
})

test("categories survive old feeds and imports without changing boss identity", () => {
  const old = includedBosses.map(({ categories: _categories, ...row }) => row)
  assert.deepEqual(mergeBosses({ ...includedCatalog, bosses: old }), includedCatalog)
  const list = updateBoss(includedCatalog, { name: "진흙", category: "field, guild" })
  assert.deepEqual(list, includedCatalog)
  const next = updateBoss(list, { name: "수렵 보스", category: "hunting" })
  assert.deepEqual(next.bosses.at(-1)?.categories, ["hunting"])
  assert.equal(next.bosses.length, list.bosses.length + 1)
  assert.deepEqual(updateBoss(next, { name: "수렵 보스" }), next)
  const event = updateBoss(list, { name: "축제", start: "2027-01-01", end: "2027-01-02" })
  assert.deepEqual(event.bosses.at(-1)?.categories, ["event"])
  for (const category of ["unknown", "world,world", "event", "field,"])
    assert.throws(() => updateBoss(list, { name: "분류", category }))
  assert.throws(() =>
    mergeBosses({
      ...includedCatalog,
      bosses: includedBosses.map((b) =>
        b.id === gift.id ? { ...gift, categories: ["world"] } : b,
      ),
    }),
  )
})

test("imported boss categories fill missing metadata without duplicating or overriding local tags", () => {
  const tag = userTag("boss", "눈사람", ["event"])
  const data = share(
    { kind: "boss", name: "겨울", rules: [{ tag: tag.id, image: "data:image/png;base64,AAAA" }] },
    [tag],
  )
  const en = catalog(messages.en.labels)
  const ko = catalog(messages.ko.labels)
  assert.deepEqual(unpack(data, en, ko).additions, [tag])
  const legacy = userTag("boss", tag.title)
  const imported = unpack(data, catalog(messages.en.labels, [legacy]), ko)
  const merged = mergeUserTags([legacy], imported.additions)
  assert.deepEqual(merged, [tag])
  assert.equal(share(imported.preset, merged), data)
  const mine = userTag("boss", tag.title, ["field"])
  assert.deepEqual(unpack(data, catalog(messages.en.labels, [mine]), ko).additions, [])
  assert.deepEqual(mergeUserTags([mine], imported.additions), [mine])
  assert.throws(() => unpack(data.replace('"event"', '"invalid"'), en, ko))
})

test("a Korean calendar day groups concurrent spawns by their own scheduled times", () => {
  // 15:15 UTC on Saturday is Sunday 00:15 in Korea, even on a non-Korean PC.
  const sunday = bossSpawnsOn(includedBosses, Date.parse("2027-01-02T15:15Z"))
  const slots = sunday.map(({ at, bosses }) => [
    new Date(at + 9 * 3600_000).toISOString().slice(11, 16),
    bosses.map((b) => bossName(includedCatalog.i18n, b.id, "ko")).sort(),
  ])
  assert.deepEqual(slots, [
    ["00:15", ["가모스"]],
    ["02:00", ["누베르", "산군"]],
    ["11:00", ["불가살", "쿠툼"]],
    ["14:00", ["가모스"]],
    ["16:00", ["우투리", "카란다"]],
    ["17:00", ["벨"]],
    ["19:30", ["라우라우"]],
    ["20:00", ["산군", "크자카"]],
    ["23:15", ["가모스"]],
    ["23:30", ["금돼지 왕", "누베르"]],
  ])
  assert.equal(sunday[0]?.at, Date.parse("2027-01-03T00:15+09:00"))
})

test("replacement metadata stays in the catalog but never adds a default parking tag", () => {
  const phoenix = includedBosses.find((b) => b.id === "blackPhoenix")
  assert.deepEqual(phoenix?.mayReplace, ["sangoon", "goldenPig", "uturi", "bulgasal"])
  for (const labels of [messages.ko.labels, messages.en.labels]) {
    const tags = catalog(labels)
    assert(!tags.has("boss:blackPhoenix"))
    assert(tags.has("boss:uturi"))
    assert(tags.has("boss:begg"))
    assert(tags.has("boss:khan"))
  }
})

test("an old pack can still resolve its own replacement artwork and keep other rules intact", () => {
  const id = "boss:blackPhoenix"
  const image = "data:image/png;base64,AAAA"
  const rules = [
    { tag: id, image },
    { tag: "boss:uturi", image },
  ]
  const data = share({ kind: "boss", name: "Legacy", rules }, [])
  const tags = catalog(messages.ko.labels, [], includedCatalog, undefined, [], "lookup")
  const result = unpack(data, tags, catalog(messages.en.labels))
  assert.deepEqual(result.preset.rules, rules)
  assert.equal(tags.get(id)?.title, "흑봉황")
  assert(!tagChoices(tags, "boss").some((t) => t.id === id))
  assert(tagChoices(tags, "boss", id).some((t) => t.id === id))
  assert.deepEqual(
    resolveResources("boss", [result.preset], tags).rules.map((r) => r.tag),
    [id, "boss:uturi"],
  )
})

test("a custom tag named after a replacement survives a pack round trip", () => {
  const tag = userTag("boss", "흑봉황", ["event"])
  const rules = [{ tag: tag.id, image: "data:image/png;base64,AAAA" }]
  const data = share({ kind: "boss", name: "Custom", rules }, [tag])
  const lookup = catalog(messages.ko.labels, [], includedCatalog, undefined, [], "lookup")
  const result = unpack(data, lookup, catalog(messages.en.labels))
  assert.deepEqual(result.additions, [tag])
  assert.deepEqual(result.preset.rules, rules)
  const restored = catalog(messages.ko.labels, result.additions)
  const hits = matchingRules([tag.id], ["boss"], { boss: result.preset }, restored)
  assert.deepEqual(hits, rules)
})

test("Gift Box respects the Sunday exception and only fires inside the event", () => {
  const times = (day: number) =>
    bossSpawnsOn([gift], Date.UTC(2026, 11, day)).map(({ at }) =>
      new Date(at + 9 * 3600_000).toISOString().slice(11, 16),
    )
  assert.deepEqual(times(15), [])
  assert.deepEqual(times(16), ["12:00", "18:00", "23:25"])
  assert.deepEqual(times(20), ["12:00", "17:25", "23:25"])
  assert.deepEqual(times(29), ["12:00", "18:00", "23:25"])
  assert.deepEqual(times(30), [])
  assert.equal(Array.from({ length: 14 }, (_, i) => times(16 + i)).flat().length, 42)
  const short = { ...gift, start: "2026-12-20T12:00:00+09:00", end: "2026-12-20T17:25:00+09:00" }
  assert.deepEqual(
    bossSpawnsOn([short], Date.UTC(2026, 11, 20)).map((s) => s.at),
    [Date.parse(short.start)],
  )
})

test("dispatch validates the timetable, preserves metadata and can explicitly remove times", () => {
  const name = "시험 보스"
  const rule = { days: ["mon", "wed"], times: ["00:00", "23:59"] }
  const input = { name, category: "world", schedule: JSON.stringify([rule]) }
  const list = updateBoss(includedCatalog, input)
  assert.deepEqual(list.bosses.at(-1)?.schedule, [rule])
  assert.deepEqual(updateBoss(list, { name, schedule: "" }), list)
  assert.deepEqual(updateBoss(list, input), list)
  assert.deepEqual(updateBoss(list, { name, schedule: "[]" }).bosses.at(-1)?.schedule, [])
  const next = updateBoss(list, { name: "선물상자", start: "2027-01-10", end: "2027-01-12" })
  assert.deepEqual(mergeBosses(next).bosses.find((b) => b.id === gift.id)?.schedule, [])
  for (const schedule of [
    "{",
    "null",
    "{}",
    JSON.stringify([rule, { days: ["wed"], times: ["00:00"] }]),
    ...[
      { days: [] },
      { days: ["fri", "fri"] },
      { days: ["mo"] },
      { times: [] },
      { times: ["24:00"] },
      { times: ["12:60"] },
      { times: ["9:00"] },
      { times: [123] },
      { dates: ["2027-01-01"] },
    ].map((bad) => JSON.stringify([{ ...rule, ...bad }])),
  ])
    assert.throws(() => updateBoss(list, { name, schedule }))
  assert.throws(() => updateBoss(list, { name: "흑봉황", mayReplace: '["missing"]' }))
  assert.throws(() => updateBoss(list, { name: "흑봉황", mayReplace: '["shadow"]' }))
  assert.throws(() => updateBoss(list, { name: "흑봉황", mayReplace: '["blackPhoenix"]' }))
  assert.throws(() => updateBoss(list, { name, mayReplace: '["karanda"]' }))
  const changed = updateBoss(list, { name: "흑봉황", mayReplace: '["karanda"]' })
  assert.deepEqual(changed.bosses.find((b) => b.id === "blackPhoenix")?.mayReplace, ["karanda"])
  const removed = updateBoss(changed, { name: "흑봉황", mayReplace: "[]" })
  assert.equal(
    mergeBosses(removed).bosses.find((b) => b.id === "blackPhoenix")?.mayReplace,
    undefined,
  )
  assert.throws(() =>
    validateBossCatalog({
      ...includedCatalog,
      bosses: includedBosses.map((b) =>
        b.id === gift.id ? { ...b, schedule: [{ days: ["sun"], times: ["25:30"] }] } : b,
      ),
    }),
  )
})

test("old offline lists inherit matching schedules, never a different event or an explicit removal", () => {
  const legacy = includedBosses.map(({ schedule: _s, mayReplace: _m, ...b }) => b)
  assert.deepEqual(mergeBosses({ ...includedCatalog, bosses: legacy }), includedCatalog)
  const cleared = updateBoss(includedCatalog, { name: "카란다", schedule: "[]" })
  assert.deepEqual(mergeBosses(cleared).bosses.find((b) => b.id === "karanda")?.schedule, [])
  const previous = legacy.map((b) =>
    b.id === gift.id ? { ...b, start: "2025-12-10T09:00:00+09:00" } : b,
  )
  assert.equal(
    mergeBosses({ ...includedCatalog, bosses: previous }).bosses.find((b) => b.id === gift.id)
      ?.schedule?.length ?? 0,
    0,
  )
})
