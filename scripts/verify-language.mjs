import assert from "node:assert/strict"
import { languages, messages } from "@marnikit/i18n"

export async function selectLanguage(run, value) {
  const state = await run(`(()=>{
    const select=document.querySelector('.settings[open] select[name=language]')
    const options=Array.from(select.options,o=>[o.value,o.text])
    select.value=${JSON.stringify(value)}
    select.dispatchEvent(new Event("change",{bubbles:true}))
    return {options,value:select.value}
  })()`)
  assert.equal(state.value, value)
  assert.equal(state.options[0][0], "system")
  assert.deepEqual(
    state.options.slice(1),
    languages.map((code) => [code, messages[code].native]),
  )
}
