import { type BrowserWindow, MessageChannelMain } from "electron"

// Decode media in the sandbox. Electron nativeImage does not read WebP.
// Only a one-use response port is transferred, never a file location or a renderer-facing write API.
export function decodeBossArt(win: BrowserWindow, kind: "icons" | "portraits", bytes: Buffer) {
  return requestMedia(win, "bosses:decode", { kind, bytes })
}

// Omit volume to validate an import without starting playback.
export function alertAudio(win: BrowserWindow, bytes: Buffer, volume?: number) {
  return requestMedia(win, "alerts:audio", { bytes, volume })
}

function requestMedia(
  win: BrowserWindow,
  channel: "bosses:decode" | "alerts:audio",
  data: unknown,
) {
  return new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannelMain()
    const timeout = setTimeout(() => finish(false), 5000)
    function finish(ok: boolean) {
      clearTimeout(timeout)
      port1.close()
      resolve(ok)
    }
    port1.once("message", (event) => finish(event.data === true))
    port1.start()
    try {
      win.webContents.postMessage(channel, data, [port2])
    } catch {
      port2.close()
      finish(false)
    }
  })
}
