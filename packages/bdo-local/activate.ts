import { execFile } from "node:child_process"
import { lstat } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import { isDirectory } from "./storage.ts"
import { trayType } from "./tray.ts"

// A reminder only needs the foreground window. Keep activation and tray automation
// out of this command, and don't return another app's identity to Electron.
const foregroundType = `
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static partial class MarniWindows {
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

    public static bool IsGame(string name, bool visible, bool minimized) {
        return visible && !minimized && String.Equals(name, "BlackDesert64", StringComparison.OrdinalIgnoreCase);
    }

    public static bool GameFocused() {
        IntPtr window = GetForegroundWindow();
        uint pid;
        if (window == IntPtr.Zero || GetWindowThreadProcessId(window, out pid) == 0 || pid == 0) return false;
        using (var owner = Process.GetProcessById((int)pid)) {
            return IsGame(owner.ProcessName, IsWindowVisible(window), IsIconic(window))
                && GetForegroundWindow() == window;
        }
    }
}`

export const compileForeground = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
${foregroundType}
'@
`

// The game can hide its main window instead of minimizing it. MainWindowHandle then returns zero.
const focusType = `
using System.Threading;
using System.Windows.Automation;

${foregroundType}
public static partial class MarniWindows {
    delegate bool Callback(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback visit, IntPtr state);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr window, int index);
    [DllImport("user32.dll")] static extern int GetWindowTextLengthW(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect bounds);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);

    static bool BelongsTo(IntPtr window, int pid) {
        uint owner;
        return GetWindowThreadProcessId(window, out owner) != 0 && owner == pid;
    }

    public static string Choose(bool game, bool launcher) {
        return game ? "game" : launcher ? "launcher" : "absent";
    }

    public class WindowChoice {
        int priority;
        long area;
        bool tied;
        IntPtr selected;
        public void Consider(IntPtr w, bool main, bool visible, bool iconic, bool titled, long size) {
            if (size <= 0 && !iconic) return;
            int rank = main ? 5 : (visible || iconic) ? (titled ? 4 : 3) : titled ? 2 : 1;
            if (rank < priority) return;
            if (rank == priority && rank <= 2) { tied = true; return; }
            if (rank == priority && size <= area) return;
            selected = w;
            priority = rank;
            area = size;
            tied = false;
        }
        public IntPtr Selected { get { return tied ? IntPtr.Zero : selected; } }
    }

    public enum Mode { Focus, Restore, Tray, Show }
    public static Mode RestoreMode(string target, bool visible, bool iconic) {
        if (iconic) return Mode.Restore;
        if (visible) return Mode.Focus;
        return target == "game" ? Mode.Tray : Mode.Show;
    }

    public static string Activate() {
        int session = Process.GetCurrentProcess().SessionId;
        var games = Array.FindAll(Process.GetProcessesByName("BlackDesert64"), p => p.SessionId == session);
        var launchers = Array.FindAll(Process.GetProcessesByName("BlackDesertLauncher"), p => p.SessionId == session);
        string target = Choose(games.Length > 0, launchers.Length > 0);
        if (target == "absent") return target;
        var candidates = target == "game" ? games : launchers;
        if (candidates.Length != 1) return "unavailable";
        var process = candidates[0];
        int pid = process.Id;
        IntPtr main = process.MainWindowHandle;
        var choice = new WindowChoice();
        EnumWindows(delegate(IntPtr w, IntPtr unused) {
            // Ignore owned popups and WS_EX_TOOLWINDOW panels. Include hidden windows.
            if (!BelongsTo(w, pid) || GetWindow(w, 4) != IntPtr.Zero ||
                (GetWindowLongW(w, -20) & 0x08000080) != 0) return true;
            Rect r;
            if (!GetWindowRect(w, out r)) return true;
            long size = (long)(r.right - r.left) * (r.bottom - r.top);
            choice.Consider(w, w == main, IsWindowVisible(w), IsIconic(w), GetWindowTextLengthW(w) > 0, size);
            return true;
        }, IntPtr.Zero);
        IntPtr best = choice.Selected;
        if (target == "game") {
            var game = FindProcessWindow(GameClass, pid);
            if (game != IntPtr.Zero) best = game;
        }
        if (best == IntPtr.Zero || !BelongsTo(best, pid)) return "unavailable";
        var mode = RestoreMode(target, IsWindowVisible(best), IsIconic(best));
        if (mode == Mode.Tray) {
            if (!RestoreFromTray(best, pid)) return "unavailable";
        } else if (mode != Mode.Focus) {
            ShowWindowAsync(best, mode == Mode.Restore ? 9 : 5);
        }
        // Invoke and ShowWindowAsync can both return before the game is ready.
        int attempts = mode == Mode.Tray ? 100 : 30;
        for (int i = 0; i < attempts && (!IsWindowVisible(best) || IsIconic(best)); i++) Thread.Sleep(30);
        if (!BelongsTo(best, pid) || !IsWindowVisible(best) || IsIconic(best)) return "unavailable";
        if (GetForegroundWindow() != best) SetForegroundWindow(best);
        for (int i = 0; i < 15; i++) {
            IntPtr foreground = GetForegroundWindow();
            if (BelongsTo(foreground, pid) && (foreground == best || GetWindow(foreground, 4) == best))
                return target == "launcher" ? "focusLauncher" : mode != Mode.Focus ? "restoreGame" : "focusGame";
            Thread.Sleep(30);
        }
        return "unavailable";
    }
}

