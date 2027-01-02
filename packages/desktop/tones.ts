import { lstat, readFile } from "node:fs/promises"
import { basename, extname } from "node:path"
import { maxToneMB } from "./index.ts"
import { writeAtomic } from "./storage.ts"

export const toneExtensions = ["wav", "mp3", "ogg"]
const limit = maxToneMB * 1024 * 1024
type Clip = { name: string; bytes: Buffer }

function validName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length <= 255 &&
    !/[\\/]/.test(name) &&
    toneExtensions.includes(extname(name).slice(1).toLowerCase())
  )
}

async function readSmallFile(path: string, max: number) {
  const file = await lstat(path)
  if (!file.isFile() || !file.size || file.size > max) throw Error("Invalid audio file")
  const bytes = await readFile(path)
  if (bytes.length !== file.size) throw Error("Audio file changed")
  return bytes
}

// Store one replaceable copy, including its display name, without retaining the source path.
export async function importTone(
  file: string,
  source: string,
  playable: (bytes: Buffer) => Promise<boolean>,
): Promise<Clip> {
  const name = basename(source)
  if (!validName(name)) throw Error("Unsupported audio type")
  const bytes = await readSmallFile(source, limit)
  if (!(await playable(bytes))) throw Error("Unsupported audio clip")
  writeAtomic(file, JSON.stringify({ name, data: bytes.toString("base64") }))
  return { name, bytes }
}

export async function readTone(file: string): Promise<Clip | undefined> {
  try {
    const raw = await readSmallFile(file, Math.ceil(limit / 3) * 4 + 2048)
    const { name, data } = JSON.parse(raw.toString("utf8"))
    if (!validName(name) || typeof data !== "string") return
    const bytes = Buffer.from(data, "base64")
    if (bytes.length && bytes.length <= limit) return { name, bytes }
  } catch {
    // No custom clip yet, or a damaged profile. A reminder can still use the bundled chime.
  }
}
