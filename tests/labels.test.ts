import assert from "node:assert/strict"
import test from "node:test"
import {
  chooseLabelTheme,
  defaultLabels,
  fitLabel,
  labelBottom,
  labelFields,
  labelFill,
  labelPanelOrder,
  labelPositions,
  labelRows,
  labelText,
  moveLabel,
  reorderLabels,
  restoreLabels,
} from "@marnikit/portraits"

test("Only assigned labels produce rows. Preserve explicit legacy preferences", () => {
  const fields = defaultLabels({ name: false, job: true })
  const text = labelText(null, [
    { kind: "spec", title: "각성", id: "spec:awakening" },
    { kind: "custom", title: "말 포획", id: "custom:horse" },
  ])
  assert.deepEqual(labelRows(fields, text), [])
  const selected = labelText("별", [
    { kind: "boss", id: "boss:user", title: "선물상자" },
    { kind: "class", title: "매화", id: "class:21" },
  ])
  assert.deepEqual(
    labelRows(defaultLabels(), selected).map((row) => row.text),
    ["선물상자"],
  )
  assert.deepEqual(
    labelRows(fields, selected).map((row) => row.text),
    ["선물상자", "매화"],
  )
  for (const field of labelFields) fields.fields[field].enabled = false
  assert.deepEqual(labelRows(fields, selected), [])
})

test("Every stacked position keeps all rows above the game's counters", () => {
  const settings = defaultLabels({ name: true, job: true })
  for (const height of [80, 95, 120, 164])
    for (const boss of labelPositions)
      for (const name of labelPositions)
        for (const job of labelPositions) {
          settings.height = height
          settings.fields.boss.position = boss
          settings.fields.name.position = name
          settings.fields.job.position = job
          const rows = labelRows(settings, { boss: "카란다", name: "별", job: "레인저" })
          assert.equal(rows.length, 3)
          let end = 0
          for (const row of rows) {
            assert(row.y >= end)
            end = row.y + height
            assert(end <= labelBottom)
          }
        }
})

test("Custom rows clamp to the counter boundary and share one horizontal inset", () => {
  const s = defaultLabels()
  s.fields.boss = { enabled: true, position: "custom", align: "right", offset: 804 }
  const values = { boss: "카란다" }
  assert.equal(labelBottom, 660)
  assert.deepEqual(labelRows(s, values), [
    { y: 564, field: "boss", text: "카란다", align: "right", x: 596, width: 568 },
  ])
  s.fields.boss = { ...s.fields.boss, align: "left", offset: -20 }
  assert.equal(labelRows(s, values)[0]?.x, 87)
  assert.equal(labelRows(s, values)[0]?.y, 0)
  s.fields.boss.offset = 201
  assert.equal(labelRows(s, values)[0]?.y, 201)
  assert.equal(labelRows(s, values)[0]?.x, 28)
})

test("One-line fitting respects measured widths, height, and the chosen maximum", () => {
  const style = defaultLabels()
  const measure = (size: number, text: string) => ({
    height: size,
    width: Array.from(text).reduce((w, c) => w + (c === "i" ? 0.25 : 1) * size, 0),
  })
  assert.equal(fitLabel("카란다", 450, style, measure).size, 62)
  assert.equal(fitLabel("iiiiiiiiii", 450, style, measure).size, 62)
  assert.deepEqual(fitLabel("WWWWWWWWWW", 450, style, measure), { size: 45, text: "WWWWWWWWWW" })
  const long = "달빛을따라걷는모험가"
  assert.deepEqual(fitLabel(long, 450, style, measure), { size: 45, text: long })
  assert.equal(fitLabel("벨", 450, { ...style, size: 108, height: 80 }, measure).size, 68)
  assert.deepEqual(fitLabel(long, 450, { ...style, fit: false }, measure), {
    size: 62,
    text: "달빛을따라걷…",
  })
})

test("Game fill and custom style survive preset switches and reloading without changing positions", () => {
  const game = defaultLabels({ name: true })
  game.fields.boss = { enabled: true, position: "custom", align: "left", offset: 302 }
  assert.deepEqual(labelFill(game), { start: 18, top: "#26262a2e", bottom: "#26262a80" })
  const mine = {
    ...chooseLabelTheme(game, "custom"),
    opacity: 67,
    gradient: false,
    color: "#63b1ab",
    size: 80,
  }
  const saved = chooseLabelTheme(mine, "desert")
  assert.equal(saved.color, "#ffedd4")
  assert.deepEqual(saved.fields, game.fields)
  assert.deepEqual(
    chooseLabelTheme(restoreLabels(JSON.parse(JSON.stringify(saved))), "custom"),
    mine,
  )
})
test("Migrate the unchanged brown default while retaining personalized and grayscale settings", () => {
  const current = defaultLabels({ name: true, job: true })
  const old = {
    ...current,
    color: "#fff1ce",
    background: "#493521",
    opacity: 100,
    gradient: undefined,
  }
  assert.deepEqual(restoreLabels(old), current)
  const edited = { ...old, color: "#aabbee" }
  assert.deepEqual(restoreLabels(edited), { ...edited, theme: "custom", gradient: false })
  const gray = {
    ...old,
    theme: "gray" as const,
    color: "#eee9df",
    background: "#1c1c1c",
    opacity: 35,
    height: 120,
  }
  assert.deepEqual(restoreLabels(gray), { ...gray, theme: "custom", gradient: false })
})

