import { lstat, open, readdir } from "node:fs/promises"
import { setTimeout as wait } from "node:timers/promises"

export async function isDirectory(path: string) {
  return lstat(path).then(
    (info) => info.isDirectory() && !info.isSymbolicLink(),
    () => false,
  )
}

export async function directoryEntries(path: string) {
  if (!(await isDirectory(path))) return null
  return readdir(path, { withFileTypes: true }).catch(() => null)
}

export async function contents(path: string) {
  return (await directoryEntries(path)) ?? []
}

// Bound memory before allocating and check that the game didn't change the file while we read it.
export async function copyFileBytes(path: string, limit: number) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const entry = await lstat(path)
      if (!entry.isFile() || entry.isSymbolicLink() || !entry.size || entry.size > limit)
        return null
      const handle = await open(path, "r")
      try {
        const before = await handle.stat()
        if (
          !before.isFile() ||
          entry.dev !== before.dev ||
          entry.ino !== before.ino ||
          !before.size ||
          before.size > limit
        )
          return null
        const bytes = Buffer.alloc(before.size)
        let offset = 0
        while (offset < before.size) {
          const read = await handle.read(bytes, offset, before.size - offset, offset)
          if (read.bytesRead === 0) break
          offset += read.bytesRead
        }
        const after = await handle.stat()
        if (
          offset === before.size &&
          before.size === after.size &&
          before.mtimeMs === after.mtimeMs
        )
          return { bytes, modified: before.mtimeMs }
      } finally {
        await handle.close()
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    }
    if (!attempt) await wait(60)
  }
  return null
}
