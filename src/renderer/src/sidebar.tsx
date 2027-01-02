import type { Messages } from "@marnikit/i18n"
import type { Profile } from "@marnikit/portraits"
import { Bell, ContactRound, Images, UsersRound } from "lucide-react"
import { type ReactNode, useRef, useState } from "react"
import spirit from "../../../assets/icons/MarniKit.png"

const storageKey = "marnikit.sidebar.collapsed"

export function useSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "true"
    } catch {
      return false
    }
  })
  function toggle() {
    setCollapsed(!collapsed)
    try {
      if (collapsed) localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, "true")
    } catch {
      // Keep the sidebar usable for this session if storage is unavailable.
    }
  }
  return { collapsed, toggle }
}

interface Props {
  t: Messages
  collapsed: boolean
  calendar: boolean
  profiles: Profile[]
  section: string
  fileCount: number
  familyName: (profile: Profile) => string
  onEditor: () => void
  onCalendar: () => void
  onSource: (key: string) => void
  children: ReactNode
}

export function Sidebar({
  t,
  collapsed,
  calendar,
  profiles,
  section,
  fileCount,
  familyName,
  onEditor,
  onCalendar,
  onSource,
  children,
}: Props) {
  const s = t.sidebar
  const families = useRef<HTMLDivElement>(null)
  const only = profiles.length === 1 ? profiles[0] : undefined
  const current = profiles.find((p) => p.key === section)
  const familyLabel = current ? familyName(current) : s.families
  return (
    <aside id="sidebar" aria-label={t.brand}>
      <div className="brand" title={collapsed ? t.brand : undefined}>
        <img alt="" draggable={false} width="32" src={spirit} />
        {!collapsed && t.brand}
      </div>
      <nav aria-label={s.tools}>
        <button
          type="button"
          className="to-editor"
          aria-current={calendar ? undefined : "page"}
          aria-label={s.editor}
          title={collapsed ? s.editor : undefined}
          onClick={onEditor}
        >
          <ContactRound />
          {!collapsed && s.editor}
        </button>
        <button
          type="button"
          className="to-calendar"
          aria-current={calendar ? "page" : undefined}
          aria-label={s.alarms}
          title={collapsed ? s.alarms : undefined}
          onClick={onCalendar}
        >
          <Bell />
          {!collapsed && s.alarms}
        </button>
      </nav>
      {!calendar && profiles.length > 0 && (
        <section className="sources" aria-label={s.sources}>
          {collapsed && (
            <button
              type="button"
              className="family-trigger"
              aria-label={s.families}
              title={familyLabel}
              data-selected={!!current}
              popoverTarget={only ? undefined : "families"}
              onClick={only ? () => onSource(only.key) : undefined}
            >
              <UsersRound />
            </button>
          )}
          {(!collapsed || !only) && (
            <div id="families" ref={families} popover={collapsed ? "auto" : undefined}>
              <h2>{s.families}</h2>
              {profiles.map((p) => (
                <button
                  type="button"
                  key={p.key}
                  aria-pressed={section === p.key}
                  onClick={() => {
                    if (collapsed) families.current?.hidePopover()
                    onSource(p.key)
                  }}
                >
                  <span>{familyName(p)}</span>
                  <small>{s.size(p.characters.length)}</small>
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="imports"
            aria-pressed={section === "files"}
            aria-label={collapsed ? s.imported : undefined}
            title={collapsed ? s.imported : undefined}
            onClick={() => onSource("files")}
          >
            <Images />
            {!collapsed && (
              <>
                {s.imported}
                <small>{s.files(fileCount)}</small>
              </>
            )}
          </button>
        </section>
      )}
      {children}
    </aside>
  )
}
