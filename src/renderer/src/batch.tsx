import {
  type Kind,
  kinds,
  labelText,
  matchingRules,
  moveKind,
  type Profile,
  type Rule,
} from "@marnikit/portraits"
import { ArrowDown, ArrowUp, GripVertical, Plus, Search, X } from "lucide-react"
import { type DragEvent, useEffect, useRef, useState } from "react"
import { tagLabel } from "./boss-pack"
import { Modal } from "./inspector"
import { LabelLayer } from "./portrait-labels"
import { Resources } from "./resources"
import type { Studio } from "./workspace"

function Priority({ studio, changed }: { studio: Studio; changed: () => void }) {
  const t = studio.t.organize
  const [editing, edit] = useState<Kind>()
  const [preview, inspect] = useState<Kind>()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!preview) return
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      event.preventDefault()
      inspect(undefined)
    }
    document.addEventListener("keydown", dismiss)
    return () => document.removeEventListener("keydown", dismiss)
  }, [preview])
  const [drag, setDrag] = useState<Kind>()
  const [hover, over] = useState<string>()
  const active = studio.local.priority
  const excluded = kinds.filter((k) => !active.includes(k))
  function move(kind: Kind, to: Kind | "off" | "end") {
    studio.setLocal({ priority: moveKind(active, kind, to) })
  }
  function zone(target: Kind | "off" | "end") {
    return {
      "data-over": hover === target,
      onDragOver: (e: DragEvent) => {
        if (!drag) return
        e.preventDefault()
        e.stopPropagation()
        over(target)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (drag) move(drag, target)
        setDrag(undefined)
        over(undefined)
      },
    }
  }
  function item(k: Kind, i: number, off = false) {
    const show = preview === k && !drag && !editing
    const tip = `tags-${k}`
    return (
      <li
        key={k}
        draggable
        data-type={k}
        {...zone(off ? "off" : k)}
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", k)
          e.dataTransfer.effectAllowed = "move"
          inspect(undefined)
          setDrag(k)
        }}
        onDragEnd={() => {
          setDrag(undefined)
          over(undefined)
        }}
      >
        <GripVertical />
        {!off && <b>{i + 1}</b>}
        <span>{t[k]}</span>
        <div
          className="tag-peek"
          onPointerEnter={() => inspect(k)}
          onPointerLeave={() => inspect(undefined)}
        >
          <button
            type="button"
            aria-label={`${t[k]} ${t.resources}`}
            aria-describedby={show ? tip : undefined}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) inspect(k)
            }}
            onBlur={() => inspect(undefined)}
            onKeyDown={(event) => {
              if (!show || !list.current) return
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault()
                list.current.scrollBy(0, event.key === "ArrowDown" ? 54 : -54)
              }
            }}
            onClick={() => {
              inspect(undefined)
              edit(k)
            }}
          >
            <Search aria-hidden="true" />
          </button>
          {show && (
            <div ref={list} role="tooltip" id={tip} className="tag-preview">
              {studio.options(k).map((tag) => (
                <span key={tag.id}>{tagLabel(tag, studio.t)}</span>
              ))}
            </div>
          )}
        </div>
        {off ? (
          <button
            type="button"
            aria-label={t.include}
            title={t.include}
            onClick={() => move(k, "end")}
          >
            <Plus />
          </button>
        ) : (
          <>
            <button
              type="button"
              title={t.up}
              aria-label={t.up}
              disabled={!i}
              onClick={() => move(k, active[i - 1] ?? k)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              title={t.down}
              aria-label={t.down}
              disabled={i === active.length - 1}
              onClick={() => move(k, active[i + 1] ?? k)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              title={t.exclude}
              aria-label={t.exclude}
              onClick={() => move(k, "off")}
            >
              <X />
            </button>
          </>
        )}
      </li>
    )
  }
  return (
    <>
      <section className="priority">
        <h2>{t.priority}</h2>
        <ol {...zone("end")} className="included">
          {active.map((k, i) => item(k, i))}
          {!active.length && <li>{t.noTypes}</li>}
        </ol>
        <h2>{t.excluded}</h2>
        <ul className="excluded" {...zone("off")}>
          {excluded.map((k, i) => item(k, i, true))}
          {!excluded.length && <li>{t.excludeHint}</li>}
        </ul>
      </section>
      {editing && (
        <Resources
          studio={studio}
          initial={editing}
          close={() => {
            edit(undefined)
            changed()
          }}
        />
      )}
    </>
  )
}

