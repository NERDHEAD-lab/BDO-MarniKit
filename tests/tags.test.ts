import assert from "node:assert/strict"
import test from "node:test"
import { messages } from "@marnikit/i18n"
import {
  assign,
  catalog,
  duplicate,
  kinds,
  matchingRules,
  moveKind,
  type Preset,
  type Profile,
  placement,
  pngSize,
  type Resource,
  readPack,
  reorder,
  resolveResources,
  share,
  unpack,
  userTag,
  writePack,
} from "@marnikit/portraits"
import { lookupClasses, matchClasses } from "../packages/bdo-local/profile.ts"

const boss = userTag("boss", "소원상자")
const job = userTag("class", "모험가")
const tags = catalog(messages.ko.labels, [boss, job])
const ko = catalog(messages.ko.labels)
const en = catalog(messages.en.labels)
const selections = ["class:0", "custom:horse", "boss:garmoth", "custom:fish"]
test("multiple activities survive replacing or clearing built-in and user boss and class tags", () => {
  const next = assign(assign(selections, "boss", boss.id, tags), "class", job.id, tags)
  assert.deepEqual(next, ["custom:horse", "custom:fish", boss.id, job.id])
  assert.deepEqual(assign(next, "class", "", tags), ["custom:horse", "custom:fish", boss.id])
  assert.deepEqual(assign(next, "boss", "boss:karanda", tags), [
    "custom:horse",
    "custom:fish",
    job.id,
    "boss:karanda",
  ])
  assert.deepEqual(assign(next, "custom", "custom:horse", tags), ["custom:fish", boss.id, job.id])
  assert(duplicate(en, userTag("boss", " GARMOTH ")))
  assert.throws(() => userTag("custom", "   "))
})
test("a Ranger parked at Karanda uses the selected boss pack, never the class pack first", () => {
  const parked = ["class:4", "boss:karanda"]
  const packs = {
    custom: { kind: "custom", name: "생활", rules: [] },
    boss: {
      kind: "boss",
      name: "귀여운 버전",
      rules: [
        { tag: "boss:bulgasal", image: "other" },
        { tag: "boss:karanda", image: "cute" },
      ],
    },
    class: { kind: "class", name: "팬아트", rules: [{ tag: "class:4", image: "ranger" }] },
  } satisfies Record<string, Preset>
  let order = [...kinds]
  const result = () => matchingRules(parked, order, packs, tags).map((hit) => hit.image)
  assert.deepEqual(result(), ["cute"])
  packs.boss = { kind: "boss", name: "로고", rules: [{ tag: "boss:karanda", image: "logo" }] }
  assert.deepEqual(result(), ["logo"])
  packs.boss.rules = [{ tag: boss.id, image: "gift" }]
  assert.deepEqual(matchingRules([boss.id, "class:4"], order, packs, tags), [
    { tag: boss.id, image: "gift" },
  ])
  packs.boss.rules = []
  assert.deepEqual(result(), ["ranger"])
  order = moveKind(order, "class", "off")
  assert.deepEqual(result(), [])
})
test("one enabled image per tag, respecting pack order, overrides and exclusions", () => {
  const vanilla: Resource = {
    kind: "boss",
    name: "바닐라",
    rules: [
      { tag: "boss:karanda", image: "bird" },
      { tag: boss.id, image: "box" },
    ],
    muted: [boss.id],
  }
  const cute: Resource = {
    kind: "boss",
    name: "귀여운 버전",
    rules: [
      { tag: "boss:karanda", image: "fluffy" },
      { tag: boss.id, image: "gift" },
    ],
  }
  const single: Resource = {
    kind: "boss",
    name: "a.png",
    single: true,
    rules: [{ tag: boss.id, image: "mine" }],
  }
  const pick = (items: Resource[]) =>
    Object.fromEntries(resolveResources("boss", items).rules.map((r) => [r.tag, r.image]))
  const items = [vanilla, cute, single]
  assert.deepEqual(pick(items), { "boss:karanda": "bird", [boss.id]: "gift" })
  const moved = reorder({ index: 0, items }, 2, 0)
  assert.equal(moved.items[moved.index], vanilla)
  assert.deepEqual(pick(moved.items), { "boss:karanda": "bird", [boss.id]: "mine" })
  assert.deepEqual(pick([cute, vanilla]), { "boss:karanda": "fluffy", [boss.id]: "gift" })
  assert.deepEqual(pick([{ ...vanilla, disabled: true }, cute]), pick([cute]))
  assert.deepEqual(pick([vanilla, { ...cute, disabled: true }, { ...single, disabled: true }]), {
    "boss:karanda": "bird",
  })
  assert.deepEqual(pick([{ ...vanilla, muted: [] }, cute]), {
    "boss:karanda": "bird",
    [boss.id]: "box",
  })
  assert.deepEqual(
    JSON.parse(share({ ...vanilla, disabled: true } as Resource, [boss])),
    JSON.parse(share({ ...vanilla, muted: [] } as Resource, [boss])),
  )
})
test("only types rank; changing a pack's link order cannot settle a tie", () => {
  const packs: Record<"boss" | "custom" | "class", Preset> = {
    class: { kind: "class", name: "직업", rules: [{ tag: "class:0", image: "warrior" }] },
    boss: { kind: "boss", name: "보스", rules: [{ tag: "boss:garmoth", image: "dragon" }] },
    custom: {
      kind: "custom",
      name: "커스텀",
      rules: ["custom:fish", "custom:horse"].map((tag) => ({ tag, image: tag })),
    },
  }
  let order = [...kinds]
  const hits = () => matchingRules(selections, order, packs, tags).map((r) => r.tag)
  assert.deepEqual(hits(), ["custom:fish", "custom:horse"])
  packs.custom.rules.reverse()
  assert.deepEqual(hits(), ["custom:fish", "custom:horse"])
  order = moveKind(order, "boss", "custom")
  assert.deepEqual(hits(), ["boss:garmoth"])
  order = moveKind(order, "class", "off")
  assert.deepEqual(matchingRules(["class:0"], order, packs, tags), [])
  order = moveKind(order, "class", "boss")
  assert.deepEqual(hits(), ["class:0"])
  assert.deepEqual(matchingRules(selections, [], packs, tags), [])
})
test("portable preset round trip imports only referenced custom tags across languages", () => {
  const preset: Preset = {
    kind: "boss",
    name: "보스",
    rules: [boss.id, "boss:karanda"].map((tag) => ({ tag, image: "data:image/png;base64,AAAA" })),
  }
  const json = share(preset, [boss, job])
  assert(!json.includes(job.title))
  assert(!("priority" in JSON.parse(json)))
  assert.deepEqual(unpack(json, en, ko), { preset, additions: [boss] })
  assert.deepEqual(unpack(json, tags, en).additions, [])
  const p = JSON.parse(json)
  for (const bad of [
    { format: "?" },
    { kind: "class" },
    { rules: [p.rules[0], { tag: "class:4", image: p.rules[1].image }] },
    { rules: [p.rules[0], { tag: "unknown", image: p.rules[1].image }] },
    { tags: [] },
    { rules: [p.rules[0], p.rules[0]] },
    { rules: [p.rules[0], { tag: "boss:karanda", image: "https://example.org/a.png" }] },
  ]) {
    assert.throws(() => unpack(JSON.stringify({ ...p, ...bad }), en, ko))
  }
})
const p: Profile = {
  key: "local",
  family: "달빛",
  characters: ["가", "나", "다"].map((name, i) => ({
    id: String(i + 1),
    order: i,
    hasPortrait: true,
    name,
  })),
}
const line = (name: string, n: number) =>
  `<div class="character_area"><span class="img_area icon_character icn_character${n}"></span></div><p class="character_name"> ${name} </p>`
