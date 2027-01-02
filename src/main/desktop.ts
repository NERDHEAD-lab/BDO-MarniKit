import { mkdir, readFile } from "node:fs/promises"
import { join, normalize } from "node:path"
import {
  findInstallation,
  gameActivation,
  isDirectory,
  isGameFocused,
  type Locations,
  validGameFolder,
} from "@marnikit/bdo-local"
import {
  closeBehavior,
  type Destination,
  type Folder,
  type FolderView,
  maxToneMB,
  maxToneSeconds,
  type Overview,
  pages,
  type UpdateCommand,
  validSetting,
} from "@marnikit/desktop"
import { notificationCenter } from "@marnikit/desktop/notification"
import {
  type Configuration,
  downloadCache,
  folderBytes,
  logDay,
  logStore,
  readConfig,
  writeAtomic,
} from "@marnikit/desktop/storage"
import { importTone, readTone, toneExtensions } from "@marnikit/desktop/tones"
import { isLanguage, type Language, messages } from "@marnikit/i18n"
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js/index-native.js"
import {
  app,
  type BrowserWindow,
  dialog,
  type IpcMainInvokeEvent,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  shell,
  Tray,
} from "electron"
import { version } from "../../package.json"
import { attachAlerts } from "./boss-alerts"
import { alertAudio } from "./sandbox-media"
import { updates } from "./updates"
import { windowsAlerts } from "./windows-alerts"

