import assert from "node:assert/strict"
import { appendFile, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { type TestContext } from "node:test"
import { createLibrary } from "@marnikit/bdo-local"
import { copyRoster } from "@marnikit/bdo-local/snapshot"
import { first, makeGame, makeTable, missing, other, second, stranger } from "./fixture.ts"

async function setup(t: TestContext, multiple = true) {
  const root = await mkdtemp(join(tmpdir(), "marni-fixture-"))
  t.after(() => rm(root, { force: true, recursive: true }))
  return makeGame(root, multiple)
}

test("pairs numeric IDs exactly, keeps XML order and isolates accounts", async (t) => {
  const paths = await setup(t)
  const db = createLibrary(async () => paths)
  const snapshot = await db.library()
  const [a, b] = snapshot.profiles
  assert(a && b)
  assert.equal(snapshot.partial, false)
  assert(!JSON.stringify(snapshot).includes("여름밤"))
  assert.equal(a.family, "달빛공방")
  assert.equal(b.family, null)
  assert.deepEqual(a.characters, [
    { id: first, order: 0, name: "달그림자", hasPortrait: true },
    { id: second, order: 1, name: "은여울", hasPortrait: true },
  ])
  assert.deepEqual(
    b.characters.map((c) => c.id),
    [other],
  )
  assert(!JSON.stringify(snapshot).includes("외부인"))
  assert(!JSON.stringify(snapshot).includes(paths.documents))
  assert(await db.image(first, snapshot.revision))
  for (const id of [stranger, missing, "../other", "__proto__"])
    assert.equal(await db.image(id, snapshot.revision), null)
})

test("shares startup work, then invalidates images on a single explicit refresh", async (t) => {
  const paths = await setup(t, false)
  let scans = 0
  const db = createLibrary(async () => {
    scans++
    return paths
  })
  const [entry, same] = await Promise.all([db.library(), db.library()])
  assert.equal(entry, same)
  assert.equal(entry.profiles.length, 1)
  await writeFile(
    paths.bcf,
    makeTable([
      [first, "바꾼이름"],
      [second, "은여울"],
      [missing, "여름밤"],
    ]),
  )
  assert.equal((await db.library()).profiles[0]?.characters[0]?.name, "달그림자")
  assert.equal(scans, 1)
  const next = await db.library(true)
  assert.equal(scans, 2)
  assert.equal(next.profiles[0]?.characters[0]?.name, "바꾼이름")
  assert.equal(next.profiles[0]?.key, entry.profiles[0]?.key)
  assert.equal(await db.image(first, entry.revision), null)
  await rename(paths.user, `${paths.user}-offline`)
  const offline = await db.library(true)
  assert(offline.partial)
  assert.deepEqual(offline.profiles, next.profiles)
})

test("never guesses names from malformed, duplicate or unavailable cache records", async (t) => {
  const paths = await setup(t, false)
  const db = createLibrary(async () => paths)
  const bad = makeTable([[first, "첫째"]])
  bad.writeUInt32LE(99, 8)
  for (const bytes of [
    Buffer.from("broken"),
    bad,
    makeTable([
      [first, "!"],
      [first, "둘째"],
    ]),
    makeTable([
      [first, "첫째"],
      [first, "둘째"],
    ]),
  ]) {
    await writeFile(paths.bcf, bytes)
    const state = await db.library(true)
    assert(state.partial)
    assert.equal(state.profiles[0]?.characters[0]?.name, null)
    assert(await db.image(first, state.revision))
  }
  const noInstall = await createLibrary(async () => ({ documents: paths.documents })).library()
  assert.deepEqual(
    noInstall.profiles[0]?.characters.map((c) => c.name),
    [null, null],
  )
})

test("rejects ambiguous ownership and corrupt image input", async (t) => {
  const paths = await setup(t)
  await writeFile(
    join(paths.user, "100002", "gamevariable.xml"),
    `<CharacterOrderList CharacterNo="${first}" Order="0"/>`,
  )
  await writeFile(join(paths.face, `${second}.bmp`), "bad")
  const db = createLibrary(async () => paths)
  const state = await db.library()
  assert(state.partial)
  assert(state.profiles.every((p) => p.characters.every((c) => c.id !== first)))
  assert.equal(await db.image(first, state.revision), null)
  assert.equal(await db.image(second, state.revision), null)
})

test("a completed scan with only conflicts revokes the prior photo allowlist", async (t) => {
  const paths = await setup(t, false)
  const db = createLibrary(async () => paths)
  const before = await db.library()
  assert(await db.image(first, before.revision))
  const { cp } = await import("node:fs/promises")
  await cp(join(paths.user, "100001"), join(paths.user, "100002"), { recursive: true })
  const after = await db.library(true)
  assert(after.partial)
  assert.equal(after.profiles.length, 0)
  assert.equal(await db.image(first, after.revision), null)
  assert.equal(await db.image(first, before.revision), null)
})

test("offscreen copies preserve the roster and exclude unrelated files and cached names", async (t) => {
  const paths = await setup(t)
  await appendFile(paths.orderPath, '<OtherSetting Value="unrelated"/>')
  const original = await readFile(paths.orderPath)
  const dest = await mkdtemp(join(tmpdir(), "marnikit-copy-"))
  t.after(() => rm(dest, { recursive: true, force: true }))
  await copyRoster(paths, dest)
  const documents = join(dest, "Documents")
  const installation = join(dest, "Game")
  const game = join(documents, "Black Desert")
  const copy = await createLibrary(async () => ({ documents, installation })).library()
  const source = await createLibrary(async () => paths).library()
  const records = ({ family, characters }: (typeof source.profiles)[number]) => ({
    family,
    characters,
  })
  assert.deepEqual(copy.profiles.map(records), source.profiles.map(records))
  assert.deepEqual(await readFile(paths.orderPath), original)
  assert(
    !(await readFile(join(game, "UserCache", "100001", "gamevariable.xml"), "utf8")).includes(
      "unrelated",
    ),
  )
  assert(!(await readdir(join(game, "FaceTexture"))).includes(`${stranger}.bmp`))
  for (const [name, unused] of [
    ["Character_PcBasic.bcf", "외부인"],
    ["UserBasic.bcf", "검증외"],
  ] as const) {
    const bcf = await readFile(join(installation, "Cache", "91", name))
    assert(!bcf.includes(Buffer.from(unused, "utf16le")))
  }
  assert.deepEqual(
    await readFile(join(game, "FaceTexture", `${first}.bmp`)),
    await readFile(join(paths.face, `${first}.bmp`)),
  )
  await assert.rejects(copyRoster(paths, dest), { code: "EEXIST" })
})

test("refresh drops missing BMPs even when the XML order and nickname remain", async (t) => {
  const paths = await setup(t, false)
  const db = createLibrary(async () => paths)
  const before = await db.library()
  await rename(join(paths.face, `${first}.bmp`), join(paths.face, "old.bmp"))
  const next = await db.library(true)
  assert.deepEqual(
    next.profiles[0]?.characters.map((c) => c.id),
    [second],
  )
  assert.equal(next.partial, false)
  assert.equal(await db.image(first, before.revision), null)
  assert.equal(await db.image(first, next.revision), null)
})
