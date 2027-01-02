import { randomBytes } from "node:crypto"
import type { NativeImage, Notification } from "electron"

type MoveToCenter = (tag: string, group: string, signal: AbortSignal) => Promise<void>
const groupId = "bosses"

// Boss and personal reminders share the native toast activation path. Portrait changes stay in-app.
export function windowsAlerts(
  Native: typeof Notification,
  activate: () => Promise<string>,
  onError: (reason: "installation" | "unavailable" | "delivery") => void,
  moveToCenter?: MoveToCenter,
) {
  const pending = new Set<Notification>()
  const failed = () => onError("delivery")
  async function click() {
    const result = await activate()
    if (result === "installation" || result === "unavailable") onError(result)
  }
  // 알림 센터의 항목은 원래 Notification 객체보다 오래 남을 수 있다.
  // 전역 핸들러가 있으면 인스턴스의 click은 타이머만 취소한다. 양쪽에서 게임을 열면 두 번 실행된다.
  const activateOnce = () => void click().catch(() => onError("unavailable"))
  let globalHandler = false
  try {
    Native.handleActivation(({ type }) => {
      if (type === "click") activateOnce()
    })
    globalHandler = true
  } catch {
    failed()
  }
  return (
    title: string,
    body: string,
    sound: boolean | (() => void),
    seconds?: number,
    icon?: NativeImage,
  ) => {
    if (!Native.isSupported()) throw Error("Notification unavailable")
    // 기본은 직접 닫을 때까지 유지한다. 시간 지정도 Windows 기본 표시 시간이 먼저 끝나면 안 된다.
    // 전역 클릭 등록 실패 시에는 원래 인스턴스를 유지해야 목록에서 누를 기회를 잃지 않는다.
    const id = globalHandler && moveToCenter && seconds ? randomBytes(8).toString("hex") : undefined
    const toast = new Native({
      title,
      body,
      silent: sound !== true,
      ...(icon ? { icon } : {}),
      groupId,
      timeoutType: "never",
      ...(id && { id }),
    })
    pending.add(toast)
    let timer: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    const release = () => {
      clearTimeout(timer)
      controller.abort()
      pending.delete(toast)
    }
    toast.once("close", release)
    toast.once("click", () => {
      release()
      if (!globalHandler) activateOnce()
    })
    toast.once("failed", () => {
      release()
      failed()
    })
    toast.once("show", () => {
      if (pending.has(toast) && typeof sound === "function") sound()
      if (!pending.has(toast)) return
      if (!id || !seconds || !moveToCenter) {
        if (globalHandler) pending.delete(toast)
        return
      }
      // N초는 배너의 표시 시간이다. close(), remove(), 만료 시각은 Win+N의 항목까지 지운다.
      // show 후부터 세고, 먼저 누르거나 닫은 항목은 되살리지 않는다. 전환 실패 시에도 원본을 둔다.
      timer = setTimeout(async () => {
        try {
          await moveToCenter(id, groupId, controller.signal)
        } catch {
          if (!controller.signal.aborted) failed()
        } finally {
          pending.delete(toast)
        }
      }, seconds * 1000)
    })
    try {
      toast.show()
    } catch (error) {
      release()
      throw error
    }
  }
}
