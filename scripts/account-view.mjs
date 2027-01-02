import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { runOffscreen } from "./offscreen.mjs"

const dir = process.env.MARNIKIT_TEST_DIR
const family = Number(process.env.MARNIKIT_FAMILY)
if (!dir || !Number.isSafeInteger(family) || family < 1) throw Error("Use npm run capture:account")

await runOffscreen(async ({ win, run, until, capture }) => {
  let stage = "family discovery"
  try {
    const { profiles } = await run("window.portraits.library()")
    const selected = profiles[family - 1]
    assert(selected?.characters.length)
    const count = selected.characters.length
    const images = selected.characters.filter((c) => c.hasPortrait).length
    assert(images > 0)
    const selector = `document.querySelectorAll('.sources button')[${family - 1}]`
    await until(`!!${selector}`)
    if (family !== 1) await run(`${selector}.click()`)
    stage = "image decoding"
    await until(`${selector}.getAttribute('aria-pressed')==='true' &&
      document.querySelectorAll('.card').length===${count} &&
      document.querySelectorAll('.card img').length===${images} &&
      document.querySelectorAll('.card .failure').length===${count - images} &&
      [...document.images].every(img=>img.complete && img.naturalWidth>0)`)
    if (selected.characters[0].hasPortrait)
      await until("document.querySelector('.large img')?.naturalWidth>0")
    stage = "character order"
    const cards = await run(
      "[...document.querySelectorAll('.card')].map(el=>({title:el.querySelector('.filename')?.textContent, photo:!!el.querySelector('img')}))",
    )
    selected.characters.forEach((char, i) => {
      assert(cards[i].photo === char.hasPortrait)
      assert(!char.name || cards[i].title === char.name)
    })
    stage = "fitting roster"
    // Resize the actual editor, keeping the same CSS, aspect ratios and responsive grid.
    const width = 1760
    win.setContentSize(width, 920)
    await until(`innerWidth===${width} && innerHeight===920`)
    const height = await run(
      "(()=>{const g=document.querySelector('.grid');return g.scrollHeight>g.clientHeight ? innerHeight+g.scrollHeight-g.clientHeight+24 : innerHeight})()",
    )
    assert(height <= 4096)
    if (height > 920) win.setContentSize(width, height)
    await until(`innerHeight===${height} && document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('.grid,aside,.inspector')].every(el=>el.scrollHeight<=el.clientHeight)`)
    stage = "image capture"
    const frame = await capture()
    const report = {
      families: profiles.length,
      family,
      characters: count,
      named: selected.characters.filter((c) => c.name).length,
      images,
      missing: count - images,
      ...frame.getSize(),
    }
    await writeFile(join(dir, "account.png"), frame.toPNG(), { flag: "wx" })
    await writeFile(join(dir, "report.json"), JSON.stringify(report), { flag: "wx" })
  } catch {
    throw Error(`Account check: ${stage}`)
  }
})
