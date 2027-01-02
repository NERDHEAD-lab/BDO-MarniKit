import { Bell } from "lucide-react"
import { useContext, useState } from "react"
import { BossIcons, bossPhoto } from "./boss-pack"

export function BossIcon({ id }: { id: string }) {
  const icons = useContext(BossIcons)
  const cached = Object.hasOwn(icons, id) ? icons[id] : undefined
  const [failed, fail] = useState<string[]>([])
  const src = cached && !failed.includes(cached) ? cached : bossPhoto(id)
  if (!src || failed.includes(src)) return <Bell aria-hidden="true" />
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => fail((previous) => [...previous, src])}
    />
  )
}
