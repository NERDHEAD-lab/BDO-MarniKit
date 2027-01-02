import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import electron from "electron"
import { makeGame } from "../tests/fixture.ts"

const profile = mkdtempSync(join(tmpdir(), "marnikit-smoke-"))
try {
  await makeGame(profile)
  const env = { ...process.env, MARNIKIT_TEST_DIR: profile, ELECTRON_RENDERER_URL: "" }
  for (const phase of [
    "first",
    "restart",
    "disk",
    "settings",
    "settings-restart",
    "alerts",
    "alerts-restart",
  ]) {
    if (phase === "disk" || phase === "settings" || phase === "alerts") {
      env.MARNIKIT_TEST_DIR = join(profile, `${phase}-test`)
      await makeGame(env.MARNIKIT_TEST_DIR)
    }
    env.MARNIKIT_TEST_PHASE = phase
    const result = spawnSync(
      electron,
      [
        phase.startsWith("alerts")
          ? "scripts/verify-alerts.mjs"
          : phase.startsWith("settings")
            ? "scripts/verify-settings.mjs"
            : phase === "disk"
              ? "scripts/verify-disk.mjs"
              : "scripts/verify.mjs",
      ],
      {
        env,
        stdio: "inherit",
        windowsHide: true,
        timeout: 45000,
      },
    )
    if (result.error) throw result.error
    if (result.status !== 0 || !existsSync(join(env.MARNIKIT_TEST_DIR, phase)))
      throw new Error("Electron smoke test failed")
  }
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
}