const names = { boss: "카란다", name: "별", job: "레인저" }

test("The three anchors support reordering, saved order and layouts without tags", () => {
  for (const position of ["top", "middle", "bottom"] as const) {
    const s = defaultLabels({ name: true, job: true })
    for (const key of labelFields) s.fields[key].position = position
    s.fields.job.align = "right"
    const moved = reorderLabels(s, names, "job", 0)
    const saved = restoreLabels(JSON.parse(JSON.stringify(chooseLabelTheme(moved, "custom"))))
    assert.deepEqual(
      labelRows(saved, names).map((r) => r.field),
      ["job", "boss", "name"],
    )
    assert.equal(labelRows(saved, names)[0]?.align, "right")
    assert.deepEqual(
      labelRows(saved, { ...names, boss: undefined }).map((r) => r.field),
      ["job", "name"],
    )
    assert.deepEqual(
      labelRows(s, names).map((r) => r.field),
      labelFields,
    )
  }
})

test("Free dragging enters, holds, leaves and reorders a stack, including both extremes", () => {
  const initial = defaultLabels({ name: true })
  let s = moveLabel(initial, names, "name", 205)
  assert.equal(s.fields.name.position, "custom")
  s = moveLabel(s, names, "name", 100)
  assert.equal(s.fields.name.position, "top")
  assert.deepEqual(labelPanelOrder(s, names), ["boss", "name", "job"])
  s = moveLabel(s, names, "name", -40)
  assert.deepEqual(
    labelRows(s, names).map((r) => [r.field, r.y]),
    [
      ["name", 0],
      ["boss", 96],
    ],
  )
  s = moveLabel(s, names, "name", 125)
  assert.equal(s.fields.name.position, "top")
  s = moveLabel(s, names, "name", 150)
  assert.equal(s.fields.name.position, "custom")
  assert.equal(labelRows(s, names)[1]?.y, 150)
  s = moveLabel(s, names, "name", 350)
  assert.equal(s.fields.name.position, "middle")
  assert.equal(labelRows(s, names)[1]?.y, 354)
  s = moveLabel(s, names, "boss", 999)
  assert.equal(s.fields.boss.position, "bottom")
  assert.deepEqual(labelPanelOrder(s, names), ["name", "boss", "job"])
  assert.equal((labelRows(s, names).at(-1)?.y ?? 0) + s.height, labelBottom)
  assert.equal(s.theme, "desert")
})
test("Left drag transfers rendered slots even when custom offsets collide", () => {
  for (const h of [80, 96, 120, 164]) {
    const s = defaultLabels({ name: true, job: true })
    s.height = h
    for (const k of ["name", "job"] as const)
      s.fields[k] = { enabled: true, position: "custom", offset: 160 }
    const order = labelPanelOrder(s, names)
    for (const field of labelFields)
      for (const index of [0, 1, 2]) {
        const expected = order.filter((k) => k !== field)
        expected.splice(index, 0, field)
        const next = reorderLabels(s, names, field, index)
        assert.deepEqual(labelPanelOrder(next, names), expected)
        assert.deepEqual(
          labelRows(next, names).map((r) => r.y),
          labelRows(s, names).map((r) => r.y),
        )
      }
  }
})

test("Overlapping snap ranges keep a stack stable and never intercept a drop at either edge", () => {
  const s = defaultLabels({ name: true, job: true })
  s.fields.boss.position = "bottom"
  const held = moveLabel(s, names, "boss", 371)
  assert.equal(held.fields.boss.position, "bottom")
  assert.equal(moveLabel(held, names, "boss", 354).fields.boss.position, "middle")
  s.fields.boss.position = "custom"
  assert.equal(moveLabel(s, names, "boss", 372).fields.boss.position, "bottom")
  s.fields.name.position = s.fields.job.position = "middle"
  for (let height = 80; height <= 164; height++) {
    s.height = height
    const centered = moveLabel(s, names, "boss", 402 - height / 2)
    assert.equal(centered.fields.boss.position, "middle")
    assert.equal(moveLabel(centered, names, "boss", 0).fields.boss.position, "top")
    assert.equal(moveLabel(centered, names, "boss", 660 - height).fields.boss.position, "bottom")
  }
})
