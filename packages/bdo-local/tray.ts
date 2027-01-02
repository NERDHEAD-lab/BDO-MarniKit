// Windows PowerShell compiles this with the window adapter. All UIA objects stay
// in that short-lived MTA process, including references to Explorer's XAML tree.
export const trayType = `
public static partial class MarniWindows {
    const string GameClass = "BlackDesertWindowClass";
    const string OverflowClass = "TopLevelWindowForOverflowXamlIsland";
    const string BridgeClass = "Windows.UI.Composition.DesktopWindowContentBridge";
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindow(string cls, string name);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);

    // Other applications can use the same tray receiver class.
    static IntPtr FindProcessWindow(string cls, int pid) {
        var window = FindWindow(cls, null);
        while (window != IntPtr.Zero && !BelongsTo(window, pid))
            window = FindWindowEx(IntPtr.Zero, window, cls, null);
        return window;
    }

    static bool IsGameIcon(string cls, string name) {
        if (cls != "SystemTray.NormalButton" && cls != "SystemTray.NotifyIconView" &&
            cls != "SystemTray.IconView" && cls != "NotifyIcon") return false;
        var label = (name ?? "").Trim();
        return label.Equals("Black Desert", StringComparison.OrdinalIgnoreCase) ||
            label.Equals("BlackDesert", StringComparison.OrdinalIgnoreCase) ||
            label == "검은사막" || label == "검은 사막";
    }

    public sealed class TraySelection {
        int count;
        Action invoke;
        public void Consider(string cls, string name, Action action) {
            if (!IsGameIcon(cls, name)) return;
            count++;
            invoke = action;
        }
        public bool TryInvoke() {
            if (count != 1 || invoke == null) return false;
            invoke();
            return true;
        }
    }

    static void CollectIcons(TraySelection matches, IntPtr host, int shellPid) {
        if (host == IntPtr.Zero || !BelongsTo(host, shellPid)) return;
        // A collapsed overflow window can report zero descendants. Enter the
        // content bridge directly. Offscreen elements can still support Invoke.
        var bridge = FindWindowEx(host, IntPtr.Zero, BridgeClass, null);
        var tree = bridge != IntPtr.Zero ? bridge : host;
        if (!BelongsTo(tree, shellPid)) return;
        var root = AutomationElement.FromHandle(tree);
        if (root == null || root.Current.ProcessId != shellPid) return;
        var icons = root.FindAll(TreeScope.Descendants, Condition.TrueCondition);
        foreach (AutomationElement icon in icons) {
            var info = icon.Current;
            if (info.ProcessId != shellPid) continue;
            matches.Consider(info.ClassName, info.Name, delegate {
                var current = icon.Current;
                if (!BelongsTo(tree, shellPid) || current.ProcessId != shellPid ||
                    !current.IsEnabled || !IsGameIcon(current.ClassName, current.Name))
                    throw new ElementNotAvailableException();
                var pattern = (InvokePattern)icon.GetCurrentPattern(InvokePattern.Pattern);
                pattern.Invoke();
            });
        }
    }

    static bool RestoreFromTray(IntPtr game, int pid) {
        if (FindProcessWindow(GameClass, pid) != game ||
            FindProcessWindow("TRAY_ICON_MESSAGE_PROCESSOR_WND_CLASS", pid) == IntPtr.Zero) return false;
        uint shell;
        if (GetWindowThreadProcessId(GetShellWindow(), out shell) == 0) return false;
        int shellPid = (int)shell;
        using (var explorer = Process.GetProcessById(shellPid)) {
            if (!explorer.ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase)) return false;
        }
        var matches = new TraySelection();
        CollectIcons(matches, FindWindow(OverflowClass, null), shellPid);
        CollectIcons(matches, FindWindow("Shell_TrayWnd", null), shellPid);
        if (!BelongsTo(game, pid)) return false;
        return IsWindowVisible(game) || matches.TryInvoke();
    }
}
`