export function Batch({
  studio,
  profile,
  family,
  close,
  applied,
  write,
}: {
  studio: Studio
  profile: Profile
  family: string
  close: () => void
  applied: () => void
  write: (chosen: Record<string, Rule>) => void
}) {
  const { tags, local, packs } = studio
  const t = studio.t.organize
  const [choices, choose] = useState<Record<string, string>>({})
  const assignments = studio.forProfile(profile)
  const rows = profile.characters.flatMap((c, i) => {
    const ids = assignments[c.id] ?? []
    const hits = matchingRules(ids, local.priority, packs, tags)
    if (!hits.length) return []
    const rule = hits.length === 1 ? hits[0] : hits.find((r) => r.tag === choices[c.id])
    return [
      {
        id: c.id,
        values: labelText(
          c.name,
          ids.flatMap((id) => tags.get(id) ?? []),
        ),
        name: c.name ?? studio.t.editor.fallback(i + 1),
        hits,
        rule,
      },
    ]
  })
  function sourceName(index: number, tag: string) {
    const kind = tags.get(tag)?.kind
    const resource = kind && kind !== "spec" && studio.shelves[kind].items[index]
    return resource && (resource.single ? t.single : studio.name(resource, index))
  }
  function apply() {
    const images: Record<string, string> = {}
    for (const row of rows) {
      if (!row.rule) return
      images[row.id] = row.rule.image
    }
    studio.apply(profile.key, images)
    applied()
  }
  return (
    <Modal studio={studio} title={t.preview} wide close={close}>
      <div className="batch-layout">
        <div className="batch-picks">
          <h3>
            {family} <small>{t.matched(rows.length, profile.characters.length)}</small>
          </h3>
          <div className="matches">
            {rows.map(({ id, name, hits, rule, values }) => (
              <div key={id}>
                {rule ? (
                  <div className="batch-photo">
                    <img alt="" src={rule.image} />
                    <LabelLayer settings={local.labels} values={values} />
                  </div>
                ) : (
                  <div className="blank" />
                )}
                <span>{name}</span>
                {hits.length === 1 && rule ? (
                  <div className="origin">
                    <strong>
                      {[tags.get(rule.tag)?.title, tags.get(rule.tag)?.compact]
                        .filter(Boolean)
                        .join(" ")}
                    </strong>
                    <small>{rule.source !== undefined && sourceName(rule.source, rule.tag)}</small>
                  </div>
                ) : (
                  <select
                    aria-label={name}
                    className="conflict"
                    value={rule?.tag ?? ""}
                    onChange={(e) => choose({ ...choices, [id]: e.target.value })}
                  >
                    <option value="">{t.conflict}</option>
                    {hits.map((r) => (
                      <option value={r.tag} key={r.tag}>
                        {tags.get(r.tag)?.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
        <Priority studio={studio} changed={() => choose({})} />
      </div>
      <div className="actions">
        <button type="button" onClick={close}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="primary confirm-batch"
          disabled={!rows.length || rows.some((row) => !row.rule)}
          onClick={apply}
        >
          {t.apply}
        </button>
        <button
          type="button"
          className="secondary write-game"
          disabled={!rows.length || rows.some((row) => !row.rule || !profile.history?.[row.id])}
          onClick={() =>
            write(Object.fromEntries(rows.flatMap((row) => (row.rule ? [[row.id, row.rule]] : []))))
          }
        >
          {studio.t.sync.apply}
        </button>
      </div>
    </Modal>
  )
}
