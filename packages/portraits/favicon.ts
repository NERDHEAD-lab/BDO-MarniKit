// Main process only. Resolve and connect to the same public address on every hop.
import dns from "node:dns/promises"
import https from "node:https"
import { BlockList, isIP, isIPv4 } from "node:net"
import { authorLink } from "./links.ts"

const excluded = new BlockList()
for (const range of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [address, prefix] = range.split("/")
  if (address) excluded.addSubnet(address, Number(prefix))
}

function checkTarget(url: URL) {
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 2048 ||
    !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(url.hostname) ||
    isIP(url.hostname) ||
    /\.(?:local|localhost|internal|invalid|onion|test|home\.arpa)$/.test(url.hostname)
  )
    throw Error("host")
}

export function publicAddress(answers: string[]) {
  const address = answers[0]
  if (!address || answers.some((ip) => !isIPv4(ip) || excluded.check(ip))) throw Error("address")
  return address
}
type Reply = { status: number; data: Buffer; location?: string }
type Transport = (url: URL, signal: AbortSignal) => Promise<Reply>
const maxBytes = 512 * 1024

async function request(url: URL, signal: AbortSignal): Promise<Reply> {
  const answers = await dns.lookup(url.hostname, { all: true, family: 4 })
  signal.throwIfAborted()
  const address = publicAddress(answers.map((entry) => entry.address))
  return new Promise((resolve, reject) => {
    const req = https.get(
      {
        hostname: address,
        servername: url.hostname,
        agent: false,
        headers: { Host: url.hostname, "User-Agent": "MarniKit/1" },
        path: url.pathname + url.search,
        signal,
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status !== 200) {
          resolve({ status, location: res.headers.location, data: Buffer.alloc(0) })
          res.destroy()
          return
        }
        let size = 0
        const parts: Buffer[] = []
        res.on("error", reject)
        res.on("data", (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBytes) res.destroy(Error("oversize"))
          else parts.push(chunk)
        })
        res.on("end", () => resolve({ status, data: Buffer.concat(parts) }))
      },
    )
    req.on("error", reject)
  })
}

function raster(data: Buffer) {
  const magic = data.subarray(0, 8).toString("hex")
  const type =
    magic === "89504e470d0a1a0a"
      ? "png"
      : magic.startsWith("00000100")
        ? "x-icon"
        : magic.startsWith("ffd8ff")
          ? "jpeg"
          : magic.startsWith("47494638")
            ? "gif"
            : magic.startsWith("52494646") && data.toString("ascii", 8, 12) === "WEBP"
              ? "webp"
              : null
  return type ? `data:image/${type};base64,${data.toString("base64")}` : null
}
function linkedIcon(data: Buffer, base: URL) {
  const head = data.toString("utf8", 0, 65536).split(/<\/head\s*>/i, 1)[0] ?? ""
  for (const [tag] of head.matchAll(/<link\s[^<>]{1,3072}>/gi)) {
    const attr = (key: string) => {
      const match = tag.match(
        new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]+)"|'([^']+)'|([^\\s>]+))`, "i"),
      )
      return match?.[1] ?? match?.[2] ?? match?.[3] ?? ""
    }
    if (!/(^|\s)(?:icon|apple-touch-icon)(\s|$)/i.test(attr("rel"))) continue
    const href = attr("href").replaceAll("&amp;", "&")
    if (href && !/\.svg(?:[?#]|$)/i.test(href)) return new URL(href, base)
  }
}

async function resolveIcon(host: string, send: Transport, signal: AbortSignal) {
  async function fetchTarget(url: URL) {
    for (let hop = 0; hop <= 3; hop++) {
      signal.throwIfAborted()
      checkTarget(url)
      const result = await send(url, signal)
      if (result.status === 200) return { data: result.data, url }
      if (!result.location || ![301, 302, 303, 307, 308].includes(result.status)) break
      url = new URL(result.location, url)
    }
    throw Error("unavailable")
  }
  const root = new URL(`https://${host}/`)
  const direct = await fetchTarget(new URL("/favicon.ico", root)).catch(() => null)
  const first = direct && raster(direct.data)
  if (first) return first
  // Never request the profile path, query, or fragment provided by the pack.
  const page = await fetchTarget(root)
  const icon = linkedIcon(page.data, page.url)
  return icon ? raster((await fetchTarget(icon)).data) : null
}

export function createIconLookup(send: Transport = request) {
  const cache = new Map<string, Promise<string | null>>()
  const queue: (() => void)[] = []
  let active = 0
  function start() {
    const next = queue.shift()
    if (next) next()
  }
  const sizes = new Map<string, number>()
  const lookupIcon = async (value: unknown) => {
    let host: string
    try {
      const url = authorLink(value)
      if (url.port) return null
      host = url.hostname
      checkTarget(new URL(`https://${host}`))
    } catch {
      return null
    }
    const known = cache.get(host)
    if (known) return known
    if (queue.length >= 32) return null
    const lookup = new Promise<string | null>((resolve) => {
      queue.push(async () => {
        active++
        const controller = new AbortController()
        const deadline = setTimeout(() => controller.abort(), 6000)
        try {
          const timeout = new Promise<null>((done) =>
            controller.signal.addEventListener("abort", () => done(null), { once: true }),
          )
          resolve(await Promise.race([resolveIcon(host, send, controller.signal), timeout]))
        } catch {
          resolve(null)
        } finally {
          clearTimeout(deadline)
          active--
          start()
        }
      })
      if (active < 3) start()
    })
    cache.set(host, lookup)
    if (cache.size > 64) {
      const first = cache.keys().next().value ?? ""
      cache.delete(first)
      sizes.delete(first)
    }
    void lookup.then((data) => {
      if (cache.get(host) === lookup) sizes.set(host, data ? Buffer.byteLength(data) : 0)
    })
    return lookup
  }
  return Object.assign(lookupIcon, {
    bytes: () => Array.from(sizes.values()).reduce((a, b) => a + b, 0),
    clear: () => {
      cache.clear()
      sizes.clear()
    },
  })
}
