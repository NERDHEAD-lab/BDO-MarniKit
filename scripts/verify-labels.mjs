import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { nativeImage } from "electron"

export async function verifyLabels({ run, until, shot, click, win }) {
  const choice = (selector, value) =>
    run(`(()=>{
    const el=document.querySelector('${selector}')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)})
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
  })()`)
  const pixel = (x, y) =>
    run(
      `Array.from(document.querySelector('.label-proof canvas').getContext('2d').getImageData(${x},${y},1,1).data)`,
    )
  const proof = () =>
    run("document.querySelector('.label-proof canvas')?.getAttribute('aria-label')")
  await click(".label-settings")
  await until('document.querySelector(".label-proof img")?.naturalWidth===624')
  assert.equal(await proof(), "카란다")
  const verifyGame = async () => {
    assert(
      await run(`(()=>{
     const q=s=>document.querySelector(s)
     const bar=q('.label-proof .game-counters')
     return q('[data-theme=desert]').getAttribute('aria-pressed')==='true' &&
       q('[data-field=color]').value==='#ffedd4' && q('[data-field=background]').value==='#26262a' &&
       q('[data-field=gradient]').checked && q('[data-field=opacity]').value==='50' &&
       getComputedStyle(bar).backgroundImage.includes("linear-gradient") &&
       getComputedStyle(bar.querySelector("text")).fill==="rgb(255, 237, 212)"
     })()`),
    )
    assert(Math.abs((await pixel(10, 0))[3] - 46) <= 1)
    assert(Math.abs((await pixel(10, 95))[3] - 128) <= 1)
    assert.equal((await pixel(10, 96))[3], 0)
  }
  await verifyGame()
  const webp = (await readFile("assets/bosses/karanda.webp")).toString("base64")
  assert(
    await run(`(async()=>{
    const i=new Image()
    i.src='data:image/webp;base64,${webp}'
    await i.decode()
    const c=document.createElement('canvas')
    c.width=624;c.height=804;c.getContext('2d').drawImage(i,0,0)
    return c.toDataURL()===document.querySelector('.label-proof img').src
  })()`),
  )
  assert(
    await run(
      "!document.querySelector('.label-proof select') && document.querySelector('.label-proof h3').textContent==='미리보기'",
    ),
  )
  await shot("portrait-labels-ko")
  await click("[data-source=boss] input")
  await click(".add-label")
  await choice(".label-template", "{tagName} 주차용")
  assert.equal(await proof(), "카란다 주차용")
  await shot("custom-label-boss")
  await click(".reset-labels")
  await verifyOrdering({ run, until, shot, click, win })
  await click("[data-field=gradient]")
  await choice("[data-field=opacity]", "35")
  await choice("[data-field=height]", "120")
  await choice("[data-field=background]", "#273848")
  await until("document.querySelector('[data-theme=custom]').getAttribute('aria-pressed')==='true'")
  const personalized = await pixel(10, 119)
  assert.equal(personalized[3], 89)
  assert.deepEqual(await pixel(10, 0), personalized)
  assert.equal((await pixel(10, 120))[3], 0)
  await click("[data-theme=desert]")
  await verifyGame()
  await click("[data-theme=custom]")
  assert.deepEqual(await pixel(10, 119), personalized)
  assert(await run("document.querySelector('[data-field=background]').value==='#273848'"))
  await shot("portrait-labels-style")
  // Observe the text rendered by Chromium, including the actual chosen font and size.
  await run(`(()=>{
    const base=CanvasRenderingContext2D.prototype
    window.ink=[]
    window.origText=base.fillText
    base.fillText=function(...args){
      if(this.canvas.closest('.label-proof'))window.ink.push({text:args[0],font:this.font,width:this.measureText(args[0]).width,color:this.fillStyle,y:args[2],x:args[1],align:this.textAlign})
      return window.origText.apply(this,args)
    }
  })()`)
  await choice("[data-field=size]", "92")
  await click("[data-source=name] input")
  await until("document.querySelector('.label-proof img')?.naturalWidth===624")
  assert.equal(await proof(), "카란다, 달빛을따라걷는모험가")
  const rows = await run("window.ink.slice(-2)")
  for (const [index, label] of rows.entries()) {
    assert.equal(label.text, ["카란다", "달빛을따라걷는모험가"][index])
    assert(label.width <= [450, 568][index])
    assert.equal(Number(label.font.match(/([0-9]+)px/)[1]) < 92, index === 1)
  }
  console.log(
    "Fitted at 92px",
    rows.map((r) => [r.font, r.width]),
  )
  await shot("portrait-labels-fit")
  await click("[data-field=fit]")
  await until("!!document.querySelector('.label-actions [role=alert]')")
  assert(await run("ink.at(-1).font.includes('92px') && ink.at(-1).text.endsWith('…')"))
  await click("[data-field=fit]")
  assert(await run("ink.at(-2).font.includes('92px') && ink.at(-2).text==='카란다'"))
  assert(
    await run(
      "document.querySelector('.label-proof').getBoundingClientRect().left > document.querySelector('.label-options').getBoundingClientRect().right",
    ),
  )
  await click("[data-source=boss] [data-align=left]")
  await click("[data-source=name] [data-align=right]")
  assert(
    await run(
      "ink.at(-2).align==='left' && ink.at(-2).x===87 && ink.at(-1).align==='right' && ink.at(-1).x===596",
    ),
  )
  await click("[data-source=boss] [data-position=custom]")
  await until("!!document.querySelector('[data-drag=boss]')")
  const drag = async (fraction, back = false) => {
    const pt = await run(`(()=>{
      const el=document.querySelector('[data-drag=boss]')
      const box=el.getBoundingClientRect(),frame=el.parentElement.getBoundingClientRect()
      return {x:Math.round(box.left+box.width/2),y:Math.round(box.top+box.height/2),end:Math.round(frame.top+frame.height*${fraction})}
    })()`)
    const send = (type, y) =>
      win.webContents.sendInputEvent({
        type,
        x: pt.x,
        y,
        button: "left",
        clickCount: 1,
        ...(type === "mouseMove" ? { modifiers: ["leftButtonDown"] } : {}),
      })
    send("mouseDown", pt.y)
    send("mouseMove", pt.end)
    if (back) {
      await until("parseFloat(document.querySelector('[data-drag=boss]').style.top)>66")
      send("mouseMove", pt.y)
      send("mouseUp", pt.y)
      await until("parseFloat(document.querySelector('[data-drag=boss]').style.top)<35")
    } else send("mouseUp", pt.end)
  }
  await drag(0.33)
  await until("parseFloat(document.querySelector('[data-drag=boss]').style.top)>20")
  assert.equal((await pixel(12, 0))[3], 0)
  assert.equal((await pixel(12, 260))[3], 89)
  await choice("[data-field=size]", "62")
  await shot("portrait-labels-custom")
  await click("[data-source=name] [data-position=custom]")
  await drag(1.1, true)
  await click("[data-source=name] [data-position=bottom]")
  await click("[data-source=name] input")
  await drag(1.1)
  await until("parseFloat(document.querySelector('[data-drag=boss]').style.top)>66")
  assert.equal((await pixel(12, 659))[3], 89)
  assert.equal((await pixel(12, 660))[3], 0)
  assert(
    await run(`(()=>{
    const layer=document.querySelector('.label-proof canvas')
    const counter=document.querySelector('.label-proof .game-counters')
    return counter.querySelectorAll("text").length===2 && [...counter.querySelectorAll("text")].every(t=>t.textContent==='0') &&
      document.querySelector('[data-drag=boss]').getBoundingClientRect().bottom<=counter.getBoundingClientRect().top+0.1 &&
      layer.getContext("2d").getImageData(0,660,624,144).data.every(v=>!v)
  })()`),
  )
  await shot("portrait-labels-boundary")
  await run(
    "document.querySelector('[data-drag=boss]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))",
  )
  assert.equal((await pixel(12, 659))[3], 0)
  assert.equal((await pixel(12, 658))[3], 89)
  console.log("Left and right alignment, vertical drag, protected 144px and keyboard nudge OK")
  await click("[data-source=boss] [data-position=top]")
  await click("[data-source=name] input")
  await click("[data-source=job] input")
  await click("[data-source=job] [data-position=middle]")
  await choice("[data-field=font]", "serif")
  await choice("[data-field=color]", "#00ff00")
  await choice("[data-field=background]", "#ff0000")
  await choice("[data-field=height]", "144")
  await choice("[data-field=opacity]", "60")
  assert(
    await run(
      "ink.at(-2).font.includes('Georgia') && ink.at(-2).color==='#00ff00' && ink.at(-2).text==='레인저'",
    ),
  )
  assert.deepEqual(await pixel(12, 143), [255, 0, 0, 153])
  assert.equal((await pixel(12, 144))[3], 0)
  assert.equal((await pixel(12, 402))[3], 153)
  assert.equal((await pixel(12, 676))[3], 0)
  await choice("[data-field=opacity]", "0")
  assert.equal((await pixel(12, 1))[3], 0)
  await run(
    "CanvasRenderingContext2D.prototype.fillText=window.origText;delete window.ink;delete window.origText",
  )
  for (const source of ["boss", "job", "name"]) await click(`[data-source=${source}] input`)
  assert.equal(await proof(), undefined)
  await click(".reset-labels")
  assert.equal(await proof(), "카란다")
  await click("[data-theme=custom]")
  await click(".cancel-labels")
  await until("!document.querySelector('.label-layout')")
}

