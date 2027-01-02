// Only accept the layouts observed in the Korean PC client. Ignore unknown versions.
export const layouts = {
  character: { stride: 84, version: 5, payload: 76, nameLimit: 62 },
  family: { stride: 481, version: 7, payload: 476, nameLimit: 62 },
} as const

export function readNames(bytes: Buffer, type: keyof typeof layouts, wanted: ReadonlySet<string>) {
  const { stride, version, payload, nameLimit } = layouts[type]
  if (
    bytes.length < 28 ||
    bytes.readUInt32LE(0) !== 1380073808 ||
    bytes.readUInt32LE(8) !== version ||
    bytes.readUInt32LE(12) !== payload ||
    bytes.length !== 28 + bytes.readUInt32LE(4) * stride
  )
    return null

  const names = new Map<string, string>()
  const seen = new Set<string>()
  for (let offset = 20; offset + stride <= bytes.length; offset += stride) {
    const id = bytes.readBigUInt64LE(offset).toString()
    if (!wanted.has(id)) continue
    if (seen.has(id)) {
      names.delete(id)
      continue
    }
    seen.add(id)
    const start = offset + 12
    let end = start
    while (end < start + nameLimit && bytes.readUInt16LE(end) !== 0) end += 2
    if (end === start + nameLimit) continue
    const name = bytes.toString("utf16le", start, end)
    if (/^[\p{L}\p{M}\p{N}_]+$/u.test(name)) names.set(id, name)
  }
  return names
}

export const characterId = /^[1-9]\d{0,19}$/

// This cache can contain several top-level elements, without a shared XML root.
export function readOrder(text: string) {
  const order = new Map<string, number>()
  const positions = new Set<number>()
  for (const [tag] of text.matchAll(/<CharacterOrderList\b[^>]*>/g)) {
    const id = /\sCharacterNo="(\d+)"/.exec(tag)?.[1]
    if (!id || !characterId.test(id)) continue
    const position = Number(/\sOrder="(\d+)"/.exec(tag)?.[1])
    if (!Number.isSafeInteger(position) || positions.has(position) || order.has(id)) return null
    order.set(id, position)
    positions.add(position)
  }
  return order
}
