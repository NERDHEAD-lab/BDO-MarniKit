import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { NsisScriptGenerator } from "app-builder-lib/out/targets/nsis/nsisScriptGenerator.js"
import { nsisTemplatesDir } from "app-builder-lib/out/targets/nsis/nsisUtil.js"
import { getMakeNsisPath, getNsisPluginsPath } from "app-builder-lib/out/toolsets/windows.js"

if (process.platform !== "win32") throw Error("The native installer checks require Windows")
const compiler = await getMakeNsisPath()
const plugins = await getNsisPluginsPath()
const root = mkdtempSync(join(tmpdir(), "MarniKit setup-"))
const dir = join(root, "roaming", "MarniKit")
const downloads = join(root, "local", "marnikit-updater")
const backup = join(dir, "portrait-backups", "family", "original.bmp")
const data = join(dir, "IndexedDB", "editor", "pack")
const game = join(root, "game", "FaceTexture", "1.bmp")
const staged = join(downloads, "pending", "update.exe")
const flags = new NsisScriptGenerator()
flags.flags(["updated", "delete-app-data"])
const header = new NsisScriptGenerator()
header.addIncludeDir(join(nsisTemplatesDir, "include"))
header.addPluginDir("x86-unicode", join(plugins, "x86-unicode"))
header.include("StdUtils.nsh")
const settings = [
  "-V2",
  "-INPUTCHARSET",
  "UTF8",
  `-DPROJECT_DIR=${resolve(".")}`,
  `-DFIXTURE=${root}`,
  `-DTEST_KEY=${randomUUID()}`,
  "-",
]
const options = { windowsHide: true, timeout: 30000, env: { ...process.env, ...compiler.env } }
const source = readFileSync("tests/installer.nsi", "utf8")
const prepare = join(root, "prepare.exe")
const remove = join(root, "remove.exe")
function check(args, expectData, expectBackup, expectDownload, status = 0) {
  for (const path of [backup, data, staged, game]) {
    mkdirSync(join(path, ".."), { recursive: true })
    writeFileSync(path, "keep me")
  }
  // NSIS must see an unquoted final _?= even when the fixture path contains spaces.
  const result = spawnSync(remove, ["/S", ...args, `_?=${root}`], {
    ...options,
    windowsVerbatimArguments: true,
    argv0: `"${remove}"`,
  })
  if (result.error) throw result.error
  assert.equal(result.status, status, args.join(" "))
  for (const [path, keep] of [
    [data, expectData],
    [backup, expectBackup],
    [staged, expectDownload],
    [game, true],
  ]) {
    assert.equal(existsSync(path), keep, `${args.join(" ")} ${path}`)
    if (keep) assert.equal(readFileSync(path, "utf8"), "keep me")
  }
}
try {
  execFileSync(compiler.path, settings, {
    ...options,
    input: header.build() + flags.build() + source,
    stdio: ["pipe", "inherit", "inherit"],
  })
  execFileSync(prepare, ["/S"], options)
  check(["--data", "--backups"], true, true, false)
  check(["--chosen"], true, true, false)
  check(["--chosen", "--data"], false, true, false)
  check(["--chosen", "--backups"], true, false, false)
  check(["--chosen", "--data", "--backups"], false, false, false)
  check(["--updated", "--chosen", "--data", "--backups"], true, true, true)
  check(["/KEEP_APP_DATA", "--chosen", "--data", "--backups"], true, true, true)
  check(["--delete-app-data"], true, true, true, 2)
  check(["--overlap"], true, true, true, 2)
  symlinkSync(join(root, "game"), join(downloads, "redirect"), "junction")
  check(["--redirect"], true, true, true, 2)
  check(["--nested"], true, true, true, 2)
  check([], true, true, false, 2)
  console.log(
    "NSIS removal choices, backup isolation, silent/update preservation and junction safety OK",
  )
} finally {
  rmSync(root, { recursive: true, force: true })
}
