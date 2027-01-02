import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { EventEmitter } from "node:events"
import { join } from "node:path"
import { test } from "node:test"
import { setImmediate } from "node:timers/promises"
import { centerScript } from "@marnikit/desktop/notification"
import type { NativeImage, Notification, NotificationConstructorOptions } from "electron"
import { windowsAlerts } from "../src/main/windows-alerts.ts"

function harness() {
  const instances: Toast[] = []
  const moved: string[] = []
  const failures: string[] = []
  let clicks = 0
  let closeCalls = 0
  let callback = (_details: { type: string }) => assert.fail("no global activation")
  class Toast extends EventEmitter {
    options: NotificationConstructorOptions
    static handleActivation(fn: typeof callback) {
      callback = fn
    }
    static isSupported() {
      return true
    }
    constructor(options: NotificationConstructorOptions) {
      super()
      this.options = options
      instances.push(this)
    }
    show() {}
    close() {
      closeCalls++
    }
  }
  const deliver = windowsAlerts(
    Toast as unknown as typeof Notification,
    async () => {
      clicks++
      return "focusGame"
    },
    (reason) => failures.push(reason),
    async (tag, group, signal) => {
      assert.equal(group, "bosses")
      assert.equal(signal.aborted, false)
      moved.push(tag)
      if (tag === instances[1]?.options.id) throw Error("history unavailable")
    },
  )
  return {
    send(seconds?: number, icon?: NativeImage, sound: boolean | (() => void) = true) {
      deliver("Boss", "20:00", sound, seconds, icon)
      return instances.at(-1) as Toast
    },
    clickInCenter: () => callback({ type: "click" }),
    clicks: () => clicks,
    closes: () => closeCalls,
    moved,
    failures,
  }
}

test("app tones silence Windows audio and play once only after the toast is shown", () => {
  const h = harness()
  let plays = 0
  const tone = () => {
    plays++
  }
  const first = h.send(undefined, undefined, tone)
  assert.equal(first.options.silent, true)
  assert.equal(plays, 0)
  first.emit("show")
  first.emit("show")
  assert.equal(plays, 1)
  const rejected = h.send(undefined, undefined, tone)
  rejected.emit("failed")
  rejected.emit("show")
  assert.equal(plays, 1)
  const silent = h.send(undefined, undefined, false)
  silent.emit("show")
  assert.equal(silent.options.silent, true)
})

test("A cached boss icon is optional and stays attached to its own toast", () => {
  const h = harness()
  const icon = {} as NativeImage
  assert.equal(h.send(undefined, icon).options.icon, icon)
  assert(!("icon" in h.send().options))
})

test("default reminders stay up, timed banners move once and remain clickable without close()", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const h = harness()
  const first = h.send(17)
  const persistent = h.send()
  persistent.emit("show")
  t.mock.timers.tick(3_600_000)
  assert.deepEqual(h.moved, [])
  assert.equal(first.options.timeoutType, "never")
  assert.equal(first.options.silent, false)
  assert.ok(first.options.id)
  first.emit("show")
  t.mock.timers.tick(16_999)
  assert.deepEqual(h.moved, [])
  t.mock.timers.tick(1)
  await setImmediate()
  assert.deepEqual(h.moved, [first.options.id])
  first.emit("close", { reason: "applicationHidden" })
  assert.equal(h.clicks(), 0)
  h.clickInCenter()
  await setImmediate()
  assert.equal(h.clicks(), 1)
  assert.equal(h.closes(), 0)
  assert.deepEqual(h.failures, [])
})

test("timers are per toast, skip handled banners and never delete a notification on history failure", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const h = harness()
  const a = h.send(1)
  const b = h.send(2)
  assert.notEqual(a.options.id, b.options.id)
  for (const toast of [a, b]) toast.emit("show")
  a.emit("close", { reason: "userCanceled" })
  const c = h.send(1)
  c.emit("show")
  c.emit("click")
  h.clickInCenter()
  const d = h.send(1)
  d.emit("show")
  d.emit("failed")
  t.mock.timers.tick(5_000)
  await setImmediate()
  assert.deepEqual(h.moved, [b.options.id])
  assert.deepEqual(h.failures, ["delivery", "delivery"])
  assert.equal(h.clicks(), 1)
  assert.equal(h.closes(), 0)
})

test("WinRT keeps activation XML and a single silent entry only for the matching tag and group", {
  skip: process.platform !== "win32",
}, () => {
  // Use real WinRT objects with a fake sink. Never contact the system notification manager in tests.
  const functions = centerScript.split("$appId =")[0]
  assert.ok(functions && !functions.includes("CreateToastNotifier"))
  const script = `${functions}
  $env:MARNIKIT_TOAST_GROUP = 'bosses'
  $env:MARNIKIT_TOAST_ID = 'abc'
  $sink = [pscustomobject]@{ count = 0 }
  $sink | Add-Member ScriptMethod Show { param($item)
    if (!$item.SuppressPopup -or $item.Tag -cne 'abc' -or $item.Group -cne 'bosses') { throw 'identity' }
    $doc = $item.Content
    if ($doc.DocumentElement.GetAttribute('scenario')) { throw 'reminder' }
    if ($doc.DocumentElement.GetAttribute('launch') -ne 'keep') { throw 'activation' }
    if ($doc.SelectSingleNode('/toast/audio').GetAttribute('silent') -ne 'true') { throw 'sound' }
    if ($doc.SelectSingleNode('//text').InnerText -ne 'Nouver') { throw 'body' }
    $this.count++
  }
  function New-TestEntry($tag, $group, $audio) {
    $xml = [Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]::new()
    $xml.LoadXml('<toast scenario="reminder" launch="keep"><visual><binding template="ToastGeneric"><text>Nouver</text></binding></visual>' + $audio + '</toast>')
    $entry = $type::new($xml)
    $entry.Tag = $tag
    $entry.Group = $group
    return $entry
  }
  $other = New-TestEntry 'abc' 'other' ''
  $prior = New-TestEntry 'ABC' 'bosses' ''
  $history = [pscustomobject]@{ items = @($other,$prior); dismiss = $false }
  $history | Add-Member ScriptMethod GetHistory { param($appId)
    if ($appId -cne 'fixture') { throw 'app' }
    $this.items
    if ($this.dismiss) { $this.items = @() }
  }
  Move-ToCenter $sink $history 'fixture'
  $history.dismiss = $true
  $history.items = @((New-TestEntry 'abc' 'bosses' ''))
  Move-ToCenter $sink $history 'fixture'
  Move-ToCenter $sink $history 'fixture'
  $history.dismiss = $false
  if ($sink.count -ne 0) { throw 'resurrected' }
  foreach ($audio in @('', '<audio silent="false"/>')) {
    $ours = New-TestEntry 'abc' 'bosses' $audio
    $history.items = @($other,$prior,$ours,$ours)
    Move-ToCenter $sink $history 'fixture'
  }
  if ($sink.count -ne 2) { throw 'count' }
  `
  const ps = join(
    process.env.SystemRoot ?? "",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  )
  execFileSync(ps, ["-NoProfile", "-NonInteractive", "-MTA", "-Command", script], {
    windowsHide: true,
    timeout: 10000,
  })
})