${trayType}`

export const compileWindowsAdapter = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
$refs = @([System.Windows.Automation.AutomationElement].Assembly.Location,
          [System.Windows.Automation.InvokePatternIdentifiers].Assembly.Location,
          [System.Windows.Rect].Assembly.Location, 'System.dll')
Add-Type -ReferencedAssemblies $refs -TypeDefinition @'
${focusType}
'@
`

type Focus = "restoreGame" | "focusGame" | "focusLauncher" | "unavailable" | "absent"
const execute = promisify(execFile)
async function runWindows(command: string, timeout: number) {
  const system = process.env.SystemRoot
  if (process.platform !== "win32" || !system || !/^[A-Za-z]:[\\/]/.test(system))
    return "unavailable"
  const powershell = join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  const result = await execute(
    powershell,
    ["-NoProfile", "-MTA", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", command],
    { windowsHide: true, timeout, maxBuffer: 16384 },
  )
  return result.stdout.trim()
}

export async function isGameFocused() {
  return (await runWindows(`${compileForeground}[MarniWindows]::GameFocused()`, 3000)) === "True"
}

export async function focusBlackDesert(): Promise<Focus> {
  const action = await runWindows(`${compileWindowsAdapter}[MarniWindows]::Activate()`, 10000)
  switch (action) {
    case "absent":
    case "focusGame":
    case "restoreGame":
    case "focusLauncher":
      return action
    default:
      return "unavailable"
  }
}

export function gameActivation(
  installation: () => string | undefined,
  openPath: (file: string) => Promise<string>,
  focus: () => Promise<Focus> = focusBlackDesert,
) {
  let active: Promise<string> | undefined
  let launched = -Infinity
  async function click() {
    try {
      const result = await focus()
      if (result !== "absent") return result
      if (performance.now() - launched < 15_000) return "starting"
      const dir = installation()
      if (!dir || !/^[A-Za-z]:[\\/]/.test(dir) || !(await isDirectory(dir))) return "installation"
      const file = join(dir, "BlackDesertLauncher.exe")
      if (!(await lstat(file).catch(() => null))?.isFile()) return "installation"
      if (await openPath(file)) return "installation"
      launched = performance.now()
      return "startLauncher"
    } catch {
      return "unavailable"
    }
  }
  return () => {
    active ??= click().finally(() => {
      active = undefined
    })
    return active
  }
}
