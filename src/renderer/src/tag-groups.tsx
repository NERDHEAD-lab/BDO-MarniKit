import { groupTags, saveTagGroup, type TagGroup } from "@marnikit/portraits"
import { FolderPlus, Trash2 } from "lucide-react"
import { useState } from "react"
import type { Studio } from "./workspace"

export function blankGroup(): TagGroup {
  return { id: `group:${crypto.randomUUID()}`, title: "", members: [] }
}

export function TagGroups({ studio, close }: { studio: Studio; close: () => void }) {
  const { groups, labels } = studio.local
  const t = studio.t.portrait
  const [draft, set] = useState(() => groups[0] ?? blankGroup())
  const [confirm, ask] = useState(false)
  const saved = groups.find((g) => g.id === draft.id)
  const next = saveTagGroup(groups, draft)
  const inUse = Object.values(labels.fields).some((o) => o?.source === draft.id)
  const tags = groupTags([...studio.tags.values()].filter((tag) => tag.kind === "custom"))
  function select(group: TagGroup) {
    ask(false)
    set(group)
  }
  return (
    <form
      className="group-editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (next) {
          studio.setLocal({ groups: next })
          close()
        }
      }}
    >
      {groups.length > 0 && (
        <div className="group-switch">
          <select
            aria-label={t.category}
            value={draft.id}
            onChange={(e) => select(groups.find((g) => g.id === e.target.value) ?? blankGroup())}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
            {!saved && <option value={draft.id}>{t.newGroup}</option>}
          </select>
          <button
            className="secondary new-group"
            type="button"
            onClick={() => select(blankGroup())}
          >
            <FolderPlus />
            {t.newGroup}
          </button>
        </div>
      )}
      <label>
        {t.groupName}
        <input
          className="group-title"
          required
          maxLength={40}
          value={draft.title}
          onChange={(e) => select({ ...draft, title: e.target.value })}
        />
      </label>
      {draft.title.trim() && !next && <p role="alert">{t.duplicateGroup}</p>}
      <fieldset className="members">
        <legend>
          {t.pickMembers} <span>{draft.members.length}</span>
        </legend>
        {tags.map((bucket) => (
          <div key={bucket.id}>
            {tags.length > 1 && <h4>{bucket.title ?? t.noGroup}</h4>}
            <div className="chips">
              {bucket.tags.map((tag) => {
                const checked = draft.members.includes(tag.id)
                return (
                  <button
                    className="chip"
                    key={tag.id}
                    data-member={tag.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() =>
                      select({
                        ...draft,
                        members: checked
                          ? draft.members.filter((id) => id !== tag.id)
                          : [...draft.members, tag.id],
                      })
                    }
                  >
                    {tag.title}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </fieldset>
      {confirm && <p role="alert">{inUse ? t.groupInUse : t.keepTags}</p>}
      <div className="actions">
        {saved && (
          <button
            className="delete-group"
            type="button"
            onClick={() => {
              if (!confirm || inUse) {
                ask(true)
                return
              }
              studio.setLocal({ groups: groups.filter((g) => g.id !== saved.id) })
              close()
            }}
          >
            <Trash2 />
            {confirm && !inUse ? t.confirmDelete : t.deleteGroup}
          </button>
        )}
        <button type="button" onClick={close}>
          {studio.t.organize.cancel}
        </button>
        <button type="submit" disabled={!next} className="primary">
          {studio.t.organize.save}
        </button>
      </div>
    </form>
  )
}
