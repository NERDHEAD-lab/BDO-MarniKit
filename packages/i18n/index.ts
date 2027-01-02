import { en } from "./en.ts"
import { ko } from "./ko.ts"

export const messages = { ko, en }
export type Language = keyof typeof messages
export type Preference = "system" | Language
export type Messages = typeof en

export const languages = Object.freeze(Object.keys(messages) as Language[])

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(messages, value)
}

export function preference(value: unknown): Preference {
  return isLanguage(value) ? value : "system"
}

export function language(choice: Preference, system: string): Language {
  if (choice !== "system") return choice
  const parts = system.toLowerCase().split(/[-_]/)
  while (parts.length) {
    const tag = parts.join("-")
    const match = languages.find((code) => code.toLowerCase() === tag)
    if (match) return match
    parts.pop()
  }
  return "en"
}
