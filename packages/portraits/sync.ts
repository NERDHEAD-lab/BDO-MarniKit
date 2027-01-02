import type { Character, PortraitChange, PortraitState } from "./index.ts"
import { type LabelSettings, labelText, paintLabels } from "./labels.ts"
import type { Rule, Tag } from "./tags.ts"

export type Source = { rule: Rule; version: string }
export type Target = { character: Character; state: PortraitState; source?: Source; tags: Tag[] }
export type ChangeReason = "photo" | "nickname" | "pack"
export async function fingerprint(input: string) {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("")
}
async function stamp(source: Source) {
  return fingerprint(JSON.stringify([source.rule.tag, source.version, source.rule.image]))
}
export async function changesFor(target: Target) {
  const { character, state, source } = target
  const old = state.applied
  if (!old) return
  const current = source ? await stamp(source) : ""
  const reasons: ChangeReason[] = []
  if (old.file !== state.current) reasons.push("photo")
  if (character.name && character.name !== old.name) reasons.push("nickname")
  if (current !== old.stamp) reasons.push("pack")
  if (!reasons.length) return
  const signature = await fingerprint(
    JSON.stringify([old.file, old.name, old.stamp, state.current, character.name, current]),
  )
  const [photo, nickname, pack] = await Promise.all([
    fingerprint(JSON.stringify([old.file, state.current])),
    fingerprint(JSON.stringify([old.name, character.name])),
    fingerprint(JSON.stringify([old.stamp, current])),
  ])
  return { target, reasons, signature, signatures: { photo, nickname, pack } }
}
export async function preparePortrait(
  target: Target,
  labels: LabelSettings,
  apply: boolean,
): Promise<PortraitChange> {
  const { character, state, source, tags } = target
  const row: PortraitChange = { id: character.id, name: character.name, expected: state.current }
  if (!apply) return row
  if (!source) throw Error("missing")
  const img = new Image()
  img.src = source.rule.image
  await img.decode()
  if (img.naturalWidth !== 624 || img.naturalHeight !== 804) throw Error("dimensions")
  const canvas = () => {
    const c = document.createElement("canvas")
    c.width = 624
    c.height = 804
    const ctx = c.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw Error("canvas")
    return ctx
  }
  const ctx = canvas()
  const pixels = () => new Uint8Array(ctx.getImageData(0, 0, 624, 804).data.buffer)
  ctx.drawImage(img, 0, 0)
  const base = pixels()
  const layer = canvas()
  paintLabels(layer, labels, labelText(character.name, tags))
  ctx.drawImage(layer.canvas, 0, 0)
  row.edit = { tag: source.rule.tag, stamp: await stamp(source), base, pixels: pixels() }
  return row
}
