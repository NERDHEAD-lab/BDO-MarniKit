import assert from "node:assert/strict"
import fs, { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { syncBuiltinESMExports } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { type TestContext } from "node:test"
import { createLibrary, createPortraitStore } from "@marnikit/bdo-local"
import type { PortraitRequest } from "@marnikit/portraits"
import { first, makeGame, other, second } from "./fixture.ts"

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "marni-backup-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const game = await makeGame(dir)
  const locate = async () => game
  const root = join(dir, "backups")
  const store = createPortraitStore(root, locate)
  const cache = createLibrary(locate)
  const snapshot = await store.inspect(await cache.library(), cache.target)
  const family = snapshot.profiles[0]
  assert(family?.history)
  const path = (id: string) => join(game.face, `${id}.bmp`)
  const originals = await Promise.all([first, second].map((id) => readFile(path(id))))
  const request: PortraitRequest = {
    action: "apply",
    family: family.key,
    revision: snapshot.revision,
    changes: family.characters.map(({ id, name }) => {
      const expected = family.history?.[id]?.current
      assert(expected)
      const pixels = new Uint8Array(624 * 804 * 4)
      pixels.set([17, 31, 43, 255])
      return {
        id,
        name,
        expected,
        edit: {
          tag: "boss:karanda",
          stamp: "a".repeat(64),
          base: new Uint8Array(pixels.length),
          pixels,
        },
      }
    }),
  }
  return { request, path, originals, store, snapshot, cache, root, locate }
}

test("rejects stale names, wrong accounts, duplicate IDs and replaced files before changing a group", async (t) => {
  const { request, path, originals, store, snapshot } = await fixture(t)
  const [a, b] = request.changes
  assert(a && b)
  for (const invalid of [
    { ...b, id: other },
    { ...b, name: "바뀐이름" },
    a,
    { ...b, id: "../escape" },
  ]) {
    assert.equal(await store.write({ ...request, changes: [a, invalid] }, snapshot), "changed")
  }
  const external = await readFile(path(other))
  await writeFile(path(second), external)
  assert.equal(await store.write(request, snapshot), "changed")
  assert.deepEqual(await readFile(path(first)), originals[0])
  assert.deepEqual(await readFile(path(second)), external)
})

test("fixed 32-bit BMP, persistent clean source and damaged original blocking restoration", async (t) => {
  const { request, path, store, snapshot, cache, root, locate } = await fixture(t)
  assert.equal(await store.write(request, snapshot), "ok")
  const bmp = await readFile(path(first))
  assert.equal(bmp.length, 54 + 624 * 804 * 4)
  assert.deepEqual([...bmp.subarray(54 + 803 * 624 * 4, 58 + 803 * 624 * 4)], [43, 31, 17, 255])
  const after = createPortraitStore(root, locate)
  const state = await after.inspect(await cache.library(true), cache.target)
  const history = state.profiles[0]?.history
  assert(history?.[second]?.first && history[first]?.applied)
  const clean = await after.image(first, Uint8Array.from(bmp))
  assert(clean)
  assert.deepEqual([...clean.subarray(54 + 803 * 624 * 4, 58 + 803 * 624 * 4)], [0, 0, 0, 255])
  assert(bmp.subarray(54, 54 + 144 * 624 * 4).equals(clean.subarray(54, 54 + 144 * 624 * 4)))
  const changes = request.changes.map((row) => ({
    ...row,
    expected: history[row.id]?.current ?? "",
  }))
  await writeFile(join(root, request.family, `${history[second].first}.bmp`), "bad")
  assert.equal(
    await after.write({ ...request, revision: state.revision, action: "first", changes }, state),
    "failed",
  )
  assert.deepEqual(await readFile(path(first)), bmp)
})

test("a failed second replacement rolls back the first file and its pending state", async (t) => {
  const { request, path, store, snapshot, originals, cache } = await fixture(t)
  const rename = fs.rename
  const stub = t.mock.method(fs, "rename", async (a: string, b: string) => {
    if (b === path(second)) throw Error("second file in use")
    return rename(a, b)
  })
  syncBuiltinESMExports()
  try {
    assert.equal(await store.write(request, snapshot), "failed")
    assert(stub.mock.calls.some((call) => call.arguments[1] === path(first)))
  } finally {
    stub.mock.restore()
    syncBuiltinESMExports()
  }
  assert.deepEqual(await readFile(path(first)), originals[0])
  assert.deepEqual(await readFile(path(second)), originals[1])
  const result = await store.inspect(await cache.library(true), cache.target)
  assert.equal(result.profiles[0]?.history?.[first]?.applied, undefined)
})

test("the first snapshot survives interruption and another game photo before restart", async (t) => {
  const { request, path, store, snapshot, originals, cache, root, locate } = await fixture(t)
  const index = join(root, request.family, "index.json")
  const rename = fs.rename
  let prepared: Buffer | undefined
  const stub = t.mock.method(fs, "rename", async (a: string, b: string) => {
    if (b === index && !prepared) prepared = await readFile(a)
    return rename(a, b)
  })
  syncBuiltinESMExports()
  try {
    assert.equal(await store.write(request, snapshot), "ok")
  } finally {
    stub.mock.restore()
    syncBuiltinESMExports()
  }
  assert(prepared)
  await writeFile(index, prepared)
  await writeFile(path(first), await readFile(path(other)))
  const restarted = createPortraitStore(root, locate)
  const state = await restarted.inspect(await cache.library(true), cache.target)
  const history = state.profiles[0]?.history
  assert(history?.[first]?.first && history[second]?.applied)
  assert.equal(history[first].applied, undefined)
  const changes = request.changes.map((row) => ({
    ...row,
    expected: history[row.id]?.current ?? "",
  }))
  assert.equal(
    await restarted.write(
      { ...request, revision: state.revision, action: "first", changes },
      state,
    ),
    "ok",
  )
  assert.deepEqual(await readFile(path(first)), originals[0])
  assert.deepEqual(await readFile(path(second)), originals[1])
})
