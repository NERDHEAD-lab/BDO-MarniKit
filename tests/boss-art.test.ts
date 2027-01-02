import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type TestContext, test } from "node:test"
import { writeAtomic } from "@marnikit/desktop/storage"
import { bossArtCache } from "@marnikit/portraits/boss-art"
import { root } from "@marnikit/portraits/boss-feed"

const hash = (body: Buffer) => createHash("sha256").update(body).digest("hex")
const portrait = (id: string) =>
  readFileSync(new URL(`../assets/bosses/${id}.webp`, import.meta.url))
const first = portrait("vell")
const second = portrait("karanda")
function fixture(t: TestContext, decode = async () => true) {
  const home = mkdtempSync(join(tmpdir(), "marnikit-art-"))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const ids = ["newBoss"]
  const index = {
    version: 1,
    icons: {},
    portraits: { newBoss: hash(first), unknown: hash(second) } as Record<string, string>,
  }
  let data: Buffer = first
  let mime = "image/webp"
  const urls: string[] = []
  const request: typeof fetch = async (url, init) => {
    assert.equal(init?.credentials, "omit")
    assert.equal(init?.redirect, "error")
    urls.push(String(url))
    if (urls.at(-1) === `${root}images/manifest.json`) return Response.json(index)
    return new Response(new Uint8Array(data), { headers: { "Content-Type": mime } })
  }
  const open = () => {
    const art = bossArtCache(home, writeAtomic, decode)
    art.load(ids)
    return art
  }
  return {
    home,
    open,
    ids,
    index,
    request,
    urls,
    set: (bytes: Buffer, type = "image/webp") => {
      data = bytes
      mime = type
    },
  }
}

test("Pages downloads only changed images for known IDs and reuses disk cache after restart", async (t) => {
  const f = fixture(t)
  const a = f.open()
  assert.deepEqual(a.snapshot(), { icons: {}, portraits: {} })
  assert(await a.refresh(f.ids, f.request))
  assert.deepEqual(f.urls, [
    `${root}images/manifest.json`,
    `${root}images/portraits/newBoss.webp?v=${hash(first)}`,
  ])
  const b = f.open()
  assert.deepEqual(b.snapshot(), a.snapshot())
  assert.equal(await b.refresh(f.ids, f.request), false)
  assert.equal(f.urls.length, 3)
  f.set(second)
  f.index.portraits.newBoss = hash(second)
  assert(await b.refresh(f.ids, f.request))
  assert.equal(f.urls.length, 5)
  assert.equal(
    f.open().snapshot().portraits.newBoss,
    `data:image/webp;base64,${second.toString("base64")}`,
  )
  delete f.index.portraits.newBoss
  assert(await b.refresh(f.ids, f.request))
  assert.deepEqual(f.open().snapshot().portraits, {})
})

test("Offline, untrusted URLs, bad hashes, bad MIME and invalid dimensions preserve the last usable cache", async (t) => {
  const f = fixture(t)
  const a = f.open()
  assert(await a.refresh(f.ids, f.request))
  const previous = a.snapshot()
  await assert.rejects(
    a.refresh(f.ids, async () => {
      throw Error("offline")
    }),
  )
  f.index.portraits["../hero"] = hash(second)
  await assert.rejects(a.refresh(f.ids, f.request))
  delete f.index.portraits["../hero"]
  f.index.portraits.newBoss = hash(second)
  assert.equal(await a.refresh(f.ids, f.request), false)
  f.set(second, "image/png")
  assert.equal(await a.refresh(f.ids, f.request), false)
  const wrong = Buffer.from(second)
  wrong.fill(0, 20, 31)
  f.set(wrong)
  f.index.portraits.newBoss = hash(wrong)
  assert.equal(await a.refresh(f.ids, f.request), false)
  assert.deepEqual(a.snapshot(), previous)
  assert.deepEqual(f.open().snapshot(), previous)
})

test("A damaged cache file is ignored, then repaired by a verified download", async (t) => {
  const f = fixture(t)
  assert(await f.open().refresh(f.ids, f.request))
  const dir = join(f.home, "boss-art-v1")
  const [cacheFile] = readdirSync(dir)
  assert(cacheFile)
  const path = join(dir, cacheFile)
  const bad = readFileSync(path)
  bad.writeUInt8(bad.readUInt8(bad.length - 1) ^ 1, bad.length - 1)
  writeFileSync(path, bad)
  const clean = f.open()
  assert.deepEqual(clean.snapshot().portraits, {})
  assert(await clean.refresh(f.ids, f.request))
  assert.deepEqual(f.open().snapshot(), clean.snapshot())
})

test("A replacement rejected by the image decoder cannot overwrite the last good portrait", async (t) => {
  let valid = true
  const f = fixture(t, async () => valid)
  const art = f.open()
  assert(await art.refresh(f.ids, f.request))
  const cached = art.snapshot()
  valid = false
  f.set(second)
  f.index.portraits.newBoss = hash(second)
  assert.equal(await art.refresh(f.ids, f.request), false)
  assert.deepEqual(art.snapshot(), cached)
  assert.deepEqual(f.open().snapshot(), cached)
})
