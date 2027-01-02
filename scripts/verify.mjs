import assert from "node:assert/strict"
import dns from "node:dns/promises"
import { readFile, utimes, writeFile } from "node:fs/promises"
import https from "node:https"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { language, messages } from "@marnikit/i18n"
import { app, shell } from "electron"
import { runOffscreen } from "./offscreen.mjs"
import { verifyBosses } from "./verify-bosses.mjs"
import { verifyCalendar } from "./verify-calendar.mjs"
import { verifyCustomLabels } from "./verify-custom-labels.mjs"
import { selectLanguage } from "./verify-language.mjs"
import { verifyTags } from "./verify-tags.mjs"
import { verifyWindow } from "./verify-window.mjs"

async function check({ win, run, until, capture }) {
  // Keep the real renderer, bridge, URL checks, cache, and decoding. Isolate OS and transport.
  const opened = []
  shell.openExternal = async (url) => {
    opened.push(url)
  }
  const hosts = []
  const icon = await readFile("assets/icons/MarniKit.png")
  const fixtureSites = ["example.org", "x.com", "www.instagram.com"]
  const lookup = dns.lookup,
    get = https.get
  const live = process.env.MARNIKIT_VERIFY_PUBLIC_ICONS === "1"
  dns.lookup = async (host, options) => {
    assert(fixtureSites.includes(host))
    hosts.push(host)
    if (live && host !== "example.org") return lookup(host, options)
    return [{ address: "8.8.8.8", family: 4 }]
  }
  https.get = (options, receive) => {
    if (live && options.servername !== "example.org") return get(options, receive)
    const response = new PassThrough()
    response.headers = {}
    response.statusCode = options.servername === "example.org" ? 404 : 200
    queueMicrotask(() => {
      receive(response)
      response.end(icon)
    })
    return response
  }
  assert.equal(await run("window.portraits.openAuthorLink('file:///example')"), false)
  assert.equal(opened.length, 0)
  async function snapshot(name) {
    const folder = process.env.MARNIKIT_CAPTURE
    if (!folder) return
    const frame = await capture()
    await writeFile(join(folder, `${name}.png`), frame.toPNG())
  }
  assert(!win.isVisible())
  if (process.env.MARNIKIT_TEST_PHASE === "restart") {
    await until("document.querySelector('.toggle-sidebar')?.ariaExpanded==='false'")
    await run("document.querySelector('.toggle-sidebar').click()")
    await until("document.querySelector('.toggle-sidebar').ariaExpanded==='true'")
  }
  await until(
    "document.querySelector('.brand img')?.naturalWidth === 32 && document.querySelector('.brand img').width === 32",
  )
  assert(await run("typeof require === 'undefined' && typeof process === 'undefined'"))
  assert(await run("!!document.querySelector('meta[http-equiv=Content-Security-Policy]')"))
  await until(
    "document.querySelectorAll('.sources button').length===3 && document.querySelector('.large img')?.naturalWidth===156",
  )
  const system = await run("window.systemLanguage")
  const preferred = app.getPreferredSystemLanguages()[0] || app.getSystemLocale()
  assert.equal(system, language("system", preferred))
  const other = system === "ko" ? "en" : "ko"
  async function verifyLanguage(locale) {
    const {
      brand,
      sidebar: { editor: heading },
    } = messages[locale]
    await until(
      `document.documentElement.lang==='${locale}' && document.title===${JSON.stringify(brand)} && document.querySelector('.brand').innerText===${JSON.stringify(brand)} && document.querySelector('h1').innerText===${JSON.stringify(heading)}`,
    )
    assert.equal(win.getTitle(), brand)
    assert(
      await run(
        "document.querySelector('.brand').scrollWidth <= document.querySelector('.brand').clientWidth && document.documentElement.scrollWidth<=innerWidth",
      ),
    )
  }
  async function changeLanguage(value, capture) {
    await run("document.querySelector('.settings-trigger').click()")
    await until("document.querySelector('.settings').open")
    await selectLanguage(run, value)
    await verifyLanguage(value === "system" ? system : value)
    assert.equal(
      await run("document.querySelector('.settings select[name=language]').value"),
      value,
    )
    if (capture) await snapshot(capture)
    await run("document.querySelector('.settings-head button').click()")
    await until("!document.querySelector('.settings').open")
  }
  if (process.env.MARNIKIT_TEST_PHASE === "restart") {
    await until("document.querySelector('.identity h3')?.innerText==='새벽별'")
    await verifyLanguage(other)
    assert.equal(await run("document.querySelectorAll('.chip[aria-pressed=true]').length"), 0)
    await run("document.querySelectorAll('.sources button')[1].click()")
    await until(
      "document.querySelector('select[data-kind=boss]')?.value==='boss:karanda' && document.querySelectorAll('.chip[aria-pressed=true]').length===2",
    )
    await run("document.querySelector('.label-settings').click()")
    await until(
      "document.querySelector('[data-source=job] input')?.checked && document.querySelector('[data-field=fit]')?.checked",
    )
    await run(`document.querySelector('[data-source^="extra:"] .edit-label').click()`)
    await until(
      "document.querySelector('.label-source')?.selectedOptions[0]?.textContent==='주간퀘'",
    )
    await run("document.querySelector('.cancel-labels').click()")
    await run("document.querySelector('.to-presets').click()")
    await until(
      "document.querySelector('.shelf-pick')?.value==='1' && document.querySelectorAll('.rule').length===3",
    )
    await run("document.querySelector('.batch').click()")
    await until(
      "!!document.querySelector('.excluded [data-type=class]') && document.querySelector('.included li').dataset.type==='boss' && !!document.querySelector('.excluded [data-type=class] .tag-peek button') && document.querySelector('.origin small')?.textContent==='바닐라 보스' && document.querySelectorAll('.origin small')[1]?.textContent==='귀여운 버전'",
    )
    await snapshot("presets-restart")
    await run("document.querySelector('.edit-dialog .actions button').click()")
    await run("document.querySelector('.manage-resources').click()")
    await until("!!document.querySelector('.expand-resource')")
    await run("document.querySelector('.expand-resource').click()")
    await until("document.querySelectorAll('.resource-info .author-chip').length===3")
    await run(
      "document.querySelector('.resource-manager').closest('dialog').querySelector('.settings-head button').click()",
    )
    await run("document.querySelector('.to-editor').click()")
    await until("!!document.querySelector('.editor-fields')")
    await changeLanguage("system")
    assert(await run("localStorage.getItem('marnikit.language')===null"))
    await writeFile(join(process.env.MARNIKIT_TEST_DIR, "restart"), "ok")
    console.log("Language restart and system reset OK")
    return
  }
  assert(await run("document.querySelector('.sources button').innerText.includes('달빛공방')"))
  assert.deepEqual(await run("[...document.querySelectorAll('.filename')].map(el=>el.innerText)"), [
    "달그림자",
    "은여울",
  ])
  await verifyLanguage(system)
  await changeLanguage("ko", "settings-ko")
  await verifyWindow({ win, run, until, snapshot })
  await snapshot("roster")
  await verifyCalendar({ win, run, until, snapshot })
  await verifyBosses({ win, run, until, snapshot, changeLanguage })
  await verifyTags({ win, run, until, snapshot, hosts, opened, changeLanguage })
  await verifyCustomLabels({ win, run, until, snapshot, changeLanguage })
  const later = new Date(Date.now() + 120000)
  await utimes(
    join(process.env.MARNIKIT_TEST_DIR, "Documents/Black Desert/UserCache/100002/gamevariable.xml"),
    later,
    later,
  )
  const firstRevision = await run("window.portraits.library().then(l=>l.revision)")
  await run("document.querySelector('.reload').click()")
  await until(`window.portraits.library().then(l=>l.revision>${firstRevision})`)
  await until(
    "!document.querySelector('.reload').disabled && document.querySelector('.identity h3')?.innerText==='달그림자'",
  )

  assert.equal(await run("document.querySelectorAll('.card').length"), 2)
  await run("document.querySelectorAll('.sources button')[1].click()")
  await until(
    "document.querySelectorAll('.card').length===1 && document.querySelector('.identity h3')?.innerText==='새벽별' && document.querySelector('.large img')?.naturalWidth===156",
  )
  await run("document.querySelector('.sources button').click()")
  await until("document.querySelector('.identity h3')?.innerText==='달그림자'")
  await run("document.querySelectorAll('.card')[1].click()")
  await until("document.querySelector('.identity h3')?.innerText==='은여울'")
  const revision = await run("window.portraits.library().then(l=>l.revision)")
  await run("document.querySelector('.reload').click()")
  await until(`window.portraits.library().then(l=>l.revision>${revision})`)
  await until(
    "document.querySelector('.identity h3')?.innerText==='은여울' && document.querySelector('.large img')?.naturalWidth===156",
  )
  win.setContentSize(1040, 680)
  await until("window.innerWidth===1040")
  await verifyLanguage("ko")
  await snapshot("roster-small")
  await changeLanguage("en", "settings-en")
  await until(
    "document.querySelector('.identity h3')?.innerText==='은여울' && !document.querySelector('.failure')",
  )
  await snapshot("roster-en")
  await run("document.querySelector('.to-presets').click()")
  await until("document.querySelectorAll('.rule').length===3")
  assert(
    await run(
      "document.querySelector('.preset-page').scrollWidth<=document.querySelector('.preset-page').clientWidth",
    ),
  )
  await snapshot("presets-en")
  await run("document.querySelector('.manage-resources').click()")
  await until("!!document.querySelector('.expand-resource')")
  await run("document.querySelector('.expand-resource').click()")
  await until("!!document.querySelector('.resource-tags')")
  assert.equal(await run("document.querySelector('.pack-comment h4').innerText"), "Comment")
  assert(
    await run(
      "document.querySelector('.resource').getBoundingClientRect().bottom <= document.querySelector('.resources').getBoundingClientRect().bottom",
    ),
  )
  await snapshot("resources-en")
  await run("document.querySelector('.edit-pack').click()")
  await until("!!document.querySelector('.draft-tag')")
  await until(
    "document.querySelector('.author-field label')?.textContent==='Author links' && document.querySelectorAll('.composer .author-chip').length===3",
  )
  assert(
    await run(
      "document.querySelector('.composer').scrollWidth<=document.querySelector('.composer').clientWidth && document.querySelector('.save-draft').getBoundingClientRect().bottom<=innerHeight",
    ),
  )
  await snapshot("compose-en")
  await run(`(()=>{
    const input=document.querySelector('#pack-links')
    input.focus()
    const data=new DataTransfer()
    data.setData('text/plain',Array.from({length:5},(_,i)=>'https://example.org/extra-profile-link-0'+i).join(' '))
    input.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data,cancelable:true}))
  })()`)
  await until("document.querySelectorAll('.composer .author-chip').length===8")
  assert(
    await run(`(()=>{
    const field=document.querySelector(".author-links:has(input)").getBoundingClientRect()
    const input=document.querySelector("#pack-links").getBoundingClientRect()
    return input.bottom<=field.bottom && input.top>=field.top && document.querySelector('.composer').scrollWidth<=document.querySelector('.composer').clientWidth && document.querySelector('.save-draft').getBoundingClientRect().bottom<=innerHeight
  })()`),
  )
  await snapshot("compose-eight-en")
  await run(`(()=>{
    const data=new DataTransfer()
    data.setData('text/plain','https://example.org/ninth')
    document.querySelector('#pack-links').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data,cancelable:true}))
  })()`)
  await until("document.querySelector('#link-error')?.innerText==='Add up to 8 links.'")
  await run("document.querySelector('.save-draft').click()")
  assert(await run("document.querySelectorAll('.composer .author-chip').length===8"))
  assert(
    await run(
      "document.querySelector('.composer').closest('dialog').scrollHeight<=document.querySelector('.composer').closest('dialog').clientHeight",
    ),
  )
  await snapshot("compose-limit-en")
  await run("document.querySelector('.composer .actions button').click()")
  await until("!!document.querySelector('.composer ~ dialog .primary')")
  await run("document.querySelector('.composer ~ dialog .primary').click()")
  await until("!document.querySelector('.composer')")
  await run("document.querySelector('.edit-dialog .settings-head button').click()")
  await until("!document.querySelector('.resource-manager')")
  await run("document.querySelector('.batch').click()")
  await until("!!document.querySelector('.matches strong')")
  await snapshot("batch-en")
  for (const kind of ["class", "specClass"]) {
    await run(
      `document.querySelector('[data-type=${kind}] .tag-peek button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))`,
    )
    await until(`!!document.querySelector('#tags-${kind}')`)
    assert(
      await run(`(()=>{const el=document.querySelector('#tags-${kind}');const box=el.getBoundingClientRect()
      return box.left>=0 && box.right<=innerWidth && box.top>=0 && box.bottom<=innerHeight &&
      el.innerText.includes('${kind === "specClass" ? "Awakening Ranger" : "Ranger"}')})()`),
    )
    await snapshot(`tag-peek-${kind}-en`)
    await run(
      "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))",
    )
    await until(
      "!document.querySelector('.tag-preview') && document.querySelector('.edit-dialog')?.open",
    )
  }
  await run("document.querySelector('.edit-dialog .actions button').click()")
  await run("document.querySelector('.imports').click()")
  await until("!!document.querySelector('.empty')")
  await snapshot("empty")
  await changeLanguage("ko")
  const fixture = await readFile("assets/icons/MarniKit.png", "base64")
  await run(`(async()=>{
    const bytes = atob(${JSON.stringify(fixture)})
    const data = Uint8Array.from(bytes,c=>c.charCodeAt(0))
    const transfer = new DataTransfer()
    for (const name of ["누베르","말 포획","카란다"]) {
      transfer.items.add(new File([data],name+".png",{type:"image/png"}))
    }
    document.querySelector("main").dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:transfer}))
  })()`)
  await until(
    "document.querySelectorAll('.card').length===3 && document.querySelector('.large img')?.naturalWidth===32",
  )
  await run("document.querySelectorAll('.card')[1].click()")
  await until("document.querySelector('.large strong')?.textContent==='말 포획'")
  assert(
    await run(
      "[...document.querySelectorAll('.frame')].every(el=>Math.abs(el.offsetWidth/el.offsetHeight - 624/804)<0.01)",
    ),
  )
  await snapshot("preview")
  win.setContentSize(1040, 680)
  await until("window.innerWidth===1040 && document.documentElement.scrollWidth<=1040")
  await snapshot("minimum")
  await run("document.querySelector('.to-presets').click()")
  await until("!!document.querySelector('.preset-page .back-to-editor')")
  assert(await run("document.querySelector('.batch').disabled"))
  await run("document.querySelector('.back-to-editor').click()")
  await until("document.querySelector('.large strong')?.textContent==='말 포획'")
  await run("document.querySelector('input[type=checkbox]').click()")
  await until("!document.querySelector('.large strong')")
  for (let i = 2; i >= 0; i--) {
    await run("document.querySelector('.remove').click()")
    await until(`document.querySelectorAll('.card').length===${i}`)
  }
  await until("!!document.querySelector('.empty')")
  assert(!win.isVisible())
  await changeLanguage(other)
  await run("document.querySelector('.toggle-sidebar').click()")
  await until("document.querySelector('.toggle-sidebar').ariaExpanded==='false'")
  await win.webContents.session.flushStorageData()
  await writeFile(join(process.env.MARNIKIT_TEST_DIR, "first"), process.versions.electron)
  console.log("Electron smoke OK", process.versions.electron)
}

await runOffscreen(check)