export async function verifyPortraitPNG({ win, run, click, until }) {
  assert.equal(
    await run("document.querySelectorAll('.card .game-counters, .large .game-counters').length"),
    3,
  )
  const path = join(process.env.MARNIKIT_TEST_DIR, "portrait.png")
  const saved = new Promise((resolve) =>
    win.webContents.session.once("will-download", (_event, item) => {
      assert.equal(item.getFilename(), "달그림자.png")
      item.setSavePath(path)
      item.once("done", (_e, outcome) => resolve(outcome))
    }),
  )
  await until(
    "document.querySelector('.large img')?.naturalWidth===624 && !!document.querySelector('.save-portrait:enabled')",
  )
  assert(
    await run(`(()=>{
    const label=document.querySelector('.large canvas')
    return label.getAttribute('aria-label')==='선물상자' &&
      Math.abs(label.getContext('2d').getImageData(10,2,1,1).data[3]-48)<=2 &&
      label.toDataURL()===document.querySelector('.card canvas').toDataURL()
  })()`),
  )
  await click(".label-settings")
  await click("[data-source=boss] [data-position=custom]")
  await click("[data-source=boss] [data-align=right]")
  await run(
    "document.querySelector('[data-drag=boss]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}))",
  )
  const preview = await run("document.querySelector('.label-proof canvas').toDataURL()")
  await click(".save-labels")
  await until("!document.querySelector('.label-layout')")
  assert(
    await run(
      `[...document.querySelectorAll('.large canvas,.card canvas')].every(c=>Math.abs(c.getContext('2d').getImageData(4,659,1,1).data[3]-128)<=1)`,
    ),
  )
  assert((await run("document.querySelector('.large canvas').toDataURL()")) === preview)
  await click(".save-portrait")
  assert.equal(await saved, "completed")
  const png = await readFile(path)
  const image = nativeImage.createFromBuffer(png)
  assert.deepEqual(image.getSize(), { width: 624, height: 804 })
  const expected = await run(`(()=>{
    const c=document.createElement('canvas')
    c.width=624;c.height=804
    const ctx=c.getContext('2d')
    ctx.drawImage(document.querySelector('.large img'),0,0)
    const original=c.toDataURL()
    ctx.drawImage(document.querySelector('.large canvas'),0,0)
    return c.toDataURL()!==original && c.toDataURL().split(',')[1]
  })()`)
  assert(png.equals(Buffer.from(expected, "base64")))
  await click(".label-settings")
  await until(
    "!!document.querySelector('[data-drag=boss]') && document.querySelector('[data-source=boss] [data-align=right]')?.getAttribute('aria-pressed')==='true'",
  )
  await click(".reset-labels")
  await click(".save-labels")
  // Hold the next original's load event and simulate an image decode error before returning.
  await run(`(()=>{
    window.holdLoad=e=>{if(e.target.matches?.('.large img')) e.stopImmediatePropagation()}
    document.addEventListener("load",window.holdLoad,true)
    document.querySelectorAll('.card')[1].click()
  })()`)
  await until(
    "document.querySelector('.identity h3')?.innerText==='은여울' && document.querySelector('.large img')?.complete",
  )
  assert(await run("document.querySelector('.save-portrait').disabled"))
  await run(`(()=>{
    document.removeEventListener("load",window.holdLoad,true)
    delete window.holdLoad
    document.querySelector('.large img').dispatchEvent(new Event('error'))
  })()`)
  await until(
    "!!document.querySelector('.large .failure') && document.querySelector('.save-portrait').disabled",
  )
  await click(".card")
  await until(
    "document.querySelector('.identity h3')?.innerText==='달그림자' && !document.querySelector('.save-portrait').disabled",
  )
  console.log("Composed PNG matches preview, separate from raw image")
}

