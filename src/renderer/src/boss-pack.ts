import type { Messages } from "@marnikit/i18n"
import {
  type BossArt,
  type BossCatalog,
  includedCatalog,
  isIndependentBoss,
  mergeBosses,
  migrateBosses,
  type Resource,
  type Tag,
} from "@marnikit/portraits"
import { createContext, useEffect, useRef, useState } from "react"

const photos = import.meta.glob("../../../assets/bosses/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>
export const BossIcons = createContext<Record<string, string>>({})
export const bossPhoto = (id: string) => photos[`../../../assets/bosses/${id}.webp`]
const cacheKey = "marnikit.bosses.v2"
export function cachedBosses() {
  try {
    const saved = localStorage.getItem(cacheKey)
    if (saved) return mergeBosses(JSON.parse(saved))
    const legacy = localStorage.getItem("marnikit.bosses.v1")
    if (legacy) return mergeBosses(migrateBosses(JSON.parse(legacy)))
    return includedCatalog
  } catch {
    return includedCatalog
  }
}

export function useBossList() {
  const [art, setArt] = useState<BossArt>()
  const [list, change] = useState(cachedBosses)
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    let alive = true
    const receive = (data: unknown) => {
      if (!alive) return
      try {
        const updated = mergeBosses(data)
        change(updated)
        localStorage.setItem(cacheKey, JSON.stringify(updated))
      } catch {
        /* Keep using the last validated schedule. */
      }
    }
    const unwatch = window.portraits.onBossArt((images) => {
      if (alive) setArt(images)
    })
    const off = window.portraits.onBossList(receive)
    void window.portraits
      .bossList(cachedBosses())
      .then(({ list, art }) => {
        receive(list)
        if (alive) setArt((current) => current ?? art)
      })
      .catch(() => {
        if (alive) setArt({ icons: {}, portraits: {} })
      })
    return () => {
      alive = false
      unwatch()
      off()
    }
  }, [])
  useEffect(() => {
    const wake = () => tick(Date.now())
    const next = Math.min(
      ...list.bosses
        .flatMap((b) => [b.start, b.end])
        .map((s) => Date.parse(s ?? ""))
        .filter((t) => t > now),
    )
    const timer = setTimeout(wake, Math.min(next - Date.now(), 60_000))
    window.addEventListener("focus", wake)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("focus", wake)
    }
  }, [list, now])
  return { list, now, art }
}

export function tagLabel(tag: Tag, t: Messages, withPeriod = true) {
  const suffix = tag.state && tag.state !== "permanent" ? t.bosses[tag.state] : ""
  return [tag.title, withPeriod && tag.compact, suffix].filter(Boolean).join("  ")
}

export function tagDetail(tag: Tag, t: Messages) {
  return [tag.title, tag.period, tag.state && t.bosses[tag.state]].filter(Boolean).join("  ")
}

async function portrait(url: string) {
  const photo = new Image()
  photo.src = url
  await photo.decode()
  if (photo.naturalWidth !== 624 || photo.naturalHeight !== 804)
    throw Error("Invalid boss portrait")
  const canvas = document.createElement("canvas")
  canvas.width = 624
  canvas.height = 804
  const ctx = canvas.getContext("2d")
  if (!ctx) throw Error("Canvas unavailable")
  ctx.drawImage(photo, 0, 0)
  return canvas.toDataURL("image/png")
}

export function useBossArt(list: BossCatalog, art: BossArt | undefined) {
  const [rules, set] = useState<Resource["rules"]>()
  const decoded = useRef(new Map<string, { url: string; image: string }>())
  const ids = list.bosses
    .filter(isIndependentBoss)
    .map((b) => b.id)
    .join(",")
  useEffect(() => {
    if (!art) return
    let alive = true
    const portraits = art.portraits
    async function render() {
      const next: Resource["rules"] = []
      const images = new Map<string, { url: string; image: string }>()
      for (const id of ids.split(",")) {
        const fallback = bossPhoto(id)
        const remote = Object.hasOwn(portraits, id) ? portraits[id] : undefined
        for (const url of [remote, fallback]) {
          if (!url) continue
          if (!alive) return
          try {
            const cached = decoded.current.get(id)
            const image = cached?.url === url ? cached.image : await portrait(url)
            images.set(id, { url, image })
            next.push({ tag: `boss:${id}`, image })
            break
          } catch {
            /* One broken image must not empty the rest of the pack. */
          }
        }
      }
      if (alive) {
        decoded.current = images
        set(next)
      }
    }
    void render()
    return () => {
      alive = false
    }
  }, [ids, art])
  return rules
}

export function defaultPack(t: Messages, rules: Resource["rules"]): Resource {
  return {
    builtin: true,
    kind: "boss",
    name: t.bosses.defaultBoss,
    info: {
      author: "MarniKit",
      version: "1.1.0",
      comment: t.bosses.notice,
      links: ["https://www.kr.playblackdesert.com/ko-KR/Wiki?wikiNo=167"],
    },
    rules,
  }
}
