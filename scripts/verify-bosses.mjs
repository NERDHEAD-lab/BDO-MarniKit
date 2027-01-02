import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"
import { bossName, includedBosses, includedCatalog } from "@marnikit/portraits"

import { verifyLabels, verifyPortraitPNG } from "./verify-labels.mjs"

// Exercise the shipped catalog without changing the system clock or sending desktop input.
export async function verifyBosses({ run, until, snapshot, win, changeLanguage }) {
  const click = (s) => run(`document.querySelector(${JSON.stringify(s)}).click()`)
  const gift = includedBosses.find((b) => b.id === "kr-125c-10zg-122p-13f4")
  assert(gift)
  const id = `boss:${gift.id}`
  const option = `select[data-kind=boss] option[value="${id}"]`
  const choose = (id) =>
    run(
      `(()=>{const el=document.querySelector('select[data-kind=boss]');el.value=${JSON.stringify(id)};el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const advance = async (at) => {
    await run(`Date.now=()=>${Date.parse(at)};window.dispatchEvent(new Event('focus'));true`)
  }
  const shot = async (name) => {
    await delay(160)
    await snapshot(name)
  }
  const gallery = async () => {
    await click(".to-presets")
    await until(`document.querySelector('.boss-jumps [aria-current]')?.dataset.category==='world'
      && document.querySelectorAll('.boss-section').length===5
      && [...document.querySelectorAll('.boss-gallery img')].every(i=>i.naturalWidth===624 && i.naturalHeight===804)`)
  }
  const group = async (category, lang) => {
    const bosses = includedBosses.filter(
      (b) => !b.mayReplace?.length && b.categories.includes(category),
    )
    const selector = `.boss-section[data-category=${category}]`
    await click(`.boss-jumps [data-category=${category}]`)
    await until(`(()=>{
      const pane = document.querySelector('.boss-sections')
      const target = document.querySelector('${selector}')
      const nav = document.querySelector('.boss-jumps')
      const y = target.getBoundingClientRect().top - pane.getBoundingClientRect().top
      return nav.querySelector('[aria-current]')?.dataset.category === '${category}' &&
        nav.getBoundingClientRect().bottom <= pane.getBoundingClientRect().top + 1 &&
        y >= -1 && y < pane.clientHeight &&
        (y < 1 || pane.scrollHeight-pane.scrollTop-pane.clientHeight < 1)
    })()`)
    assert.deepEqual(
      await run(`[...document.querySelectorAll('${selector} img')].map(i=>i.alt).sort()`),
      bosses.map((b) => bossName(includedCatalog.i18n, b.id, lang)).sort(),
    )
    assert(
      await run(`document.querySelectorAll('.boss-section').length===5 &&
      [...document.querySelectorAll('.boss-gallery,.boss-jumps,.boss-sections')].every(s=>s.scrollWidth<=s.clientWidth && s.clientWidth>0)`),
    )
  }
  await run("window.actualNow=Date.now;true")
  await advance("2026-12-17T00:00:00+09:00")
  await until(`document.querySelector('${option}')?.textContent.includes('진행 중')`)
  assert.deepEqual(
    await run("[...document.querySelectorAll('select[data-kind=boss] optgroup')].map(o=>o.label)"),
    ["월드", "필드", "수렵", "이벤트", "길드"],
  )
  assert.equal(
    await run(
      `!!document.querySelector('select[data-kind=boss] option[value="boss:blackPhoenix"]')`,
    ),
    false,
  )
  await choose(id)
  await until("document.querySelector('.boss-period')?.innerText.includes('12.30 05:00 KST')")
  await click(".card:nth-child(2)")
  await choose("boss:karanda")
  await click(".card")
  await gallery()
  assert.deepEqual(
    await run(
      "[...document.querySelectorAll('.boss-jumps button')].map(b=>b.firstChild.textContent.trim())",
    ),
    ["월드", "필드", "수렵", "이벤트", "길드"],
  )
  await group("world", "ko")
  await shot("boss-gallery-ko")
  await group("field", "ko")
  await shot("boss-gallery-field")
  await run("document.querySelector('.boss-sections').scrollTo({top:0,behavior:'instant'})")
  await until("document.querySelector('.boss-jumps [aria-current]')?.dataset.category==='world'")
  await run(`(()=>{
    const list=document.querySelector('.boss-sections')
    const field=list.querySelector('[data-category=field]')
    list.scrollTo({top:field.getBoundingClientRect().top-list.getBoundingClientRect().top+12,behavior:'instant'})
  })()`)
  await until("document.querySelector('.boss-jumps [aria-current]')?.dataset.category==='field'")
  await group("hunting", "ko")
  await shot("boss-gallery-hunting")
  await group("guild", "ko")
  await shot("boss-gallery-guild")
  await group("event", "ko")
  await shot("boss-gallery-event")
  const original = await run("document.querySelector('.boss-gallery [data-state=active] img').src")
  await verifyLabels({ run, until, click, shot, win })
  await click(".batch")
  await until(
    "document.querySelectorAll('.matches img').length===2 && !!document.querySelector('.confirm-batch:enabled')",
  )
  assert.deepEqual(
    await run(
      "[...document.querySelectorAll('.batch-photo canvas')].map(c=>c.getAttribute('aria-label'))",
    ),
    ["선물상자", "카란다"],
  )
  await click(".confirm-batch")
  await until("document.querySelectorAll('.card img[src^=data]').length===2")
  assert((await run("document.querySelector('.card img').src")) === original)
  await verifyPortraitPNG({ win, run, until, click })
  await shot("gift-active-ko")
  await changeLanguage("en")
  await until("!!document.querySelector('.boss-period')")
  win.setContentSize(1040, 680)
  await until("innerWidth===1040&&document.documentElement.scrollWidth<=1040")
  await gallery()
  await group("world", "en")
  await shot("boss-gallery-world-en")
  await run(
    "document.querySelector('.boss-section[data-category=world]').scrollIntoView({block:'end',behavior:'instant'})",
  )
  await shot("boss-gallery-world-end-en")
  await group("field", "en")
  await shot("boss-gallery-en")
  await group("event", "en")
  assert(
    (await run("document.querySelector('.boss-gallery [data-state=active] img').src")) === original,
  )
  await click(".to-editor")
  await advance("2026-12-30T05:00:00+09:00")
  await until(
    `document.querySelector('${option}')?.disabled && document.querySelector('${option}').textContent.includes('Ended')`,
  )
  const selected = await run(
    "document.querySelector('select[data-kind=boss]').selectedOptions[0].textContent",
  )
  assert.equal(selected.trim().replace(/\s+/g, " "), "Gift Box Ended")
  assert.equal(
    await run("document.querySelector('.large canvas').getAttribute('aria-label')"),
    "Gift Box",
  )
  await shot("gift-ended-en")
  await click(".label-settings")
  await click("[data-source=name] input")
  await click("[data-theme=custom]")
  await until("document.querySelector('.label-proof img')?.naturalWidth===624")
  assert(
    await run(`(()=>{
    const dialog=document.querySelector('.edit-dialog')
    return dialog.scrollHeight<=dialog.clientHeight && dialog.scrollWidth<=dialog.clientWidth &&
      document.querySelector('.label-proof canvas').getAttribute('aria-label')==='Gift Box, 달그림자'
  })()`),
  )
  await shot("portrait-labels-en")
  await click(".cancel-labels")
  await click(".batch")
  await until(
    "document.querySelectorAll('.matches img').length===1 && document.querySelector('.matches strong').textContent==='Karanda'",
  )
  await click(".edit-dialog .actions button")
  await click(".undo")
  await until("document.querySelectorAll('.card img[src^=blob]').length===2")
  await choose("")
  await click(".card:nth-child(2)")
  await choose("")
  await click(".card")
  await run(
    "Date.now=window.actualNow;delete window.actualNow;window.dispatchEvent(new Event('focus'));true",
  )
  win.setContentSize(1360, 860)
  await changeLanguage("ko")
  await until("!!document.querySelector('.editor-fields')&&innerWidth===1360")
  assert(await run("!document.querySelector('.card canvas,.large canvas')"))
  console.log("Default boss gallery, localized labels and event expiry OK")
}
