import { type FSWatcher, watch } from "node:fs"
import { join } from "node:path"
import { createLibrary, createPortraitStore, lookupClasses } from "@marnikit/bdo-local"
import { language, messages } from "@marnikit/i18n"
import { authorLink, type Library } from "@marnikit/portraits"
import { createIconLookup } from "@marnikit/portraits/favicon"
import { app, BrowserWindow, type IpcMainInvokeEvent, ipcMain, session, shell } from "electron"

import { desktop, notificationAppId } from "./desktop"

const testing = !app.isPackaged ? process.env.MARNIKIT_TEST_DIR : undefined
if (testing) {
  app.setPath("userData", testing)
  app.disableHardwareAcceleration()
} else if (process.platform === "win32") {
  app.setAppUserModelId(notificationAppId)
  app.setToastActivatorCLSID("{2BA56E8B-998F-4D82-98B6-D356B4464F79}")
}

async function openEditor() {
  const system = language("system", app.getPreferredSystemLanguages()[0] || app.getSystemLocale())
  const client = await desktop(testing, system)
  const { config, paths } = client
  const win = new BrowserWindow({
    title: messages[system].brand,
    frame: false,
    titleBarStyle: "hidden",
    width: config.size?.width ?? 1360,
    height: config.size?.height ?? 860,
    minWidth: 1040,
    minHeight: 680,
    backgroundColor: "#111317",
    icon: client.iconPath,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      zoomFactor: config.settings.scale / 100,
      additionalArguments: [
        `--marnikit-system=${system}`,
        `--marnikit-preferences=${encodeURIComponent(JSON.stringify(config.settings))}`,
      ],
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      offscreen: Boolean(testing),
    },
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  win.webContents.on("will-navigate", (event) => event.preventDefault())
  let writing = false
  let rescan = false
  const locate = async () => paths
  const cache = createLibrary(locate)
  const store = createPortraitStore(client.backup, locate)
  let roster: Library | undefined
  let refresh: Promise<Library> | undefined
  const load = (force = false) => {
    if (refresh) return refresh
    if (roster && !force) return Promise.resolve(roster)
    refresh = cache
      .library(force)
      .then((snapshot) => store.inspect(snapshot, cache.target))
      .then((data) => {
        roster = data
        client.log("roster", data.partial ? "partial" : "ok")
        return data
      })
      .finally(() => {
        refresh = undefined
        if (rescan) {
          rescan = false
          notify()
        }
      })
    return refresh
  }
  const watchers: FSWatcher[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  const notify = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (!win.isDestroyed()) win.webContents.send("roster:changed")
    }, 1100)
  }
  function monitor(path: string, pattern: RegExp, recursive = false) {
    try {
      const watcher = watch(path, { recursive }, (_event, file) => {
        if (!file || pattern.test(file)) notify()
      })
      watcher.on("error", () => watcher.close())
      watchers.push(watcher)
    } catch {
      /* A missing or offline folder remains available through manual refresh. */
    }
  }
  function stop() {
    clearTimeout(timer)
    for (const watcher of watchers.splice(0)) watcher.close()
  }
  function monitorFolders(reload = false) {
    stop()
    if (config.settings.watch) {
      monitor(join(paths.documents, "Black Desert", "FaceTexture"), /^[0-9]+\.bmp$/i)
      monitor(join(paths.documents, "Black Desert", "UserCache"), /gameVariable\.xml$/i, true)
      if (paths.cacheRoot) monitor(paths.cacheRoot, /(Character_PcBasic|UserBasic)\.bcf$/i, true)
    }
    if (reload) {
      if (refresh) rescan = true
      else win.webContents.send("roster:changed")
    }
  }
  monitorFolders()
  win.once("closed", stop)
  function allow(event: IpcMainInvokeEvent) {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
      throw new Error("Unknown sender")
  }
  const icon = createIconLookup()
  client.attach(win, allow, monitorFolders, () => writing, icon)
  ipcMain.handle("author:icon", (event, url) => {
    allow(event)
    return icon(url)
  })
  ipcMain.handle("author:open", async (event, url) => {
    allow(event)
    try {
      await shell.openExternal(authorLink(url).href)
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle("roster:read", (event) => {
    allow(event)
    return load()
  })
  ipcMain.handle("roster:refresh", (event) => {
    allow(event)
    if (!refresh) clearTimeout(timer)
    return load(true)
  })
  ipcMain.handle("roster:image", (event, id, revision) => {
    allow(event)
    return cache
      .image(id, revision)
      .then((bytes) => store.image(id, bytes))
      .catch(() => null)
  })
  ipcMain.handle("roster:classes", async (event, key, url) => {
    allow(event)
    const profile = (await cache.library()).profiles.find((p) => p.key === key)
    if (!profile?.family) return { error: "family" }
    return lookupClasses(profile, url)
  })
  ipcMain.handle("roster:write", async (event, request) => {
    allow(event)
    if (!roster || refresh || writing || rescan) return "changed"
    writing = true
    try {
      const status = await store.write(request, roster)
      client.log(
        request?.action === "apply" ? "apply" : request?.action === "backup" ? "backup" : "restore",
        status,
      )
      return status
    } finally {
      writing = false
    }
  })
  void load()

  const url = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
  if (url && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
    await win.loadURL(url)
  } else {
    await win.loadFile(join(import.meta.dirname, "../..", "out/renderer/index.html"))
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app
    .whenReady()
    .then(async () => {
      session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
        callback(false),
      )
      session.defaultSession.setPermissionCheckHandler(() => false)
      await openEditor()
    })
    .catch((error) => {
      console.error(error)
      app.exit(1)
    })
  app.on("window-all-closed", () => app.quit())
}
