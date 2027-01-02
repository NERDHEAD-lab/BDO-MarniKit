import {
  imageTypes,
  type Kind,
  type Preset,
  portraitPNG,
  resourceKinds,
  share,
  validTitle,
} from "@marnikit/portraits"
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { type DragEvent, type Ref, useLayoutEffect, useRef, useState } from "react"
import { CategorizedRules, TagOptions } from "./boss-categories"
import { tagDetail, tagLabel } from "./boss-pack"
import { downloadPack } from "./composer"
import { Modal, NewTag } from "./inspector"
import { LabelButton } from "./portrait-labels"
import { Resources } from "./resources"
import type { Studio } from "./workspace"
export function Presets({
  backRef,
  onBack,
  studio,
  batch,
  editLabels,
  files,
}: {
  backRef: Ref<HTMLButtonElement>
  onBack: () => void
  studio: Studio
  batch?: () => void
  editLabels: () => void
  files: File[]
}) {
  const [kind, changeKind] = useState<Kind>("boss")
  const { tags, setPreset, name } = studio
  const shelf = studio.shelves[kind]
  const preset = shelf.items[shelf.index] ?? { kind, name: "", rules: [] }
  function showKind(k: Kind) {
    choose("")
    changeKind(k)
    select("")
    rename(false)
    fail("")
  }
  const t = studio.t.organize
  const active = useRef(true)
  useLayoutEffect(
    () => () => {
      active.current = false
    },
    [],
  )
  const [editing, rename] = useState(false)
  const [selected, select] = useState("")
  const [modal, setModal] = useState<"add" | "erase" | "resources">()
  const [error, fail] = useState("")
  const [busy, working] = useState(false)
  const [target, choose] = useState("")
  const picture = useRef<HTMLInputElement>(null)
  const openFile = useRef<HTMLInputElement>(null)
  const displayed = { ...preset, name: name(preset, shelf.index) }
  function switchPreset(index: number) {
    choose("")
    rename(false)
    studio.pick(kind, index)
    select("")
    fail("")
  }
  function update(next: Preset) {
    try {
      share({ ...next, name: displayed.name }, studio.local.extra)
      setPreset(next)
      fail("")
    } catch {
      fail(t.badPack)
    }
  }
  async function connect(file: File | undefined, tag: string) {
    if (preset.builtin || !file || !tag || busy) return
    working(true)
    try {
      const image = await portraitPNG(file)
      if (!active.current) return
      const found = preset.rules.some((r) => r.tag === tag)
      const rules = found
        ? preset.rules.map((r) => (r.tag === tag ? { tag, image } : r))
        : [...preset.rules, { tag, image }]
      update({ ...preset, rules })
      select("")
    } catch {
      fail(t.error)
    } finally {
      working(false)
    }
  }
  async function read(file: File | undefined) {
    if (!file || busy) return
    working(true)
    try {
      const result = await studio.decode(file)
      if (!active.current) return
      showKind(result.preset.kind)
      studio.importPack(result)
      select("")
      fail("")
    } catch {
      fail(t.badPack)
    } finally {
      working(false)
    }
  }
  async function save() {
    working(true)
    try {
      await downloadPack(share(displayed, studio.local.extra), t[kind], displayed.name)
    } catch {
      fail(t.badPack)
    } finally {
      working(false)
    }
  }
  function link(tag: string) {
    choose(tag)
    picture.current?.click()
  }
  function drag(tag: string) {
    return {
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.includes("Files") && tag) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
      onDrop: (e: DragEvent) => {
        e.stopPropagation()
        e.preventDefault()
        void connect(e.dataTransfer.files[0], tag)
      },
    }
  }
  const dismiss = () => setModal(undefined)
  return (
    <div className="preset-page" aria-busy={busy}>
      <header className="page-header">
        <button
          ref={backRef}
          type="button"
          className="back-to-editor"
          aria-label={t.backToEditor}
          title={t.backToEditor}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" />
          <span>{studio.t.sidebar.editor}</span>
        </button>
        <ChevronRight className="preset-divider" aria-hidden="true" />
        <h1>{t.manager}</h1>
        <LabelButton studio={studio} open={editLabels} />
        <button
          type="button"
          className="reload import-pack"
          disabled={busy}
          onClick={() => openFile.current?.click()}
        >
          <Download />
          {t.import}
        </button>
        <button
          type="button"
          className="secondary export-pack"
          disabled={busy || !preset.rules.length}
          onClick={save}
        >
          <Upload />
          {t.export}
        </button>
        <button
          type="button"
          className="primary batch"
          disabled={busy || !batch}
          onClick={() => {
            showKind(kind)
            batch?.()
          }}
        >
          {t.batch}
        </button>
      </header>
      <input
        hidden
        type="file"
        className="pack-file"
        ref={openFile}
        accept=".zip,application/zip"
        onChange={(e) => {
          void read(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <input
        hidden
        type="file"
        className="link-file"
        ref={picture}
        accept={imageTypes.join(",")}
        onChange={(e) => {
          void connect(e.target.files?.[0], target)
          e.target.value = ""
        }}
      />
      {error && (
        <div className="notice" role="alert">
          {error}
          <button type="button" onClick={() => fail("")} aria-label={t.close}>
            <X />
          </button>
        </div>
      )}
      <fieldset className="preset-body" disabled={busy}>
        <section className="mapping">
          <div className="pack-types">
            {resourceKinds.map((k) => (
              <button
                key={k}
                type="button"
                data-pack={k}
                aria-pressed={kind === k}
                onClick={() => showKind(k)}
              >
                {t[k]}
              </button>
            ))}
            <button
              type="button"
              className="manage-resources"
              onClick={() => {
                showKind(kind)
                setModal("resources")
              }}
            >
              <Layers />
              {t.resources}
            </button>
          </div>
          <div className="shelf">
            {editing ? (
              <form
                className="rename"
                onSubmit={(e) => {
                  e.preventDefault()
                  const name = String(new FormData(e.currentTarget).get("title") ?? "").trim()
                  if (!validTitle(name)) {
                    fail(t.badTitle)
                    return
                  }
                  fail("")
                  if (name) {
                    setPreset({ ...preset, name })
                    rename(false)
                  }
                }}
              >
                <input
                  name="title"
                  type="text"
                  maxLength={40}
                  aria-label={t.name}
                  defaultValue={displayed.name}
                  required
                  onKeyDown={(e) => {
                    if (e.key === "Escape") rename(false)
                  }}
                />
                <button type="submit" className="secondary" aria-label={t.name}>
                  <Check />
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => rename(false)}
                  aria-label={t.cancel}
                >
                  <X />
                </button>
              </form>
            ) : (
              <>
                <select
                  className="shelf-pick"
                  aria-label={t.preset}
                  value={shelf.index}
                  onChange={(e) => switchPreset(Number(e.target.value))}
                >
                  {shelf.items.map(
                    (p, i) =>
                      !p.single && (
                        <option key={String(i) + p.name} value={i}>
                          {name(p, i)}
                        </option>
                      ),
                  )}
                </select>
                <button
                  className="secondary"
                  type="button"
                  disabled={preset.builtin}
                  title={t.name}
                  aria-label={t.name}
                  onClick={() => rename(true)}
                >
                  <Pencil />
                </button>
                <button
                  type="button"
                  className="secondary new-preset"
                  title={t.newPreset}
                  aria-label={t.newPreset}
                  onClick={() => {
                    studio.append({ kind, name: "", rules: [] })
                    rename(true)
                    select("")
                    fail("")
                  }}
                >
                  <Plus />
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={preset.builtin}
                  title={t.erase}
                  aria-label={t.erase}
                  onClick={() => setModal("erase")}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
          {!preset.builtin && (
            <div className="section-title">
              <h2>{t.mapping}</h2>
              {kind !== "specClass" && (
                <button type="button" className="text-action" onClick={() => setModal("add")}>
                  <Plus />
                  {t.addTag}
                </button>
              )}
            </div>
          )}
          {!preset.builtin && (
            <div className="linker" {...drag(selected)}>
              <select
                className="select-tag"
                aria-label={t.choose}
                value={selected}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">{t.choose}</option>
                <TagOptions
                  t={studio.t}
                  tags={studio
                    .options(kind)
                    .filter((it) => !preset.rules.some((r) => r.tag === it.id))}
                />
              </select>
              <button
                type="button"
                className="secondary connect"
                disabled={!selected}
                onClick={() => link(selected)}
              >
                <ImagePlus />
                {t.connect}
              </button>
            </div>
          )}
          {!preset.builtin && files.length > 0 && selected && (
            <select
              aria-label={studio.t.sidebar.imported}
              value=""
              onChange={(e) => {
                if (e.target.value) void connect(files[Number(e.target.value)], selected)
              }}
            >
              <option value="">{studio.t.sidebar.imported}</option>
              {files.map((f, i) => (
                <option key={f.name + f.size + f.lastModified} value={i}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          {!preset.rules.length && !preset.builtin && (
            <div className="nothing">
              <ImagePlus />
              {t.noImages}
            </div>
          )}
          <CategorizedRules
            key={kind + shelf.index + String(!!preset.builtin)}
            t={studio.t}
            tags={tags}
            rules={preset.rules}
            className={preset.builtin ? "links boss-gallery" : "links"}
          >
            {(r) => {
              const tag = tags.get(r.tag)
              if (!tag) return null
              if (preset.builtin)
                return (
                  <figure
                    key={r.tag}
                    className="rule"
                    data-state={tag.state}
                    title={tagDetail(tag, studio.t)}
                  >
                    <img src={r.image} alt={tag.title} />
                    <figcaption>{tag.title}</figcaption>
                    {tag.state && tag.state !== "permanent" && (
                      <small className="gallery-period">
                        {[tag.compact, studio.t.bosses[tag.state]].filter(Boolean).join(" ")}
                      </small>
                    )}
                  </figure>
                )
              return (
                <div className="rule" key={r.tag} {...drag(r.tag)}>
                  <button
                    className="thumb"
                    type="button"
                    title={t.replace}
                    onClick={() => link(r.tag)}
                  >
                    <img src={r.image} alt={t.replace} />
                  </button>
                  <div className="rule-title">
                    <strong title={tagDetail(tag, studio.t)}>{tagLabel(tag, studio.t)}</strong>
                  </div>
                  <button
                    type="button"
                    title={t.remove}
                    aria-label={t.remove}
                    onClick={() =>
                      setPreset({
                        ...preset,
                        rules: preset.rules.filter((row) => row.tag !== r.tag),
                      })
                    }
                  >
                    <X />
                  </button>
                </div>
              )
            }}
          </CategorizedRules>
        </section>
      </fieldset>
      {modal === "resources" && <Resources studio={studio} initial={kind} close={dismiss} />}
      {modal === "add" && (
        <NewTag studio={studio} kind={kind} fixed close={dismiss} done={(tag) => select(tag.id)} />
      )}
      {modal === "erase" && (
        <Modal studio={studio} title={t.erase} close={dismiss}>
          <p>{t.confirmErase}</p>
          <div className="actions">
            <button type="button" onClick={dismiss}>
              {t.cancel}
            </button>
            <button
              className="primary"
              type="button"
              onClick={() => {
                studio.removeResource(kind, shelf.index)
                select("")
                dismiss()
              }}
            >
              {t.erase}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
