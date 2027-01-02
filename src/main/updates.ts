import type { UpdateStatus } from "@marnikit/desktop"
import { interval, latestRelease, type Transport, updateService } from "@marnikit/desktop/updates"
import { app } from "electron"
import updater from "electron-updater"
import { version as installed } from "../../package.json"

export function updates(
  auto: () => boolean,
  blocked: () => boolean,
  report: (snapshot: UpdateStatus) => void,
) {
  const client = app.isPackaged ? updater.autoUpdater : null
  const transport: Transport = { latest: () => latestRelease() }
  if (client) {
    client.logger = null
    client.autoDownload = false
    client.autoInstallOnAppQuit = false
    client.allowDowngrade = false
    client.allowPrerelease = false
    client.disableWebInstaller = true
    transport.prepare = async (version) => {
      const result = await client.checkForUpdates()
      return !!result?.isUpdateAvailable && result.updateInfo.version === version
    }
    transport.download = async (progress) => {
      const notify = (data: { percent: number }) => progress(data.percent)
      client.on("download-progress", notify)
      // Register the updater quit hook, then follow any preference changes.
      client.autoInstallOnAppQuit = true
      try {
        await client.downloadUpdate()
      } finally {
        client.off("download-progress", notify)
        client.autoInstallOnAppQuit = auto()
      }
    }
    transport.install = () => client.quitAndInstall(true, true)
  }
  const service = updateService(installed, transport, auto, blocked, report)
  client?.on("error", service.installError)
  function toggle() {
    if (!client) return
    if (service.current().phase !== "downloading") client.autoInstallOnAppQuit = auto()
    if (auto() && service.current().phase === "available") void service.command("download")
  }
  function schedule() {
    if (!client) return
    const check = () => void service.command("check")
    check()
    const timer = setInterval(check, interval)
    timer.unref()
    app.once("will-quit", () => clearInterval(timer))
  }
  return { ...service, toggle, schedule }
}
