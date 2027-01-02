import {
  assign,
  type BossCategory,
  bossCategories,
  type Character,
  groupTags,
  type Kind,
  type Profile,
  saveTagGroup,
  simpleKinds,
  type Tag,
} from "@marnikit/portraits"
import { Download, FolderCog, Plus, X } from "lucide-react"
import { type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { TagOptions } from "./boss-categories"
import { blankGroup, TagGroups } from "./tag-groups"
import type { Studio } from "./workspace"

export function Modal({
  title,
  close,
  children,
  wide = false,
  studio,
}: {
  title: string
  close: () => void
  wide?: boolean
  children: ReactNode
  studio: Studio
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      className={wide ? "edit-dialog wide" : "edit-dialog"}
      aria-label={title}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="settings-head">
        <h2>{title}</h2>
        <button type="button" onClick={close} aria-label={studio.t.organize.close}>
          <X />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
export function NewTag({
  studio,
  kind,
  fixed = false,
  done,
  close,
}: {
  studio: Studio
  kind: Kind
  fixed?: boolean
  done: (tag: Tag) => void
  close: () => void
}) {
  const [type, choose] = useState(kind)
  const [category, setCategory] = useState<BossCategory | "other">("other")
  const [groupId, pick] = useState("")
  const [draft, edit] = useState(blankGroup)
  const g = studio.t.portrait
  const groups = studio.local.groups
  const [name, change] = useState("")
  const [error, setError] = useState("")
  const t = studio.t.organize
  return (
    <Modal studio={studio} title={t.addTag} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          try {
            let group = groups.find((group) => group.id === groupId)
            if (type === "custom" && groupId === "new") {
              group = saveTagGroup(groups, draft)?.find((group) => group.id === draft.id)
              if (!group) {
                setError(g.duplicateGroup)
                return
              }
            }
            const tag = studio.create(
              type,
              name,
              type === "boss" && category !== "other" ? category : undefined,
              group,
            )
            if (!tag) {
              setError(t.duplicate)
              return
            }
            done(tag)
            close()
          } catch {
            setError(t.badTitle)
          }
        }}
      >
        {!fixed && (
          <label>
            {t.kind}
            <select
              className="tag-kind"
              value={type}
              onChange={(e) => {
                choose(e.target.value as Kind)
                setError("")
              }}
            >
              {simpleKinds.map((k) => (
                <option key={k} value={k}>
                  {t[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        {type === "custom" && (
          <>
            <label>
              {g.category}
              <select
                className="tag-group"
                value={groupId}
                onChange={(e) => {
                  pick(e.target.value)
                  setError("")
                }}
              >
                <option value="">{g.noGroup}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.title}
                  </option>
                ))}
                <option value="new">+ {g.newGroup}</option>
              </select>
            </label>
            {groupId === "new" && (
              <label>
                {g.groupName}
                <input
                  className="group-title"
                  required
                  maxLength={40}
                  value={draft.title}
                  onChange={(e) => {
                    edit({ ...draft, title: e.target.value })
                    setError("")
                  }}
                />
              </label>
            )}
          </>
        )}
        {type === "boss" && (
          <label>
            {studio.t.bosses.category}
            <select
              className="tag-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
            >
              {([...bossCategories, "other"] as const).map((c) => (
                <option key={c} value={c}>
                  {studio.t.bosses.categories[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t.tagName}
          <input
            className="tag-name"
            type="text"
            value={name}
            required
            maxLength={40}
            onChange={(e) => {
              change(e.target.value)
              setError("")
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" disabled={!name.trim()} className="primary">
            {t.create}
          </button>
        </div>
      </form>
    </Modal>
  )
}
function ImportClasses({ studio, p, close }: { studio: Studio; p: Profile; close: () => void }) {
  const t = studio.t.organize
  const [link, type] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState("")
  const [changes, preview] = useState<Record<string, string>>({})
  const count = Object.keys(changes).length
  async function load() {
    setBusy(true)
    try {
      const result = await window.portraits.classes(p.key, link.trim())
      if ("error" in result) {
        fail(t[result.error])
        return
      }
      const edits: Record<string, string> = {}
      for (const c of p.characters) {
        const tag = result.matches[c.id]
        const ids = studio.forProfile(p)[c.id] ?? []
        if (
          tag &&
          studio.tags.get(tag)?.kind === "class" &&
          !ids.some((id) => studio.tags.get(id)?.kind === "class")
        )
          edits[c.id] = tag
      }
      if (!Object.keys(edits).length) fail(t.empty)
      preview(edits)
    } catch {
      fail(t.unavailable)
    } finally {
      setBusy(false)
    }
  }
  function save() {
    const values: Record<string, string[]> = {}
    for (const [id, tag] of Object.entries(changes))
      values[id] = assign(studio.forProfile(p)[id] ?? [], "class", tag, studio.tags)
    studio.setFamily(p.key, values)
    close()
  }
  return (
    <Modal title={t.importClasses} studio={studio} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) {
            if (count) save()
            else void load()
          }
        }}
      >
        <label>
          {t.link}
          <input
            type="url"
            className="profile-link"
            disabled={busy}
            required
            maxLength={4096}
            autoComplete="off"
            value={link}
            onChange={(e) => {
              type(e.target.value)
              preview({})
              fail("")
            }}
          />
        </label>
        {count > 0 && (
          <div className="matches">
            {p.characters.map(
              (c) =>
                changes[c.id] && (
                  <div key={c.id}>
                    <span>{c.name}</span>
                    <strong>{studio.tags.get(changes[c.id] ?? "")?.title}</strong>
                  </div>
                ),
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" type="submit" disabled={busy || !link.trim()}>
            {busy ? t.loading : count ? t.filled(count) : t.lookup}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Inspector({
  studio,
  profile: p,
  character: c,
}: {
  studio: Studio
  profile: Profile
  character: Character
}) {
  const [adding, add] = useState<Kind>()
  const [managing, manage] = useState(false)
  const [importing, show] = useState(false)
  const t = studio.t.organize
  const ids = studio.forProfile(p)[c.id] ?? []
  const entries = Array.from(studio.tags.values())
  const groups = groupTags(entries.filter((tag) => tag.kind === "custom"))
  const boss = entries.find((tag) => tag.kind === "boss" && ids.includes(tag.id))
  const set = (kind: Tag["kind"], id: string) => studio.toggle(p.key, c.id, kind, id)
  return (
    <div className="editor-fields">
      <div className="section-title">
        <h2>{t.tags}</h2>
        <button
          type="button"
          className="text-action fetch-class"
          title={p.family ? t.importClasses : t.family}
          onClick={() => show(true)}
          disabled={!p.family}
        >
          <Download />
          {t.importClasses}
        </button>
      </div>
      {(["class", "spec", "boss"] as const).map((kind) => (
        <label className="unique" key={kind}>
          <span>{t[kind]}</span>
          <select
            data-kind={kind}
            value={ids.find((id) => studio.tags.get(id)?.kind === kind) ?? ""}
            onChange={(e) => set(kind, e.target.value)}
          >
            <option value="">{t.none}</option>
            <TagOptions
              t={studio.t}
              tags={studio.options(kind, boss?.id)}
              selected={boss?.id}
              disabled={(tag) => tag.state === "retired" || tag.state === "ended"}
            />
          </select>
        </label>
      ))}
      {boss?.period && <small className="event-dates boss-period">{boss.period}</small>}
      <div className="section-title">
        <span>{t.custom}</span>
        <button
          type="button"
          className="text-action manage-groups"
          aria-label={studio.t.portrait.manageGroups}
          title={studio.t.portrait.manageGroups}
          onClick={() => manage(true)}
        >
          <FolderCog />
          {studio.t.portrait.category}
        </button>
        <button className="text-action add-tag" type="button" onClick={() => add("custom")}>
          <Plus />
          {t.addTag}
        </button>
      </div>
      {groups.map((group) => (
        <div key={group.id} className="tag-block">
          {studio.local.groups.length > 0 && <h4>{group.title ?? studio.t.portrait.noGroup}</h4>}
          <div className="chips">
            {group.tags.map((tag) => (
              <button
                type="button"
                className="chip"
                key={tag.id}
                data-tag={tag.id}
                aria-pressed={ids.includes(tag.id)}
                onClick={() => set("custom", tag.id)}
              >
                {tag.title}
              </button>
            ))}
          </div>
        </div>
      ))}
      {managing && (
        <Modal studio={studio} title={studio.t.portrait.manageGroups} close={() => manage(false)}>
          <TagGroups studio={studio} close={() => manage(false)} />
        </Modal>
      )}
      {adding && (
        <NewTag
          studio={studio}
          kind={adding}
          done={(tag) => set(tag.kind, tag.id)}
          close={() => add(undefined)}
        />
      )}
      {importing && <ImportClasses studio={studio} p={p} close={() => show(false)} />}
    </div>
  )
}