const html = `<p class="nick">달빛</p>${line("가", 0).replace(" 가 </p>", ' 가 <span class="selected_label">대표</span></p>')}${line("나", 35)}${line("다", 99)}${line("나", 21)}${line("라", 4)}`
test("match the same family and exact unique names, reject ambiguous and unknown classes", () => {
  assert.deepEqual(matchClasses(p, html), { matches: { "1": "class:0" } })
  assert.deepEqual(matchClasses({ ...p, family: "별빛" }, html), { error: "family" })
  assert.deepEqual(
    matchClasses(
      { ...p, characters: [...p.characters, { id: "8", name: "가", order: 7, hasPortrait: true }] },
      html,
    ),
    { error: "empty" },
  )
})
test("lookup accepts only public KR profile URLs, never sends a roster or follows redirects", async () => {
  const url = "https://www.kr.playblackdesert.com/ko-KR/Adventure/Profile?profileTarget=a%2Fb%3D"
  let calls = 0
  const request = (async (input: string, options: RequestInit) => {
    calls++
    assert.equal(input, url)
    assert.equal(options.redirect, "error")
    assert.equal(options.credentials, "omit")
    assert(!options.body)
    return new Response(html, { headers: { "content-type": "text/html" } })
  }) as typeof fetch
  for (const bad of [
    url.replace("www.", "bad."),
    url.replace("https", "http"),
    `${url}&id=a`,
    url.replace("Adventure", "News"),
    url.replace("www.", "u@www."),
  ]) {
    assert.deepEqual(await lookupClasses(p, bad, request), { error: "url" })
  }
  assert.deepEqual(await lookupClasses(p, url, request), { matches: { "1": "class:0" } })
  assert.equal(calls, 1)
})

