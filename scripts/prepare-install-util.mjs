import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

// makensis runs from electron-builder's NSIS template directory. Modify a temporary
// include only. Recheck the retry labels, registers and exit paths on builder upgrades.
const source = readFileSync("include/installUtil.nsh", "utf8").replaceAll("\r\n", "\n")
const expected = "97bd546b5cd2aaf16b77bc9e2be8a18962dd74ab5c4d23b35b163ca89bf4dd2a"
if (createHash("sha256").update(source).digest("hex") !== expected) {
  throw Error("Review electron-builder's new installUtil.nsh before packaging")
}
const patched = source
  .replace("  Exch $rootKey\n", '  Exch $rootKey\n  !insertmacro mkCheckLocation "$INSTDIR"\n')
  .replace(
    "  !insertMacro setIsTryToKeepShortcuts",
    '  !insertmacro mkCheckLocation "$installationDir"\n  !insertmacro mkRememberStartup\n  !insertMacro setIsTryToKeepShortcuts',
  )
  .replace(
    / {2}# Retry counter[\s\S]*? {2}OneMoreAttempt:/,
    "  System::Call 'kernel32::GetTickCount() i.R5'\n  OneMoreAttempt:",
  )
  .replace("      ifErrors DoesNotExist", "      IfErrors launchFailed")
  .replace(
    "    Sleep 1000\n    Goto UninstallLoop",
    `    Goto retry
    launchFailed:
      IfFileExists "$uninstallerFileName" retry DoesNotExist
    retry:
      ClearErrors
      !insertmacro mkRetry`,
  )
writeFileSync(process.argv[2], patched)
