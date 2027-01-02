import {
  authorLinks,
  imageTypes,
  type Kind,
  portraitPNG,
  type Resource,
  reorder,
  resourceKinds,
  share,
} from "@marnikit/portraits"
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react"
import { useRef, useState } from "react"
import { LinkChips } from "./author-links"
import { CategorizedRules, TagOptions } from "./boss-categories"
import { tagDetail } from "./boss-pack"
import { Composer, downloadPack } from "./composer"
import { Modal, NewTag } from "./inspector"
import type { Studio } from "./workspace"
import "./resources.css"

export function Resources({
  studio,
  initial,
  close,
}: {
  studio: Studio
  initial: Kind
  close: () => void
}) {
  const t = studio.t.organize
  const [kind, changeKind] = useState(initial)
  const [expanded, expand] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState("")
  const [target, select] = useState<string>()
  const [adding, add] = useState(false)
  const [deleting, erase] = useState<number>()
  const [editing, edit] = useState<number | "new">()
  const [drag, grab] = useState<number>()
  const [over, hover] = useState<number>()
  const pack = useRef<HTMLInputElement>(null)
  const picture = useRef<HTMLInputElement>(null)
  const shelf = studio.shelves[kind]
  const entries = shelf.items.flatMap((p, i) => (p.rules.length ? [{ p, i }] : []))
  const results = studio.packs[kind].rules
  const label = (id: string) => studio.tags.get(id)?.title ?? id
  const detail = (id: string) => {
    const tag = studio.tags.get(id)
    return tag ? tagDetail(tag, studio.t) : id
  }
  const inactive = (id: string) => {
    const state = studio.tags.get(id)?.state
    return state === "retired" || state === "ended"
  }
  const compare = (a: string, b: string) =>
    label(a).localeCompare(label(b), document.documentElement.lang)
  function reset(k: Kind) {
    changeKind(k)
    expand([])
    select(undefined)
    fail("")
    grab(undefined)
    hover(undefined)
  }
  function move(from: number, to: number) {
    const next = reorder(shelf, from, to)
    expand(
      expanded.map((i) => {
        const p = shelf.items[i]
        return p ? next.items.indexOf(p) : -1
      }),
    )
    studio.setShelf(kind, next)
    grab(undefined)
    hover(undefined)
  }
  function patch(index: number, change: Partial<Resource>) {
    studio.setShelf(kind, {
      ...shelf,
      items: shelf.items.map((p, i) => (i === index ? { ...p, ...change } : p)),
    })
  }
  async function load(file: File | undefined, tag?: string) {
    if (!file || busy || tag === "") return
    setBusy(true)
    fail("")
    try {
      if (tag) {
        const image = await portraitPNG(file)
        studio.addSingle(kind, tag, image, file.name)
        expand(expanded.map((i) => i + 1))
        select(undefined)
      } else {
        const imported = await studio.decode(file)
        const { preset } = imported
        if (!preset.rules.length) throw Error("empty")
        reset(preset.kind)
        studio.importPack(imported)
      }
    } catch {
      fail(tag ? t.error : t.badPack)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      studio={studio}
      title={t.resources}
      wide
      close={() => {
        if (!busy) close()
      }}
    >
      <fieldset className="resource-manager" disabled={busy}>
        <div className="pack-types">
          {resourceKinds.map((k) => (
            <button type="button" key={k} aria-pressed={k === kind} onClick={() => reset(k)}>
              {t[k]}
            </button>
          ))}
          <button className="compose" type="button" onClick={() => edit("new")}>
            <Plus />
            {t.compose}
          </button>
          <button type="button" className="read-pack" onClick={() => pack.current?.click()}>
            <Download />
            {t.importPack}
          </button>
          <button
            type="button"
            className="add-single"
            aria-expanded={target !== undefined}
            onClick={() => {
              fail("")
              select(target === undefined ? "" : undefined)
            }}
          >
            <ImagePlus />
            {t.addSingle}
          </button>
        </div>
        <input
          ref={pack}
          type="file"
          hidden
          className="resource-file"
          accept=".zip,application/zip"
          onChange={(e) => {
            void load(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <input
          ref={picture}
          type="file"
          hidden
          className="single-file"
          accept={imageTypes.join(",")}
          onChange={(e) => {
            if (target) void load(e.target.files?.[0], target)
            e.target.value = ""
          }}
        />
        {target !== undefined && (
          <fieldset
            aria-label={t.addSingle}
            className="linker single-link"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              void load(e.dataTransfer.files[0], target)
            }}
          >
            <select
              className="single-tag"
              aria-label={t.choose}
              value={target}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">{t.choose}</option>
              <TagOptions t={studio.t} tags={studio.options(kind)} />
            </select>
            {kind !== "specClass" && (
              <button type="button" className="secondary" onClick={() => add(true)}>
                <Plus />
                {t.addTag}
              </button>
            )}
            <button
              type="button"
              className="secondary"
              disabled={!target}
              onClick={() => picture.current?.click()}
            >
              <ImagePlus />
              {t.connect}
            </button>
          </fieldset>
        )}
        {busy && <p role="status">{t.loading}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="resource-columns">
          <section>
            <h3>{t.order}</h3>
            <ol className="resources" key={kind}>
              {!entries.length && <li className="nothing">{t.noResources}</li>}
              {entries.map(({ p, i }, pos) => {
                const open = expanded.includes(i)
                const muted = p.muted?.filter((id) => p.rules.some((rule) => rule.tag === id)) ?? []
                const single = p.single ? p.rules[0] : undefined
                const name = studio.name(p, i)
                const details = p.info
                const comment = details?.comment?.trim()
                const hasDetails =
                  details && (details.author || comment || authorLinks(details).length > 0)
                const prev = entries[pos - 1]?.i
                const next = entries[pos + 1]?.i
                return (
                  <li
                    key={i}
                    className="resource"
                    data-over={i === over}
                    data-off={!!p.disabled}
                    onDragOver={(e) => {
                      if (drag === undefined) return
                      e.preventDefault()
                      e.stopPropagation()
                      hover(i)
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (drag !== undefined) move(drag, i)
                    }}
                  >
                    <fieldset
                      aria-label={name}
                      className="resource-head"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", String(i))
                        e.dataTransfer.effectAllowed = "move"
                        grab(i)
                      }}
                      onDragEnd={() => {
                        grab(undefined)
                        hover(undefined)
                      }}
                    >
                      <GripVertical />
                      <b>{pos + 1}</b>
                      <input
                        type="checkbox"
                        className="enable-resource"
                        aria-label={`${name} ${t.enable}`}
                        checked={!p.disabled}
                        onChange={(e) => patch(i, { disabled: !e.target.checked })}
                      />
                      {single ? (
                        <div className="individual">
                          <img src={single.image} alt="" draggable={false} />
                          <strong>{label(single.tag)}</strong>
                          <small title={name}>{name}</small>
                        </div>
                      ) : (
                        <button
                          className="expand-resource"
                          type="button"
                          aria-expanded={open}
                          onClick={() =>
                            expand(open ? expanded.filter((v) => v !== i) : [...expanded, i])
                          }
                        >
                          <ChevronRight />
                          <span className="pack-title">
                            <strong title={name}>{name}</strong>
                            {details?.version && (
                              <small title={details.version}>({details.version})</small>
                            )}
                          </span>
                        </button>
                      )}
                      {!single && (
                        <>
                          <button
                            type="button"
                            className="edit-pack"
                            disabled={p.builtin}
                            aria-label={t.editPack}
                            title={t.editPack}
                            onClick={() => edit(i)}
                          >
                            <Pencil />
                          </button>
                          <button
                            type="button"
                            className="download-pack"
                            aria-label={t.export}
                            title={t.export}
                            onClick={() => {
                              try {
                                void downloadPack(
                                  share({ ...p, name }, studio.local.extra),
                                  t[kind],
                                  name,
                                ).catch(() => fail(t.badPack))
                              } catch {
                                fail(t.badPack)
                              }
                            }}
                          >
                            <Upload />
                          </button>
                        </>
                      )}
                      {single && (
                        <button
                          type="button"
                          className="remove-single"
                          title={t.removeSingle}
                          aria-label={t.removeSingle}
                          onClick={() => erase(i)}
                        >
                          <Trash2 />
                        </button>
                      )}
                      <button
                        type="button"
                        className="move-up"
                        aria-label={t.up}
                        title={t.up}
                        disabled={prev === undefined}
                        onClick={() => {
                          if (prev !== undefined) move(i, prev)
                        }}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        type="button"
                        className="move-down"
                        aria-label={t.down}
                        title={t.down}
                        disabled={next === undefined}
                        onClick={() => {
                          if (next !== undefined) move(i, next)
                        }}
                      >
                        <ArrowDown />
                      </button>
                    </fieldset>
                    {open && !single && (
                      <div className="resource-tags">
                        {hasDetails && (
                          <div className="resource-info">
                            {details.author && (
                              <div className="pack-byline">
                                {t.author}: <strong>{details.author}</strong>
                              </div>
                            )}
                            <LinkChips info={details} t={t} />
                            {comment && (
                              <div className="pack-comment">
                                <h4>{t.comment}</h4>
                                <p>{comment}</p>
                              </div>
                            )}
                          </div>
                        )}
                        <div className="switches">
                          <h4>
                            {t.supportedTags}
                            <small
                              title={t.enabledTags(p.rules.length - muted.length, p.rules.length)}
                            >
                              {p.rules.length - muted.length} / {p.rules.length}
                            </small>
                          </h4>
                          <button
                            type="button"
                            className="text-action enable-all"
                            disabled={!muted.length}
                            onClick={() => patch(i, { muted: [] })}
                          >
                            {t.enableAll}
                          </button>
                          <button
                            type="button"
                            className="text-action disable-all"
                            disabled={muted.length === p.rules.length}
                            onClick={() => patch(i, { muted: p.rules.map((r) => r.tag) })}
                          >
                            {t.disableAll}
                          </button>
                        </div>
                        <CategorizedRules
                          t={studio.t}
                          tags={studio.tags}
                          className="resource-rule-grid"
                          rules={[...p.rules].sort((a, b) => compare(a.tag, b.tag))}
                        >
                          {(r) => (
                            <label
                              key={r.tag}
                              title={detail(r.tag)}
                              data-inactive={inactive(r.tag)}
                            >
                              <img src={r.image} alt="" draggable={false} />
                              <span>
                                {label(r.tag)}
                                {(studio.tags.get(r.tag)?.compact || inactive(r.tag)) && (
                                  <small className="event-dates">
                                    {studio.tags.get(r.tag)?.compact}{" "}
                                    {inactive(r.tag) ? studio.t.bosses.ended : ""}
                                  </small>
                                )}
                              </span>
                              <input
                                type="checkbox"
                                data-rule={r.tag}
                                checked={!muted.includes(r.tag)}
                                onChange={(e) =>
                                  patch(i, {
                                    muted: e.target.checked
                                      ? muted.filter((tag) => tag !== r.tag)
                                      : [...muted, r.tag],
                                  })
                                }
                              />
                            </label>
                          )}
                        </CategorizedRules>
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>
          <section>
            <h3>
              {t.result} <small>{results.length}</small>
            </h3>
            <div className="winners">
              {!results.length && <div className="nothing">{t.noActive}</div>}
              {[...results]
                .sort((a, b) => compare(a.tag, b.tag))
                .map((r) => {
                  const source = r.source === undefined ? undefined : shelf.items[r.source]
                  if (!source) return null
                  return (
                    <div key={r.tag} data-winner={r.tag}>
                      <img src={r.image} alt="" />
                      <div>
                        <strong title={detail(r.tag)}>
                          {label(r.tag)} {studio.tags.get(r.tag)?.compact}
                        </strong>
                        <small title={source.name}>
                          {source.single ? t.single : studio.name(source, r.source ?? 0)}
                        </small>
                      </div>
                    </div>
                  )
                })}
            </div>
          </section>
        </div>
      </fieldset>
      {editing !== undefined && (
        <Composer
          studio={studio}
          kind={kind}
          original={editing === "new" ? undefined : shelf.items[editing]}
          initialName={
            editing === "new" ? "" : shelf.items[editing]?.name || `${t.initial} ${editing + 1}`
          }
          close={() => edit(undefined)}
          save={(preset) => {
            if (editing === "new") {
              studio.append(preset)
              reset(kind)
            } else {
              const muted = shelf.items[editing]?.muted?.filter((tag) =>
                preset.rules.some((r) => r.tag === tag),
              )
              patch(editing, { ...preset, muted })
            }
            edit(undefined)
          }}
        />
      )}
      {adding && (
        <NewTag
          studio={studio}
          kind={kind}
          fixed
          close={() => add(false)}
          done={(tag) => select(tag.id)}
        />
      )}
      {deleting !== undefined && (
        <Modal studio={studio} title={t.removeSingle} close={() => erase(undefined)}>
          <p>{t.confirmSingle}</p>
          <div className="actions">
            <button type="button" onClick={() => erase(undefined)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                studio.removeResource(kind, deleting)
                expand([])
                erase(undefined)
              }}
            >
              {t.removeSingle}
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  )
}
