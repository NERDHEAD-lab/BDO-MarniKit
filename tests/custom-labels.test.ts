import assert from "node:assert/strict"
import test from "node:test"
import { messages } from "@marnikit/i18n"
import {
  addLabel,
  catalog,
  chooseLabelTheme,
  defaultLabels,
  labelBottom,
  labelHeight,
  labelOption,
  labelPanelOrder,
  labelRows,
  labelText,
  moveLabel,
  removeLabel,
  reorderLabels,
  restoreLabels,
  saveTagGroup,
  type TagGroup,
  userTag,
} from "@marnikit/portraits"

const errands = [userTag("custom", "마노스-하이델"), userTag("custom", "생활반복퀘")]
const weekly: TagGroup = { id: "group:weekly", title: "주간퀘", members: errands.map((t) => t.id) }
const tags = catalog(messages.ko.labels, errands, undefined, undefined, [weekly])
const assigned = (...ids: string[]) => ids.flatMap((id) => tags.get(id) ?? [])
const character = labelText(
  "별",
  assigned("boss:karanda", "class:4", "spec:awakening", "custom:horse", ...weekly.members),
)
test("conditions precede literal and single-pass template rendering, even after migration or theme switch", () => {
  const base = restoreLabels(defaultLabels({ name: true, job: true }))
  base.fields.boss.template = "{tagName} 주차용"
  base.fields.name.template = "모험가 {name}"
  base.fields.job.template = "[{tagName}]"
  let s = addLabel(base, "extra:park", "boss")
  labelOption(s, "extra:park").template = "주차용"
  s = addLabel(s, "extra:quest", weekly.id)
  s = addLabel(s, "extra:pair", "specClass")
  s = chooseLabelTheme(chooseLabelTheme(structuredClone(s), "custom"), "desert")
  assert.deepEqual(
    labelRows(s, character).map((r) => r.text),
    [
      "카란다 주차용",
      "주차용",
      "마노스-하이델, 생활반복퀘",
      "각성 레인저",
      "모험가 별",
      "[레인저]",
    ],
  )
  assert.deepEqual(labelRows(s, labelText(null, assigned("custom:horse"))), [])
  assert.deepEqual(
    labelRows(s, labelText(null, assigned("class:4"))).map((r) => r.text),
    ["[레인저]"],
  )
  assert.deepEqual(
    labelRows(s, { boss: "$& {name}" }).map((r) => r.text),
    ["$& {name} 주차용", "주차용"],
  )
  assert(
    labelRows(removeLabel(s, "name"), character).some(
      (r) => r.field === "name" && r.text === "모험가 별",
    ),
  )
  assert(!labelPanelOrder(removeLabel(s, "extra:park"), {}).includes("extra:park"))
})
test("personal categories keep the same tag keys across rename and reassignment", () => {
  const moved = saveTagGroup([weekly], {
    id: "group:life",
    title: " 생활 ",
    members: [weekly.members[0] ?? ""],
  })
  assert(moved)
  assert.deepEqual(moved[0]?.members, weekly.members.slice(1))
  assert.equal(saveTagGroup(moved, { ...weekly, title: " 생활 " }), undefined)
  const renamed = saveTagGroup(moved, { ...weekly, title: "매주" })
  assert(renamed)
  assert.deepEqual(renamed[1]?.members, [])
  const en = catalog(messages.en.labels, errands, undefined, undefined, renamed)
  for (const tag of errands) {
    assert.equal(en.get(tag.id)?.group?.title, "매주")
    assert.equal(tag.group, undefined)
  }
  assert.equal(en.get("custom:horse")?.group, undefined)
  assert.equal(
    labelText(
      null,
      [...en.values()].filter((t) => t.group),
    ).sources?.[weekly.id],
    "마노스-하이델, 생활반복퀘",
  )
})
test("conditional rows stay editable when absent and fit above the counters when stacked", () => {
  let s = defaultLabels({ name: true, job: true })
  s.height = 164
  s.fields.name.position = "middle"
  for (let i = 0; i < 6; i++) {
    const id = `extra:${i}` as const
    s = addLabel(s, id, weekly.id)
    s = moveLabel(s, character, id, 600, false)
    const rows = labelRows(s, character)
    const height = labelHeight(s, character)
    let end = 0
    for (const row of rows) {
      assert(row.y >= end)
      end = row.y + height
    }
    assert(end <= labelBottom)
    assert.equal(rows.length, i + 4)
    assert.equal(labelHeight(s, {}), 164)
    assert(labelPanelOrder(s, {}).includes(id))
  }
  const reordered = reorderLabels(s, character, "extra:5", 0)
  assert.equal(labelRows(reordered, character)[0]?.field, "extra:5")
})

test("reordering visible labels keeps a missing category from changing their slots", () => {
  const s = addLabel(defaultLabels({ name: true, job: true }), "extra:weekly", weekly.id)
  s.height = 164
  s.fields.boss = { enabled: true, position: "custom", offset: 0 }
  s.fields.name.position = s.fields.job.position = "middle"
  const values = { boss: "카란다", name: "별", job: "레인저" }
  const before = labelPanelOrder(s, values)
  const next = reorderLabels(s, values, "boss", before.indexOf("boss") + 1)
  assert.deepEqual(
    labelRows(next, values).map((r) => r.field),
    ["name", "boss", "job"],
  )
  assert.deepEqual(
    labelRows(next, values).map((r) => r.y),
    labelRows(s, values).map((r) => r.y),
  )
  assert.deepEqual(next.fields["extra:weekly"], s.fields["extra:weekly"])
  s.height = 96
  s.fields.boss = s.fields.name = { enabled: true, position: "custom", offset: 496 }
  const moved = reorderLabels(s, values, "job", labelPanelOrder(s, values).indexOf("job") + 1)
  assert.deepEqual(
    labelRows(moved, values).map((r) => r.field),
    ["name", "boss", "job"],
  )
  assert.deepEqual(
    labelRows(moved, values).map((r) => r.y),
    labelRows(s, values).map((r) => r.y),
  )
})
