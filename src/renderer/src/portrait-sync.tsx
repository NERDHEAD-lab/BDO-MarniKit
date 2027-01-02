import type { Preferences } from "@marnikit/desktop"
import {
  changesFor,
  matchingRules,
  type PortraitRequest,
  type Profile,
  preparePortrait,
  type Rule,
  type Target,
  type WriteResult,
} from "@marnikit/portraits"
import { History, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Modal } from "./inspector"
import type { Studio } from "./workspace"
import "./portrait-sync.css"

type Action = PortraitRequest["action"]
type Plan = { targets: Target[]; action: Action; revision: number; family: string }
type Alert = NonNullable<Awaited<ReturnType<typeof changesFor>>>
function ignoredKey(family: string, id: string) {
  return `marnikit.ignore.${family}.${id}`
}

export function usePortraitSync(
  studio: Studio,
  profile: Profile | undefined,
  family: string,
  revision: number,
  reload: () => Promise<void>,
  showEditor: () => void,
  showPacks: () => void,
  preferences: Preferences,
) {
  const { local, packs, tags, shelves } = studio
  const t = studio.t.sync
  const u = studio.t.organize
  const key = profile?.key ?? ""
  const [pending, alert] = useState<Alert[]>([])
  const enabled = pending
    .map((a) => ({ ...a, reasons: a.reasons.filter((reason) => preferences[reason]) }))
    .filter((a) => a.reasons.length)
  const available = enabled.filter((a) => a.target.source)
  const alerts = available.length ? available : enabled
  const notification = alerts
    .flatMap((a) =>
      a.reasons.map((reason) => [a.target.character.id, reason, a.signatures[reason]].join("/")),
    )
    .join(",")
  const heard = useRef("")
  useEffect(() => {
    if (!notification) return
    if (heard.current !== notification && preferences.sound) window.desktop.notify()
    heard.current = notification
  }, [notification, preferences.sound])
  const [managing, manage] = useState(false)
  const [mode, select] = useState<"first" | "latest">("first")
  const [plan, confirm] = useState<Plan>()
  const [result, report] = useState<string>()
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const items = useMemo(() => {
    if (!profile) return []
    const assignments = local.byFamily[profile.key] ?? {}
    return profile.characters.flatMap((character) => {
      const state = profile.history?.[character.id]
      if (!state) return []
      const ids = assignments[character.id] ?? []
      const hits = matchingRules(ids, local.priority, packs, tags)
      const rule = hits.length === 1 ? hits[0] : hits.find((r) => r.tag === state.applied?.tag)
      return [{ character, state, tags: ids.flatMap((id) => tags.get(id) ?? []), rule }]
    })
  }, [local, profile, packs, tags])
  const source = useCallback(
    (rule: Rule) => {
      const kind = tags.get(rule.tag)?.kind
      const pack =
        kind && kind !== "spec" && rule.source !== undefined
          ? shelves[kind].items[rule.source]
          : undefined
      return { rule, version: pack?.info?.version ?? "" }
    },
    [shelves, tags],
  )
  const targets = useMemo(
    () => items.map((row) => ({ ...row, source: row.rule ? source(row.rule) : undefined })),
    [items, source],
  )
  useEffect(() => {
    let live = true
    alert([])
    if (studio.ready && !busy)
      void Promise.all(targets.filter((row) => row.state.applied).map(changesFor))
        .then((all) => {
          if (live)
            alert(
              all.flatMap((a) => {
                if (!a) return []
                const id = ignoredKey(key, a.target.character.id)
                // Keep legacy whole-change ignores while tracking new ones independently.
                if (localStorage.getItem(id) === a.signature) return []
                const reasons = a.reasons.filter(
                  (reason) => localStorage.getItem([id, reason].join(".")) !== a.signatures[reason],
                )
                return reasons.length ? [{ ...a, reasons }] : []
              }),
            )
        })
        .catch(() => {
          if (live) report(t.failed)
        })
    return () => {
      live = false
    }
  }, [targets, key, studio.ready, busy, t.failed])
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => report(undefined), 5000)
    return () => clearTimeout(timer)
  }, [result])
  const backed = targets.filter((item) => item.state.first)
  const managed = backed.filter((item) => item.state.applied)
  const restore = managed.length
    ? managed
    : backed.filter((item) => item.state.current !== item.state[mode])
  const close = () => {
    if (!active.current) {
      confirm(undefined)
      manage(false)
    }
  }
  const make = (action: Action, rows: Target[]) => ({
    action,
    targets: rows,
    family: key,
    revision,
  })
  const apply = (chosen: Record<string, Rule>) => {
    const rows = targets.flatMap((row) => {
      const rule = chosen[row.character.id]
      return rule ? [{ ...row, source: source(rule) }] : []
    })
    if (!rows.length || rows.length !== Object.keys(chosen).length) {
      report(t.failed)
      return
    }
    confirm(make("apply", rows))
  }
  async function execute(task: Plan) {
    if (active.current) return
    active.current = true
    setBusy(true)
    report(undefined)
    let status: WriteResult = "failed"
    try {
      const changes = []
      for (const row of task.targets)
        changes.push(await preparePortrait(row, local.labels, task.action === "apply"))
      status = await window.portraits.writePortraits({
        action: task.action,
        changes,
        revision: task.revision,
        family: task.family,
      })
      if (status === "ok") {
        if (task.action !== "backup") {
          studio.resetPreview(task.family)
          for (const row of task.targets) {
            const id = ignoredKey(task.family, row.character.id)
            localStorage.removeItem(id)
            for (const reason of ["photo", "nickname", "pack"])
              localStorage.removeItem([id, reason].join("."))
          }
        }
        showEditor()
      }
    } catch {
      status = "failed"
    } finally {
      await reload()
      active.current = false
      setBusy(false)
      close()
      report(
        status === "ok"
          ? task.action === "backup"
            ? t.saved
            : task.action === "apply"
              ? t.applied
              : t.restored
          : t[status],
      )
    }
  }
  function ignore() {
    for (const a of alerts) {
      const id = ignoredKey(key, a.target.character.id)
      for (const reason of a.reasons)
        localStorage.setItem([id, reason].join("."), a.signatures[reason])
    }
    alert(
      pending.flatMap((item) => {
        const ignored = alerts.find((a) => a.target.character.id === item.target.character.id)
        const reasons = item.reasons.filter((reason) => !ignored?.reasons.includes(reason))
        return reasons.length ? [{ ...item, reasons }] : []
      }),
    )
  }
  function reapply() {
    if (!available.length) {
      showPacks()
      report(t.missing)
      return
    }
    confirm(
      make(
        "apply",
        alerts.map((a) => a.target),
      ),
    )
  }
  const openBackups = () => {
    select("first")
    manage(true)
  }
  const button = (
    <button
      type="button"
      className="secondary backup-manager"
      disabled={busy || !studio.ready}
      aria-label={t.manage}
      title={t.manage}
      onClick={openBackups}
    >
      <History />
    </button>
  )
  const reasons = Array.from(new Set(alerts.flatMap((item) => item.reasons)))
    .map((reason) => t[reason])
    .join(", ")
  const count = studio.t.editor.characters
  const { incoming, finishImport } = studio
  const modal = incoming ? (
    <Modal studio={studio} title={t.update} close={() => finishImport("cancel")}>
      <h3>{incoming.originalName}</h3>
      <p>
        {incoming.prior.info?.version ?? "—"} → {incoming.preset.info?.version}
      </p>
      <div className="actions">
        <button type="button" onClick={() => finishImport("cancel")}>
          {u.cancel}
        </button>
        <button
          type="button"
          className="secondary copy-update"
          onClick={() => finishImport("copy")}
        >
          {t.copy}
        </button>
        <button
          type="button"
          className="primary replace-update"
          onClick={() => finishImport("update")}
        >
          {t.replace}
        </button>
      </div>
    </Modal>
  ) : plan ? (
    <Modal
      studio={studio}
      title={plan.action === "apply" ? t.apply : plan.action === "backup" ? t.backup : t.restore}
      close={close}
    >
      <div className="disk-confirm">
        <h3>
          {family} <small>{count(plan.targets.length)}</small>
        </h3>
        <p>
          {plan.action === "apply"
            ? t.applyAsk
            : plan.action === "backup"
              ? t.backupAsk
              : t.restoreAsk}
        </p>
        <div>
          {plan.targets
            .map(
              (row) =>
                row.character.name ??
                studio.t.editor.fallback((profile?.characters.indexOf(row.character) ?? 0) + 1),
            )
            .join(", ")}
        </div>
      </div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={close}>
          {u.cancel}
        </button>
        <button
          type="button"
          className="primary commit-game"
          disabled={busy}
          onClick={() => void execute(plan)}
        >
          {busy
            ? t.busy
            : plan.action === "apply"
              ? t.confirm
              : plan.action === "backup"
                ? t.backup
                : t.restore}
        </button>
      </div>
    </Modal>
  ) : managing ? (
    <Modal studio={studio} title={t.manage} close={close}>
      <div className="backup-summary">
        <h3>{family}</h3>
        <span>
          {t.backed}{" "}
          <strong>
            {backed.length} / {profile?.characters.length}
          </strong>
        </span>
        <span>
          {t.custom} <strong>{managed.length}</strong>
        </span>
        <label>
          {t.choose}
          <select
            className="backup-version"
            value={mode}
            onChange={(e) => select(e.target.value === "first" ? "first" : "latest")}
          >
            <option value="first">{t.first}</option>
            <option value="latest">{t.latest}</option>
          </select>
        </label>
      </div>
      <div className="actions">
        <button
          type="button"
          className="secondary backup-all"
          disabled={!targets.length || targets.length !== profile?.characters.length}
          onClick={() => confirm(make("backup", targets))}
        >
          {t.backup}
        </button>
        <button
          type="button"
          className="primary restore-all"
          disabled={!restore.length}
          onClick={() => confirm(make(mode, restore))}
        >
          {t.restore}
        </button>
      </div>
    </Modal>
  ) : null
  const toast =
    !busy && (result || alerts.length > 0) ? (
      <div className="portrait-toast" role="status">
        {result ? (
          <>
            <span>{result}</span>
            <button type="button" aria-label={t.dismiss} onClick={() => report(undefined)}>
              <X />
            </button>
          </>
        ) : (
          <>
            <span>{reasons}</span>
            <small>
              {alerts.length === 1
                ? (alerts[0]?.target.character.name ?? count(1))
                : count(alerts.length)}
            </small>
            <button type="button" className="ignore-change" onClick={ignore}>
              {t.ignore}
            </button>
            <button type="button" className="reapply" onClick={reapply}>
              {available.length ? t.reapply : t.choosePack}
            </button>
          </>
        )}
      </div>
    ) : null
  return { button, apply, modal, toast, openBackups, busy }
}
