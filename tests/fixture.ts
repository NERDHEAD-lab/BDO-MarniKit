import { mkdir, utimes, writeFile } from "node:fs/promises"
import { join } from "node:path"

export const first = "90071992547409921"
export const second = "90071992547409922"
export const missing = "100000000000000001"
export const other = "100000000000000002"
export const stranger = "100000000000000003"

export function makeTable(rows: string[][], kind: "character" | "family" = "character") {
  const family = kind === "family"
  const stride = family ? 481 : 84
  const buf = Buffer.alloc(28 + stride * rows.length)
  buf.writeUInt32LE(1380073808)
  buf.writeUInt32LE(rows.length, 4)
  buf.writeUInt32LE(family ? 7 : 5, 8)
  buf.writeUInt32LE(family ? 476 : 76, 12)
  for (const [index, [id, name]] of rows.entries()) {
    if (!id || !name) throw new Error("bad fixture")
    const offset = 20 + stride * index
    buf.writeBigUInt64LE(BigInt(id), offset)
    buf.write(name, offset + 12, "utf16le")
  }
  return buf
}

// Small, synthetic landscape. No game files are needed to run the integration tests.
function bmp(seed: number) {
  const width = 156,
    height = 201
  const bytes = Buffer.alloc(54 + width * height * 3)
  bytes.write("BM")
  bytes.writeUInt32LE(bytes.length, 2)
  bytes.writeUInt32LE(54, 10)
  bytes.writeUInt32LE(40, 14)
  bytes.writeInt32LE(width, 18)
  bytes.writeInt32LE(height, 22)
  bytes.writeUInt16LE(1, 26)
  bytes.writeUInt16LE(24, 28)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const index = 54 + (y * width + x) * 3
      const value = (Math.sin(x / 29 + seed) * 28 + 93 > y ? 0.42 : 1) * (1 - y / 400)
      const moon = Math.hypot(x - (48 + seed * 14), y - 133) < 21
      const rgb = moon ? [250, 227, 173] : [206 - seed * 47, 132 + seed * 20, 94 + seed * 54]
      for (const [i, c] of rgb.entries()) bytes[index + 2 - i] = moon ? c : c * value
    }
  return bytes
}

export async function makeGame(root: string, multiple = true) {
  const documents = join(root, "Documents")
  const installation = join(root, "Game")
  const cache = join(installation, "Cache", "91")
  const game = join(documents, "Black Desert")
  const face = join(game, "FaceTexture")
  const user = join(game, "UserCache")
  const orderPath = join(user, "100001", "gameVariable.xml")
  const bcf = join(cache, "Character_PcBasic.bcf")
  const folders = [
    join(user, "100001", "91", first),
    join(user, "100001", "91", second),
    join(user, "100001", "91", missing),
    face,
    cache,
  ]
  if (multiple) folders.push(join(user, "100002", "91", other))
  for (const folder of folders) await mkdir(folder, { recursive: true })
  await writeFile(
    orderPath,
    `<CharacterOrderList Version="1"><CharacterOrderList CharacterNo="${second}" Order="1"/><CharacterOrderList Order="0" CharacterNo="${first}"/></CharacterOrderList>`,
  )
  if (multiple) {
    const xml = join(user, "100002", "gamevariable.xml")
    await writeFile(xml, `<CharacterOrderList CharacterNo="${other}" Order="0"/>`)
    await utimes(xml, 1, 1)
  }
  await writeFile(
    bcf,
    makeTable([
      [first, "달그림자"],
      [second, "은여울"],
      [other, "새벽별"],
      [missing, "여름밤"],
      [stranger, "외부인"],
    ]),
  )
  await writeFile(
    join(cache, "UserBasic.bcf"),
    makeTable(
      [
        ["100001", "달빛공방"],
        ["123456", "검증외"],
      ],
      "family",
    ),
  )
  for (const [n, id] of [first, second, other, stranger].entries())
    await writeFile(join(face, `${id}.bmp`), bmp(n))
  return { documents, installation, cache, orderPath, bcf, face, user }
}
