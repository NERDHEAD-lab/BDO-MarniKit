import type { Messages } from "@marnikit/i18n"
import { bossCategories, type Catalog, groupTags, type Rule, type Tag } from "@marnikit/portraits"
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react"
import { tagDetail, tagLabel } from "./boss-pack"
import "./boss-categories.css"

const sections = [...bossCategories, "other"] as const
function inSection(tag: Tag | undefined, section: Section) {
  return section === "other" ? !tag?.categories?.length : tag?.categories?.includes(section)
}

export function TagOptions({
  t,
  tags,
  disabled,
  selected,
}: {
  t: Messages
  tags: Tag[]
  disabled?: (tag: Tag) => boolean
  selected?: string
}) {
  const option = (tag: Tag) => (
    <option key={tag.id} value={tag.id} title={tagDetail(tag, t)} disabled={disabled?.(tag)}>
      {tagLabel(tag, t, tag.id !== selected)}
    </option>
  )
  if (tags[0]?.kind === "custom" && tags.some((tag) => tag.group))
    return groupTags(tags).map((g) => (
      <optgroup key={g.id} label={g.title ?? t.portrait.noGroup}>
        {g.tags.map(option)}
      </optgroup>
    ))
  if (tags[0]?.kind !== "boss") return tags.map(option)
  return sections.map((section) => {
    const items = tags.filter((tag) => inSection(tag, section))
    return items.length ? (
      <optgroup key={section} label={t.bosses.categories[section]} data-category={section}>
        {items.map(option)}
      </optgroup>
    ) : null
  })
}

type Section = (typeof sections)[number]
type Group = { key: Section; items: Rule[] }

export function CategorizedRules({
  t,
  tags,
  rules,
  children,
  className,
}: {
  t: Messages
  tags: Catalog
  rules: Rule[]
  className: string
  children: (rule: Rule) => ReactNode
}) {
  const groups = sections
    .map((key) => ({
      key,
      items: rules.filter((rule) => inSection(tags.get(rule.tag), key)),
    }))
    .filter(({ items }) => items.length)

  if (groups.length < 2) return <div className={className}>{rules.map(children)}</div>
  return (
    <BossSections t={t} groups={groups} className={className}>
      {children}
    </BossSections>
  )
}

function BossSections({
  t,
  groups,
  className,
  children,
}: {
  t: Messages
  groups: Group[]
  className: string
  children: (rule: Rule) => ReactNode
}) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLFieldSetElement>(null)
  const jump = useRef<(index: number) => void>(null)
  const [active, setActive] = useState(groups[0]?.key)
  const order = groups.map((g) => g.key).join(",")

  useLayoutEffect(() => {
    const root = list.current
    const nav = bar.current
    if (!root || !nav) return
    // Pack cards share the manager's scroll area. The gallery scrolls below its toolbar.
    const scroller = root.closest<HTMLElement>(".resources") ?? root
    const blocks = Array.from(root.querySelectorAll<HTMLElement>(".boss-section"))
    const keys = order.split(",") as Section[]
    const inset = () => (scroller === root ? 0 : nav.offsetHeight)
    const top = () => scroller.getBoundingClientRect().top + inset()
    const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight)
    let destination: number | undefined

    function follow() {
      if (destination !== undefined) return
      const edge = top()
      const first = blocks[0]
      if (!first || first.getBoundingClientRect().top >= edge - 1) {
        setActive(keys[0])
        return
      }
      const marker = edge + (scroller.clientHeight - inset()) * 0.25
      const index =
        scroller.scrollTop >= maxScroll() - 1
          ? blocks.length - 1
          : blocks.findLastIndex((block) => block.getBoundingClientRect().top <= marker)
      setActive(keys[Math.max(0, index)])
    }
    function settled() {
      // Several short sections can share the very last scroll position.
      const reached = destination !== undefined && Math.abs(scroller.scrollTop - destination) < 1
      destination = undefined
      if (!reached) follow()
    }
    jump.current = (index) => {
      const block = blocks[index]
      if (!block) return
      setActive(keys[index])
      const y = Math.round(scroller.scrollTop + block.getBoundingClientRect().top - top())
      const target = Math.max(0, Math.min(maxScroll(), y))
      destination = Math.abs(scroller.scrollTop - target) < 1 ? undefined : target
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      scroller.scrollTo({ top: target, behavior: reduce ? "instant" : "smooth" })
    }
    const observer = new ResizeObserver(follow)
    observer.observe(scroller)
    for (const block of blocks) observer.observe(block)
    scroller.addEventListener("scroll", follow)
    scroller.addEventListener("scrollend", settled)
    follow()
    return () => {
      jump.current = null
      observer.disconnect()
      scroller.removeEventListener("scroll", follow)
      scroller.removeEventListener("scrollend", settled)
    }
  }, [order])

  return (
    <>
      <fieldset className="boss-jumps" ref={bar} aria-label={t.bosses.category}>
        {groups.map(({ key, items }, index) => (
          <button
            key={key}
            type="button"
            data-category={key}
            aria-current={active === key ? "location" : undefined}
            aria-controls={`${id}-${key}`}
            onClick={() => jump.current?.(index)}
          >
            {t.bosses.categories[key]} <small>{items.length}</small>
          </button>
        ))}
      </fieldset>
      <div className="boss-sections" ref={list}>
        {groups.map(({ key, items }) => (
          <div
            className="boss-section"
            data-current={active === key}
            id={`${id}-${key}`}
            key={key}
            data-category={key}
          >
            <h4 className="boss-heading">{t.bosses.categories[key]}</h4>
            <div className={className}>{items.map(children)}</div>
          </div>
        ))}
      </div>
    </>
  )
}
