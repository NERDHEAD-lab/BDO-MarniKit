import type {
  DesktopAPI,
  Destination,
  Folder,
  Overview,
  Preferences,
  UpdateStatus,
} from "@marnikit/desktop"
import {
  maxBannerSeconds,
  maxToneMB,
  maxToneSeconds,
  scales,
  validSetting,
} from "@marnikit/desktop"
import type { Profile } from "@marnikit/portraits"
import spirit from "../../../assets/icons/MarniKit.png"
import "./settings.css"
import {
  type Language,
  language,
  languages,
  messages,
  type Preference,
  preference,
} from "@marnikit/i18n"
import {
  Archive,
  ArrowRight,
  Bell,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Gamepad2,
  GitFork,
  History,
  Info,
  MessageSquare,
  Monitor,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Wrench,
  X,
} from "lucide-react"
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

declare global {
  interface Window {
    systemLanguage: Language
    desktop: DesktopAPI
  }
}
const key = "marnikit.language"

function readChoice() {
  try {
    return preference(localStorage.getItem(key))
  } catch {
    return "system" as const
  }
}

export function useLanguage() {
  const [choice, setChoice] = useState<Preference>(readChoice)
  const [unsaved, setUnsaved] = useState(false)
  const locale = language(choice, window.systemLanguage)
  const t = messages[locale]
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    document.title = t.brand
    window.desktop.locale(locale)
  }, [locale, t])
  function change(next: Preference) {
    try {
      if (next === "system") localStorage.removeItem(key)
      else localStorage.setItem(key, next)
      setChoice(next)
      setUnsaved(false)
    } catch {
      setUnsaved(true)
    }
  }
  return { choice, change, t, unsaved }
}

