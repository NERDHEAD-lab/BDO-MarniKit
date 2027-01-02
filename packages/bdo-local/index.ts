import { createHash } from "node:crypto"
import { dirname } from "node:path"
import { type Library, maxBytes } from "@marnikit/portraits"
import { type Locations, scan } from "./scan.ts"
import { copyFileBytes, isDirectory } from "./storage.ts"

export { gameActivation, isGameFocused } from "./activate.ts"
export type { Locations } from "./scan.ts"
export { isDirectory } from "./storage.ts"
export { findInstallation, validGameFolder } from "./windows.ts"

// Coalesce concurrent editor opens. Only an explicit reload rebuilds the index.
export function createLibrary(locate: () => Promise<Locations>) {
  // Stable local namespace for tags even when profile order changes.
  function keyFor(id: string) {
    return createHash("sha256").update(`MarniKit/family/${id}`).digest("hex")
  }
  let snapshot: Library | undefined
  let pictures = new Map<string, string>()
  let pending: Promise<Library> | undefined
  async function refresh(): Promise<Library> {
    try {
      const next = await scan(await locate(), keyFor)
      if (next.unavailable && snapshot?.profiles.length) throw new Error("Temporarily unavailable")
      // Keep the session's profile order and fallback labels stable on refresh.
      const previous = new Map(snapshot?.profiles.map((p, index) => [p.key, index]))
      next.profiles.sort(
        (a, b) => (previous.get(a.key) ?? Infinity) - (previous.get(b.key) ?? Infinity),
      )
      pictures = next.pictures
      snapshot = {
        profiles: next.profiles,
        partial: next.partial,
        revision: (snapshot?.revision ?? 0) + 1,
      }
    } catch {
      snapshot = {
        profiles: snapshot?.profiles ?? [],
        partial: true,
        revision: snapshot?.revision ?? 0,
      }
    }
    return snapshot
  }
  function library(reload = false) {
    if (pending) return pending
    if (snapshot && !reload) return Promise.resolve(snapshot)
    pending = refresh().finally(() => {
      pending = undefined
    })
    return pending
  }
  async function image(id: string, revision: number) {
    if (typeof id !== "string" || !snapshot || revision !== snapshot.revision) return null
    const file = pictures.get(id)
    if (!file || !(await isDirectory(dirname(file)))) return null
    const value = await copyFileBytes(file, maxBytes)
    if (!value || revision !== snapshot.revision) return null
    const b = value.bytes
    if (b.length < 54 || b.toString("ascii", 0, 2) !== "BM") return null
    const width = b.readInt32LE(18),
      height = Math.abs(b.readInt32LE(22))
    if (width <= 0 || height <= 0 || width * height > 24 * 1024 * 1024) return null
    return Uint8Array.from(b)
  }
  return { library, image, target: (id: string) => pictures.get(id) }
}

export { createPortraitStore } from "./portraits.ts"
export { lookupClasses } from "./profile.ts"
