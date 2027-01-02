import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"

export async function verifyCustomLabels({ win, run, until, snapshot, changeLanguage }) {
  const click = (selector) => run(`document.querySelector('${selector}').click()`)
  const choose = (selector, value) =>
    run(`(()=>{
 const el=document.querySelector('${selector}')
 Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)})
 el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
 })()`)
  const proof = (text) =>
    until(
      `document.querySelector('.label-proof canvas')?.getAttribute('aria-label')===${JSON.stringify(text)}`,
    )
  const shot = async (name) => {
    await delay(180)
    await snapshot(name)
    if (name.startsWith("custom-labels")) {
      assert(
        await run(`(()=>{
        const q=s=>document.querySelector(s)
        const rect=s=>q(s).getBoundingClientRect()
        const edge=rect('.label-actions').top
        return rect('.label-options').bottom<=edge && rect('.label-proof p').bottom<=edge &&
          rect('.label-expression').bottom<=rect('.label-options').bottom+1 &&
          q('.edit-dialog').scrollHeight<=q('.edit-dialog').clientHeight
      })()`),
        name,
      )
    }
    assert(
      await run(
        `[...document.querySelectorAll('dialog[open],.label-options,.label-positions,.label-expression')].every(el=>el.scrollWidth<=el.clientWidth+1)&&[...document.querySelectorAll('.save-labels,.label-proof .frame')].every(el=>el.getBoundingClientRect().bottom<=innerHeight)`,
      ),
      name,
    )
  }
  await click(".card")
  await until("document.querySelector('select[data-kind=boss]')?.value==='boss:karanda'")
  let id
  for (const title of ["마노스-하이델", "생활반복퀘"]) {
    await click(".add-tag")
    await until("!!document.querySelector('.tag-group')")
    await choose(".tag-group", id ?? "new")
    if (!id) await choose(".group-title", "주간퀘")
    await choose(".tag-name", title)
    await click(".edit-dialog .primary")
    await until(
      "!document.querySelector('.tag-name')&&document.querySelector('.tag-block h4')?.innerText==='주간퀘'",
    )
    id = await run("document.querySelector('.tag-filter option[value^=\"group:\"]').value")
  }
  await choose(".tag-filter", id)
  await until("document.querySelectorAll('.card').length===1")
  await choose(".tag-filter", "")
  await click(".manage-groups")
  await until("document.querySelectorAll('.members [aria-pressed=true]').length===2")
  await shot("tag-groups-ko")
  await click(".group-editor .primary")
  await click(".manage-groups")
  await click(".new-group")
  await choose(".group-title", "임시 분류")
  await click('[data-member="custom:horse"]')
  await click(".group-editor .primary")
  await click(".manage-groups")
  const temporary = await run("document.querySelector('.group-switch option:last-child').value")
  await choose(".group-switch select", temporary)
  await until("document.querySelector('.group-title').value==='임시 분류'")
  await click(".delete-group")
  await click(".delete-group")
  await until(
    `!document.querySelector('.group-editor')&&document.querySelector('[data-tag="custom:horse"]').getAttribute('aria-pressed')==='true'&&!document.querySelector('.tag-filter option[value="${temporary}"]')`,
  )
  await click(".label-settings")
  await click("[data-source=boss] .edit-label")
  await choose(".label-template", "{tagName} 주차용")
  await proof("카란다 주차용, 레인저")
  await click(".add-label")
  await choose(".label-template", "주차용")
  await proof("카란다 주차용, 주차용, 레인저")
  await choose(".label-source", id)
  await choose(".label-template", "{tagName}")
  await proof("카란다 주차용, 마노스-하이델, 생활반복퀘, 레인저")
  await click("[data-editing=true] [data-position=bottom]")
  await proof("카란다 주차용, 레인저, 마노스-하이델, 생활반복퀘")
  await shot("custom-labels-ko")
  const pixels = await run("document.querySelector('.label-proof canvas').toDataURL()")
  await click(".save-labels")
  await until("!document.querySelector('.label-proof')")
  for (const target of [".large canvas", ".card canvas"]) {
    assert.equal((await run(`document.querySelector('${target}').toDataURL()`)) === pixels, true)
  }
  await click(".batch")
  await until("!!document.querySelector('.batch-photo canvas')")
  assert.equal(
    (await run("document.querySelector('.batch-photo canvas').toDataURL()")) === pixels,
    true,
  )
  await click(".edit-dialog .actions button")
  await until("!document.querySelector('.edit-dialog')")
  await shot("grouped-tags-ko")
  await click(".manage-groups")
  await choose(".group-title", "주간 의뢰")
  await click(".group-editor .primary")
  await until(
    "document.querySelector('.tag-block h4').innerText==='주간 의뢰' && document.querySelector('.large canvas').getAttribute('aria-label').includes('마노스-하이델')",
  )
  await click(".manage-groups")
  await choose(".group-title", "주간퀘")
  await click(".group-editor .primary")
  win.setContentSize(1040, 680)
  await until("innerWidth===1040")
  for (const lang of ["ko", "en"]) {
    if (lang === "en") await changeLanguage(lang)
    await click(".label-settings")
    await click('[data-source^="extra:"] .edit-label')
    await until(`document.querySelector('.label-source')?.value==='${id}'`)
    await shot(`custom-labels-min-${lang}`)
    await click(".remove-label")
    await until("!document.querySelector('.label-source')")
    await click(".cancel-labels")
    await click(".manage-groups")
    await click(".delete-group")
    await until("!!document.querySelector('.group-editor [role=alert]')")
    await shot(`tag-groups-min-${lang}`)
    await click(".group-editor .actions button:nth-child(2)")
  }
  win.setContentSize(1360, 860)
  await changeLanguage("ko")
  for (const title of ["마노스-하이델", "생활반복퀘"])
    await click(`[data-tag="user:custom:${title}"]`)
  await until(
    "document.querySelector('.large canvas')?.getAttribute('aria-label')==='카란다 주차용, 레인저'",
  )
  console.log(
    "Custom labels: category filter, literal, template, batch, pixels, cancel, KO/EN minimum OK",
  )
}
