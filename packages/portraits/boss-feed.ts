import { mergeBosses } from "./bosses.ts"

export const root = "https://nerdhead-lab.github.io/BDO-MarniKit/"
export const bossUrl = `${root}bosses.json`

// Do not send the Electron session, account information, or cookies to Pages.
export async function fetchBosses(request = fetch) {
  const [bosses, ko, en] = await Promise.all(
    [bossUrl, `${root}i18n/ko.json`, `${root}i18n/en.json`].map((url) => readJson(request, url)),
  )
  return mergeBosses({ bosses, i18n: { ko, en } })
}

export async function readFeed(request: typeof fetch, url: string, mime: string, limit: number) {
  const response = await request(url, {
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(5000),
  })
  if (
    !response.ok ||
    !response.body ||
    response.headers.get("content-type")?.split(";")[0]?.trim() !== mime ||
    Number(response.headers.get("content-length")) > limit
  )
    throw Error("Invalid catalog response")
  const reader = response.body.getReader()
  let bytes = 0
  const chunks: Uint8Array[] = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > limit) throw Error("Catalog too large")
      chunks.push(value)
    }
    return Buffer.concat(chunks)
  } finally {
    await reader.cancel()
  }
}

export async function readJson(request: typeof fetch, url: string): Promise<unknown> {
  const bytes = await readFeed(request, url, "application/json", 256 * 1024)
  return JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes))
}
