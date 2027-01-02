import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { EventEmitter } from "node:events"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { setImmediate } from "node:timers/promises"
import type { Notification } from "electron"
import {
  compileForeground,
  compileWindowsAdapter,
  gameActivation,
} from "../packages/bdo-local/activate.ts"
import { windowsAlerts } from "../src/main/windows-alerts.ts"

test("the read-only foreground adapter recognizes only the visible, restored game", {
  skip: process.platform !== "win32",
}, () => {
  const ps = join(
    process.env.SystemRoot ?? "",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  )
  const code = `${compileForeground}
    [MarniWindows]::IsGame("BlackDesert64",$true,$false)
    [MarniWindows]::IsGame("blackdesert64",$true,$false)
    [MarniWindows]::IsGame("BlackDesert64",$false,$false)
    [MarniWindows]::IsGame("BlackDesert64",$true,$true)
    [MarniWindows]::IsGame("BlackDesertLauncher",$true,$false)
    [MarniWindows]::IsGame("BlackDesert64Helper",$true,$false)`
  const result = execFileSync(
    ps,
    ["-NoProfile", "-MTA", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", code],
    { windowsHide: true, timeout: 15000, encoding: "utf8" },
  )
  assert.deepEqual(result.trim().split(/\s+/), ["True", "True", "False", "False", "False", "False"])
})

test("Windows adapter chooses the right restoration method and invokes only one unambiguous tray icon", {
  skip: process.platform !== "win32",
}, () => {
  const ps = join(
    process.env.SystemRoot ?? "",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  )
  const code = `${compileWindowsAdapter}
    [MarniWindows]::Choose($true,$true); [MarniWindows]::Choose($true,$false)
    [MarniWindows]::Choose($false,$true); [MarniWindows]::Choose($false,$false)
    $choice=New-Object MarniWindows+WindowChoice
    $choice.Consider([IntPtr]1,$false,$false,$false,$true,2000000)
    $choice.Selected.ToInt32()
    $choice.Consider([IntPtr]2,$false,$false,$false,$true,1000000)
    $choice.Selected.ToInt32()
    $choice.Consider([IntPtr]3,$false,$true,$false,$true,300000)
    $choice.Selected.ToInt32()
    $choice.Consider([IntPtr]4,$true,$true,$true,$true,1)
    $choice.Selected.ToInt32()

    [MarniWindows]::RestoreMode("game",$false,$false)
    [MarniWindows]::RestoreMode("game",$true,$true)
    [MarniWindows]::RestoreMode("game",$true,$false)
    [MarniWindows]::RestoreMode("launcher",$false,$false)
    $script:invocations = 0
    $click = [Action]{ $script:invocations++ }
    $one = New-Object MarniWindows+TraySelection
    $one.Consider("SystemTray.NormalButton","Black Desert Launcher",$click)
    $one.Consider("SystemTray.NormalButton","Black Desert Codex",$click)
    $one.Consider("Taskbar.TaskListButtonAutomationPeer","Black Desert",$click)
    $one.TryInvoke()
    $one.Consider("SystemTray.NormalButton","Black Desert",$click)
    $one.TryInvoke()
    $many = New-Object MarniWindows+TraySelection
    $many.Consider("SystemTray.NormalButton","검은사막",$click)
    $many.Consider("SystemTray.NormalButton","Black Desert",$click)
    $many.TryInvoke()
    $script:invocations`
  const result = execFileSync(
    ps,
    ["-NoProfile", "-MTA", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", code],
    { windowsHide: true, timeout: 15000, encoding: "utf8" },
  )
  assert.deepEqual(result.trim().split(/\s+/), [
    "game",
    "game",
    "launcher",
    "absent",
    "1",
    "0",
    "3",
    "4",
    "Tray",
    "Restore",
    "Focus",
    "Show",
    "False",
    "True",
    "False",
    "1",
  ])
})

test("notification activation resolves at click time and opens only the configured launcher once", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "marni-activate-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  const launcher = join(root, "BlackDesertLauncher.exe")
  const opened: string[] = []
  const errors: string[] = []
  let current: string | undefined
  let state: "absent" | "focusGame" | "focusLauncher" | "restoreGame" | "unavailable" = "absent"
  let probes = 0
  const activate = gameActivation(
    () => current,
    async (file) => {
      opened.push(file)
      return ""
    },
    async () => {
      probes++
      return state
    },
  )
  const calls: unknown[] = []
  let callback: (data: { type: string }) => void = () => assert.fail("no handler")
  class FakeToast extends EventEmitter {
    static handleActivation(fn: typeof callback) {
      callback = fn
    }
    static isSupported() {
      return true
    }
    options: unknown
    constructor(options: unknown) {
      super()
      this.options = options
    }
    show() {
      calls.push(this.options)
      this.emit("show")
    }
  }
  const deliver = windowsAlerts(FakeToast as unknown as typeof Notification, activate, (error) =>
    errors.push(error),
  )
  deliver("Nouver", "20:00", false)
  assert.deepEqual(calls, [
    { title: "Nouver", body: "20:00", silent: true, groupId: "bosses", timeoutType: "never" },
  ])
  callback({ type: "reply" })
  assert.equal(probes, 0)
  for (const result of ["restoreGame", "focusGame", "focusLauncher", "unavailable"] as const) {
    state = result
    callback({ type: "click" })
    await setImmediate()
  }
  assert.equal(probes, 4)
  assert.deepEqual(errors, ["unavailable"])
  state = "absent"
  callback({ type: "click" })
  await setImmediate()
  assert.deepEqual(errors, ["unavailable", "installation"])
  current = root
  assert.equal(await activate(), "installation")
  assert.deepEqual(opened, [])
  if (process.platform === "win32") {
    await writeFile(launcher, "fixture")
    callback({ type: "click" })
    const first = activate()
    assert.equal(first, activate())
    assert.equal(await first, "startLauncher")
    assert.equal(await activate(), "starting")
    assert.deepEqual(opened, [launcher])
    state = "focusLauncher"
    assert.equal(await activate(), "focusLauncher")
  }
})

test("a failed process probe and an invalid path cannot trigger a launch", async () => {
  const opened: string[] = []
  const open = async (file: string) => {
    opened.push(file)
    return ""
  }
  assert.equal(
    await gameActivation(
      () => "C:\\Games",
      open,
      async () => {
        throw Error("probe")
      },
    )(),
    "unavailable",
  )
  assert.equal(
    await gameActivation(
      () => "relative",
      open,
      async () => "absent",
    )(),
    "installation",
  )
  assert.deepEqual(opened, [])
})

test("activation registration failure keeps the app usable and leaves one live click handler", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const events = new EventEmitter()
  const failures: string[] = []
  let clicks = 0
  class LocalToast {
    static handleActivation() {
      throw Error("registration")
    }
    static isSupported() {
      return true
    }
    once = events.once.bind(events)
    show() {
      events.emit("show")
    }
  }
  const notify = windowsAlerts(
    LocalToast as unknown as typeof Notification,
    async () => {
      clicks++
      return "focusGame"
    },
    (reason) => failures.push(reason),
    async () => assert.fail("a replacement would lose the only click handler"),
  )
  notify("Boss", "20:00", true, 5)
  t.mock.timers.tick(10_000)
  await setImmediate()
  events.emit("click")
  events.emit("click")
  await setImmediate()
  assert.equal(clicks, 1)
  assert.deepEqual(failures, ["delivery"])
})