type Category = keyof typeof sections
const sections = {
  general: SlidersHorizontal,
  screen: Monitor,
  game: Gamepad2,
  notifications: Bell,
  updates: Download,
  advanced: Wrench,
  about: Info,
}
type CacheKey = "images" | "icons" | "downloads"
type Props = ReturnType<typeof useLanguage> & {
  preferences: Preferences
  saved: (p: Preferences) => void
  profiles: Profile[]
  manage?: () => void
  imageCache: (clear?: boolean) => Promise<number>
  blocked: boolean
}
function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}
function Row({ title, children, detail }: { title: string; children: ReactNode; detail?: string }) {
  return (
    <div className="pref-row">
      <div>
        {title}
        {detail && <small>{detail}</small>}
      </div>
      {children}
    </div>
  )
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pref-section">
      <h4>{title}</h4>
      {children}
    </section>
  )
}
export function AppSettings({
  choice,
  change,
  t,
  unsaved,
  preferences: p,
  saved,
  profiles,
  manage,
  imageCache,
  blocked,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [page, select] = useState<Category>("general")
  const [info, details] = useState<Overview>()
  const [status, update] = useState<UpdateStatus>({ phase: "idle" })
  const [error, report] = useState("")
  const [busy, wait] = useState(false)
  const [volume, previewVolume] = useState<number>()
  const [cache, measure] = useState<Record<CacheKey, number> & { locked: boolean }>()
  const [freed, released] = useState<number>()
  const s = t.settings
  const active = ["available", "downloading", "ready", "error"].includes(status.phase)
  const updateLabel = [
    s.updates,
    status.phase === "downloading" ? `${status.progress}%` : status.next,
  ]
    .filter(Boolean)
    .join(" ")
  const load = useCallback(async () => {
    try {
      details(await window.desktop.overview())
    } catch {
      report(s.openFailed)
    }
  }, [s.openFailed])
  const open = useCallback(
    (key: Category, focus = false) => {
      if (document.querySelector("dialog[open]:not(.settings)")) return
      select(key)
      report("")
      released(undefined)
      if (!modal.current?.open) {
        modal.current?.showModal()
        void load()
      }
      if (body.current) body.current.scrollTop = 0
      if (focus)
        requestAnimationFrame(() =>
          body.current
            ?.querySelector<HTMLButtonElement>(".update-action,button:not(:disabled)")
            ?.focus(),
        )
    },
    [load],
  )
  useEffect(() => {
    const dispose = window.desktop.onSettings((key) => open(key, true))
    const unsubscribe = window.desktop.onUpdate(update)
    void window.desktop
      .updates()
      .then(update)
      .catch(() => report(s.openFailed))
    return () => {
      dispose()
      unsubscribe()
    }
  }, [open, s.openFailed])
  useEffect(() => {
    if (page !== "advanced") return
    let valid = true
    void Promise.all([window.desktop.cache(), imageCache()])
      .then(([state, images]) => {
        if (valid)
          measure({ ...state, images, locked: state.locked || status.phase === "downloading" })
      })
      .catch(() => report(s.openFailed))
    return () => {
      valid = false
    }
  }, [page, imageCache, status.phase, s.openFailed])
  async function action(task: () => Promise<void>) {
    if (busy) return
    report("")
    wait(true)
    try {
      await task()
    } catch {
      report(s.openFailed)
    } finally {
      wait(false)
    }
  }
  const save = (key: keyof Preferences, value: boolean | number | string) =>
    action(async () => {
      const result = await window.desktop.save(key, value)
      if (result) saved(result)
      else report(s.problem)
    })
  const chooseTone = () =>
    action(async () => {
      const name = await window.desktop.chooseTone()
      if (name === null) return
      if (name === false) return report(s.toneError(maxToneSeconds, maxToneMB))
      details((previous) => previous && { ...previous, customTone: name })
      if (p.alertTone === "custom") return
      const next = await window.desktop.save("alertTone", "custom")
      if (next) saved(next)
      else report(s.problem)
    })
  function saveBannerSeconds(input: HTMLInputElement) {
    const seconds = input.valueAsNumber
    // Keep the last saved value if the IPC request fails. A successful save remounts the field.
    input.value = String(p.bannerSeconds)
    if (!validSetting("bannerSeconds", seconds)) {
      report(s.bannerRange(maxBannerSeconds))
    } else if (seconds !== p.bannerSeconds) {
      void save("bannerSeconds", seconds)
    } else report("")
  }
  const go = (target: Destination) =>
    action(async () => {
      if (!(await window.desktop.open(target))) report(s.openFailed)
    })
  const pick = (key: Folder, reset = false) =>
    action(async () => {
      const result = await window.desktop.folder(key, reset)
      if (result) details(result)
      else report(s.invalid)
    })
  const clear = (key: CacheKey) =>
    action(async () => {
      const [state, images] = await Promise.all([
        window.desktop.cache(key === "images" ? undefined : key),
        imageCache(key === "images"),
      ])
      const next = { ...state, images }
      if (key === "downloads" && state.locked) report(s.locked)
      else released(Math.max(0, (cache?.[key] ?? 0) - next[key]))
      measure(next)
    })
  function toggle(
    key:
      | "launch"
      | "hidden"
      | "remember"
      | "watch"
      | "photo"
      | "nickname"
      | "pack"
      | "sound"
      | "notifyWhileFocused"
      | "auto",
    disabled = false,
    detail?: string,
  ) {
    return (
      <Row title={s[key]} detail={detail}>
        <button
          type="button"
          role="switch"
          aria-label={s[key]}
          aria-checked={p[key]}
          data-pref={key}
          disabled={disabled || busy}
          onClick={() => save(key, !p[key])}
        >
          <span />
        </button>
      </Row>
    )
  }
  function path(key: Folder | "face") {
    const folder = info?.[key]
    return (
      <div className="path-row" key={key}>
        <div>
          <strong>{s[key]}</strong>
          {folder?.custom && key !== "face" && (
            <button
              type="button"
              data-reset={key}
              aria-label={[s[key], s.automatic].join(" ")}
              onClick={() => pick(key, true)}
              disabled={busy}
            >
              <RotateCcw />
              {s.automatic}
            </button>
          )}
        </div>
        <div>
          <output title={folder?.path} data-missing={folder && !folder.available}>
            {folder ? folder.path || s.missing : "…"}
          </output>
          {key === "face" ? (
            <button type="button" disabled={busy || !folder?.available} onClick={() => go("face")}>
              <FolderOpen />
              {s.openFolder}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              data-path={key}
              aria-label={[s[key], s.browse].join(" ")}
              onClick={() => pick(key)}
            >
              <FolderOpen />
              {s.browse}
            </button>
          )}
        </div>
      </div>
    )
  }
  const command =
    status.retry ??
    (status.phase === "ready" ? "install" : status.phase === "available" ? "download" : "check")
  const checking = ["checking", "downloading", "installing"].includes(status.phase)
  function runUpdate() {
    report("")
    if (command === "download" && !info?.canUpdate) {
      void go("releases")
      return
    }
    void window.desktop
      .updates(command)
      .then((result) => {
        if (command === "install" && (result.phase === "ready" || result.retry === "install"))
          report(s.wait)
      })
      .catch(() => report(s.openFailed))
  }
  const link = (key: Destination, label: string, Icon: typeof Info) => (
    <button
      type="button"
      className="pref-link"
      data-open={key}
      disabled={busy}
      onClick={() => go(key)}
    >
      <Icon />
      {label}
      {["github", "issue", "releases"].includes(key) ? <ExternalLink /> : <ChevronRight />}
    </button>
  )
  const pages: Record<Category, ReactNode> = {
    general: (
      <>
        <Row title={s.language}>
          <select
            name="language"
            aria-label={s.language}
            value={choice}
            onChange={(event) => change(preference(event.currentTarget.value))}
          >
            <option value="system">{s.system}</option>
            {languages.map((code) => (
              <option key={code} value={code} lang={code}>
                {messages[code].native}
              </option>
            ))}
          </select>
        </Row>
        <Section title={s.startup}>
          {toggle("launch", !info?.startupAvailable)}
          {toggle("hidden", !info?.trayAvailable)}
          <Row title={s.tray}>
            <select
              aria-label={s.tray}
              data-pref="tray"
              value={p.tray && info?.trayAvailable !== false ? "tray" : "exit"}
              disabled={busy || !info?.trayAvailable}
              onChange={(e) => save("tray", e.target.value === "tray")}
            >
              <option value="tray">{s.hide}</option>
              <option value="exit">{s.quit}</option>
            </select>
          </Row>
          {info && !info.trayAvailable && <p>{s.trayMissing}</p>}
        </Section>
      </>
    ),
    screen: (
      <>
        {toggle("remember")}
        <Row title={s.scale}>
          <div className="pref-scale">
            {scales.map((n) => (
              <button
                type="button"
                key={n}
                data-scale={n}
                disabled={busy}
                aria-pressed={n === p.scale}
                onClick={() => save("scale", n)}
              >
                {n}%
              </button>
            ))}
          </div>
        </Row>
      </>
    ),
    game: (
      <>
        {path("installation")}
        {path("cache")}
        {path("face")}
        {profiles.length > 1 && (
          <Row title={s.family}>
            <select
              data-pref="family"
              value={profiles.some((x) => x.key === p.family) ? p.family : ""}
              disabled={busy}
              aria-label={s.family}
              onChange={(e) => save("family", e.target.value)}
            >
              <option value="">{s.recent}</option>
              {profiles.map((x, i) => (
                <option key={x.key} value={x.key}>
                  {x.family ?? t.sidebar.family(i + 1)}
                </option>
              ))}
            </select>
          </Row>
        )}
        {toggle("watch")}
      </>
    ),
    notifications: (
      <>
        <Section title={t.sidebar.alarms}>
          {toggle("notifyWhileFocused", false, s.focusDetail)}
          <Row title={s.alertTone}>
            <select
              aria-label={s.alertTone}
              data-pref="alertTone"
              disabled={busy || !info}
              value={p.alertTone}
              onChange={(e) => {
                const value = e.target.value
                if (value === "custom" && !info?.customTone) void chooseTone()
                else void save("alertTone", value)
              }}
            >
              <option value="windows">{s.toneWindows}</option>
              <option value="chime">{s.toneChime}</option>
              <option value="custom">{s.toneCustom}</option>
            </select>
          </Row>
          {p.alertTone === "custom" && (
            <Row title={s.toneFile} detail={info?.customTone ?? s.toneMissing}>
              <button type="button" data-tone-file disabled={busy} onClick={chooseTone}>
                <FolderOpen size={15} />
                {info?.customTone ? s.changeTone : s.chooseTone}
              </button>
            </Row>
          )}
          {p.alertTone !== "windows" && (
            <Row title={s.alertVolume}>
              <label className="pref-volume">
                <input
                  type="range"
                  min={1}
                  max={100}
                  aria-label={s.alertVolume}
                  aria-valuetext={`${volume ?? p.alertVolume}%`}
                  data-pref="alertVolume"
                  value={volume ?? p.alertVolume}
                  disabled={busy}
                  onChange={(e) => previewVolume(e.currentTarget.valueAsNumber)}
                  ref={(input) => {
                    if (!input) return
                    // Native change commits a drag once, React's onChange updates the readout.
                    const commit = async () => {
                      // Keep keyboard focus on the slider while saving each completed change.
                      const value = input.valueAsNumber
                      try {
                        const result = await window.desktop.save("alertVolume", value)
                        if (result) saved(result)
                        report(result ? "" : s.problem)
                      } catch {
                        report(s.openFailed)
                      } finally {
                        previewVolume((current) => (current === value ? undefined : current))
                      }
                    }
                    input.addEventListener("change", commit)
                    return () => input.removeEventListener("change", commit)
                  }}
                />
                <span>{volume ?? p.alertVolume}%</span>
              </label>
            </Row>
          )}
          <Row title={s.bannerTime}>
            <select
              aria-label={s.bannerTime}
              data-pref="bannerTimed"
              value={p.bannerTimed ? "timed" : "manual"}
              disabled={busy}
              onChange={(e) => save("bannerTimed", e.target.value === "timed")}
            >
              <option value="manual">{s.untilDismissed}</option>
              <option value="timed">{s.timed}</option>
            </select>
          </Row>
          {p.bannerTimed && (
            <Row title={s.moveToCenter}>
              <label className="pref-seconds">
                <input
                  key={p.bannerSeconds}
                  type="number"
                  min={1}
                  max={maxBannerSeconds}
                  step={1}
                  aria-label={`${s.moveToCenter} (${s.secondsLater})`}
                  data-pref="bannerSeconds"
                  defaultValue={p.bannerSeconds}
                  disabled={busy}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveBannerSeconds(e.currentTarget)
                  }}
                  onBlur={(e) => saveBannerSeconds(e.currentTarget)}
                />
                {s.secondsLater}
              </label>
            </Row>
          )}
        </Section>
        <Section title={s.changes}>
          {toggle("photo")}
          {toggle("nickname")}
          {toggle("pack")}
          {toggle("sound", !p.photo && !p.nickname && !p.pack)}
        </Section>
      </>
    ),
    updates: (
      <>
        <div className="update-state" data-phase={status.phase}>
          <div>
            <small>{s.installed}</small>
            <strong>
              {info?.version ?? "…"}
              {status.next && (
                <>
                  <ArrowRight />
                  {status.next}
                </>
              )}
            </strong>
          </div>
          <button
            type="button"
            className="primary update-action"
            onClick={runUpdate}
            disabled={checking || blocked || !info}
          >
            <Download />
            {status.retry
              ? s.retry
              : command === "download" && !info?.canUpdate
                ? s.releases
                : s[command]}
          </button>
          {status.phase !== "idle" && (
            <span role="status">
              {s[status.phase]} {status.phase === "downloading" && `${status.progress}%`}
            </span>
          )}
          {status.phase === "downloading" && <progress value={status.progress} max={100} />}
        </div>
        {toggle("auto", false, s.autoHint)}
        {status.notes && (
          <Section title={s.history}>
            <pre className="release-notes">{status.notes}</pre>
          </Section>
        )}
        {!(status.next && !info?.canUpdate) &&
          link("releases", status.notes ? s.releases : s.history, History)}
      </>
    ),
    advanced: (
      <>
        <Section title={s.backup}>
          <Row title={info ? size(info.bytes) : "…"} detail={info?.backup}>
            <div className="backup-choices">
              <button
                type="button"
                aria-label={s.openFolder}
                title={s.openFolder}
                onClick={() => go("backup")}
              >
                <FolderOpen />
              </button>
              <button
                type="button"
                data-manage="backups"
                disabled={!manage || busy}
                onClick={() => {
                  modal.current?.close()
                  manage?.()
                }}
              >
                {t.sync.manage}
              </button>
            </div>
          </Row>
        </Section>
        <Section title={s.appCache}>
          {(["icons", "images", "downloads"] as const).map((key) => (
            <Row key={key} title={s[key]}>
              <div className="cache-usage">
                <span>
                  {key === "downloads" && cache?.locked ? s.locked : cache ? size(cache[key]) : "…"}
                </span>
                <button
                  type="button"
                  data-clear={key}
                  aria-label={[s[key], s.clear].join(" ")}
                  disabled={busy || !cache?.[key] || (key === "downloads" && cache.locked)}
                  onClick={() => clear(key)}
                >
                  {s.clear}
                </button>
              </div>
            </Row>
          ))}
          {freed !== undefined && (
            <p role="status">
              {size(freed)} {s.cleared}
            </p>
          )}
        </Section>
      </>
    ),
    about: (
      <>
        <div className="app-version">
          <img alt="" src={spirit} />
          <div>
            <strong>{t.brand}</strong>
            <small>{info?.version}</small>
          </div>
          <button type="button" onClick={() => open("updates", true)}>
            {s.updates}
            <ChevronRight />
          </button>
        </div>
        <Section title={s.resources}>
          {link("github", s.github, GitFork)}
          {link("issue", s.issue, MessageSquare)}
          {link("licenses", s.licenses, FileText)}
        </Section>
        <Section title={s.diagnostics}>
          {link("logs", s.logs, FolderOpen)}
          {link("exportLog", s.exportLog, Archive)}
        </Section>
      </>
    ),
  }
  return (
    <>
      {active && (
        <button
          type="button"
          className="update-shortcut"
          aria-label={updateLabel}
          title={updateLabel}
          onClick={() => open("updates", true)}
        >
          <Download />
          <span>{updateLabel}</span>
        </button>
      )}
      <button
        type="button"
        className="settings-trigger"
        aria-label={s.title}
        title={s.title}
        aria-haspopup="dialog"
        onClick={() => open("general")}
      >
        <Settings />
        <span>{s.title}</span>
        <small>{t.native}</small>
      </button>
      <dialog
        ref={modal}
        aria-labelledby="settings-title"
        className="settings"
        onClose={(e) => {
          if (!e.currentTarget.open) select("general")
        }}
      >
        <div className="settings-head">
          <h2 id="settings-title">{s.title}</h2>
          <button type="button" aria-label={s.close} onClick={() => modal.current?.close()}>
            <X />
          </button>
        </div>
        <div className="pref-layout">
          <nav aria-label={s.title}>
            {(Object.keys(sections) as Category[]).map((key) => {
              const Icon = sections[key]
              return (
                <button
                  type="button"
                  key={key}
                  data-page={key}
                  aria-current={page === key ? "page" : undefined}
                  onClick={() => open(key)}
                >
                  <Icon />
                  {s[key]}
                  {key === "updates" && active && <i />}
                </button>
              )
            })}
          </nav>
          <div ref={body} className="pref-body">
            <h3>{s[page]}</h3>
            {(error || unsaved) && <p role="alert">{error || s.failed}</p>}
            {pages[page]}
          </div>
        </div>
      </dialog>
    </>
  )
}
