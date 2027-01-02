import assert from "node:assert/strict"
import { test } from "node:test"
import { addLinks, authorLinks, linkLabel, packInfo } from "@marnikit/portraits"
import { createIconLookup, publicAddress } from "@marnikit/portraits/favicon"

test("author links keep order, deduplicate normalized addresses and mirror the first for legacy packs", () => {
  const first = "https://example.org"
  const legacy = packInfo({ url: first })
  assert.deepEqual(authorLinks(legacy ?? {}), [first])
  const links = addLinks(
    [first],
    "https://example.org:443/\nx.com/artist  http://example.org/path?a=b#c",
  )
  assert.deepEqual(links, [first, "https://x.com/artist", "http://example.org/path?a=b#c"])
  assert.deepEqual(packInfo({ links }), { links, url: first })
  assert.deepEqual(packInfo({ url: first, links: links.slice(1) }), {
    links: links.slice(1),
    url: links[1],
  })
  assert.equal(packInfo({ url: first, links: [] }), undefined)
  assert.equal(linkLabel("https://www.instagram.com/artist/?a=b#c"), "instagram.com/artist")
  assert.equal(linkLabel("https://example.org/long/path"), "example.org")
  assert.equal(linkLabel("https://example.org/extra-profile-link-01"), "example.org/extra…nk-01")
})
test("an invalid or over-limit list cannot replace the draft or enter pack metadata", () => {
  const current = ["https://example.org/"]
  for (const bad of [
    "file:///test",
    "javascript:alert(1)",
    "https://user:x@example.org",
    "https://example.org/\u200d",
    "https://example.org/\n",
    `https://example.org/${"a".repeat(500)}`,
    {},
    null,
  ]) {
    assert.throws(() => packInfo({ links: [...current, bad] }))
  }
  assert.throws(() => packInfo({ links: "https://example.org" }))
  assert.throws(() => addLinks(current, "https://example.org/ok invalid"))
  assert.throws(
    () => addLinks(current, Array.from({ length: 8 }, (_, i) => `example.org/${i}`).join(" ")),
    /linkLimit/,
  )
  assert.deepEqual(current, ["https://example.org/"])
})
test("icon lookup shares pending and cached responses by hostname, and never sends the user's URL", async () => {
  const seen: string[] = []
  const icon = createIconLookup(async (url) => {
    seen.push(url.href)
    if (url.pathname === "/favicon.ico") return { status: 404, data: Buffer.alloc(0) }
    if (url.pathname === "/")
      return {
        status: 200,
        data: Buffer.from(
          '<head><link href="//cdn.example.org/icon.png" rel="shortcut icon"></head>',
        ),
      }
    return { status: 200, data: Buffer.from("89504e470d0a1a0a", "hex") }
  })
  const urls = ["https://example.org/path?key=sample#hash", "http://example.org/another"]
  const result = await Promise.all(urls.map(icon))
  assert.match(result[0] ?? "", /^data:image\/png;base64,/)
  assert.equal(result[1], result[0])
  assert.equal(await icon(urls[0]), result[0])
  assert.deepEqual(seen, [
    "https://example.org/favicon.ico",
    "https://example.org/",
    "https://cdn.example.org/icon.png",
  ])
})
test("local hosts, mixed DNS answers, unsafe redirects and non-images leave a cached fallback", async () => {
  assert.equal(publicAddress(["8.8.8.8"]), "8.8.8.8")
  for (const local of [
    "127.0.0.1",
    "192.168.0.8",
    "169.254.169.254",
    "::1",
    "10.0.0.1",
    "100.64.1.2",
    "224.0.1.2",
    "0.0.0.0",
  ])
    assert.throws(() => publicAddress(["8.8.8.8", local]))
  const seen: string[] = []
  const icon = createIconLookup(async (url) => {
    seen.push(url.href)
    if (url.pathname === "/")
      return { status: 200, data: Buffer.from('<link rel="icon" href="http://example.org/image">') }
    return { status: 302, location: "https://127.0.0.1/icon.png", data: Buffer.alloc(0) }
  })
  for (const invalid of [
    "file:///test",
    "https://localhost",
    "https://host.local/",
    "https://127.1",
    "https://[::1]",
    "https://example.org:8443/",
    "https://example.invalid",
  ])
    assert.equal(await icon(invalid), null)
  assert.equal(await icon("https://example.org/a"), null)
  assert.equal(await icon("https://example.org/b"), null)
  assert.deepEqual(seen, ["https://example.org/favicon.ico", "https://example.org/"])
})
