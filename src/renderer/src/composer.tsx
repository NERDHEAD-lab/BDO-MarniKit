import {
  addLinks,
  authorLinks,
  type Crop,
  centered,
  fileTitle,
  imageTypes,
  infoLimits,
  type Kind,
  maxBytes,
  normalize,
  type PackInfo,
  type Preset,
  packInfo,
  packLimit,
  placement,
  pngBlob,
  pngSize,
  portraitPNG,
  share,
  validTitle,
  writePack,
} from "@marnikit/portraits"
import { ImagePlus, Plus, RotateCcw, Trash2, Upload } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { LinkChips } from "./author-links"
import { TagOptions } from "./boss-categories"
import { Modal, NewTag } from "./inspector"
import type { Studio } from "./workspace"
import "./composer.css"

export async function downloadPack(json: string, kind: string, name: string) {
  const a = document.createElement("a")
  const url = URL.createObjectURL(await writePack(json))
  a.href = url
  a.download = `${kind}-${name.replace(/[\\/:*?"<>|]/g, "_")}.marnikit.zip`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

type Entry = {
  key: string
  src: string
  tag: string
  file?: File
  w: number
  h: number
  crop: Crop
}
function framing(rect: ReturnType<typeof placement>) {
  return {
    width: `${rect.w * 100}%`,
    height: `${rect.h * 100}%`,
    top: `${rect.y * 100}%`,
    left: `${rect.x * 100}%`,
  }
}
export function Composer({
  studio,
  kind,
  original,
  initialName,
  save,
  close,
}: {
  studio: Studio
  kind: Kind
  original?: Preset
  initialName: string
  save: (preset: Preset) => void
  close: () => void
}) {
  const t = studio.t.organize
  const [name, rename] = useState(initialName)
  const [info, update] = useState<PackInfo>(original?.info ?? {})
  const [draft, setDraft] = useState("")
  const [linkError, invalid] = useState("")
  const linkInput = useRef<HTMLInputElement>(null)
  const [items, set] = useState<Entry[]>(
    () =>
      original?.rules.map((r) => ({
        key: r.tag,
        src: r.image,
        tag: r.tag,
        w: 624,
        h: 804,
        crop: centered,
      })) ?? [],
  )
  const [selected, pick] = useState(0)
  const [error, fail] = useState("")
  const [busy, work] = useState(false)
  const [dirty, change] = useState(false)
  const [adding, add] = useState(false)
  const [discard, confirm] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const replace = useRef<HTMLInputElement>(null)
  const urls = useRef(new Set<string>())
  const start = useRef<{ left: number; top: number; crop: Crop }>(undefined)
  const current = items[selected]
  const tags = studio.options(kind, current?.tag)
  const rect = current && placement(current.w, current.h, current.crop)
  const ready =
    items.length > 0 &&
    items.every((r) => r.tag) &&
    new Set(items.map((r) => r.tag)).size === items.length
  useEffect(() => {
    const active = urls.current
    return () => {
      for (const src of active) URL.revokeObjectURL(src)
    }
  }, [])
  function release(item: Entry | undefined) {
    if (item && urls.current.delete(item.src)) URL.revokeObjectURL(item.src)
  }
  function patch(part: Partial<Entry>) {
    change(true)
    fail("")
    set((old) => old.map((item, i) => (i === selected ? { ...item, ...part } : item)))
  }
  function remove() {
    release(current)
    set(items.filter((_, i) => i !== selected))
    pick(Math.max(0, Math.min(selected, items.length - 2)))
    change(true)
    fail("")
  }
  async function receive(list: File[], swap = false) {
    if (busy || !list.length) return
    if (!swap && items.length + list.length > 96) {
      fail(t.draftLimit)
      return
    }
    work(true)
    fail("")
    const next = [...items]
    for (const file of list) {
      try {
        if (!imageTypes.includes(file.type) || !file.size || file.size > maxBytes)
          throw Error("format")
        const bitmap = await createImageBitmap(file)
        const w = bitmap.width,
          h = bitmap.height
        bitmap.close()
        if (!w || !h || w * h > 32 * 1024 * 1024) throw Error("image")
        const src = URL.createObjectURL(file)
        urls.current.add(src)
        const tag = tags.find(
          (t) =>
            !t.lookupOnly &&
            normalize(t.title) === normalize(fileTitle(file.name)) &&
            !next.some((e) => e.tag === t.id),
        )?.id
        const entry = { key: src, src, file, w, h, tag: tag ?? "", crop: centered }
        if (swap && current) {
          release(current)
          next[selected] = { ...entry, tag: current.tag }
          break
        }
        next.push(entry)
      } catch {
        fail(t.error)
      }
    }
    if (!swap && next.length > items.length) pick(items.length)
    set(next)
    change(true)
    work(false)
  }
  const linkCount = authorLinks(info).length
  const typing = !!draft
  useLayoutEffect(() => {
    const input = linkInput.current
    if (input && document.activeElement === input && (linkCount || typing))
      input.scrollIntoView({ block: "nearest" })
  }, [linkCount, typing])
  function typeLink(value: string) {
    change(true)
    setDraft(value)
    invalid("")
  }
  function setLinks(links: string[]) {
    change(true)
    invalid("")
    const next = { ...info, url: undefined, links }
    update(next)
    return next
  }
  function commitLink(value = draft) {
    if (!value.trim()) return info
    try {
      const next = setLinks(addLinks(authorLinks(info), value))
      setDraft("")
      return next
    } catch (reason) {
      typeLink(value)
      invalid(reason instanceof Error && reason.message === "linkLimit" ? t.linkLimit : t.badLink)
      linkInput.current?.focus()
    }
  }
  async function finish(exporting: boolean) {
    if (busy) return
    if (!validTitle(name)) {
      fail(t.badTitle)
      return
    }
    if (!ready) {
      fail(t.draftError)
      return
    }
    let clean: PackInfo | undefined
    try {
      const details = commitLink()
      if (!details) return
      clean = packInfo(details)
    } catch {
      fail(t.badInfo)
      return
    }
    work(true)
    fail("")
    try {
      const result: Preset = { kind, name: name.trim(), info: clean, rules: [] }
      let size = 0
      for (const item of items) {
        const image = item.file
          ? await portraitPNG(item.file, item.crop)
          : item.crop === centered
            ? item.src
            : await portraitPNG(pngBlob(item.src), item.crop)
        size += pngSize(image)
        if (size > packLimit || image.length > 3200000) throw Error("size")
        result.rules.push({ tag: item.tag, image })
      }
      const json = share(result, studio.local.extra)
      if (exporting) await downloadPack(json, t[kind], result.name)
      save(result)
    } catch {
      fail(t.badPack)
    } finally {
      work(false)
    }
  }
  function cancel() {
    if (!busy) {
      if (dirty) confirm(true)
      else close()
    }
  }
  return (
    <Modal
      studio={studio}
      wide
      title={`${original ? t.editPack : t.compose} (${t[kind]})`}
      close={cancel}
    >
      <fieldset
        className="composer"
        disabled={busy}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          void receive(Array.from(e.dataTransfer.files))
        }}
      >
        <div className="compose-grid">
          <div className="compose-list">
            <div className="fields">
              <label>
                {t.name}
                <input
                  className="draft-name"
                  maxLength={40}
                  value={name}
                  onChange={(e) => {
                    rename(e.target.value)
                    change(true)
                  }}
                />
              </label>
              {(["author", "version"] as const).map((key) => (
                <label key={key}>
                  {t[key]}
                  <input
                    data-info={key}
                    value={info[key] ?? ""}
                    maxLength={infoLimits[key]}
                    onChange={(e) => {
                      update({ ...info, [key]: e.target.value })
                      change(true)
                    }}
                  />
                </label>
              ))}
              <div className="author-field">
                <div className="link-caption">
                  <label htmlFor="pack-links">{t.authorLinks}</label>
                  {linkError && (
                    <p id="link-error" role="alert">
                      {linkError}
                    </p>
                  )}
                </div>
                <div className="author-links">
                  <LinkChips
                    info={info}
                    t={t}
                    remove={(url) => {
                      setLinks(authorLinks(info).filter((item) => item !== url))
                      linkInput.current?.focus()
                    }}
                  />
                  <div className="link-entry">
                    <input
                      id="pack-links"
                      data-info="links"
                      ref={linkInput}
                      value={draft}
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="https://…"
                      aria-invalid={!!linkError}
                      aria-describedby={linkError ? "link-error" : undefined}
                      onChange={(e) => typeLink(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          commitLink()
                        }
                      }}
                      onPaste={(e) => {
                        const input = e.currentTarget
                        if (input.selectionStart !== 0 || input.selectionEnd !== draft.length)
                          return
                        const value = e.clipboardData.getData("text").trim()
                        if (!value) return
                        e.preventDefault()
                        commitLink(value.replace(/[\r\n]+/g, " "))
                      }}
                    />
                    <button
                      type="button"
                      className="add-link"
                      title={t.addLink}
                      aria-label={t.addLink}
                      disabled={!draft.trim()}
                      onClick={() => {
                        commitLink()
                        linkInput.current?.focus()
                      }}
                    >
                      <Plus />
                    </button>
                  </div>
                </div>
              </div>
              <label>
                {t.comment}
                <textarea
                  data-info="comment"
                  rows={2}
                  value={info.comment ?? ""}
                  maxLength={infoLimits.comment}
                  onChange={(e) => {
                    update({ ...info, comment: e.target.value })
                    change(true)
                  }}
                />
              </label>
            </div>
            <input
              className="draft-files"
              type="file"
              multiple
              hidden
              ref={files}
              accept={imageTypes.join(",")}
              onChange={(e) => {
                void receive(Array.from(e.target.files ?? []))
                e.target.value = ""
              }}
            />
            <input
              className="draft-replace"
              type="file"
              hidden
              ref={replace}
              accept={imageTypes.join(",")}
              onChange={(e) => {
                void receive(Array.from(e.target.files ?? []), true)
                e.target.value = ""
              }}
            />
            <div className="section-title">
              <h3>
                {t.mapping} <small>{items.length}</small>
              </h3>
              <button type="button" className="secondary" onClick={() => files.current?.click()}>
                <ImagePlus />
                {t.addImages}
              </button>
            </div>
            <div className="draft-grid">
              {items.map((item, i) => {
                const text = studio.tags.get(item.tag)?.title ?? item.file?.name ?? t.unnamed
                return (
                  <button
                    type="button"
                    key={item.key}
                    title={text}
                    aria-pressed={selected === i}
                    data-empty={!item.tag}
                    onClick={() => pick(i)}
                  >
                    <span className="draft-thumb">
                      <img
                        src={item.src}
                        style={framing(placement(item.w, item.h, item.crop))}
                        alt=""
                        loading="lazy"
                        draggable={false}
                      />
                    </span>
                    <span className="thumb-name">{text}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="compose-view">
            {current && rect ? (
              <>
                <div
                  className="crop-frame"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    start.current = { left: e.clientX, top: e.clientY, crop: current.crop }
                  }}
                  onLostPointerCapture={() => {
                    start.current = undefined
                  }}
                  onPointerMove={(e) => {
                    const origin = start.current
                    if (!origin || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                    const { width, height } = e.currentTarget.getBoundingClientRect()
                    const clip = (v: number) => Math.max(0, Math.min(1, v))
                    patch({
                      crop: {
                        zoom: origin.crop.zoom,
                        x:
                          rect.w > 1.00001
                            ? clip(
                                origin.crop.x - (e.clientX - origin.left) / ((rect.w - 1) * width),
                              )
                            : 0.5,
                        y:
                          rect.h > 1.00001
                            ? clip(
                                origin.crop.y - (e.clientY - origin.top) / ((rect.h - 1) * height),
                              )
                            : 0.5,
                      },
                    })
                  }}
                  onWheel={(e) =>
                    patch({
                      crop: {
                        ...current.crop,
                        zoom: Math.max(
                          1,
                          Math.min(4, current.crop.zoom - Math.sign(e.deltaY) * 0.1),
                        ),
                      },
                    })
                  }
                >
                  <img alt={t.mapping} draggable={false} src={current.src} style={framing(rect)} />
                </div>
                <div className="zoom-row">
                  <input
                    aria-label={t.zoom}
                    type="range"
                    min="1"
                    max="4"
                    step="0.01"
                    value={current.crop.zoom}
                    onChange={(e) =>
                      patch({ crop: { ...current.crop, zoom: Number(e.target.value) } })
                    }
                  />
                  <span>{Math.round(current.crop.zoom * 100)}%</span>
                  <button
                    type="button"
                    title={t.resetCrop}
                    aria-label={t.resetCrop}
                    onClick={() => patch({ crop: centered })}
                  >
                    <RotateCcw />
                  </button>
                </div>
                <div className="linker">
                  <select
                    className="draft-tag"
                    aria-label={t.choose}
                    value={current.tag}
                    onChange={(e) => patch({ tag: e.target.value })}
                  >
                    <option value="">{t.choose}</option>
                    <TagOptions
                      t={studio.t}
                      tags={tags}
                      disabled={(tag) => items.some((r, i) => i !== selected && r.tag === tag.id)}
                    />
                  </select>
                  {kind !== "specClass" && (
                    <button type="button" className="secondary" onClick={() => add(true)}>
                      <Plus />
                      {t.addTag}
                    </button>
                  )}
                </div>
                <div className="item-tools">
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => replace.current?.click()}
                  >
                    <ImagePlus />
                    {t.replace}
                  </button>
                  <button type="button" className="text-action" onClick={remove}>
                    <Trash2 />
                    {t.removeSingle}
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="drop-images" onClick={() => files.current?.click()}>
                <ImagePlus />
                {t.draftEmpty}
              </button>
            )}
          </div>
        </div>
        <div className="actions">
          {error ? (
            <p role="alert">{error}</p>
          ) : busy ? (
            <p role="status">{t.loading}</p>
          ) : items.length && !ready ? (
            <p>
              {t.unnamed} ({items.filter((item) => !item.tag).length})
            </p>
          ) : null}
          <button type="button" onClick={cancel}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="secondary export-draft"
            disabled={!ready || !name.trim()}
            onClick={() => void finish(true)}
          >
            <Upload />
            {t.saveExport}
          </button>
          <button
            type="button"
            className="primary save-draft"
            disabled={!ready || !name.trim()}
            onClick={() => void finish(false)}
          >
            {t.save}
          </button>
        </div>
      </fieldset>
      {adding && (
        <NewTag
          studio={studio}
          kind={kind}
          fixed
          close={() => add(false)}
          done={(tag) => patch({ tag: tag.id })}
        />
      )}
      {discard && (
        <Modal studio={studio} title={t.discard} close={() => confirm(false)}>
          <div className="actions">
            <button type="button" onClick={() => confirm(false)}>
              {t.cancel}
            </button>
            <button type="button" className="primary" onClick={close}>
              {t.discardButton}
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  )
}
