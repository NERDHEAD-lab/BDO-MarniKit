import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { messages } from "@marnikit/i18n"
import { catalog, readPack } from "@marnikit/portraits"
import { BlobReader, TextWriter, ZipReader } from "@zip.js/zip.js/index-native.js"
import { first, second } from "../tests/fixture.ts"

import { verifyDenseHeader } from "./verify-window.mjs"

export async function verifyTags({ win, run, until, snapshot, hosts, opened, changeLanguage }) {
  const root = process.env.MARNIKIT_TEST_DIR
  const click = (selector) => run(`document.querySelector('${selector}').click()`)
  const choice = (selector, value) =>
    run(`(()=>{
 const el=document.querySelector('${selector}')
 Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)})
 el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
 })()`)
  const drag = async (from, to) => {
    await run(
      `window.transfer=new DataTransfer();document.querySelector('${from}').dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer:transfer}))`,
    )
    await run(
      `for(const action of ['dragover','drop'])document.querySelector('${to}').dispatchEvent(new DragEvent(action,{bubbles:true,cancelable:true,dataTransfer:transfer}))`,
    )
  }
  await until("document.querySelector('.editor-fields')!==null")
  assert.equal(await run("document.querySelector('footer')"), null)
  await choice("select[data-kind=class]", "class:4")
  await choice("select[data-kind=spec]", "spec:awakening")
  await choice("select[data-kind=boss]", "boss:karanda")
  await click('[data-tag="custom:horse"]')
  await click('[data-tag="custom:train"]')
  await click(".label-settings")
  await click("[data-source=job] input")
  await click(".save-labels")
  await until(
    "document.querySelector('.large canvas')?.getAttribute('aria-label')==='카란다, 레인저' && document.querySelectorAll('.chip[aria-pressed=true]').length===2",
  )
  await click(".label-settings")
  await click("[data-source=job] input")
  await until(
    "document.querySelector('.label-proof canvas')?.getAttribute('aria-label')==='카란다'",
  )
  await click(".cancel-labels")
  await click(".fetch-class")
  await until("!!document.querySelector('.profile-link')")
  await choice(".profile-link", "https://example.invalid/")
  await click(".edit-dialog .primary")
  await until("!!document.querySelector('.edit-dialog [role=alert]')")
  const previous = globalThis.fetch
  try {
    globalThis.fetch = async () =>
      new Response(
        '<p class="nick">달빛공방</p><div class="character_area"><span class="img_area icon_character icn_character12"></span><p class="character_name">달그림자</p></div><div class="character_area"><span class="img_area icon_character icn_character31"></span><p class="character_name">은여울</p></div>',
        { headers: { "content-type": "text/html" } },
      )
    await choice(
      ".profile-link",
      "https://www.kr.playblackdesert.com/ko-KR/Adventure/Profile?profileTarget=sample",
    )
    await click(".edit-dialog .primary")
    await until(
      "document.querySelectorAll('.matches strong').length===1 && document.querySelector('.matches strong').textContent==='위치'",
    )
    await snapshot("class-import")
    await click(".edit-dialog .primary")
    await until(
      "!document.querySelector('.edit-dialog') && document.querySelector('.large canvas')?.getAttribute('aria-label')==='카란다, 레인저'",
    )
  } finally {
    globalThis.fetch = previous
  }
  await click(".card:nth-child(2)")
  await until("document.querySelector('select[data-kind=class]')?.value==='class:31'")
  await choice("select[data-kind=boss]", "boss:kutum")
  await click(".add-tag")
  await until("!!document.querySelector('.tag-name')")
  await choice(".tag-kind", "boss")
  await choice(".tag-category", "event")
  await choice(".tag-name", "소원상자")
  await snapshot("new-boss-category")
  await click(".edit-dialog .primary")
  await until("document.querySelector('select[data-kind=boss]')?.value==='user:boss:소원상자'")
  assert.equal(
    await run(
      "document.querySelector('select[data-kind=boss]').selectedOptions[0].parentElement.label",
    ),
    "이벤트",
  )
  assert(!(await run("document.querySelector('.card:nth-child(2)').innerText.includes('쿠툼')")))
  await choice(".tag-filter", "boss:karanda")
  await until("document.querySelectorAll('.card').length===1")
  await choice("select[data-kind=boss]", "boss:nouver")
  await until(
    "!document.querySelector('.card') && document.querySelector('.tag-filter').value==='boss:karanda'",
  )
  await click(".clear-filter")
  await click(".card")
  await choice("select[data-kind=boss]", "boss:karanda")
  await choice(".tag-filter", "custom:horse")
  await until("document.querySelectorAll('.card').length===1")
  await choice(".find input", "달그림")
  assert(await run("!document.querySelector('aside .to-presets')"))
  await click("main .page-header .to-presets")
  await until("document.activeElement.matches('.back-to-editor')")
  assert(await run("!!document.querySelector('nav .to-editor[aria-current]')"))
  await click(".back-to-editor")
  await until("document.activeElement.matches('.to-presets')")
  assert.deepEqual(
    await run(
      "[document.querySelector('.find input').value, document.querySelector('.tag-filter').value, document.querySelector('.identity h3').innerText]",
    ),
    ["달그림", "custom:horse", "달그림자"],
  )
  await choice(".find input", "")
  await choice(".tag-filter", "")
  await click(".card")
  await until("document.querySelector('.large img')?.naturalWidth===156")
  await snapshot("tagged")
  await click(".to-presets")
  await until("!!document.querySelector('.boss-gallery .rule img')")
  await click(".new-preset")
  await choice(".rename input", `bad${String.fromCharCode(8205)}name`)
  await click(".rename button")
  await until("!!document.querySelector('.notice[role=alert]')")
  await choice(".rename input", "귀여운 버전")
  await click(".rename button")
  await until(
    "document.querySelector('.shelf-pick')?.selectedOptions[0].textContent==='귀여운 버전'",
  )
  const link = async (tag, id, n) => {
    await choice(".select-tag", tag)
    const data = await readFile(
      join(root, "Documents/Black Desert/FaceTexture", `${id}.bmp`),
      "base64",
    )
    await run(`(()=>{
 const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(${JSON.stringify(data)}),c=>c.charCodeAt(0))],"test.bmp",{type:"image/bmp"}))
 document.querySelector('.linker').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))
 })()`)
    await until(
      `document.querySelectorAll('.rule img').length===${n} && [...document.querySelectorAll('.rule img')].every(i=>i.naturalWidth===624)`,
    )
  }
  assert(!(await run("!!document.querySelector('.select-tag option[value=\"class:4\"]')")))
  await link("boss:karanda", second, 1)
  await link("boss:bulgasal", first, 2)
  await link("user:boss:소원상자", first, 3)
  assert.equal(await run("document.querySelectorAll('.rule [draggable=true],.priority').length"), 0)
  await click(".boss-jumps button[data-category=event]")
  await until(
    "document.querySelectorAll('.links .rule').length===3 && document.querySelector('.boss-section[data-category=event]').innerText.includes('소원상자')",
  )
  await click(".boss-jumps button[data-category=world]")
  await snapshot("presets")
  const category = async (k, name) => {
    await click(`[data-pack=${k}]`)
    await click(".shelf .secondary")
    await choice(".rename input", name)
    await click(".rename button")
  }
  await category("class", "팬아트")
  await link("class:4", first, 1)
  await link("class:31", second, 2)
  await category("specClass", "전직 일러스트")
  await link("specClass:awakening:class:4", second, 1)
  await link("specClass:succession:class:4", first, 2)
  await category("custom", "생활")
  await link("custom:fish", first, 1)
  await click(".batch")
  await until(
    "document.querySelector('.matches strong')?.textContent==='카란다' && document.querySelectorAll('.priority .tag-peek button svg').length===4",
  )
  await until("document.querySelectorAll('.matches strong')[1]?.textContent==='소원상자'")
  assert.deepEqual(
    await run("[...document.querySelectorAll('.included li')].map(el=>el.dataset.type)"),
    ["custom", "boss", "specClass", "class"],
  )
  assert.deepEqual(
    await run(
      "[...document.querySelectorAll('.priority [data-type]')].map(row=>row.innerText.replaceAll(/\\s/g,''))",
    ),
    ["1커스텀", "2보스", "3전직+직업", "4직업"],
  )
  await snapshot("types")
  await run(
    "document.querySelector('[data-type=boss] .tag-peek button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))",
  )
  await until("!!document.querySelector('#tags-boss')")
  const labels = await run(
    "[...document.querySelectorAll('#tags-boss span')].map(tag=>tag.textContent)",
  )
  for (const tag of ["카란다", "가모스", "쿠툼", "소원상자"]) assert(labels.includes(tag))
  assert(!labels.includes("레인저") && !labels.includes("귀여운 버전"))
  await snapshot("tag-peek")
  await run(
    "document.querySelector('[data-type=boss] .tag-peek button').dispatchEvent(new PointerEvent('pointerout',{bubbles:true}))",
  )
  await until("!document.querySelector('.tag-preview')")
  await drag("[data-type=specClass]", "[data-type=boss]")
  await until("document.querySelector('.matches strong')?.textContent==='각성 레인저'")
  await drag("[data-type=class]", "[data-type=specClass]")
  await until("document.querySelector('.matches strong')?.textContent==='레인저'")
  await drag("[data-type=class]", ".included")
  await drag("[data-type=boss]", "[data-type=specClass]")
  await until("document.querySelector('.matches strong')?.textContent==='카란다'")
  await click(".edit-dialog .actions button")
  await link("custom:horse", first, 2)
  await link("custom:train", second, 3)
  await click("[data-pack=boss]")
  await click(".batch")
  await until(
    "document.querySelector('.conflict') && !!document.querySelector('.confirm-batch:disabled')",
  )
  await choice(".conflict", "custom:horse")
  await until("!document.querySelector('.confirm-batch').disabled")
  await drag("[data-type=class]", ".excluded")
  await until("!!document.querySelector('.excluded [data-type=class]')")
  await snapshot("tie")
  await click(".edit-dialog .actions button")
  await click(".batch")
  await until("!!document.querySelector('.excluded [data-type=class]')")
  await drag("[data-type=boss]", "[data-type=custom]")
  await until("document.querySelector('.included li').dataset.type==='boss'")
  await until(
    "document.querySelectorAll('.matches img').length===2 && document.querySelector('.matches strong').textContent==='카란다'",
  )
  await snapshot("batch-app")
  await click(".confirm-batch")
  await until("document.querySelectorAll('.card img[src^=data]').length===2")
  await until("document.querySelector('.large img')?.naturalWidth===624")
  await snapshot("applied")
  await verifyDenseHeader({ win, run, until, snapshot, changeLanguage })
  await click(".undo")
  await until("document.querySelectorAll('.card img[src^=blob]').length===2")
  await until(
    "document.querySelector('.large img')?.naturalWidth===156 && [...document.querySelectorAll('.card img')].every(i=>i.naturalWidth===156)",
  )
  await click(".to-presets")
  await until("!!document.querySelector('.export-pack')")
  const download = async (selector, filename) => {
    const path = join(root, filename)
    const saved = new Promise((resolve) =>
      win.webContents.session.once("will-download", (_e, item) => {
        assert(item.getFilename().endsWith(".marnikit.zip"))
        item.setSavePath(path)
        item.once("done", (_e, outcome) => resolve(outcome))
      }),
    )
    await click(selector)
    assert.equal(await saved, "completed")
    return new Blob([await readFile(path)])
  }
  const read = async (blob) =>
    (await readPack(blob, catalog(messages.ko.labels), catalog(messages.en.labels))).preset
  const giftZip = await download(".export-pack", "export.zip")
  const pack = await read(giftZip)
  assert.equal(pack.kind, "boss")
  assert.equal(pack.rules.length, 3)
  const archive = new ZipReader(new BlobReader(giftZip), { useWebWorkers: false })
  const entries = await archive.getEntries()
  assert.deepEqual(
    entries.map((e) => e.filename),
    ["manifest.json", "images/001.png", "images/002.png", "images/003.png"],
  )
  const json = await entries[0].getData(new TextWriter())
  await archive.close()
  assert(
    !json.includes("달그림자") &&
      !json.includes(first) &&
      !json.includes("달빛공방") &&
      !json.includes("data:image"),
  )
  const manifest = JSON.parse(json)
  assert(!("priority" in manifest))
  assert.deepEqual(manifest.tags, [{ title: "소원상자", kind: "boss", categories: ["event"] }])
  assert.equal(manifest.rules[2].image, "images/003.png")
  await click(".manage-resources")
  await until("!!document.querySelector('.resource')")
  const builtin = ".resource:has(.edit-pack:disabled)"
  await click(`${builtin} .expand-resource`)
  const jumpTo = async (key) => {
    await click(`${builtin} .boss-jumps [data-category=${key}]`)
    await until(`(()=>{
      const pane = document.querySelector('.resources')
      const nav = document.querySelector('${builtin} .boss-jumps')
      const target = document.querySelector('${builtin} .boss-section[data-category=${key}]')
      const gap = target.getBoundingClientRect().top - nav.getBoundingClientRect().bottom
      return nav.querySelector('[aria-current]')?.dataset.category==='${key}' &&
        gap >= -1 && gap < pane.clientHeight - nav.offsetHeight &&
        (gap < 1 || pane.scrollHeight-pane.scrollTop-pane.clientHeight < 1)
    })()`)
  }
  await jumpTo("field")
  const mud = '[data-rule="boss:mudster"]'
  await click(`.boss-section[data-category=field] ${mud}`)
  await jumpTo("guild")
  await until(`!document.querySelector('.boss-section[data-category=guild] ${mud}').checked`)
  await click(`.boss-section[data-category=guild] ${mud}`)
  await until(`document.querySelector('.boss-section[data-category=field] ${mud}').checked`)
  await delay(160)
  await snapshot("boss-resource-guild")
  await click(`${builtin} .expand-resource`)
  await click(".compose")
  await until("!!document.querySelector('.draft-name')")
  await choice(".draft-name", "바닐라 보스")
  await choice("[data-info=author]", "달빛")
  await choice("[data-info=version]", "1.2.0")
  const links = ["https://example.org", "https://x.com/moon", "https://www.instagram.com/moon"]
  const paste = async (value) =>
    run(`(()=>{
   const input=document.querySelector('#pack-links')
   input.focus()
   input.select()
   const data=new DataTransfer()
   data.setData("text/plain",${JSON.stringify(value)})
   input.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,cancelable:true,bubbles:true}))
  })()`)
  await choice("#pack-links", "example.org")
  assert.deepEqual(hosts, [])
  await run(
    "document.querySelector('#pack-links').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))",
  )
  await until("document.querySelectorAll('.author-chip').length===1")
  await paste([`${links[0]}/`, ...links.slice(1)].join("\n"))
  await until(
    "document.querySelectorAll('.author-chip').length===3 && document.querySelectorAll('.author-chip img').length===2 && [...document.querySelectorAll('.author-chip img')].every(el=>el.naturalWidth>0)",
  )
  assert.equal(await run("document.querySelectorAll('.author-chip:first-child > svg').length"), 1)
  await click(".author-chip:nth-child(3) button")
  await until("document.querySelectorAll('.author-chip').length===2")
  await choice("#pack-links", links[2])
  await click(".add-link")
  await until("document.querySelectorAll('.author-chip').length===3")
  await paste("javascript:alert(1)")
  await until("document.querySelector('#pack-links').getAttribute('aria-invalid')==='true'")
  assert.equal(await run("document.querySelectorAll('.author-chip').length"), 3)
  await choice("#pack-links", "")
  await choice("[data-info=comment]", "월드 보스 초상화")
  async function files(selector, files) {
    const list = JSON.stringify(
      await Promise.all(
        files.map(async ([name, source, type]) => {
          const data =
            typeof source === "string"
              ? await readFile(join(root, "Documents/Black Desert/FaceTexture", `${source}.bmp`))
              : Buffer.from(await source.arrayBuffer())
          return [name, data.toString("base64"), type ?? "image/bmp"]
        }),
      ),
    )
    await run(`(()=>{const dt=new DataTransfer()
      for(const [name,b64,type] of ${list})dt.items.add(new File([Uint8Array.fromBase64(b64)],name,{type}))
      const input=document.querySelector('${selector}')
      input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}))
    })()`)
  }
  await files(".draft-files", [
    ["기본.bmp", first],
    ["불가살.bmp", second],
    ["가모스.bmp", second],
  ])
  await until("document.querySelectorAll('.draft-grid button').length===3")
  assert(await run("document.querySelector('.save-draft').disabled"))
  await choice(".draft-tag", "boss:karanda")
  await choice(".zoom-row input", "1.45")
  await until(
    "!document.querySelector('.save-draft').disabled && document.querySelector('.zoom-row span').textContent==='145%'",
  )
  assert(
    await run(
      "document.querySelector('.author-field label').textContent==='작성자 링크' && document.querySelector('.author-links').clientHeight<45",
    ),
  )
  await snapshot("compose")
  const vanilla = await download(".export-draft", "vanilla.zip")
  const record = await read(vanilla)
  assert.deepEqual(record.info, {
    author: "달빛",
    version: "1.2.0",
    url: links[0],
    links,
    comment: "월드 보스 초상화",
  })
  assert.notEqual(record.rules[0].image, pack.rules[1].image)
  await until(
    "document.querySelectorAll('.resource').length===3 && !document.querySelector('.composer')",
  )
  await click(".resource:nth-child(2) .edit-pack")
  await until("document.querySelector('[data-info=version]')?.value==='1.2.0'")
  assert.deepEqual(
    await run("[...document.querySelectorAll('.composer .author-chip')].map(el=>el.title)"),
    links,
  )
  await click(".item-tools button:last-child")
  await until("document.querySelectorAll('.draft-grid button').length===2")
  assert.deepEqual(
    await run("[...document.querySelectorAll('.draft-grid .thumb-name')].map(e=>e.textContent)"),
    ["불가살", "가모스"],
  )
  await click(".composer .actions button")
  await click(".composer ~ dialog .primary")
  await until("!document.querySelector('.composer')")
  await click(".resource:nth-child(2) .edit-pack")
  await until("document.querySelectorAll('.draft-grid button').length===3")
  await click(".composer .author-chip:nth-child(3) button")
  await choice("#pack-links", links[2])
  await choice("[data-info=version]", "1.2.1")
  await click(".save-draft")
  await until("!document.querySelector('.composer')")
  await drag(".resource:nth-child(2) .resource-head", ".resource")
  const winner = async (tag, name) =>
    until(`document.querySelector('[data-winner="${tag}"] small')?.textContent==='${name}'`)
  await winner("boss:karanda", "바닐라 보스")
  assert.equal(
    await run("document.querySelector('.expand-resource').textContent.replace(/\\s/g,'')"),
    "바닐라보스(1.2.1)",
  )
  assert.equal(await run("document.querySelectorAll('.resource-info,.switches').length"), 0)
  await snapshot("packs-closed")
  await click(".expand-resource")
  await until(
    "document.querySelector('.pack-byline strong')?.innerText==='달빛' && document.querySelector('.pack-comment p')?.innerText==='월드 보스 초상화'",
  )

  assert(
    await run(`(()=>{
    const info=document.querySelector('.resource-info')
    const author=info.querySelector('.pack-byline')
    const links=info.querySelector('.author-links')
    const heading=info.querySelector('.pack-comment h4')
    const body=info.querySelector('.pack-comment p')
    const rows=[author,links,heading,body].map(el=>el.getBoundingClientRect())
    return author.innerText==='작성자: 달빛' && heading.innerText==='코멘트' &&
      rows.every((row,i)=>i===0 || row.top>=rows[i-1].bottom)
  })()`),
  )
  await click(".disable-all")
  await until("document.querySelector('.switches small')?.innerText==='0 / 3'")
  await winner("boss:karanda", "귀여운 버전")
  await click('[data-rule="boss:karanda"]')
  await winner("boss:karanda", "바닐라 보스")
  await winner("boss:bulgasal", "귀여운 버전")
  await winner("user:boss:소원상자", "귀여운 버전")
  await click(".enable-resource")
  await winner("boss:karanda", "귀여운 버전")
  await snapshot("pack-disabled")
  await click(".enable-resource")
  await winner("boss:karanda", "바닐라 보스")
  assert(!(await run("document.querySelector('[data-rule=\"boss:bulgasal\"]').checked")))
  assert.deepEqual(opened, [])
  assert.equal(hosts.filter((host) => host === "x.com").length, 1)
  await click(".resource-info .author-chip:nth-child(2)")
  await until("document.querySelectorAll('.resource-info .author-chip').length===3")
  assert.deepEqual(opened, [links[1]])
  assert.equal(await run("document.querySelector('.switches small').innerText"), "1 / 3")
  await snapshot("resources")
  await click(".expand-resource")
  await click(".resource:nth-child(2) .expand-resource")
  await until(
    "!!document.querySelector('.resource:nth-child(2) .switches') && !document.querySelector('.resource-info')",
  )
  await snapshot("pack-minimal")
  await click(".resource:nth-child(2) .expand-resource")
  await click(".expand-resource")
  const all = await read(await download(".download-pack", "all.zip"))
  assert.deepEqual(all.info.links, links)
  assert.equal(all.info.version, "1.2.1")
  assert.equal(all.rules.length, 3)
  assert(!("muted" in all))
  await click(".add-single")
  await choice(".single-tag", "user:boss:소원상자")
  await files(".single-file", [["소원상자.bmp", second]])
  await winner("user:boss:소원상자", "개별 이미지")
  await click(".move-down")
  await click(".resource:nth-child(2) .move-down")
  await winner("user:boss:소원상자", "귀여운 버전")
  await click(".remove-single")
  await click(".resource-manager ~ dialog .primary")
  await until("document.querySelectorAll('.resource').length===3")
  await files(".resource-file", [["공유팩.zip", vanilla, "application/zip"]])
  await until("!!document.querySelector('.copy-update')")
  await click(".copy-update")
  await until("document.querySelectorAll('.resource').length===4")
  await click(".resource:nth-child(3) .expand-resource")
  await until(
    "document.querySelector('.resource:nth-child(3) .expand-resource small')?.textContent==='(1.2.0)' && !!document.querySelector('.resource:nth-child(3) .resource-info')",
  )
  assert.deepEqual(
    await run(
      "[...document.querySelectorAll('.resource:nth-child(3) .resource-info .author-chip')].map(el=>el.title)",
    ),
    links,
  )
  // Removing a comment must leave the byline and links in place.
  await click(".resource:nth-child(3) .edit-pack")
  await until("!!document.querySelector('.draft-name')")
  await choice("[data-info=comment]", "  \n  ")
  await click(".save-draft")
  await until(
    "!document.querySelector('.composer') && !document.querySelector('.resource:nth-child(3) .pack-comment')",
  )
  assert.equal(
    await run("document.querySelectorAll('.resource:nth-child(3) .author-chip').length"),
    3,
  )
  await run(
    "document.querySelector('.resources').scrollTop=document.querySelector('.resources').scrollHeight",
  )
  await snapshot("pack-no-comment")
  // Exercise wrapping on the imported copy without changing the active pack.
  await click(".resource:nth-child(3) .edit-pack")
  await until("!!document.querySelector('.draft-name')")
  await choice(".draft-name", "검은사막 월드 우두머리 초상화 모음집 겨울 한정판 아침의 나라")
  await choice("[data-info=version]", "2026.12.28-release-candidate.128")
  await choice("[data-info=author]", "아침의나라월드우두머리초상화연구회".repeat(3))
  await choice(
    "[data-info=comment]",
    "겨울 기념 초상화 모음입니다.\n새로 추가된 우두머리는 다음 버전에서 만나요.",
  )
  await click(".save-draft")
  await until("!document.querySelector('.composer')")
  await run(
    "document.querySelector('.resources').scrollTop=document.querySelector('.resources').scrollHeight",
  )
  assert(
    await run(`(()=>{
    const list=document.querySelector('.resources')
    const pack=list.querySelector('.resource:nth-child(3)')
    return list.scrollWidth<=list.clientWidth &&
      [...pack.querySelectorAll('.expand-resource strong, .expand-resource small, .pack-byline, .pack-comment p')].every(el=>el.clientWidth>=el.scrollWidth)
      && pack.querySelector('.pack-comment p').innerText.includes('다음 버전')
    })()`),
  )
  await snapshot("pack-long")
  await click(".resource:nth-child(3) .edit-pack")
  await until("!!document.querySelector('.draft-name')")
  await choice("[data-info=author]", "")
  await choice("[data-info=comment]", "")
  for (const _url of links) await click(".composer .author-chip button")
  await click(".save-draft")
  await until("!document.querySelector('.composer')")
  assert(
    await run(`(()=>{
    const pack=document.querySelector('.resource:nth-child(3)')
    return !!pack.querySelector('.pack-title small') && !pack.querySelector('.resource-info')
      && pack.querySelector('.resource-tags').textContent.startsWith("지원 태그")
  })()`),
  )
  await click(".resource:nth-child(3) .enable-resource")
  await click("dialog:has(> .dialog-body > .resource-manager) > .settings-head button")
  await until("!document.querySelector('.resource-manager')")
  await choice(".shelf-pick", "1")
  await choice(".select-tag", "boss:garmoth")
  await click(".batch")
  await until("document.querySelector('.origin small')?.textContent==='바닐라 보스'")
  await until("document.querySelectorAll('.origin small')[1]?.textContent==='귀여운 버전'")
  await snapshot("overrides")
  await click("[data-type=boss] .tag-peek button")
  await click(".resource:nth-child(2) .enable-resource")
  await click("dialog:has(> .dialog-body > .resource-manager) > .settings-head button")
  await until("document.querySelectorAll('.matches img').length===1")
  await click(".excluded [data-type=class] > button:last-child")
  await until("document.querySelectorAll('.matches strong')[1]?.textContent==='위치'")
  await drag("[data-type=class]", ".excluded")
  await click("[data-type=boss] .tag-peek button")
  await click(".resource:nth-child(2) .enable-resource")
  await click("dialog:has(> .dialog-body > .resource-manager) > .settings-head button")
  await until("document.querySelectorAll('.matches img').length===2")
  await click(".edit-dialog .actions button")
  await until(
    "document.querySelector('.connect').disabled && !document.querySelector('.edit-dialog')",
  )
  await click(".to-editor")
  await until("document.querySelector('.large img')?.naturalWidth===156")
  console.log("Tag types, combo, pack priority, editing, single overrides, ZIP and undo OK")
}
