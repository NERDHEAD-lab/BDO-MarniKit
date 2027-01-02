import assert from "node:assert/strict"
import { resolve } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { app } from "electron"

// Control the single BrowserWindow created by this process. No remote debugging server.
export async function runOffscreen(check) {
  const root = process.env.MARNIKIT_TEST_DIR
  if (!root || app.isPackaged || process.env.ELECTRON_RENDERER_URL)
    throw Error("Expected an isolated test profile")
  app.once("browser-window-created", (_event, win) => {
    const web = win.webContents
    win.on("show", () => app.exit(1))
    win.on("focus", () => app.exit(1))
    win.setFocusable(false)
    win.setSkipTaskbar(true)
    function assertHidden() {
      assert.equal(resolve(app.getPath("userData")), resolve(root))
      assert(web.isOffscreen() && !win.isVisible() && !win.isFocused() && !win.isFocusable())
      assert.equal(
        fileURLToPath(web.getURL()),
        fileURLToPath(new URL("../out/renderer/index.html", import.meta.url)),
      )
    }
    const run = (code) => web.executeJavaScript(code)
    async function until(code) {
      for (let i = 0; i < 200; i++) {
        if (await run(code)) return
        await delay(50)
      }
      throw new Error("Timed out waiting for the offscreen renderer")
    }
    async function capture() {
      assertHidden()
      await run(
        "document.fonts.ready.then(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true)))))",
      )
      const frame = await web.capturePage(undefined, { stayHidden: true })
      assert(!frame.isEmpty())
      assertHidden()
      return frame
    }
    web.once("did-finish-load", async () => {
      try {
        assertHidden()
        await check({ win, run, until, capture })
        assertHidden()
        app.exit(0)
      } catch (error) {
        console.error(error)
        app.exit(1)
      }
    })
  })
  await import("../out/main/index.js")
}
