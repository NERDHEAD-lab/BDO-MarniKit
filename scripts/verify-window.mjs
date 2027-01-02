import assert from "node:assert/strict"
import { once } from "node:events"
import { mock } from "node:test"
import { messages } from "@marnikit/i18n"

export async function verifyWindow({ win, run, until, snapshot }) {
  const buttons = ".window-controls > button"
  const labels = messages.ko.windowControls
  const click = (index) => run(`document.querySelectorAll('${buttons}')[${index}].click()`)
  const sizeLabel = (label) =>
    until(`document.querySelectorAll('${buttons}')[1].ariaLabel===${JSON.stringify(label)}`)

  assert.deepEqual(await run(`[...document.querySelectorAll('${buttons}')].map(b=>b.ariaLabel)`), [
    labels.minimize,
    labels.maximize,
    labels.close,
  ])
  assert(
    await run(`(()=>{
    const region=el=>getComputedStyle(el).getPropertyValue("app-region")
    const title=document.querySelector(".window-header")
    const tools=document.querySelector("main .page-header")
    const brand=document.querySelector('aside .brand')
    return region(title)==="drag" && region(tools)!=="drag" &&
      brand.getBoundingClientRect().top>=title.getBoundingClientRect().bottom &&
      title.querySelector(".toggle-sidebar").getAttribute("aria-expanded")==="true" &&
      [...title.querySelectorAll("button")].every(b=>region(b)==="no-drag") &&
      tools.contains(document.querySelector("h1")) && tools.contains(document.querySelector(".add-images")) &&
      tools.getBoundingClientRect().top>=title.getBoundingClientRect().bottom
  })()`),
  )

  const press = (selector) => run(`document.querySelector('${selector}').click()`)
  const originalWidth = await run("document.querySelector('main').clientWidth")
  await press(".toggle-sidebar")
  await until("document.querySelector('.toggle-sidebar').ariaExpanded==='false'")
  assert(
    await run(`document.querySelector('main').clientWidth > ${originalWidth} &&
    document.querySelector('aside').innerText.trim()==='' &&
    document.querySelector('.brand img').clientWidth===32`),
  )
  await snapshot("sidebar-collapsed")
  await press(".family-trigger")
  await until("!!document.querySelector('#families:popover-open')")
  assert(
    await run(`(()=>{
    const box=document.querySelector('#families').getBoundingClientRect()
    return box.left>=document.querySelector('aside').getBoundingClientRect().right &&
      box.right<=innerWidth && box.bottom<=innerHeight
  })()`),
  )
  await snapshot("sidebar-families")
  await press("#families button:last-child")
  await until(
    "!document.querySelector(':popover-open') && document.querySelector('.identity h3')?.innerText==='새벽별'",
  )
  await press(".family-trigger")
  await press("#families button")
  await until("document.querySelector('.identity h3')?.innerText==='달그림자'")
  await press(".toggle-sidebar")
  await until(`document.querySelector('main').clientWidth===${originalWidth}`)

  // Calling the actual maximize/minimize methods can show an otherwise hidden test window.
  // Exercise the real renderer, preload and IPC handler, replacing only those OS operations.
  let maximized = false
  const calls = []
  function change(value) {
    maximized = value
    win.emit(value ? "maximize" : "unmaximize")
  }
  const replacements = [
    mock.method(win, "isMaximized", () => maximized),
    mock.method(win, "minimize", () => calls.push("min")),
    mock.method(win, "maximize", () => {
      calls.push("max")
      change(true)
    }),
    mock.method(win, "unmaximize", () => {
      calls.push("restore")
      change(false)
    }),
  ]
  try {
    await click(0)
    await click(1)
    await sizeLabel(labels.restore)
    await click(1)
    await sizeLabel(labels.maximize)
    assert.deepEqual(calls, ["min", "max", "restore"])
    change(true)
    await sizeLabel(labels.restore)
    change(false)
    await sizeLabel(labels.maximize)
    // Observe the normal close event without exiting the isolated test profile.
    win.once("close", (event) => event.preventDefault())
    const closed = once(win, "close", { signal: AbortSignal.timeout(2500) })
    await click(2)
    await closed
    assert(!win.isDestroyed() && !win.isVisible())
  } finally {
    for (const fn of replacements) fn.mock.restore()
  }
  console.log(
    "Frameless caption IPC, native state event sync and guarded close OK (OS sizing mocked)",
  )
}

// The applied preview has both Undo and Show originals, the widest toolbar in the app.
export async function verifyDenseHeader({ win, run, until, snapshot, changeLanguage }) {
  const [width, height] = win.getContentSize()
  try {
    win.setContentSize(1040, 680)
    win.webContents.setZoomFactor(1.25)
    await until("innerWidth===832 && !!document.querySelector('.originals')")
    for (const lang of ["en", "ko"]) {
      await changeLanguage(lang)
      const labels = messages[lang].windowControls
      assert.deepEqual(
        await run("[...document.querySelectorAll('.window-controls button')].map(b=>b.title)"),
        [labels.minimize, labels.maximize, labels.close],
      )
      assert(
        await run(`(()=>{
        const close=document.querySelector('.window-close').getBoundingClientRect()
        return document.documentElement.scrollWidth<=innerWidth && Math.abs(close.right-innerWidth)<1 &&
          close.top===0 && close.height>=30 &&
          [...document.querySelectorAll('.window-header button, .page-header > button')].every(b=>b.clientWidth && b.scrollWidth<=b.clientWidth+1)
      })()`),
        lang,
      )
      await snapshot(`caption-applied-${lang}`)
    }
  } finally {
    win.webContents.setZoomFactor(1)
    win.setContentSize(width, height)
  }
}
