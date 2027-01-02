import { imageTypes, maxBytes } from "./files.ts"

const width = 624,
  height = 804
export type Crop = { x: number; y: number; zoom: number }
export const centered: Crop = { x: 0.5, y: 0.5, zoom: 1 }
export function placement(w: number, h: number, crop: Crop = centered) {
  const zoom = Math.max(1, Math.min(4, crop.zoom))
  const scale = Math.max(width / w, height / h) * zoom
  const rect = { w: Math.max(zoom, (w * scale) / width), h: Math.max(zoom, (h * scale) / height) }
  return {
    ...rect,
    x: (1 - rect.w) * Math.max(0, Math.min(1, crop.x)),
    y: (1 - rect.h) * Math.max(0, Math.min(1, crop.y)),
  }
}
export async function portraitPNG(file: Blob, crop: Crop = centered) {
  if (!imageTypes.includes(file.type) || file.size > maxBytes || !file.size) throw Error("image")
  const source = await createImageBitmap(file)
  try {
    if (!source.width || !source.height || source.width * source.height > 32 * 1024 * 1024)
      throw Error("dimensions")
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) throw Error("canvas")
    const rect = placement(source.width, source.height, crop)
    ctx.drawImage(source, rect.x * width, rect.y * height, rect.w * width, rect.h * height)
    return canvas.toDataURL("image/png")
  } finally {
    source.close()
  }
}
export function pngBlob(data: string) {
  const bytes = Uint8Array.from(atob(data.slice("data:image/png;base64,".length)), (c) =>
    c.charCodeAt(0),
  )
  const header = new DataView(bytes.buffer)
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(12) !== 0x49484452 ||
    header.getUint32(16) !== width ||
    header.getUint32(20) !== height
  )
    throw Error("image")
  return new Blob([bytes], { type: "image/png" })
}
export async function readPNG(data: string) {
  return portraitPNG(pngBlob(data))
}
