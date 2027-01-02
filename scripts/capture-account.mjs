import { execFileSync, spawnSync } from "node:child_process"
import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { findInstallation } from "@marnikit/bdo-local"
import { copyRoster } from "@marnikit/bdo-local/snapshot"
import electron from "electron"

const [output, family = "1"] = process.argv.slice(2)
if (
  process.platform !== "win32" ||
  !output ||
  !/^[A-Za-z]:[\\/]/.test(output) ||
  output.slice(2).includes(":") ||
  extname(output).toLowerCase() !== ".png" ||
  !/^[1-9]\d{0,3}$/.test(family)
) {
  throw new Error("Usage: npm run capture:account -- <absolute-path.png> [family-number]")
}
const parent = await realpath(dirname(output))
const relativeDir = relative(await realpath(process.cwd()), parent)
if (!isAbsolute(relativeDir) && relativeDir !== ".." && !relativeDir.startsWith(`..${sep}`)) {
  throw new Error("Choose a private folder outside this project")
}
const target = join(parent, basename(output))
if (
  await lstat(target).catch((error) => {
    if (error.code !== "ENOENT") throw error
  })
)
  throw new Error("Choose a new filename")

async function captureLocal(root) {
  // Use the Windows Documents known folder even when redirected to OneDrive.
  const documents = execFileSync(
    join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Console]::Write([Environment]::GetFolderPath('MyDocuments'))",
    ],
    { encoding: "utf8", windowsHide: true, timeout: 10000 },
  )
  if (!isAbsolute(documents)) throw Error("Cannot locate Documents")
  await copyRoster({ documents, installation: await findInstallation() }, root)
  const result = spawnSync(electron, [resolve("scripts/account-view.mjs")], {
    windowsHide: true,
    timeout: 45000,
    encoding: "utf8",
    env: {
      ...process.env,
      MARNIKIT_TEST_DIR: root,
      MARNIKIT_FAMILY: family,
      ELECTRON_RENDERER_URL: "",
    },
  })
  if (result.error || result.status !== 0) {
    const stage = result.stderr?.match(/Account check: ([A-Za-z ]+)/)?.[1] ?? "hidden renderer"
    throw Error(`Capture failed during ${stage}`)
  }
  const report = JSON.parse(await readFile(join(root, "report.json"), "utf8"))
  return { report, png: await readFile(join(root, "account.png")) }
}
const root = await mkdtemp(join(tmpdir(), "marnikit-account-"))
try {
  const { report, png } = await captureLocal(root).finally(async () => {
    try {
      await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
    } catch {
      throw Error("Capture failed during private profile cleanup")
    }
  })
  await writeFile(target, png, { flag: "wx" })
  console.log("Offscreen account capture OK", report)
} catch (error) {
  // Never surface account IDs or filenames from the game or the renderer in the console.
  console.error(
    error.message?.startsWith("Capture failed during ")
      ? error.message
      : "Cannot prepare the local account capture",
  )
  process.exitCode = 1
}
