import { repository, type UpdateCommand, type UpdateStatus } from "./index.ts"

export const interval = 4 * 60 * 60 * 1000
type Version = { version: string; notes: string }
export interface Transport {
  latest: () => Promise<Version | null>
  prepare?: (version: string) => Promise<boolean>
  download?: (progress: (n: number) => void) => Promise<void>
  install?: () => void
}
const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
export function newer(candidate: string, current: string) {
  if (!stable.test(candidate) || !stable.test(current)) throw Error("version")
  const installed = current.split(".").map(Number)
  for (const [i, part] of candidate.split(".").entries()) {
    const delta = Number(part) - (installed[i] ?? 0)
    if (delta) return delta > 0
  }
  return false
}
// Read release text as plain text. An empty repository has no update feed yet.
export async function latestRelease(request = fetch): Promise<Version | null> {
  const response = await request(`https://api.github.com/repos/${repository}/releases/latest`, {
    headers: { "User-Agent": "MarniKit", Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw Error("release")
  const release = await response.json()
  if (
    release.draft ||
    release.prerelease ||
    typeof release.tag_name !== "string" ||
    !stable.test(release.tag_name)
  )
    throw Error("tag")
  return {
    version: release.tag_name,
    notes: typeof release.body === "string" ? release.body.trim().slice(0, 16000) : "",
  }
}
export function updateService(
  current: string,
  transport: Transport,
  automatic: () => boolean,
  blocked: () => boolean,
  send: (state: UpdateStatus) => void,
) {
  let state: UpdateStatus = { phase: "idle" }
  const push = (value: UpdateStatus) => {
    state = value
    send(value)
  }
  function fail(command: UpdateCommand) {
    push({ ...state, phase: "error", retry: command })
  }
  function installError() {
    if (state.phase === "installing") fail("install")
  }
  async function download() {
    if (!transport.download || !(state.phase === "available" || state.retry === "download")) return
    push({ phase: "downloading", next: state.next, notes: state.notes, progress: 0 })
    try {
      await transport.download((n) => {
        if (state.phase !== "downloading" || !Number.isFinite(n)) return
        const progress = Math.max(0, Math.min(100, Math.round(n)))
        if (progress !== state.progress) push({ ...state, progress })
      })
      push({ ...state, phase: "ready", progress: 100 })
    } catch {
      fail("download")
    }
  }
  async function command(action?: UpdateCommand) {
    if (
      action === "check" &&
      ["idle", "current", "empty", "available", "error"].includes(state.phase)
    ) {
      push({ phase: "checking" })
      try {
        const result = await transport.latest()
        if (!result) push({ phase: "empty" })
        else if (!newer(result.version, current)) push({ phase: "current", notes: result.notes })
        else {
          const ok = !transport.prepare || (await transport.prepare(result.version))
          if (!ok) throw Error("feed")
          push({ phase: "available", next: result.version, notes: result.notes })
          if (automatic()) await download()
        }
      } catch {
        fail("check")
      }
    } else if (action === "download") await download()
    else if (
      action === "install" &&
      (state.phase === "ready" || state.retry === "install") &&
      transport.install &&
      !blocked()
    ) {
      push({ ...state, phase: "installing", retry: undefined })
      try {
        transport.install()
      } catch {
        installError()
      }
    }
    return state
  }
  return { command, installError, current: () => state }
}
