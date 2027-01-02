import assert from "node:assert/strict"
import test from "node:test"
import { addFiles, fileTitle, maxBytes, maxItems } from "@marnikit/portraits"

const sample = { name: "벨리아.조련.PNG", type: "image/png", size: 1200, lastModified: 1 }

test("keeps the original order without replacing duplicates", () => {
  const first = [sample]
  const another = { ...sample, lastModified: 2 }
  const next = addFiles(first, [{ ...sample }, another, another])
  assert.equal(next.skipped, 2)
  assert.equal(next.files[0], sample)
  assert.deepEqual(next.files, [sample, another])
  assert.deepEqual(first, [sample])
})

test("rejects unsupported, empty and oversized files", () => {
  const valid = { ...sample, size: maxBytes }
  const { files, skipped } = addFiles(
    [],
    [
      { ...sample, type: "image/svg+xml" },
      { ...sample, size: 0 },
      { ...sample, size: maxBytes + 1 },
      valid,
    ],
  )
  assert.deepEqual(files, [valid])
  assert.equal(skipped, 3)
})

test("caps the total across batches", () => {
  const incoming = Array.from({ length: maxItems }, (_, i) => ({ ...sample, name: `${i}.png` }))
  assert.equal(addFiles([sample], incoming).skipped, 1)
})

test("strips only the final image extension", () => {
  assert.equal(fileTitle(sample.name), "벨리아.조련")
  assert.equal(fileTitle(".jpg"), ".jpg")
})
