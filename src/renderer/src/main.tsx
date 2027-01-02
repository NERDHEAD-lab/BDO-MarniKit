import type { Messages } from "@marnikit/i18n"
import {
  addFiles,
  type Character,
  fileTitle,
  imageTypes,
  keyOf,
  labelText,
  maxBytes,
  maxItems,
  type Profile,
  type Tag,
} from "@marnikit/portraits"
import {
  Check,
  Download,
  ImageOff,
  ImagePlus,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import spirit from "../../../assets/icons/MarniKit.png"
import { Batch } from "./batch"
import { BossCalendar } from "./boss-calendar"
import { TagOptions } from "./boss-categories"
import { BossIcons } from "./boss-pack"
import { Inspector } from "./inspector"
import { LabelButton, LabelDialog, LabelLayer, savePortrait } from "./portrait-labels"
import { usePortraitSync } from "./portrait-sync"
import { Presets } from "./presets"
import { AppSettings, useLanguage } from "./settings"
import { Sidebar, useSidebar } from "./sidebar"
import { useLibrary } from "./useLibrary"
import { WindowHeader } from "./window-header"
import { useWorkspace } from "./workspace"
import "./style.css"
import "./editor.css"
import "./portrait-labels.css"
import "./window-header.css"

interface Tile {
  key: string
  title: string
  character?: Character
  file?: File
  replacement?: string
}

function TagLine({ values }: { values: Tag[] }) {
  const order = ["class", "boss", "spec", "custom"]
  const labels = values.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  const visible = labels.slice(0, 2)
  if (!visible.length) return null
  return (
    <span
      className="card-tags"
      title={labels.map((v) => [v.title, v.period].filter(Boolean).join(" ")).join(", ")}
    >
      {visible.map((tag) => (
        <span key={tag.id} data-kind={tag.kind}>
          {tag.title} {tag.compact}
        </span>
      ))}
      {labels.length > visible.length && <small> +{labels.length - visible.length}</small>}
    </span>
  )
}

function Portrait({
  tile,
  text,
  readImage,
  onReady,
}: {
  tile: Tile
  text: Messages["editor"]
  onReady?: (ready: boolean) => void
  readImage: (id: string) => Promise<Blob | null>
}) {
  const [url, setUrl] = useState("")
  const [invalid, setInvalid] = useState<string>()
  const [loaded, setLoaded] = useState("")
  const src = tile.replacement ?? url
  useLayoutEffect(() => {
    onReady?.(Boolean(src) && src === loaded && invalid !== src)
  }, [onReady, src, invalid, loaded])
  const { file, character } = tile
  useEffect(() => {
    let active = true
    let src = ""
    function show(blob: Blob | null) {
      if (!active) return
      if (!blob) {
        setInvalid("")
        return
      }
      src = URL.createObjectURL(blob)
      setUrl(src)
    }
    if (tile.replacement) return
    if (file) show(file)
    else if (character?.hasPortrait) void readImage(character.id).then(show)
    return () => {
      active = false
      if (src) URL.revokeObjectURL(src)
    }
  }, [file, character, readImage, tile.replacement])
  if (invalid === src)
    return (
      <span className="failure">
        <ImageOff />
        {text.loadFailed}
      </span>
    )
  return (
    src && (
      <img
        alt=""
        draggable={false}
        src={src}
        onLoad={onReady ? () => setLoaded(src) : undefined}
        onError={() => setInvalid(src)}
      />
    )
  )
}

function App() {
  const lang = useLanguage()
  const [preferences, setPreferences] = useState(window.desktop.initial)
  const { sidebar, editor: t } = lang.t
  const { collapsed, toggle } = useSidebar()
  const mb = maxBytes / 1024 / 1024
  const familyName = (p: Profile) => p.family ?? sidebar.family(profiles.indexOf(p) + 1)
  const { snapshot, busy, failed, readImage, imageCache, reload } = useLibrary()
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [source, setSource] = useState<string>()
  const [selections, setSelections] = useState<Record<string, string>>({})
  const [skipped, setSkipped] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [label, setLabel] = useState(true)

  const studio = useWorkspace(lang.t)
  const u = lang.t.organize
  const [editingLabels, editLabels] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const [canSave, setCanSave] = useState(false)
  const [batch, openBatch] = useState(false)
  const [page, navigate] = useState<"editor" | "presets" | "calendar">("editor")
  const manager = page === "presets"
  const presetLink = useRef<HTMLButtonElement>(null)
  const previousPage = useRef(page)
  useLayoutEffect(() => {
    if (
      page === "presets" ||
      (previousPage.current === "presets" && document.activeElement === document.body)
    ) {
      presetLink.current?.focus({ preventScroll: true })
    }
    previousPage.current = page
  }, [page])
  const [search, query] = useState("")
  const [filter, choose] = useState("")
  const clear = () => {
    query("")
    choose("")
  }
  function switchTo(key: string) {
    setSource(key)
    navigate("editor")
    clear()
  }
  const profiles = snapshot?.profiles ?? []
  const current =
    source === "files"
      ? undefined
      : (profiles.find((p) => p.key === (source ?? preferences.family)) ?? profiles[0])
  const section = current?.key ?? "files"
  const assignments = current ? studio.forProfile(current) : {}
  const groups = studio.local.groups
  useEffect(() => {
    if (filter.startsWith("group:") && !groups.some((g) => g.id === filter)) choose("")
  }, [groups, filter])
  const applied = studio.previews[section]
  const labels = (id: string) => (assignments[id] ?? []).flatMap((v) => studio.tags.get(v) ?? [])
  const all: Tile[] = current
    ? current.characters.map((c, index) => ({
        key: c.id,
        title: c.name ?? t.fallback(index + 1),
        character: c,
        replacement: applied?.current[c.id],
      }))
    : files.map((file) => ({ key: keyOf(file), title: fileTitle(file.name), file }))
  const tiles = current
    ? all.filter((tile) => {
        const tags = labels(tile.key)
        return (
          (!filter ||
            (filter === "-"
              ? !tags.length
              : tags.some((tag) => tag.id === filter || tag.group?.id === filter))) &&
          [tile.title, ...tags.map((tag) => tag.title)].some((value) =>
            value.toLowerCase().includes(search.trim().toLowerCase()),
          )
        )
      })
    : all
  const selected = tiles.find((t) => t.key === selections[section]) ?? tiles[0]
  const values = (tile: Tile) => labelText(tile.character?.name ?? null, labels(tile.key))
  const isFirstLoad = !studio.ready || (busy && !snapshot && !files.length)
  const revision = snapshot?.revision ?? 0
  const sync = usePortraitSync(
    studio,
    current,
    current ? familyName(current) : "",
    revision,
    reload,
    () => {
      clear()
      navigate("editor")
      openBatch(false)
    },
    () => navigate("presets"),
    preferences,
  )
  useLayoutEffect(() => {
    let previous: boolean | undefined
    const notify = () => {
      const editing = !!document.querySelector("dialog[open]:not(.settings)")
      if (editing !== previous) window.desktop.busy(sync.busy || studio.saving, editing)
      previous = editing
    }
    const observer = new MutationObserver(notify)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    })
    notify()
    return () => observer.disconnect()
  }, [sync.busy, studio.saving])

  function load(list: FileList | null) {
    if (!list?.length) return
    const result = addFiles(files, Array.from(list))
    if (result.files.length > files.length) {
      setSource("files")
      const first = result.files[files.length]
      if (first) setSelections((prev) => ({ ...prev, files: keyOf(first) }))
    }
    setFiles(result.files)
    setSkipped(result.skipped)
  }
  function remove(file: File) {
    const next = files.filter((item) => item !== file)
    const following = next[Math.min(files.indexOf(file), next.length - 1)]
    setSelections((prev) => ({ ...prev, files: following ? keyOf(following) : "" }))
    setFiles(next)
    setSkipped(0)
  }
  const pick = () => input.current?.click()
  return (
    <div className="studio" data-collapsed={collapsed}>
      <WindowHeader t={lang.t} collapsed={collapsed} toggle={toggle} />
      <Sidebar
        t={lang.t}
        collapsed={collapsed}
        calendar={page === "calendar"}
        profiles={profiles}
        section={section}
        familyName={familyName}
        fileCount={files.length}
        onEditor={() => {
          navigate("editor")
          if (!manager) clear()
        }}
        onCalendar={() => {
          setDragging(false)
          navigate("calendar")
        }}
        onSource={(key) => {
          if (manager && key !== "files") {
            if (key !== section) clear()
            setSource(key)
          } else switchTo(key)
        }}
      >
        <AppSettings
          {...lang}
          preferences={preferences}
          saved={(p) => {
            if (p.family !== preferences.family) switchTo(p.family || profiles[0]?.key || "files")
            setPreferences(p)
          }}
          profiles={profiles}
          manage={current && studio.ready && !sync.busy ? sync.openBackups : undefined}
          imageCache={imageCache}
          blocked={studio.saving || sync.busy}
        />
      </Sidebar>
      <main
        onDragOver={(event) => {
          event.preventDefault()
          if (page === "editor") setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (page === "editor") load(event.dataTransfer.files)
        }}
        className={dragging && page === "editor" ? "dragging" : ""}
        aria-busy={page !== "calendar" && busy}
      >
        {studio.failed && (
          <div className="notice" role="alert">
            {u.failed}
          </div>
        )}
        {page === "calendar" ? (
          <BossIcons.Provider value={studio.bossIcons}>
            <BossCalendar t={lang.t} list={studio.bossCatalog} />
          </BossIcons.Provider>
        ) : manager ? (
          <Presets
            backRef={presetLink}
            onBack={() => navigate("editor")}
            studio={studio}
            files={files}
            editLabels={() => editLabels(true)}
            batch={current ? () => openBatch(true) : undefined}
          />
        ) : (
          <>
            <input
              hidden
              ref={input}
              type="file"
              multiple
              accept={imageTypes.join(",")}
              onChange={(event) => {
                load(event.target.files)
                event.target.value = ""
              }}
            />
            <header className="page-header">
              <h1>{sidebar.editor}</h1>
              {!isFirstLoad && (
                <span className="count">
                  {current ? t.characters(all.length) : t.files(files.length)}
                </span>
              )}
              {current && applied?.previous && (
                <button
                  type="button"
                  className="secondary undo"
                  title={u.undo}
                  aria-label={u.undo}
                  onClick={() => studio.undo(section)}
                >
                  <Undo2 />
                  <span>{u.undo}</span>
                </button>
              )}
              {current && applied && Object.keys(applied.current).length > 0 && (
                <button
                  className="text-action originals"
                  type="button"
                  onClick={() => studio.apply(section, {})}
                >
                  {u.original}
                </button>
              )}
              <button
                ref={presetLink}
                className="secondary to-presets"
                type="button"
                disabled={isFirstLoad}
                onClick={() => navigate("presets")}
                aria-label={u.manager}
                title={u.manager}
              >
                <Layers />
                <span>{u.manager}</span>
              </button>
              <LabelButton studio={studio} open={() => editLabels(true)} />
              {current && sync.button}
              {current && (
                <button
                  className="secondary batch"
                  disabled={isFirstLoad || busy}
                  type="button"
                  onClick={() => openBatch(true)}
                >
                  {u.batch}
                </button>
              )}
              <button
                type="button"
                className="reload"
                onClick={() => {
                  if (current) setSource(current.key)
                  void reload()
                }}
                disabled={busy}
                aria-label={t.refreshTitle}
                title={t.refreshTitle}
              >
                <RefreshCw />
                {busy ? t.busy : t.refresh}
              </button>
              <button
                type="button"
                className="primary add-images"
                aria-label={t.add}
                title={t.add}
                onClick={pick}
              >
                <ImagePlus />
                <span>{t.add}</span>
              </button>
            </header>
            {skipped > 0 && (
              <div className="notice" role="status">
                {t.skipped(skipped, maxItems, mb)}
                <button type="button" onClick={() => setSkipped(0)} aria-label={t.dismiss}>
                  <X />
                </button>
              </div>
            )}
            {failed || snapshot?.partial ? (
              <div role="status" className="notice">
                {t.partial}
              </div>
            ) : null}
            {isFirstLoad ? (
              <div className="loading" role="status">
                {t.loading}
              </div>
            ) : current || selected ? (
              <div className="library">
                <div className="roster">
                  {current && (
                    <div className="filters">
                      <label className="find">
                        <Search />
                        <input
                          type="search"
                          value={search}
                          placeholder={u.search}
                          aria-label={u.search}
                          onChange={(e) => query(e.target.value)}
                        />
                      </label>
                      <select
                        value={filter}
                        className="tag-filter"
                        aria-label={u.filter}
                        onChange={(e) => choose(e.target.value)}
                      >
                        <option value="">{u.all}</option>
                        <option value="-">{u.untagged}</option>
                        {!!groups.length && (
                          <optgroup label={lang.t.portrait.category}>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {(["custom", "boss", "spec", "class"] as const).map((k) => {
                          const used = Array.from(studio.tags.values()).filter(
                            (tag) =>
                              tag.kind === k &&
                              (filter === tag.id ||
                                all.some((tile) => assignments[tile.key]?.includes(tag.id))),
                          )
                          if (!used.length) return null
                          const options = <TagOptions key={k} t={lang.t} tags={used} />
                          return k === "boss" ||
                            (k === "custom" && used.some((tag) => tag.group)) ? (
                            options
                          ) : (
                            <optgroup key={k} label={u[k]}>
                              {options}
                            </optgroup>
                          )
                        })}
                      </select>
                      {(filter || search) && (
                        <button
                          type="button"
                          className="clear-filter"
                          aria-label={u.clear}
                          title={u.clear}
                          onClick={clear}
                        >
                          <X />
                        </button>
                      )}
                    </div>
                  )}
                  {!selected && (
                    <div className="nothing">
                      {u.noResults}
                      <button type="button" className="text-action" onClick={clear}>
                        {u.clear}
                      </button>
                    </div>
                  )}
                  <div className="grid" key={section}>
                    {tiles.map((tile) => (
                      <button
                        type="button"
                        className="card"
                        key={tile.key}
                        aria-pressed={tile === selected}
                        onClick={() => setSelections((prev) => ({ ...prev, [section]: tile.key }))}
                        title={tile.file?.name ?? tile.title}
                      >
                        <span className="frame">
                          <Portrait
                            key={`${revision}:${!!tile.replacement}`}
                            tile={tile}
                            text={t}
                            readImage={readImage}
                          />
                          {tile.character && (
                            <LabelLayer settings={studio.local.labels} values={values(tile)} />
                          )}
                          {tile === selected && <Check />}
                        </span>
                        <span className="filename">{tile.title}</span>
                        {tile.character && <TagLine values={labels(tile.key)} />}
                      </button>
                    ))}
                  </div>
                </div>
                {selected && (
                  <section
                    key={`${section}:${selected.key}`}
                    className={`inspector${current ? " for-character" : ""}`}
                    aria-label={t.preview}
                  >
                    <h2>{t.preview}</h2>
                    <div ref={frame} className="frame large">
                      <Portrait
                        key={`${section}:${selected.key}:${revision}:${!!selected.replacement}`}
                        tile={selected}
                        onReady={setCanSave}
                        text={t}
                        readImage={readImage}
                      />
                      {current ? (
                        <LabelLayer settings={studio.local.labels} values={values(selected)} />
                      ) : (
                        label && <strong>{selected.title}</strong>
                      )}
                    </div>
                    {selected.character && current && (
                      <div className="identity">
                        <h3>{selected.title}</h3>
                        <button
                          type="button"
                          className="save-portrait"
                          disabled={!canSave}
                          title={lang.t.portrait.save}
                          aria-label={lang.t.portrait.save}
                          onClick={() => savePortrait(frame.current, selected.title)}
                        >
                          <Download />
                        </button>
                        <span>{t.position(familyName(current), selected.character.order)}</span>
                      </div>
                    )}
                    {current && selected.character ? (
                      <Inspector studio={studio} profile={current} character={selected.character} />
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          checked={label}
                          onChange={(e) => setLabel(e.target.checked)}
                        />
                        {t.showFile}
                      </label>
                    )}
                    {selected.file && (
                      <button
                        className="remove"
                        type="button"
                        onClick={() => selected.file && remove(selected.file)}
                      >
                        <Trash2 />
                        {t.remove}
                      </button>
                    )}
                  </section>
                )}
              </div>
            ) : (
              <button type="button" className="empty" onClick={pick}>
                <span className="illustration" aria-hidden="true">
                  <span className="plate">
                    <img width="96" src={spirit} alt="" />
                  </span>
                </span>
                <strong>{t.drop}</strong>
                <span>{t.choose}</span>
                <small>{t.formats(mb)}</small>
              </button>
            )}
          </>
        )}
        {editingLabels && (
          <LabelDialog
            studio={studio}
            close={() => editLabels(false)}
            selected={
              page === "editor" && selected?.character
                ? {
                    id: selected.key,
                    values: values(selected),
                    photo: <Portrait tile={selected} text={t} readImage={readImage} />,
                  }
                : undefined
            }
          />
        )}
        {sync.modal}
        {sync.toast}
        {batch && current && (
          <Batch
            studio={studio}
            profile={current}
            family={familyName(current)}
            write={(chosen) => {
              openBatch(false)
              sync.apply(chosen)
            }}
            close={() => openBatch(false)}
            applied={() => {
              clear()
              navigate("editor")
              openBatch(false)
            }}
          />
        )}
      </main>
    </div>
  )
}

const root = document.getElementById("root")
if (root) createRoot(root).render(<App />)
