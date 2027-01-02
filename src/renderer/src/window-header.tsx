import type { Messages } from "@marnikit/i18n"
import { PanelLeft } from "lucide-react"
import { useEffect, useState } from "react"

export function WindowHeader({
  t,
  collapsed,
  toggle,
}: {
  t: Messages
  collapsed: boolean
  toggle: () => void
}) {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => window.desktop.onMaximized(setMaximized), [])
  const caption = t.windowControls
  const sidebarLabel = collapsed ? t.sidebar.expand : t.sidebar.collapse
  const sizeLabel = maximized ? caption.restore : caption.maximize

  return (
    <header className="window-header">
      <button
        className="toggle-sidebar"
        type="button"
        aria-label={sidebarLabel}
        title={sidebarLabel}
        aria-controls="sidebar"
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <PanelLeft />
      </button>
      <div className="window-controls">
        <button
          type="button"
          aria-label={caption.minimize}
          title={caption.minimize}
          onClick={() => window.desktop.windowAction("minimize")}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1 6.5h10" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={sizeLabel}
          title={sizeLabel}
          onClick={() => window.desktop.windowAction("toggleMaximize")}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            {maximized ? (
              <path d="M3.5 3.5v-2h7v7h-2 M1.5 3.5h7v7h-7z" />
            ) : (
              <rect x="1.5" y="1.5" width="9" height="9" rx="1" />
            )}
          </svg>
        </button>
        <button
          className="window-close"
          type="button"
          aria-label={caption.close}
          title={caption.close}
          onClick={() => window.desktop.windowAction("close")}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1.5 1.5l9 9m0-9-9 9" />
          </svg>
        </button>
      </div>
    </header>
  )
}
