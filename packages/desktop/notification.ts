import { execFile } from "node:child_process"
import { join } from "node:path"
import { promisify } from "node:util"

const runPowerShell = promisify(execFile)

// Windows는 같은 앱의 Tag와 Group이 모두 같아야 기존 항목을 교체한다.
// https://learn.microsoft.com/windows/apps/develop/notifications/app-notifications/app-notifications-progress-bar
// 원본 XML의 클릭 정보는 유지한다. 새 배너와 소리만 막고, 삭제된 항목은 다시 게시하지 않는다.
export const centerScript = String.raw`
$ErrorActionPreference = 'Stop'
$manager = [Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
$type = [Windows.UI.Notifications.ToastNotification,Windows.UI.Notifications,ContentType=WindowsRuntime]
function New-CenterEntry($entry) {
  $xml = $entry.Content
  $xml.DocumentElement.RemoveAttribute('scenario')
  $audio = $xml.SelectSingleNode('/toast/audio')
  if (!$audio) {
    $audio = $xml.CreateElement('audio')
    [void]$xml.DocumentElement.AppendChild($audio)
  }
  $audio.SetAttribute('silent','true')
  $next = $type::new($xml)
  $next.Tag = $entry.Tag
  $next.Group = $entry.Group
  $next.SuppressPopup = $true
  return $next
}
function Find-Entry($history, $appId) {
  foreach ($item in $history.GetHistory($appId)) {
    if ($item.Group -ceq $env:MARNIKIT_TOAST_GROUP -and $item.Tag -ceq $env:MARNIKIT_TOAST_ID) {
      return $item
    }
  }
}
function Move-ToCenter($notifier, $history, $appId) {
  $entry = Find-Entry $history $appId
  if (!$entry) { return }
  $next = New-CenterEntry $entry
  # WinRT has no atomic replace-if-present. Check again just before Show to narrow the dismissal race.
  if (Find-Entry $history $appId) { $notifier.Show($next) }
}
$appId = $env:MARNIKIT_TOAST_APP
Move-ToCenter ($manager::CreateToastNotifier($appId)) ($manager::History) $appId
`

export function notificationCenter(appId: string) {
  return async (tag: string, group: string, signal: AbortSignal) => {
    const root = process.env.SystemRoot
    if (process.platform !== "win32" || !root || !/^[A-Za-z]:[\\/]/.test(root))
      throw Error("Windows notification center unavailable")
    const shell = join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    await runPowerShell(
      shell,
      ["-NoProfile", "-MTA", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", centerScript],
      {
        windowsHide: true,
        timeout: 10000,
        maxBuffer: 16384,
        signal,
        env: {
          ...process.env,
          MARNIKIT_TOAST_APP: appId,
          MARNIKIT_TOAST_ID: tag,
          MARNIKIT_TOAST_GROUP: group,
        },
      },
    )
  }
}
