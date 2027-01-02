import { type ClassResult, classNumbers, type Profile } from "@marnikit/portraits"

const endpoint = "https://www.kr.playblackdesert.com/ko-KR/Adventure/Profile"
const limit = 2 * 1024 * 1024
function publicLink(input: unknown) {
  if (typeof input !== "string" || input.length > 4096) return
  try {
    const url = new URL(input)
    if (
      url.origin + url.pathname !== endpoint ||
      url.username ||
      url.password ||
      url.hash ||
      url.searchParams.size !== 1
    )
      return
    const target = url.searchParams.get("profileTarget")
    if (!target || !/^[0-9a-z+/=_-]+$/i.test(target)) return
    return `${endpoint}?profileTarget=${encodeURIComponent(target)}`
  } catch {
    return
  }
}

// Read only the public KR profile's known markup. No page content crosses IPC.
export function matchClasses(profile: Profile, html: string): ClassResult {
  const families = [...html.matchAll(/<p class="nick">\s*([\p{L}\p{M}\p{N}_]+)\s*<\/p>/gu)]
  if (!profile.family || families.length !== 1 || families[0]?.[1] !== profile.family)
    return { error: "family" }
  const found = new Map<string, string | null>()
  for (const row of html.split('<div class="character_area">').slice(1)) {
    const names = [
      ...row.matchAll(
        /<p class="character_name">\s*([\p{L}\p{M}\p{N}_]+)\s*(?:<span class="selected_label">[^<]*<\/span>\s*)?<\/p>/gu,
      ),
    ]
    const codes = [...row.matchAll(/<span class="img_area icon_character icn_character(\d+)">/g)]
    const code = classNumbers.find((n) => String(n) === codes[0]?.[1])
    for (const [, name] of names) {
      if (name)
        found.set(
          name,
          found.has(name) || names.length !== 1 || codes.length !== 1 || code === undefined
            ? null
            : `class:${code}`,
        )
    }
  }
  const matches: Record<string, string> = {}
  for (const c of profile.characters) {
    if (!c.name || profile.characters.some((other) => other.id !== c.id && other.name === c.name))
      continue
    const tag = found.get(c.name)
    if (tag) matches[c.id] = tag
  }
  return Object.keys(matches).length ? { matches } : { error: "empty" }
}

export async function lookupClasses(
  profile: Profile,
  input: unknown,
  request = fetch,
): Promise<ClassResult> {
  const url = publicLink(input)
  if (!url) return { error: "url" }
  if (!profile.family) return { error: "family" }
  try {
    const response = await request(url, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(9000),
    })
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get("content-type")?.startsWith("text/html")
    )
      return { error: "unavailable" }
    const buffers: Uint8Array[] = []
    let size = 0
    for await (const part of response.body) {
      size += part.byteLength
      if (size > limit) return { error: "unavailable" }
      buffers.push(part)
    }
    return matchClasses(profile, Buffer.concat(buffers).toString("utf8"))
  } catch {
    return { error: "unavailable" }
  }
}
