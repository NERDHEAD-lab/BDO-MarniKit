import { maxToneSeconds } from "@marnikit/desktop"
import { ipcRenderer } from "electron"

// Only the main process can send bytes. No file access or playback API on window.desktop.
let playing: HTMLAudioElement | undefined
ipcRenderer.on(
  "alerts:audio",
  (event, { bytes, volume }: { bytes: Uint8Array; volume?: number }) => {
    const [port] = event.ports
    if (!port) return
    const clip = new Audio()
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]))
    let answered = false
    let timer = setTimeout(() => finish(false), 4500)
    const answer = (ok: boolean) => {
      if (answered) return
      answered = true
      port.postMessage(ok)
      port.close()
    }
    function finish(ok: boolean) {
      clearTimeout(timer)
      clip.onerror = clip.onended = clip.oncanplay = null
      clip.pause()
      if (playing === clip) playing = undefined
      URL.revokeObjectURL(url)
      answer(ok)
    }
    clip.onerror = () => finish(false)
    clip.onended = () => finish(true)
    clip.oncanplay = () => {
      clip.oncanplay = null
      if (!(clip.duration > 0 && clip.duration <= maxToneSeconds)) return finish(false)
      if (volume === undefined) return finish(true)
      if (playing) return finish(true)
      playing = clip
      clip.volume = volume / 100
      void clip.play().then(
        () => {
          if (answered) return
          clearTimeout(timer)
          timer = setTimeout(() => finish(false), (maxToneSeconds + 1) * 1000)
          answer(true)
        },
        () => finish(false),
      )
    }
    clip.preload = "auto"
    clip.src = url
  },
)