async function verifyOrdering({ run, until, shot, click, win }) {
  const pressed = (field, position) =>
    `document.querySelector('[data-source=${field}] [data-position=${position}]').getAttribute('aria-pressed')==='true'`
  const order = (ids) =>
    `[...document.querySelectorAll('.label-positions [data-source]')].map(n=>n.dataset.source).join(',')==='${ids}'`
  async function drag(selector) {
    const { x, y, top, scale } = await run(`(()=>{
       const rect=document.querySelector('${selector}').getBoundingClientRect()
       const frame=document.querySelector('.label-proof .frame').getBoundingClientRect()
       return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2),top:frame.top,scale:frame.height/804}
    })()`)
    const send = (type, y) =>
      win.webContents.sendInputEvent({
        type,
        x,
        y: Math.round(y),
        button: "left",
        clickCount: 1,
        ...(type === "mouseMove" ? { modifiers: ["leftButtonDown"] } : {}),
      })
    send("mouseDown", y)
    return {
      move: (offset) => send("mouseMove", top + offset * scale),
      up: (offset) => send("mouseUp", top + offset * scale),
      send,
    }
  }
  await click("[data-source=name] input")
  const name = await drag("[data-drag=name]")
  name.move(264)
  await until(pressed("name", "custom"))
  name.move(396)
  await until(pressed("name", "middle"))
  name.move(596)
  await until(pressed("name", "bottom"))
  name.move(51)
  await until(`${pressed("name", "top")} && ${order("name,boss,job")}`)
  assert(
    await run(
      "document.querySelector('.label-proof canvas').getAttribute('aria-label')==='달빛을따라걷는모험가, 카란다'",
    ),
  )
  name.up(51)
  await click("[data-source=job] input")
  await click("[data-source=job] [data-position=top]")
  await until(order("name,boss,job"))
  await shot("portrait-labels-snap")
  const grip = await drag("[data-reorder=job]")
  const center = (id) =>
    run(
      `(()=>{const b=document.querySelector('[data-reorder=${id}]').getBoundingClientRect();return b.y+b.height/2})()`,
    )
  const start = await center("name"),
    middle = await center("boss")
  grip.send("mouseMove", middle)
  await until(order("name,job,boss"))
  grip.send("mouseMove", start)
  await until(order("job,name,boss"))
  grip.send("mouseUp", start)
  await until("!document.querySelector('[data-sorting=true]')")
  assert(
    await run(
      "document.querySelector('.label-proof canvas').getAttribute('aria-label')==='레인저, 달빛을따라걷는모험가, 카란다'",
    ),
  )
  await click(".save-labels")
  await until("!document.querySelector('.label-layout')")
  await click(".label-settings")
  await until(order("job,name,boss"))
  await run(
    "document.querySelector('[data-reorder=job]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))",
  )
  await until(order("name,job,boss"))
  await click(".reset-labels")
  await click(".save-labels")
  await until("!document.querySelector('.label-layout')")
  await click(".label-settings")
  await until("document.querySelector('.label-proof img')?.naturalWidth===624")
  console.log("All positions snap while held, stack order follows preview, grip, keyboard and save")
}
