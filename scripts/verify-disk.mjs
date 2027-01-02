import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { share, writePack } from "@marnikit/portraits"
import { first, makeTable, other, second } from "../tests/fixture.ts"
import { runOffscreen } from "./offscreen.mjs"
import { selectLanguage } from "./verify-language.mjs"

await runOffscreen(async ({ win, run, until, capture }) => {
  const dir = process.env.MARNIKIT_TEST_DIR
  const path = (id) => join(dir, "Documents/Black Desert/FaceTexture", `${id}.bmp`)
  const read = (id) => readFile(path(id))
  const click = (selector) => run(`document.querySelector('${selector}').click()`)
  const ready = (selector) => until(`!!document.querySelector('${selector}')`)
  const shot = async (name) => {
    if (process.env.MARNIKIT_CAPTURE)
      await writeFile(join(process.env.MARNIKIT_CAPTURE, `${name}.png`), (await capture()).toPNG())
  }
  const choose = (selector, id) =>
    run(
      `(()=>{const el=document.querySelector('${selector}');el.value='${id}';el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const commit = async (message) => {
    await ready(".commit-game:enabled")
    await click(".commit-game")
    await until(
      "!document.querySelector('.commit-game') && !!document.querySelector('.portrait-toast')",
    )
    const result = await run("document.querySelector('.portrait-toast').innerText")
    assert(result.includes(message), result)
    await click(".portrait-toast button")
  }
  const change = async (text) => {
    await ready(".reapply")
    const msg = await run("document.querySelector('.portrait-toast').innerText")
    assert(msg.includes(text), msg)
    assert(
      await run(`(()=>{const box=document.querySelector('.portrait-toast').getBoundingClientRect()
      return Math.abs((box.left+box.right)/2-innerWidth/2)<1 && innerHeight-box.bottom===24})()`),
    )
  }
  const original = await read(first),
    original2 = await read(second),
    otherPhoto = await read(other)
  await ready(".label-settings:enabled")
  await click(".settings-trigger")
  await selectLanguage(run, "ko")
  await click(".settings-head button")
  await ready("select[data-kind=boss]")
  await choose("select[data-kind=boss]", "boss:karanda")
  await click(".card:nth-child(2)")
  await choose("select[data-kind=boss]", "boss:kutum")
  await click(".card")
  await click(".label-settings")
  await click("[data-source=name] input")
  await click(".save-labels")
  await click(".batch")
  await ready(".write-game:enabled")
  await click(".write-game")
  await ready(".commit-game")
  assert(original.equals(await read(first)))
  await shot("game-confirm")
  await commit("게임 초상화를 변경")
  const initialPhoto = await read(first)
  const secondPhoto = await read(second)
  await ready(".label-settings:enabled")
  await click('[data-tag="custom:horse"]')
  await click(".label-settings")
  await click(".add-label")
  await choose(".label-source", "custom")
  await run(`(()=>{
    const el=document.querySelector(".label-template")
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,"{tagName} 전용")
    el.dispatchEvent(new Event("input",{bubbles:true}))
  })()`)
  await until(
    "document.querySelector('.label-proof canvas').getAttribute('aria-label').includes('말 포획 전용')",
  )
  await click(".save-labels")
  assert(initialPhoto.equals(await read(first)))
  await click(".batch")
  await ready(".write-game:enabled")
  await click(".write-game")
  await commit("게임 초상화를 변경")
  const customized = await read(first)
  assert(!initialPhoto.equals(customized))
  assert(secondPhoto.equals(await read(second)))
  assert.equal(customized.readUInt32LE(18), 624)
  assert.equal(customized.readUInt32LE(22), 804)
  assert.equal(customized.readUInt16LE(28), 32)
  assert(!(await read(second)).equals(original2))
  assert(otherPhoto.equals(await read(other)))
  await until("document.querySelector('.large img')?.naturalWidth===624")
  await delay(1500)
  assert(await run("!document.querySelector('.reapply')"))
  await choose("select[data-kind=boss]", "")
  await change("리소스팩 변경")
  assert.equal(await run("document.querySelector('.reapply').innerText"), "팩 선택")
  await choose("select[data-kind=boss]", "boss:karanda")
  await until("!document.querySelector('.reapply')")
  assert(customized.equals(await read(first)))
  await click(".backup-manager")
  await ready(".restore-all:enabled")
  await shot("backup-manager")
  await click(".backup-all")
  await commit("백업했습니다")
  await writeFile(path(first), otherPhoto)
  await change("초상화 변경")
  await shot("portrait-change")
  await click(".ignore-change")
  await click("header .reload")
  await delay(500)
  assert(otherPhoto.equals(await read(first)))
  assert(await run("!document.querySelector('.reapply')"))
  async function toggleNickname() {
    await click(".settings-trigger")
    await click("[data-page=notifications]")
    await ready("[data-pref=nickname]:enabled")
    const value = await run(
      "document.querySelector('[data-pref=nickname]').getAttribute('aria-checked')",
    )
    await click("[data-pref=nickname]")
    await until(
      `document.querySelector('[data-pref=nickname]').getAttribute('aria-checked')!=='${value}'`,
    )
    await click(".settings-head button")
  }
  await toggleNickname()
  await writeFile(
    join(dir, "Game/Cache/91/Character_PcBasic.bcf"),
    makeTable([
      [first, "새이름"],
      [second, "은여울"],
      [other, "새벽별"],
    ]),
  )
  await until("document.querySelector('.identity h3')?.innerText==='새이름'")
  assert(await run("!document.querySelector('.reapply')"))
  await toggleNickname()
  await change("캐릭터명 변경")
  assert(await run("!document.querySelector('.portrait-toast').innerText.includes('초상화 변경')"))
  await click(".reapply")
  await commit("게임 초상화를 변경")
  assert(!customized.equals(await read(first)))
  await delay(1350)
  await click(".to-presets")
  await ready(".boss-gallery img")
  const image = await run("document.querySelector('.boss-gallery img').src")
  async function upload(version) {
    const pack = await writePack(
      share(
        {
          kind: "boss",
          name: "새 버전",
          info: { version },
          rules: [{ tag: "boss:karanda", image }],
        },
        [],
      ),
    )
    const data = Buffer.from(await pack.arrayBuffer()).toString("base64")
    await run(`(()=>{
    const dt=new DataTransfer()
    dt.items.add(new File([Uint8Array.fromBase64('${data}')],"updated.marnikit.zip",{type:"application/zip"}))
    const input=document.querySelector('.pack-file')
    input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}))
 })()`)
  }
  await upload("2.0")
  await change("리소스팩 변경")
  await click(".reapply")
  await commit("게임 초상화를 변경")
  await delay(1300)
  await click(".to-presets")
  await ready(".pack-file")
  await upload("2.1")
  await ready(".replace-update")
  await click(".replace-update")
  await change("리소스팩 변경")
  await click(".reapply")
  await commit("게임 초상화를 변경")
  await delay(1300)
  await click(".backup-manager")
  await ready(".backup-version")
  await choose(".backup-version", "latest")
  await click(".restore-all")
  await commit("원본을 복원")
  assert(otherPhoto.equals(await read(first)))
  assert(original2.equals(await read(second)))
  await click(".backup-manager")
  await ready(".restore-all:enabled")
  await click(".restore-all")
  await commit("원본을 복원")
  assert(original.equals(await read(first)))
  assert(original2.equals(await read(second)))
  assert(otherPhoto.equals(await read(other)))
  win.setContentSize(1040, 680)
  await until("innerWidth===1040")
  await click(".settings-trigger")
  await selectLanguage(run, "en")
  await click(".settings-head button")
  await click(".backup-manager")
  await ready(".backup-version")
  assert(
    await run(
      "document.querySelector('.backup-all').innerText==='Back up all' && document.documentElement.scrollWidth<=1040 && document.querySelector('.restore-all').getBoundingClientRect().bottom<=innerHeight",
    ),
  )
  await shot("backup-manager-en")
  assert(!win.isVisible())
  await writeFile(join(dir, "disk"), "ok")
  console.log(
    "Verified backup, apply, photo and rename watch, ignore, reapply, pack switch, latest and first restore in copied fixture",
  )
})
