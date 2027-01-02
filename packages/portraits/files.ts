export const imageTypes = ["image/png", "image/jpeg", "image/bmp", "image/webp"]
export const maxBytes = 24 * 1024 * 1024
export const maxItems = 48

type FileInfo = Pick<File, "name" | "size" | "type" | "lastModified">

export function keyOf(file: FileInfo) {
  return JSON.stringify([file.name, file.size, file.lastModified])
}

export function addFiles<T extends FileInfo>(current: T[], incoming: T[]) {
  const files = new Map(current.map((f) => [keyOf(f), f]))
  for (const file of incoming) {
    if (files.size >= maxItems) break
    if (!imageTypes.includes(file.type) || file.size <= 0 || file.size > maxBytes) continue
    if (!files.has(keyOf(file))) files.set(keyOf(file), file)
  }
  const added = files.size - current.length
  return { files: [...files.values()], skipped: incoming.length - added }
}

export function fileTitle(name: string) {
  return name.replace(/\.(?:jpe?g|png|bmp|webp)$/i, "") || name
}
