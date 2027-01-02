import assert from "node:assert/strict"
import test from "node:test"
import { language, languages, messages, preference } from "@marnikit/i18n"

test("system language selects Korean or falls back to English, explicit choice wins", () => {
  assert.equal(language(preference(null), "ko-QM"), "ko")
  assert.equal(language(preference("obsolete"), "en-QM"), "en")
  assert.equal(language("system", "qaa-QM"), "en")
  assert.equal(language("ko", "en-US"), "ko")
  assert.equal(language("en", "ko_KR"), "en")
})

test("registered translations round-trip between saved language and system locale", () => {
  assert.deepEqual(languages, Object.keys(messages))
  for (const code of languages) {
    assert.equal(preference(code), code)
    assert.equal(language("system", code.toUpperCase()), code)
    assert(messages[code].native.trim())
  }
  assert.equal(language("system", "KO_qm"), "ko")
  for (const bad of ["constructor", "toString", "__proto__", "not-registered", null, 42]) {
    assert.equal(preference(bad), "system")
  }
})

test("English counts and Korean labels preserve local names", () => {
  assert.equal(messages.en.organize.matched(2, 2), "2 of 2 matched")
  assert.equal(messages.en.editor.characters(1), "1 character")
  assert.equal(messages.en.editor.characters(0), "0 characters")
  assert.equal(messages.ko.editor.characters(2), "2명")
  assert.match(messages.en.editor.position("초롱", null), /^초롱/)
})
