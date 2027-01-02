import assert from "node:assert/strict"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { TextWriter, Uint8ArrayReader, ZipReader } from "@zip.js/zip.js/index-native.js"
import { dialog, shell } from "electron"
import { first, makeTable } from "../tests/fixture.ts"
import { runOffscreen } from "./offscreen.mjs"
import { selectLanguage } from "./verify-language.mjs"

const root = process.env.MARNIKIT_TEST_DIR
await runOffscreen(async ({ run, until, win, capture }) => {
  const click = (s) => run(`document.querySelector('${s}').click()`)
  const page = async (key) => {
    await click(`[data-page=${key}]`)
    await until(`document.querySelector('[data-page=${key}]')?.hasAttribute('aria-current')`)
  }
  async function shot(key) {
    await until(
      "document.querySelector('.pref-body').scrollWidth<=document.querySelector('.pref-body').clientWidth",
    )
    if (process.env.MARNIKIT_CAPTURE)
      await writeFile(
        join(process.env.MARNIKIT_CAPTURE, `settings-${key}.png`),
        (await capture()).toPNG(),
      )
  }
  await until(
    "document.querySelectorAll('.card').length>0 && !!document.querySelector('.large img')?.naturalWidth",
  )
  if (process.env.MARNIKIT_TEST_PHASE === "settings-restart") {
    assert.equal(await run("window.desktop.initial.alertTone"), "custom")
    assert.equal(await run("window.desktop.initial.alertVolume"), 72)
    assert.equal(
      await run("(async () => (await window.desktop.overview()).customTone)()"),
      "길드 알림.wav",
    )
    assert(
      await run(
        "window.desktop.initial.auto && !window.desktop.initial.tray && !window.desktop.initial.nickname && window.desktop.initial.notifyWhileFocused===false && window.desktop.initial.bannerTimed && window.desktop.initial.bannerSeconds===17",
      ),
    )
    await until("document.querySelector('.identity h3')?.innerText==='새벽별'")
    await writeFile(join(root, "settings-restart"), "ok")
    console.log("Family selection and desktop settings survived a full restart")
    return
  }
  // No OS dialogs, browser, registry writes, real notifications or public release calls.
  const alternate = join(root, "AlternateCache")
  const region = join(alternate, "91")
  const updater = join(root, "marnikit-updater")
  await mkdir(region, { recursive: true })
  await writeFile(join(region, "Character_PcBasic.bcf"), makeTable([[first, "바뀐캐릭터"]]))
  await mkdir(join(updater, "pending"), { recursive: true })
  const pending = join(updater, "pending", "MarniKit-Setup-1.2.3-x64.exe")
  await writeFile(pending, "pending")
  await writeFile(join(updater, "installer.exe"), Buffer.alloc(1024 * 125))
  const backup = join(root, "portrait-backups", "approved.bmp")
  await mkdir(join(root, "portrait-backups"), { recursive: true })
  await writeFile(
    backup,
    await readFile(join(root, "Documents", "Black Desert", "FaceTexture", `${first}.bmp`)),
  )
  const photo = join(root, "Documents", "Black Desert", "FaceTexture", `${first}.bmp`)
  const before = await readFile(photo)
  const opened = []
  shell.openPath = async (path) => {
    opened.push(path)
    return ""
  }
  shell.openExternal = async (url) => {
    opened.push(url)
  }
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [alternate] })
  const zipPath = join(root, "today.zip")
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: zipPath })
  assert.equal(await run("window.desktop.save('scale',9999)"), null)
  assert.equal(await run("window.desktop.save('unknown',true)"), null)
  assert.equal(await run("window.desktop.open('other')"), false)
  assert.equal(await run("window.desktop.folder('other',true)"), null)
  await click(".settings-trigger")
  await selectLanguage(run, "ko")
  await until("!!document.querySelector('[data-pref=hidden]:enabled')")
  await click("[data-pref=hidden]")
  await until("document.querySelector('[data-pref=hidden]').getAttribute('aria-checked')==='true'")
  await run(
    "(()=>{const el=document.querySelector('[data-pref=tray]'); el.value='exit';el.dispatchEvent(new Event('change',{bubbles:true}))})()",
  )
  await until("document.querySelector('[data-pref=tray]:enabled')?.value==='exit'")
  await page("screen")
  await click('[data-scale="110"]')
  await until(
    "document.querySelector('[data-scale=\"110\"]').getAttribute('aria-pressed')==='true'",
  )
  assert(Math.abs(win.webContents.getZoomFactor() - 1.1) < 0.001)
  await click('[data-scale="100"]')
  await until(
    "document.querySelector('[data-scale=\"100\"]').getAttribute('aria-pressed')==='true'",
  )
  await page("game")
  await shot("game")
  await click("[data-path=installation]")
  await until("!!document.querySelector('.pref-body [role=alert]')")
  await click("[data-path=cache]")
  await until("document.querySelector('.identity h3')?.innerText==='바뀐캐릭터'")
  await click("[data-reset=cache]")
  await until("document.querySelector('.identity h3')?.innerText==='달그림자'")
  await click("[data-pref=watch]")
  await until("document.querySelector('[data-pref=watch]').getAttribute('aria-checked')==='false'")
  await click("[data-pref=watch]")
  await until("document.querySelector('[data-pref=watch]').getAttribute('aria-checked')==='true'")
  await page("notifications")
  const focusSwitch = "[data-pref=notifyWhileFocused]"
  assert.equal(await run('window.desktop.save("notifyWhileFocused", "false")'), null)
  await until(
    `document.querySelector('${focusSwitch}:enabled')?.getAttribute('aria-checked')==='true'`,
  )
  const mode = (key) =>
    run(
      `(()=>{const el=document.querySelector('[data-pref=bannerTimed]');el.value='${key}';el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const enter = (n) =>
    run(
      `(()=>{const el=document.querySelector('[data-pref=bannerSeconds]');el.focus();el.value='${n}';el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()`,
    )
  assert(
    await run(
      "document.querySelector('[data-pref=bannerTimed]').value==='manual' && !document.querySelector('[data-pref=bannerSeconds]')",
    ),
  )
  await shot("notifications")
  const tone = async (value, expected = value) => {
    await run(
      `(()=>{const select=document.querySelector('[data-pref=alertTone]');select.value='${value}';select.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
    await until(`document.querySelector('[data-pref=alertTone]:enabled')?.value==='${expected}'`)
  }
  assert.equal(await run("document.querySelector('[data-pref=alertTone]').value"), "windows")
  assert.equal(await run("!!document.querySelector('[data-pref=alertVolume]')"), false)
  assert.equal(await run('window.desktop.save("alertTone", "custom")'), null)
  await tone("chime")
  await run(
    `(()=>{const input=document.querySelector('[data-pref=alertVolume]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'72');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  )
  await until("document.querySelector('[data-pref=alertVolume]:enabled')?.value==='72'")
  await shot("tone-chime")
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] })
  await tone("custom", "chime")
  const sample = join(root, "길드 알림.wav")
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [sample] })
  await writeFile(sample, "bad audio")
  await tone("custom", "chime")
  await until("!!document.querySelector('.pref-body [role=alert]')")
  const bytes = await readFile(new URL("../assets/sounds/ding-dong.wav", import.meta.url))
  const tooLong = Buffer.from(bytes)
  // Slow the fixture down to exceed ten seconds without crossing the file size limit.
  tooLong.writeUInt32LE(8000, 24)
  tooLong.writeUInt32LE(8000 * tooLong.readUInt16LE(32), 28)
  await writeFile(sample, tooLong)
  assert.equal(await run("window.desktop.chooseTone()"), false)
  await writeFile(sample, bytes)
  await tone("custom")
  await until(
    "document.querySelector('[data-tone-file]')?.parentElement.innerText.includes('길드 알림.wav')",
  )
  await writeFile(sample, Buffer.alloc(2 * 1024 * 1024 + 1))
  await click("[data-tone-file]")
  await until("!!document.querySelector('.pref-body [role=alert]')")
  await unlink(sample)
  const imported = JSON.parse(await readFile(join(root, "alert-tone.json"), "utf8"))
  assert.equal(imported.name, "길드 알림.wav")
  assert.deepEqual(Buffer.from(imported.data, "base64"), bytes)
  await tone("windows")
  await tone("custom")
  await click(focusSwitch)
  await until(
    `document.querySelector('${focusSwitch}:enabled')?.getAttribute('aria-checked')==='false'`,
  )
  await mode("timed")
  await until("document.querySelector('[data-pref=bannerSeconds]:enabled')?.value==='10'")
  // Offscreen windows do not receive OS focus changes. Exercise the same focusout as a click away.
  await run(
    "(()=>{const el=document.querySelector('[data-pref=bannerSeconds]');el.value='0';el.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))})()",
  )
  await until(
    "!!document.querySelector('.pref-body [role=alert]') && document.querySelector('[data-pref=bannerSeconds]').value==='10'",
  )
  await enter(17)
  await until(
    "document.querySelector('[data-pref=bannerSeconds]:enabled')?.value==='17' && !document.querySelector('.pref-body [role=alert]')",
  )
  await mode("manual")
  await until(
    "!document.querySelector('[data-pref=bannerSeconds]') && !!document.querySelector('[data-pref=bannerTimed]:enabled')",
  )
  await mode("timed")
  await until("document.querySelector('[data-pref=bannerSeconds]:enabled')?.value==='17'")
  await shot("notifications-timed")
  const [width, height] = win.getContentSize()
  win.setContentSize(1040, 680)
  await until("innerWidth===1040 && innerHeight===680")
  await shot("notifications-ko-min")
  win.setContentSize(width, height)
  await until(`innerWidth===${width} && innerHeight===${height}`)
  await click("[data-pref=nickname]")
  await until(
    "document.querySelector('[data-pref=nickname]').getAttribute('aria-checked')==='false'",
  )
  await page("advanced")
  await until(
    "!!document.querySelector('[data-clear=images]:enabled') && !!document.querySelector('[data-clear=downloads]:enabled')",
  )
  await shot("advanced")
  for (const key of ["images", "downloads"]) {
    await click(`[data-clear=${key}]`)
    await until(
      `document.querySelector('[data-clear=${key}]').parentElement.innerText.includes('0 B')`,
    )
  }
  assert.equal(await readFile(pending, "utf8"), "pending")
  assert.deepEqual(await readFile(backup), before)
  assert.deepEqual(await readFile(photo), before)
  await click("[data-manage=backups]")
  await until(
    "!!document.querySelector('.backup-summary') && !document.querySelector('.settings').open",
  )
  await click(".edit-dialog .settings-head button")
  await until("!document.querySelector('.edit-dialog')")
  await click(".settings-trigger")
  await page("about")
  await shot("about")
  await click("[data-open=logs]")
  await until("!!document.querySelector('[data-open=logs]:enabled')")
  assert.equal(opened[0], join(root, "logs"))
  await click("[data-open=exportLog]")
  await until("!!document.querySelector('[data-open=exportLog]:enabled')")
  const zip = new ZipReader(new Uint8ArrayReader(await readFile(zipPath)), { useWebWorkers: false })
  const files = await zip.getEntries()
  assert(files.length > 0)
  for (const entry of files) {
    const lines = await entry.getData(new TextWriter())
    assert(
      !lines.includes("달그림자") && !lines.includes(first) && !lines.includes("AlternateCache"),
    )
    assert(lines.includes("export"))
  }
  await zip.close()
  const installed = await run("window.desktop.overview().then(info => info.version)")
  const [major, minor, patch] = installed.split(".").map(Number)
  const nextVersion = `${major}.${minor}.${patch + 1}`
  let response = 404
  globalThis.fetch = async (url) => {
    assert.equal(url, "https://api.github.com/repos/NERDHEAD-lab/BDO-MarniKit/releases/latest")
    return response === 200
      ? Response.json({
          tag_name: nextVersion,
          body: "초상화 편집기\n태그별 리소스팩을 선택하고 초상화를 일괄 적용할 수 있습니다.",
        })
      : new Response(null, { status: response })
  }
  await page("updates")
  await click(".update-action")
  await until("!!document.querySelector('[data-phase=empty]')")
  response = 503
  await click(".update-action")
  await until("!!document.querySelector('[data-phase=error]')")
  response = 200
  await click(".update-action")
  await until(
    "!!document.querySelector('[data-phase=available]') && !!document.querySelector('.update-shortcut')",
  )
  await click("[data-pref=auto]")
  await until("document.querySelector('[data-pref=auto]').getAttribute('aria-checked')==='true'")
  await shot("updates")
  await click(".settings-head button")
  await click(".update-shortcut")
  await until("document.activeElement?.matches('.settings[open] .update-action')")
  await page("general")
  await selectLanguage(run, "en")
  win.setContentSize(1040, 680)
  await until("document.documentElement.lang==='en' && innerWidth===1040")
  for (const key of [
    "general",
    "screen",
    "game",
    "notifications",
    "advanced",
    "about",
    "updates",
  ]) {
    await page(key)
    if (key === "notifications")
      await until(
        `document.querySelector('${focusSwitch}')?.getAttribute('aria-checked')==='false'`,
      )
    await shot(`${key}-en`)
  }
  await page("game")
  await run(
    "(()=>{const el=document.querySelector('[data-pref=family]');el.selectedIndex=2;el.dispatchEvent(new Event('change',{bubbles:true}))})()",
  )
  await until("document.querySelector('.identity h3')?.innerText==='새벽별'")
  await win.webContents.session.flushStorageData()
  await writeFile(join(root, "settings"), "ok")
  console.log(
    "Settings, scale, cache protection, path overrides and reset, backup shortcut, log ZIP, update checks/retry and two locales OK",
  )
})
