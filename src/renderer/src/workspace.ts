import { type Messages, messages } from "@marnikit/i18n"
import {
  assign,
  type BossCategory,
  bossAliases,
  catalog,
  defaultLabels,
  duplicate,
  type Kind,
  kinds,
  type LabelSettings,
  mergeUserTags,
  type Preset,
  type Profile,
  packLimit,
  type Resource,
  readPack,
  readPNG,
  resolveResources,
  restoreLabels,
  type Shelf,
  saveTagGroup,
  share,
  type Tag,
  type TagGroup,
  tagChoices,
  userTag,
} from "@marnikit/portraits"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { defaultPack, useBossArt, useBossList } from "./boss-pack"

type Assignments = Record<string, string[]>
type Local = {
  priority: Kind[]
  extra: Tag[]
  groups: TagGroup[]
  byFamily: Record<string, Assignments>
  labels: LabelSettings
}
type State = { local: Local } & Record<Kind, Shelf>
export function emptyShelf(kind: Kind): Shelf {
  return { index: 0, items: [{ kind, name: "", rules: [] }] }
}
export type Replacements = Record<string, string>
const initial: State = {
  local: { priority: [...kinds], extra: [], groups: [], byFamily: {}, labels: defaultLabels() },
  boss: emptyShelf("boss"),
  class: emptyShelf("class"),
  specClass: emptyShelf("specClass"),
  custom: emptyShelf("custom"),
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("marnikit.portraits", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("workspace")
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function restore(db: IDBDatabase) {
  const store = db.transaction("workspace").objectStore("workspace")
  const read = <K extends keyof State>(k: K) =>
    new Promise<State[K]>((resolve, reject) => {
      const r = store.get(k)
      r.onsuccess = () => resolve(r.result ?? initial[k])
      r.onerror = () => reject(r.error)
    })
  const [local, boss, job, custom, specClass] = await Promise.all([
    read("local"),
    read("boss"),
    read("class"),
    read("custom"),
    read("specClass"),
  ])
  const { name, job: showJob, ...data } = local as Local & { name?: boolean; job?: boolean }
  const labels = data.labels ? restoreLabels(data.labels) : defaultLabels({ name, job: showJob })
  return { local: { ...initial.local, ...data, labels }, boss, class: job, custom, specClass }
}
export function useWorkspace(t: Messages) {
  const { list, now, art: images } = useBossList()
  const art = useBossArt(list, images)

  const [state, set] = useState(initial)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(0)
  const db = useRef<IDBDatabase | null>(null)
  const latest = useRef(state)
  const [previews, setPreviews] = useState<
    Record<string, { current: Replacements; previous?: Replacements }>
  >({})
  useEffect(() => {
    let alive = true
    open()
      .then(async (instance) => {
        if (!alive) {
          instance.close()
          return
        }
        db.current = instance
        const loaded = await restore(instance)
        if (alive) {
          latest.current = loaded
          set(loaded)
        }
      })
      .catch(() => {
        db.current?.close()
        db.current = null
        setFailed(true)
      })
      .finally(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
      db.current?.close()
    }
  }, [])
  const update = useCallback((change: Partial<State>) => {
    if (change.boss)
      change.boss = {
        ...change.boss,
        items: change.boss.items.map((p) => (p.builtin ? { ...p, rules: [] } : p)),
      }
    latest.current = { ...latest.current, ...change }
    set(latest.current)
    if (!db.current) return
    try {
      const tx = db.current.transaction("workspace", "readwrite")
      setSaving((n) => n + 1)
      tx.oncomplete = () => setSaving((n) => n - 1)
      tx.onabort = () => {
        setSaving((n) => n - 1)
        setFailed(true)
      }
      for (const [part, data] of Object.entries(change)) tx.objectStore("workspace").put(data, part)
    } catch {
      setFailed(true)
    }
  }, [])
  const { local } = state
  const master = useMemo(() => catalog(t.labels, [], list), [list, t])
  // Promote old user-defined boss tags to their official identities without losing assignments.
  useEffect(() => {
    if (!ready) return
    const aliases = bossAliases(master, local.extra, state.boss.items)
    if (!aliases.size) return
    const toId = (id: string) => aliases.get(id) ?? id
    const byFamily = Object.fromEntries(
      Object.entries(local.byFamily).map(([family, assignments]) => [
        family,
        Object.fromEntries(Object.entries(assignments).map(([key, ids]) => [key, ids.map(toId)])),
      ]),
    )
    const items = state.boss.items.map((p) => ({
      ...p,
      muted: p.muted?.map(toId),
      rules: p.rules.map((r) => ({ ...r, tag: toId(r.tag) })),
    }))
    update({
      local: { ...local, extra: local.extra.filter((tag) => !aliases.has(tag.id)), byFamily },
      boss: { ...state.boss, items },
    })
  }, [ready, master, local, state.boss, update])
  const shelf = useMemo(() => {
    const builtin = defaultPack(
      t,
      (art ?? []).filter((rule) => master.has(rule.tag)),
    )
    const items = state.boss.items.map((p) => (p.builtin ? { ...p, ...builtin } : p))
    if (!items.some((p) => p.builtin)) {
      if (items.length === 1 && !items[0]?.name && !items[0]?.rules.length) items[0] = builtin
      else items.push(builtin)
    }
    return { index: state.boss.index, items }
  }, [t, art, state.boss, master])
  const shelves = useMemo(() => ({ ...state, boss: shelf }), [state, shelf])

  const tags = useMemo(
    () => catalog(t.labels, local.extra, list, now, local.groups, "lookup"),
    [t, local.extra, list, now, local.groups],
  )
  function options(kind: Tag["kind"], selected?: string) {
    return tagChoices(tags, kind, selected).sort((a, b) =>
      a.title.localeCompare(b.title, document.documentElement.lang),
    )
  }
  const other = useMemo(
    () => catalog((t === messages.ko ? messages.en : messages.ko).labels, [], list, now),
    [t, list, now],
  )
  function setLocal(patch: Partial<Local>) {
    update({ local: { ...latest.current.local, ...patch } })
  }
  function setFamily(key: string, values: Assignments) {
    const before = latest.current.local.byFamily
    setLocal({ byFamily: { ...before, [key]: { ...before[key], ...values } } })
  }
  function create(kind: Kind, title: string, category?: BossCategory, group?: TagGroup) {
    const tag = userTag(kind, title, category ? [category] : undefined)
    if (duplicate(tags, tag) || duplicate(other, tag)) return
    const groups =
      group && kind === "custom"
        ? saveTagGroup(local.groups, { ...group, members: [...group.members, tag.id] })
        : local.groups
    if (!groups) return
    setLocal({ extra: [...local.extra, tag], groups })
    return tag
  }
  function toggle(key: string, id: string, kind: Tag["kind"], value: string) {
    const all = latest.current.local
    const ids = all.byFamily[key]?.[id] ?? []
    setFamily(key, {
      [id]: assign(ids, kind, value, catalog(t.labels, all.extra, list, now, all.groups, "lookup")),
    })
  }
  function setShelf(kind: Kind, next: Shelf) {
    update({ [kind]: next })
  }
  function pick(kind: Kind, index: number) {
    const shelf = shelves[kind]
    if (shelf.items[index]) setShelf(kind, { ...shelf, index })
  }
  function setPreset(next: Resource) {
    if (next.builtin) return
    if (next.muted)
      next = { ...next, muted: next.muted.filter((tag) => next.rules.some((r) => r.tag === tag)) }
    const shelf = shelves[next.kind]
    setShelf(next.kind, {
      ...shelf,
      items: shelf.items.map((p, i) => (i === shelf.index ? next : p)),
    })
  }
  function append(item: Preset, extra: Tag[] = []) {
    const { local } = latest.current
    const shelf = shelves[item.kind]
    const items = shelf.items.filter((p) => p.rules.length || p.name)
    const at = items.findIndex((p) => p.builtin)
    const index = at < 0 ? items.length : at
    items.splice(index, 0, item)
    update({
      local: { ...local, extra: mergeUserTags(local.extra, extra) },
      [item.kind]: { index, items },
    })
  }
  function addSingle(kind: Kind, tag: string, image: string, filename: string) {
    const shelf = shelves[kind]
    const single: Resource = { kind, name: filename, rules: [{ tag, image }], single: true }
    setShelf(kind, { items: [single, ...shelf.items], index: shelf.index + 1 })
  }
  function removeResource(kind: Kind, index: number) {
    const shelf = shelves[kind]
    if (shelf.items[index]?.builtin) return
    const items = shelf.items.filter((_, i) => i !== index)
    const selected = shelf.items[shelf.index]
    const current = selected ? items.indexOf(selected) : -1
    const next = current >= 0 ? current : items.findIndex((p) => !p.single)
    if (next < 0) items.push(...emptyShelf(kind).items)
    setShelf(kind, { items, index: next < 0 ? items.length - 1 : next })
  }
  async function decode(file: File) {
    if (file.size > packLimit) throw Error("size")
    const result = await readPack(file, tags, other)
    for (const row of result.preset.rules) row.image = await readPNG(row.image)
    share(result.preset, mergeUserTags(local.extra, result.additions))
    const names = new Set(shelves[result.preset.kind].items.map(name))
    const base = result.preset.name
    for (let i = 2; names.has(result.preset.name); i++) {
      const suffix = ` (${i})`
      result.preset.name = base.slice(0, 40 - suffix.length) + suffix
    }
    return { ...result, originalName: base }
  }
  type Imported = Awaited<ReturnType<typeof decode>>
  const [incoming, setIncoming] = useState<Imported & { index: number; prior: Resource }>()
  function importPack(data: Imported) {
    const { preset, originalName } = data
    const items = shelves[preset.kind].items
    const index = items.findIndex(
      (p) =>
        p.name === originalName &&
        !p.single &&
        !p.builtin &&
        p.info?.author === preset.info?.author,
    )
    const prior = items[index]
    if (prior && preset.info?.version && prior.info?.version !== preset.info.version) {
      setIncoming({ ...data, index, prior })
    } else append(preset, data.additions)
  }
  function finishImport(choice: "copy" | "update" | "cancel") {
    if (!incoming) return
    const { preset, additions, index, prior, originalName } = incoming
    if (choice === "copy") append(preset, additions)
    if (choice === "update") {
      const shelf = shelves[preset.kind]
      if (shelf.items[index] === prior) {
        const items = [...shelf.items]
        items[index] = {
          ...preset,
          name: originalName,
          disabled: prior.disabled,
          muted: prior.muted?.filter((id) => preset.rules.some((r) => r.tag === id)),
        }
        update({
          local: { ...local, extra: mergeUserTags(local.extra, additions) },
          [preset.kind]: { items, index },
        })
      }
    }
    setIncoming(undefined)
  }
  const packs = useMemo(
    () => ({
      specClass: resolveResources("specClass", state.specClass.items),
      boss: resolveResources("boss", shelf.items, tags),
      class: resolveResources("class", state.class.items),
      custom: resolveResources("custom", state.custom.items),
    }),
    [shelf, tags, state.class, state.custom, state.specClass],
  )
  function name(p: Preset, i: number) {
    return p.name || `${t.organize.initial} ${i + 1}`
  }
  function apply(key: string, replacements: Replacements) {
    setPreviews((p) => ({
      ...p,
      [key]: {
        current: Object.keys(replacements).length ? { ...p[key]?.current, ...replacements } : {},
        previous: p[key]?.current ?? {},
      },
    }))
  }
  function undo(key: string) {
    setPreviews((p) => ({ ...p, [key]: { current: p[key]?.previous ?? {} } }))
  }
  return {
    ready: ready && !!art,
    saving: saving > 0,
    failed: failed || art?.length === 0,
    bossCatalog: list,
    bossIcons: images?.icons ?? {},
    t,
    tags,
    options,
    other,
    local,
    setLocal,
    toggle,
    create,
    setFamily,
    previews,
    resetPreview: (key: string) =>
      setPreviews((p) => {
        const next = { ...p }
        delete next[key]
        return next
      }),
    apply,
    undo,
    shelves,
    packs,
    pick,
    setPreset,
    append,
    addSingle,
    removeResource,
    decode,
    importPack,
    incoming,
    finishImport,
    setShelf,
    name,
    forProfile: (p: Profile) => local.byFamily[p.key] ?? {},
  }
}
export type Studio = ReturnType<typeof useWorkspace>