// Registration and Notification Center must address the same app, including in development.
export const notificationAppId = app.isPackaged ? "app.marnikit.desktop" : process.execPath
const iconPath = join(import.meta.dirname, "../..", "assets/icons/MarniKit.ico")
const chimePath = join(import.meta.dirname, "../..", "assets/sounds/ding-dong.wav")
export async function desktop(test: string | undefined, system: Language) {
  const home = app.getPath("userData")
  const file = join(home, "desktop.json")
  const backup = join(home, "portrait-backups")
  const logs = join(home, "logs")
  const log = logStore(logs, version)
  log.record("start")
  const config = readConfig(file)
  const toneFile = join(home, "alert-tone.json")
  let customTone = await readTone(toneFile)
  const chime = await readFile(chimePath).catch(() => undefined)
  const login = () =>
    app.getLoginItemSettings({ path: process.execPath, args: ["--startup"] }).openAtLogin
  if (app.isPackaged) {
    try {
      config.settings.launch = login()
    } catch {
      config.settings.launch = false
      log.record("settings", "failed")
    }
  }
  const paths: Locations = { documents: test ? join(test, "Documents") : app.getPath("documents") }
  const face = join(paths.documents, "Black Desert", "FaceTexture")
  const detect = () => (test ? Promise.resolve(join(test, "Game")) : findInstallation())
  let automatic = await detect()
  function locate() {
    paths.installation = config.folders.installation ?? automatic
    paths.cacheRoot =
      config.folders.cache ?? (paths.installation ? join(paths.installation, "Cache") : undefined)
  }
  locate()
  function save(next: Configuration) {
    writeAtomic(file, JSON.stringify(next))
    Object.assign(config, next)
  }
  function attach(
    win: BrowserWindow,
    allow: (event: IpcMainInvokeEvent) => void,
    changed: (reload: boolean) => void,
    writing: () => boolean,
    icons: { clear: () => void; bytes: () => number },
  ) {
    let locale = system
    let tray: Tray | undefined
    let quitting = false
    let pending = false
    let editing = false
    let picking = false
    let loaded = false
    let requested = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const blocked = () => writing() || pending || editing || picking
    const update = updates(
      () => config.settings.auto,
      blocked,
      (state) => {
        if (state.phase !== "downloading" || state.progress === 0) log.record("update", state.phase)
        if (!win.isDestroyed()) win.webContents.send("app:update", state)
        if (state.phase !== "downloading" || state.progress === 0) menu()
      },
    )
    function show(tab?: "general" | "updates" | "game") {
      if (test || win.isDestroyed()) return
      requested = true
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      if (tab) {
        const send = () => win.webContents.send("app:settings", tab)
        if (loaded) send()
        else win.webContents.once("did-finish-load", send)
      }
    }
    function alarmFailure(reason: "installation" | "unavailable" | "delivery" = "delivery") {
      log.record("notification", "failed")
      if (test || win.isDestroyed() || reason === "delivery") return
      if (reason === "installation") show("game")
      void dialog
        .showMessageBox({
          type: "warning",
          title: messages[locale].brand,
          message: messages[locale].calendar[reason],
        })
        .catch(() => {})
    }
    const notify =
      test || process.platform !== "win32"
        ? undefined
        : windowsAlerts(
            Notification,
            gameActivation(
              () => paths.installation,
              (file) => shell.openPath(file),
            ),
            alarmFailure,
            notificationCenter(notificationAppId),
          )
    async function playTone(clip: Buffer, volume: number) {
      const played = await alertAudio(win, clip, volume)
      if (!played && !win.isDestroyed()) {
        if (!chime || clip === chime || !(await alertAudio(win, chime, volume))) alarmFailure()
      }
      if (test && !win.isDestroyed()) win.emit("offscreen-alert-audio", { volume, played })
    }
    if (test) win.webContents.setAudioMuted(true)
    attachAlerts(
      win,
      allow,
      home,
      () => locale,
      (title, body, sound, icon) => {
        const image = icon ? nativeImage.createFromDataURL(icon) : undefined
        const valid = image && !image.isEmpty() ? image : undefined
        const { bannerTimed, bannerSeconds, alertTone, alertVolume } = config.settings
        const clip = alertTone === "custom" ? (customTone?.bytes ?? chime) : chime
        const audio =
          sound && alertTone !== "windows" && clip && loaded
            ? () => void playTone(clip, alertVolume)
            : sound
        const seconds = bannerTimed ? bannerSeconds : undefined
        if (test) {
          win.emit("offscreen-boss-alert", {
            title,
            body,
            sound,
            seconds,
            ...(valid ? { iconSize: valid.getSize() } : {}),
          })
          if (typeof audio === "function") audio()
          return
        }
        if (!notify) throw Error("Unsupported platform")
        notify(title, body, audio, seconds, valid)
      },
      alarmFailure,
      {
        offline: !!test,
        notifyWhileFocused: () => config.settings.notifyWhileFocused,
        gameFocused: test
          ? () =>
              new Promise<boolean>((resolve, reject) => {
                if (!win.emit("offscreen-game-focus", resolve, reject)) resolve(false)
              })
          : isGameFocused,
      },
    )
    function menu() {
      if (!tray) return
      const text = messages[locale]
      const s = text.settings
      tray.setToolTip(text.brand)
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: s.show, click: () => show() },
          { label: s.title, click: () => show("general") },
          { label: s.updates, click: () => show("updates") },
          { type: "separator" },
          {
            label: s.quit,
            click: () => {
              if (writing() || pending) {
                show()
                return
              }
              app.quit()
            },
          },
        ]),
      )
    }
    if (!test) {
      try {
        tray = new Tray(iconPath)
        menu()
        tray.on("double-click", () => show())
        tray.on("click", () => show())
      } catch {
        tray?.destroy()
        tray = undefined
        log.record("tray", "failed")
      }
      win.once("ready-to-show", () => {
        if (requested || !tray || !config.settings.hidden) show()
      })
    }
    win.webContents.on("did-start-loading", () => {
      loaded = false
    })
    win.webContents.on("did-finish-load", () => {
      loaded = true
    })
    win.webContents.once("did-finish-load", () => update.schedule())
    win.webContents.on("render-process-gone", () => {
      loaded = false
      pending = false
      editing = false
      log.record("renderer", "failed")
    })
    app.on("second-instance", () => show())
    app.on("before-quit", (event) => {
      if (writing() || pending) {
        event.preventDefault()
        show()
        return
      }
      quitting = true
    })
    // Snapping, double-clicking a draggable region and using system shortcuts can all change
    // window state outside React. Always derive the caption from the BrowserWindow.
    function sendWindowState() {
      if (!win.isDestroyed() && !win.webContents.isDestroyed())
        win.webContents.send("app:maximized", win.isMaximized())
    }
    win.on("maximize", sendWindowState)
    win.on("unmaximize", sendWindowState)
    ipcMain.on("app:window", (event, action: unknown) => {
      if (
        win.isDestroyed() ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        return
      switch (action) {
        case "state":
          sendWindowState()
          break
        case "minimize":
          win.minimize()
          break
        case "toggleMaximize":
          if (win.isMaximized()) win.unmaximize()
          else win.maximize()
          break
        case "close":
          // Use the same tray, update and pending-write checks as Alt+F4.
          win.close()
          break
      }
    })
    win.on("close", (e) => {
      const decision = closeBehavior(
        !!tray,
        config.settings.tray,
        quitting || update.current().phase === "installing",
        pending || writing(),
      )
      if (decision !== "exit") e.preventDefault()
      if (decision === "hide") win.hide()
    })
    function dimensions() {
      clearTimeout(timer)
      if (test || win.isDestroyed() || !config.settings.remember) return
      const { width, height } = win.getNormalBounds()
      try {
        save({ ...config, size: { width, height } })
      } catch {
        log.record("settings", "failed")
      }
    }
    win.on("resize", () => {
      clearTimeout(timer)
      timer = setTimeout(dimensions, 400)
    })
    win.once("closed", () => {
      clearTimeout(timer)
      tray?.destroy()
      log.record("exit")
    })
    win.on("close", dimensions)
    const display = (path: string) => {
      const profile = app.getPath("home")
      return path.startsWith(`${profile}\\`) ? `%USERPROFILE%${path.slice(profile.length)}` : path
    }
    const folder = async (path: string | undefined, key?: Folder): Promise<FolderView> => ({
      path: path ? display(path) : "",
      custom: key ? !!config.folders[key] : false,
      available: !!path && (await isDirectory(path)),
    })
    async function overview(): Promise<Overview> {
      const info = {
        version: version,
        bytes: await folderBytes(backup),
        installation: await folder(paths.installation, "installation"),
        cache: await folder(paths.cacheRoot, "cache"),
        face: await folder(face),
        backup: display(backup),
        startupAvailable: app.isPackaged || !!test,
        trayAvailable: !!tray || !!test,
        canUpdate: app.isPackaged,
        customTone: customTone?.name,
      }
      // Keep synthetic captures free of the test profile's local path.
      if (test) {
        info.installation.path = "C:\\Pearlabyss\\BlackDesert"
        info.cache.path = info.cache.custom
          ? "D:\\Games\\Cache"
          : `${info.installation.path}\\Cache`
        info.face.path = "%USERPROFILE%\\Documents\\Black Desert\\FaceTexture"
        info.backup = "%APPDATA%\\MarniKit\\portrait-backups"
      }
      return info
    }
    async function open(target: Destination) {
      if (Object.hasOwn(pages, target)) {
        await shell.openExternal(pages[target as keyof typeof pages])
        return true
      }
      if (target === "exportLog") {
        log.record("export")
        const { filePath, canceled } = await dialog.showSaveDialog(win, {
          defaultPath: `MarniKit-${logDay(new Date())}.zip`,
          filters: [{ name: "ZIP", extensions: ["zip"] }],
        })
        if (canceled || !filePath) return true
        if (!filePath.toLowerCase().endsWith(".zip")) return false
        const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
        for (const item of log.today())
          await zip.add(item.name, new Uint8ArrayReader(await readFile(item.path)))
        writeAtomic(filePath, await zip.close())
        return true
      }
      const path =
        target === "logs"
          ? logs
          : target === "backup"
            ? backup
            : target === "face"
              ? face
              : target === "licenses"
                ? join(
                    app.isPackaged
                      ? `${process.resourcesPath}/..`
                      : join(import.meta.dirname, "../.."),
                    "THIRD_PARTY_NOTICES.txt",
                  )
                : null
      if (!path) return false
      if (target === "backup" || target === "logs") await mkdir(path, { recursive: true })
      return !(await shell.openPath(path))
    }
    const downloadRoot = test
      ? join(test, "marnikit-updater")
      : app.isPackaged && process.env.LOCALAPPDATA
        ? join(process.env.LOCALAPPDATA, "marnikit-updater")
        : ""
    ipcMain.handle("app:cache", (e, target) => {
      allow(e)
      const status = update.current()
      const locked =
        ["checking", "downloading", "ready", "installing"].includes(status.phase) ||
        status.retry === "install"
      if (target === "icons") icons.clear()
      if (target === "downloads" && !locked) downloadCache(downloadRoot, true)
      return { icons: icons.bytes(), downloads: downloadCache(downloadRoot), locked }
    })
    ipcMain.handle("app:open", async (e, key) => {
      allow(e)
      try {
        return typeof key === "string" && (await open(key as Destination))
      } catch {
        log.record("export", "failed")
        return false
      }
    })
    ipcMain.handle("app:overview", (e) => {
      allow(e)
      return overview()
    })
    ipcMain.handle("app:choose-tone", async (e) => {
      allow(e)
      if (picking || writing()) return null
      picking = true
      try {
        const picked = await dialog.showOpenDialog(win, {
          title: messages[locale].settings.tonePicker(maxToneSeconds, maxToneMB),
          properties: ["openFile"],
          filters: [{ name: messages[locale].settings.alertTone, extensions: toneExtensions }],
        })
        if (picked.canceled) return null
        const path = picked.filePaths[0]
        if (!path) return null
        customTone = await importTone(toneFile, path, (bytes) => alertAudio(win, bytes))
        return customTone.name
      } catch {
        return false
      } finally {
        picking = false
      }
    })
    ipcMain.handle("app:folder", async (e, key: Folder, reset: boolean) => {
      allow(e)
      if (
        !["installation", "cache"].includes(key) ||
        typeof reset !== "boolean" ||
        picking ||
        writing()
      )
        return null
      picking = true
      try {
        const folders = { ...config.folders }
        if (reset) {
          delete folders[key]
          if (key === "installation") automatic = await detect()
        } else {
          const picked = await dialog.showOpenDialog(win, {
            defaultPath: key === "cache" ? paths.cacheRoot : paths.installation,
            properties: ["openDirectory"],
          })
          if (picked.canceled) return overview()
          const dir = picked.filePaths[0]
          if (!dir || !/^[A-Za-z]:[\\/]/.test(dir) || !(await validGameFolder(key, dir)))
            return null
          folders[key] = normalize(dir)
        }
        if (writing()) return null
        save({ ...config, folders })
        locate()
        changed(true)
        log.record("folders")
        return overview()
      } catch {
        log.record("folders", "failed")
        return null
      } finally {
        picking = false
      }
    })
    ipcMain.handle("app:save", (e, key, value) => {
      allow(e)
      if (!validSetting(key, value)) return null
      if (key === "alertTone" && value === "custom" && !customTone) return null
      const settings = { ...config.settings, [key]: value }
      const start = (on: boolean) =>
        app.setLoginItemSettings({
          name: notificationAppId,
          openAtLogin: on,
          path: process.execPath,
          args: ["--startup"],
        })
      const setStartup = key === "launch" && app.isPackaged
      const previous = config.settings
      try {
        if (key === "launch" && !test && !app.isPackaged) return null
        if (setStartup) {
          start(settings.launch)
          if (login() !== settings.launch) throw Error("startup")
        }
        if (key === "scale") win.webContents.setZoomFactor(settings.scale / 100)
        save({ ...config, settings, size: settings.remember ? config.size : undefined })
      } catch {
        if (setStartup) {
          try {
            start(previous.launch)
          } catch {
            log.record("settings", "failed")
          }
        }
        if (key === "scale") win.webContents.setZoomFactor(previous.scale / 100)
        log.record("settings", "failed")
        return null
      }
      if (key === "watch") changed(settings.watch)
      if (key === "auto") update.toggle()
      log.record("settings")
      return settings
    })
    ipcMain.handle("app:updates", (e, command: UpdateCommand | undefined) => {
      allow(e)
      return update.command(command)
    })
    ipcMain.on("app:locale", (event, value) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        return
      if (isLanguage(value)) {
        locale = value
        menu()
      }
    })
    ipcMain.on("app:busy", (event, value, modal) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        return
      pending = value === true
      editing = modal === true
    })
    ipcMain.on("app:notify", (event) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        return
      if (!test && config.settings.sound) shell.beep()
    })
  }
  return { config, backup, paths, attach, iconPath, log: log.record }
}
