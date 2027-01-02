import type { Library, PortraitAPI } from "@marnikit/portraits"
import { useCallback, useEffect, useMemo, useState } from "react"

declare global {
  interface Window {
    portraits: PortraitAPI
  }
}

export function useLibrary() {
  const [snapshot, setSnapshot] = useState<Library>()
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const query = useCallback(async (refresh: boolean) => {
    setBusy(true)
    try {
      const next = await (refresh ? window.portraits.reload() : window.portraits.library())
      setSnapshot(next)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    void query(false)
    return window.portraits.onFilesChanged(() => void query(true))
  }, [query])
  const revision = snapshot?.revision ?? 0
  // Share one in-flight read between a tile and the large preview.
  const images = useMemo(() => {
    const blobs = new Map<string, Promise<Blob | null>>()
    const readImage = (id: string) => {
      let result = blobs.get(id)
      if (!result) {
        result = window.portraits
          .image(id, revision)
          .then((bytes) => (bytes ? new Blob([bytes], { type: "image/bmp" }) : null))
          .catch(() => null)
        blobs.set(id, result)
      }
      return result
    }
    return {
      readImage,
      imageCache: async (clear = false) => {
        if (clear) blobs.clear()
        return (await Promise.all(blobs.values())).reduce((sum, blob) => sum + (blob?.size ?? 0), 0)
      },
    }
  }, [revision])
  return { snapshot, busy, failed, ...images, reload: () => query(true) }
}
