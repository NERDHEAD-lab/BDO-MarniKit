import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"
import { selectLanguage } from "./verify-language.mjs"

export async function verifyCalendar({ win, run, until, snapshot }) {
  const click = (s) => run(`document.querySelector('${s}').click()`)
  const at = (stamp) =>
    run(
      `Date.now=()=>${Date.parse(`${stamp}+09:00`)};window.dispatchEvent(new Event("focus"));true`,
    )
  async function language(code) {
    await click(".settings-trigger")
    await until("document.querySelector('.settings').open")
    await selectLanguage(run, code)
    await click(".settings .settings-head button")
    await until(
      `document.documentElement.lang==='${code}'&&!document.querySelector('.settings').open`,
    )
  }
  async function checkFrame(name) {
    await until("[...document.querySelectorAll('.boss-calendar img')].every(i=>i.naturalWidth>0)")
    assert(
      await run(`(()=>{
      const g=document.querySelector('.week-grid')
      const header=document.querySelector('.boss-calendar header')
      return header.scrollWidth<=header.clientWidth && g.scrollWidth<=g.clientWidth && g.scrollHeight<=g.clientHeight &&
        g.getBoundingClientRect().bottom<=innerHeight+1 &&
        [...g.querySelectorAll('.spawn-name span')].every(s=>s.scrollWidth<=s.clientWidth)
    })()`),
      name,
    )
    await run(
      "Promise.all([...document.querySelectorAll('.boss-calendar img')].map(i=>i.decode())).then(()=>true)",
    )
    await delay(160)
    await snapshot(name)
  }
  win.setContentSize(1360, 860)
  await run("window.realClock=Date.now;true")
  await at("2026-12-31T19:47:18")
  await click(".to-calendar")
  await until("document.querySelector('.spawn-remaining time')?.innerText==='00:12:42'")
  assert.deepEqual(
    await run("[...document.querySelectorAll('[data-next] .spawn-name')].map(el=>el.innerText)"),
    ["누베르", "우투리"],
  )
  assert.deepEqual(
    await run("[...document.querySelectorAll('.spawn-feature')].map(el=>el.innerText)"),
    ["누베르", "우투리"],
  )
  assert.equal(
    await run("document.querySelector('[data-next] .spawn-names').title"),
    "누베르, 우투리",
  )
  await checkFrame("boss-calendar-ko")
  win.setContentSize(1040, 680)
  await until("innerWidth===1040")
  await checkFrame("boss-calendar-ko-min")
  win.setContentSize(1360, 860)
  await until("innerWidth===1360")
  const y = () => run("document.querySelector('.now-line').getBoundingClientRect().y")
  const before = await y()
  await at("2026-12-31T19:59:59")
  await until("document.querySelector('.spawn-remaining time').innerText==='00:00:01'")
  assert((await y()) > before)
  await click(".week-toolbar button:last-child")
  await until("!document.querySelector('.now-line') && !document.querySelector('[data-next]')")
  assert.equal(await run("document.querySelector('.spawn-remaining time').innerText"), "00:00:01")
  await click(".week-toolbar .secondary")
  await until("!!document.querySelector('.now-line')")
  await at("2026-12-31T20:00:00")
  await until("document.querySelector('[data-next]')?.innerText==='가모스'")
  await at("2026-12-20T17:04:32")
  await until("document.querySelector('[data-next]')?.innerText==='선물상자'")
  await checkFrame("boss-calendar-event")
  await at("2027-01-03T23:59:59")
  await until("document.querySelector('.spawn-when').innerText.includes('내일 02:00')")
  await at("2027-01-04T00:00:00")
  await until("document.querySelector('th[aria-current=date] b')?.textContent==='4'")
  await at("2026-12-31T19:47:18")
  await until("document.querySelector('.spawn-remaining time').innerText==='00:12:42'")
  const setInput = (selector, value) =>
    run(`(() => {
    const el=document.querySelector('${selector}')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el,'${value}')
    el.dispatchEvent(new Event('input',{bubbles:true}))
  })()`)
  const settings = async () => {
    await until("document.querySelector('.alarm-trigger')?.disabled===false")
    await click(".alarm-trigger")
    await until("document.querySelector('.boss-alerts').open")
  }
  const save = async () => {
    await click(".alarm-footer .primary")
    await until("!document.querySelector('.boss-alerts').open")
  }
  async function frame(name) {
    await delay(150)
    assert(
      await run(`(()=> {
      const box=document.querySelector('.boss-alerts')
      const cols=box.querySelector('.alarm-columns')
      return box.scrollWidth<=box.clientWidth && cols.scrollWidth<=cols.clientWidth &&
        box.getBoundingClientRect().bottom<=innerHeight &&
        [...cols.querySelectorAll('button,.alarm-range')].every(el=>el.scrollWidth<=el.clientWidth+1)
    })()`),
      name,
    )
    await snapshot(name)
  }
  await settings()
  assert.equal(await run("!!document.querySelector('[data-boss=blackPhoenix]')"), false)
  assert(await run("document.querySelector('.alarm-footer .primary').disabled"))
  await click(".select-bosses")
  assert(await run("!document.querySelector('.alarm-bosses [aria-pressed=false]')"))
  await click(".select-bosses")
  assert(await run("!document.querySelector('.alarm-bosses [aria-pressed=true]')"))
  const bosses = ["nouver", "karanda", "garmoth", "uturi", "vell"]
  for (const id of bosses) await click(`[data-boss=${id}]`)
  await click('[data-min="0"]')
  await click('[data-min="15"]')
  await setInput(".alarm-add-time input", "1441")
  assert(await run("document.querySelector('.alarm-footer .primary').disabled"))
  await setInput(".alarm-add-time input", "7")
  await click(".alarm-add-time button")
  for (const day of [5, 6]) await click(`[data-day="${day}"]`)
  await frame("boss-days-ko")
  await click("[data-mode=hours]")
  await click(".add-hours")
  await click(".add-hours")
  const hours = (start, end) =>
    run(`[...document.querySelectorAll('.quiet-row:last-child .alarm-range select')].forEach((el,i)=>{
    el.value='${start}:${end}'.split(':')[i];el.dispatchEvent(new Event('change',{bubbles:true}))
  })`)
  await hours("12:00", "12:00")
  assert(await run("document.querySelector('.alarm-footer .primary').disabled"))
  await hours("12:00", "13:30")
  await click("[data-mode=custom]")
  await click(".add-hours")
  assert(await run("document.querySelector('.alarm-footer .primary').disabled"))
  await click('[data-day="4"]')
  await frame("boss-alerts-ko")
  await click("[data-tune=vell]")
  for (const n of [0, 5, 7, 15, 30]) await click(`[data-min="${n}"]`)
  await click(".alarm-mute input")
  await click('[data-day="6"]')
  await click("[data-mode=custom]")
  await frame("boss-vell-ko")
  await click(".scope-back")
  await click("[data-mode=hours]")
  win.setContentSize(1040, 680)
  await until("innerWidth===1040")
  await frame("boss-alerts-ko-min")
  win.webContents.setZoomFactor(1.25)
  await until("innerWidth===832")
  await frame("boss-alerts-ko-zoom")
  win.webContents.setZoomFactor(1)
  await until("innerWidth===1040")
  await save()
  const draft = await run("window.portraits.getAlerts()")
  assert.deepEqual(draft.bossIds, bosses)
  assert(draft.enabled && draft.sound)
  assert.deepEqual(draft.minutes, [5, 0, 15, 7])
  assert.deepEqual(draft.excludedDays, [5, 6])
  assert.deepEqual(draft.quiet, [
    { start: "23:00", end: "07:00" },
    { start: "12:00", end: "13:30" },
    { start: "23:00", end: "07:00", days: [4] },
  ])
  assert.deepEqual(draft.overrides, [
    { id: "vell", minutes: [30], mute: { excludedDays: [5], quiet: draft.quiet } },
  ])
  assert.equal(await run("window.portraits.saveAlerts({enabled:true})"), false)
  assert.equal(
    await run(
      `window.portraits.saveAlerts(${JSON.stringify({ ...draft, bossIds: ["blackPhoenix"] })})`,
    ),
    false,
  )
  await settings()
  await click("[data-tune=vell]")
  await click(".reset-timing")
  await click(".alarm-mute input")
  await click(".scope-back")
  await click("[data-mode=hours]")
  await click(".alarm-range button")
  await click(".alarm-enable input")
  await click(".alarm-footer button")
  assert.deepEqual(await run("window.portraits.getAlerts()"), draft)
  const openEvent = async () => {
    await until("document.querySelector('.event-add')?.disabled===false")
    await click(".event-add")
    await until("document.querySelector('.event-dialog')?.open")
  }
  const setTime = (time) =>
    run(`[...document.querySelectorAll('.event-when select')].forEach((el,i)=>{
    el.value='${time}'.split(':')[i];el.dispatchEvent(new Event('change',{bubbles:true}))
  })`)
  const saveEvent = async () => {
    await click(".event-dialog .primary")
    await until("!document.querySelector('.event-dialog')")
  }
  const captureEvent = async (name) => {
    await delay(140)
    assert(
      await run(
        `[...document.querySelectorAll('.event-dialog, .event-fields, .boss-calendar header,.week-grid')].every(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().bottom<=innerHeight+1)`,
      ),
      name,
    )
    await snapshot(name)
  }
  await openEvent()
  assert(await run("document.querySelector('.event-dialog .primary').disabled"))
  await setInput(".event-fields>label input", "길드 레이드")
  await setTime("19:50")
  await click(".repeat-line button:last-child")
  await click(".repeat-days button:nth-child(6)")
  await click('.event-dialog [data-min="0"]')
  await setInput(".event-dialog .alarm-add-time input", "7")
  await captureEvent("calendar-add-ko-min")
  await click(".event-mute summary")
  await click(".event-mute [data-mode=custom]")
  await click(".event-mute .add-hours")
  await click('.event-mute [data-day="1"]')
  await click(".event-flags input:not([role])")
  await saveEvent()
  await until(
    "document.querySelector('[data-next] .personal-slot')?.textContent==='길드 레이드' && document.querySelector('.spawn-remaining time').innerText==='00:02:42'",
  )
  const personal = await run("window.portraits.getEvents()")
  assert.deepEqual(personal[0].days, [3, 5])
  assert.deepEqual(personal[0].mute, {
    excludedDays: [],
    quiet: [{ start: "23:00", end: "07:00", days: [1] }],
  })
  assert.equal(personal[0].sound, false)
  assert.deepEqual(personal[0].minutes, [5, 0, 7])
  assert.equal(await run("window.portraits.saveEvents([{title:'bad'}])"), false)
  assert.deepEqual(await run("window.portraits.getEvents()"), personal)
  await captureEvent("calendar-events-ko-min")
  win.setContentSize(1360, 860)
  await until("innerWidth===1360")
  await openEvent()
  await setInput(".event-fields>label input", "푸전")
  await setTime("20:00")
  await click(".event-dialog .alarm-enable input")
  await saveEvent()
  await until("document.querySelectorAll('.personal-slot').length===3")
  assert.equal(
    await run(
      "document.querySelectorAll('.personal-slot[title=푸전]')[0].parentElement.querySelectorAll('.spawn-name').length",
    ),
    2,
  )
  await checkFrame("calendar-events-ko")
  await click(".my-events")
  await until("document.querySelectorAll('.event-list button').length===2")
  await captureEvent("calendar-list-ko")
  await click(".event-list button")
  await until("document.querySelector('.event-fields>label input')?.value==='길드 레이드'")
  await setInput(".event-fields>label input", "길드 레이드 모집")
  await saveEvent()
  await until("document.querySelector('.personal-feature')?.innerText==='길드 레이드 모집'")
  await language("en")
  await at("2027-01-01T01:35:10")
  win.setContentSize(1040, 680)
  await until(
    "innerWidth===1040&&document.querySelector('.spawn-when').innerText.includes('Today 02:00')",
  )
  await captureEvent("calendar-events-en")
  await click(".personal-slot[title=푸전]")
  await until("document.querySelector('.event-dialog')?.open")
  await click(".remove-event")
  await click(".confirm-event")
  await until("document.querySelectorAll('.personal-slot').length===2")
  await click(".personal-slot")
  await until("document.querySelector('.event-dialog')?.open")
  win.webContents.setZoomFactor(1.25)
  await until("innerWidth===832")
  await captureEvent("calendar-edit-en-zoom")
  await click(".event-mute summary")
  await click(".event-mute [data-mode=custom]")
  await run("document.querySelector('.event-fields').scrollTop=5000")
  await captureEvent("calendar-mute-en-zoom")
  await click(".remove-event")
  await click(".confirm-event")
  await until("!document.querySelector('.personal-slot')")
  win.webContents.setZoomFactor(1)
  await until("innerWidth===1040")
  assert.deepEqual(await run("window.portraits.getEvents()"), [])
  await click(".add-here")
  await until("document.querySelector('.event-dialog')?.open")
  assert.equal(
    await run(
      "document.querySelector('.event-when input[type=date]').value+' '+[...document.querySelectorAll('.event-when select')].map(el=>el.value).join(':')",
    ),
    await run("document.querySelector('.add-here').ariaLabel.slice(-16)"),
  )
  await click(".event-dialog .settings-head button")
  await checkFrame("boss-calendar-en")
  await settings()
  await frame("boss-alerts-en")
  await click("[data-tune=vell]")
  await click("[data-mode=custom]")
  await frame("boss-vell-en")
  win.webContents.setZoomFactor(1.25)
  await until("innerWidth===832")
  await frame("boss-alerts-zoom")
  await run("document.querySelector('.boss-alerts .alarm-columns').scrollTop=5000")
  await frame("boss-vell-scroll-en")
  await click(".alarm-footer button")
  await checkFrame("boss-calendar-zoom")
  win.webContents.setZoomFactor(1)
  win.setContentSize(1360, 860)
  await language("ko")
  await run(
    "Date.now=window.realClock;delete window.realClock;window.dispatchEvent(new Event('focus'));true",
  )
  await click(".to-editor")
  await until("!!document.querySelector('.editor-fields') && innerWidth===1360")
  console.log(
    "Boss calendar: KST week, live clock, saved alerts and quiet hours, both languages and scale OK",
  )
}
