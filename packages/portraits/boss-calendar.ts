import type { Boss } from "./boss-list.ts"
import { type BossSpawn, bossSpawnsOn, dayMs, koreanDay, koreanMonday } from "./bosses.ts"
import {
  type CalendarEvent,
  eventOccurrence,
  eventStart,
  eventsOn,
  serverWeekday,
} from "./calendar-events.ts"

type CalendarSlot = BossSpawn & { events: CalendarEvent[] }
export function calendarWeek(bosses: Boss[], at: number, events: CalendarEvent[] = []) {
  const monday = koreanMonday(at)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = monday + i * dayMs
    const slots = new Map<number, CalendarSlot>(
      bossSpawnsOn(bosses, date).map((slot) => [slot.at - date, { ...slot, events: [] }]),
    )
    for (const { at, event } of eventsOn(events, date)) {
      const slot = slots.get(at - date) ?? { at, bosses: [], events: [] }
      slot.events.push(event)
      slots.set(at - date, slot)
    }
    return { date, slots }
  })
  const times = [...new Set(days.flatMap((day) => [...day.slots.keys()]))].sort((a, b) => a - b)
  return { days, times }
}

// Keep the live clock independent of the week the user is browsing.
export function adjacentSpawns(bosses: Boss[], now: number) {
  const today = koreanDay(now)
  const slots = bossSpawnsOn(bosses, today)
  let previous = slots.findLast((slot) => slot.at <= now)
  let next = slots.find((slot) => slot.at > now)
  for (let days = 1; days <= 7 && (!previous || !next); days++) {
    previous ??= bossSpawnsOn(bosses, today - days * dayMs).at(-1)
    next ??= bossSpawnsOn(bosses, today + days * dayMs)[0]
  }
  // After a full weekly cycle only a change in event eligibility can add a slot.
  if (!next || !previous) {
    for (const b of bosses) {
      if (!b.start || !b.end || !b.schedule?.length || b.retired) continue
      const start = Date.parse(b.start)
      const end = Date.parse(b.end)
      if (start > now && (!next || start < next.at)) {
        for (let day = koreanDay(start); day < end && day <= start + 7 * dayMs; day += dayMs) {
          const slot = bossSpawnsOn(bosses, day).find((s) => s.at > now)
          if (slot && (!next || slot.at < next.at)) next = slot
          if (slot) break
        }
      }
      if (end <= now && (!previous || end > previous.at)) {
        for (
          let day = koreanDay(end - 1);
          day >= koreanDay(Math.max(start, end - 7 * dayMs));
          day -= dayMs
        ) {
          const slot = bossSpawnsOn(bosses, day).findLast((s) => s.at <= now)
          if (slot && (!previous || slot.at > previous.at)) previous = slot
          if (slot) break
        }
      }
    }
  }
  return { previous, next }
}

export function adjacentCalendar(bosses: Boss[], events: CalendarEvent[], now: number) {
  const boss = adjacentSpawns(bosses, now)
  let previous = boss.previous?.at
  let next: CalendarSlot | undefined = boss.next && { ...boss.next, events: [] }
  for (const event of events) {
    const at = eventOccurrence(event, now + 1)
    if (at !== undefined && (!next || at <= next.at)) {
      if (!next || at < next.at) next = { at, bosses: [], events: [] }
      next.events.push(event)
    }
    if (at === undefined || event.days.length) {
      const start = eventStart(event)
      const last = event.days.length
        ? Math.max(
            ...event.days.map((day) => {
              const latest = start + Math.floor((now - start) / dayMs) * dayMs
              return latest - ((serverWeekday(latest) - day + 7) % 7) * dayMs
            }),
          )
        : start
      if (last >= start && last <= now && (previous === undefined || last > previous))
        previous = last
    }
  }
  return { previous, next }
}
