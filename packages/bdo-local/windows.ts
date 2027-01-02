import { execFile } from "node:child_process"
import { lstat } from "node:fs/promises"
import { join, win32 } from "node:path"
import { promisify } from "node:util"
import { contents, isDirectory } from "./storage.ts"

const run = promisify(execFile)
export async function validGameFolder(key: "installation" | "cache", dir: string) {
  if (!(await isDirectory(dir))) return false
  const regular = async (file: string) =>
    (await lstat(join(dir, file)).catch(() => null))?.isFile() === true
  if (key === "installation")
    return (
      (await regular("BlackDesertLauncher.exe")) ||
      (await regular(join("bin64", "BlackDesert64.exe")))
    )
  for (const d of await contents(dir)) {
    if (
      d.isDirectory() &&
      /^\d+$/.test(d.name) &&
      ((await regular(join(d.name, "Character_PcBasic.bcf"))) ||
        (await regular(join(d.name, "UserBasic.bcf"))))
    )
      return true
  }
  return false
}

export async function findInstallation(): Promise<string | undefined> {
  const system = process.env.SystemRoot
  if (process.platform !== "win32" || !system || !win32.isAbsolute(system)) return
  const reg = join(system, "System32", "reg.exe")
  for (const hive of ["HKLM", "HKCU"]) {
    for (const view of ["32", "64"]) {
      const key = `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Black Desert KR_is1`
      try {
        const { stdout } = await run(reg, ["query", key, "/v", "InstallLocation", `/reg:${view}`], {
          windowsHide: true,
          timeout: 1500,
          encoding: "buffer",
        })
        for (const encoding of ["utf-8", "euc-kr"]) {
          const line = new TextDecoder(encoding).decode(stdout)
          const dir = /InstallLocation\s+REG_SZ\s+([^\r\n]+)/i.exec(line)?.[1]?.trim()
          if (dir && /^[A-Za-z]:[\\/]/.test(dir) && (await validGameFolder("installation", dir)))
            return dir
        }
      } catch {
        // Not all editions register in the same Windows registry view.
      }
    }
  }
}