test("the priority of Spec + Class, bosses and plain classes is independent of resource order", () => {
  const ids = ["spec:awakening", "class:21", "boss:karanda"]
  const combo: Preset = {
    kind: "specClass",
    name: "전직팩",
    rules: [
      { tag: "specClass:awakening:class:21", image: "a" },
      { tag: "specClass:succession:class:21", image: "s" },
    ],
  }
  const packs = {
    specClass: resolveResources("specClass", [
      combo,
      { ...combo, rules: [{ tag: "specClass:awakening:class:21", image: "b" }] },
    ]),
    boss: { kind: "boss", name: "보스", rules: [{ tag: "boss:karanda", image: "boss" }] },
    class: { kind: "class", name: "직업", rules: [{ tag: "class:21", image: "basic" }] },
  } satisfies Record<string, Preset>
  const match = (selected: string[], priority = [...kinds]) =>
    matchingRules(selected, priority, packs, tags)[0]?.image
  assert.equal(match(ids), "boss")
  const noBoss = moveKind([...kinds], "boss", "off")
  assert.equal(match(ids, noBoss), "a")
  assert.equal(match(assign(ids, "spec", "spec:succession", tags), noBoss), "s")
  assert.equal(match(ids, moveKind(noBoss, "class", "specClass")), "basic")
  assert.equal(match(ids, moveKind(noBoss, "specClass", "off")), "basic")
  assert.equal(match(["class:21"]), "basic")
  assert.equal(match(["spec:awakening"]), undefined)
  assert.equal(match(["spec:awakening", "class:20"]), undefined)
})
test("ZIP holds a root manifest, original metadata and only relative image links", async () => {
  const info = {
    author: "별빛",
    comment: "이벤트\n작업",
    url: "https://example.org/",
    version: "1.2",
  }
  const preset: Preset = {
    kind: "specClass",
    name: "전직팩",
    info,
    rules: [{ tag: `specClass:awakening:${job.id}`, image: "data:image/png;base64,AAAA" }],
  }
  const archive = await writePack(share(preset, [job]))
  assert.deepEqual(await readPack(archive, en, ko), { preset, additions: [job] })
  assert.throws(() => share({ ...preset, info: { url: "file:///example.png" } }, [job]))
  assert.throws(() => share({ ...preset, info: { comment: "a".repeat(601) } }, [job]))
  assert.throws(() => share({ ...preset, info: { url: "https://a:b@example.org" } }, [job]))
  const bytes = new Uint8Array(await archive.arrayBuffer())
  const index = bytes.indexOf(123) + 2
  bytes[index] = (bytes[index] ?? 0) ^ 1
  await assert.rejects(readPack(new Blob([bytes]), ko, en))
})
test("crop coordinates are identical for preview and export, never expose margins", () => {
  assert.equal(pngSize("data:image/png;base64,AQ=="), 1)
  assert.equal(pngSize("data:image/png;base64,AQI="), 2)
  assert.equal(pngSize("data:image/png;base64,AQID"), 3)
  assert.deepEqual(placement(624, 804), { w: 1, h: 1, x: 0, y: 0 })
  const box = placement(800, 400, { zoom: 2, x: 1, y: 0 })
  assert.equal(box.h, 2)
  assert.equal(box.x + box.w, 1)
  assert.equal(Math.abs(box.y), 0)
  assert.equal(placement(400, 800, { zoom: 1, x: -1, y: 2 }).w, 1)
})
