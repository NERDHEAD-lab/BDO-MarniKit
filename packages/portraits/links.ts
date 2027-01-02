export const linkLimit = 8
export const linkLength = 512

export function authorLink(value: unknown): URL {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > linkLength ||
    !/^https?:\/\/[^/\\]/i.test(value) ||
    /[\p{Cc}\p{Cf}\\]/u.test(value)
  )
    throw Error("badLink")
  const url = new URL(value)
  if (!url.hostname || url.username || url.password) throw Error("badLink")
  return url
}

export function uniqueLinks(values: unknown): string[] {
  if (!Array.isArray(values)) throw Error("badLink")
  const links = new Map<string, string>()
  for (const value of values) {
    const key = authorLink(value).href
    if (!links.has(key)) links.set(key, value)
    if (links.size > linkLimit) throw Error("linkLimit")
  }
  return [...links.values()]
}

// One paste is atomic. Keep the draft intact if any address needs correction.
export function addLinks(current: string[], draft: string) {
  if (draft.length > (linkLength + 1) * linkLimit) throw Error("linkLimit")
  const tokens = draft
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((value) => {
      if (/^[^:/?#@]+\.[^:/?#@]+(?:[/?#]|$)/u.test(value)) return `https://${value}`
      return value
    })
  return uniqueLinks([...current, ...tokens])
}

export function linkLabel(value: string) {
  // Older workspaces are restored directly from IndexedDB. A malformed legacy
  // link must remain removable without taking down the pack editor.
  if (!URL.canParse(value)) return value
  const url = new URL(value)
  const host = url.host.replace(/^www\./, "")
  const path = url.pathname.replace(/^\/|\/$/g, "")
  if (!/^[\w.@-]+$/.test(path)) return host
  const name = path.length <= 13 ? path : `${path.slice(0, 5)}…${path.slice(-5)}`
  return `${host}/${name}`
}
