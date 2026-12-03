import type { CanvasElement, ElementStyle, Point } from '../types'

const MAX_FILE_BYTES = 12 * 1024 * 1024
const MAX_SOURCE_DIMENSION = 1600
const MAX_DISPLAY_DIMENSION = 640
const imageCache = new Map<string, HTMLImageElement>()
const imageLoading = new Map<string, Promise<HTMLImageElement>>()
const imageFailed = new Set<string>()

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name)
  )
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function makeSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000) + 1
}

function readAsDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}

async function decodeBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // 部分 SVG/浏览器组合不支持 createImageBitmap，走 Image 回退。
    }
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('图片解码失败'))
      image.src = objectUrl
    })
    return image
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function getCachedImage(src: string | undefined): HTMLImageElement | null {
  if (!src) return null
  const image = imageCache.get(src)
  return image && image.complete && image.naturalWidth > 0 ? image : null
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = getCachedImage(src)
  if (cached) return Promise.resolve(cached)
  if (imageFailed.has(src)) return Promise.reject(new Error('图片加载失败'))
  const pending = imageLoading.get(src)
  if (pending) return pending

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      imageCache.set(src, image)
      imageLoading.delete(src)
      resolve(image)
    }
    image.onerror = () => {
      imageFailed.add(src)
      imageLoading.delete(src)
      reject(new Error('图片加载失败'))
    }
    image.src = src
  })
  imageLoading.set(src, promise)
  return promise
}

export interface PreparedImage {
  src: string
  width: number
  height: number
}

/** 读取图片，超大图会先缩到 1600px 内并转为 WebP，避免撑爆本地存储。 */
export async function prepareImageFile(file: File): Promise<PreparedImage> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('图片太大，请选择 12MB 以内的图片')
  }
  const bitmap = await decodeBitmap(file)
  const sourceWidth = bitmap.width
  const sourceHeight = bitmap.height
  if (sourceWidth < 1 || sourceHeight < 1) {
    throw new Error('图片尺寸无效')
  }

  const scale = Math.min(
    1,
    MAX_SOURCE_DIMENSION / sourceWidth,
    MAX_SOURCE_DIMENSION / sourceHeight,
  )
  let src: string
  let width = sourceWidth
  let height = sourceHeight

  if (scale < 1 || file.size > 2_000_000) {
    const canvas = document.createElement('canvas')
    width = Math.max(1, Math.round(sourceWidth * scale))
    height = Math.max(1, Math.round(sourceHeight * scale))
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('图片处理失败')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    const webp = canvas.toDataURL('image/webp', 0.9)
    src = webp.startsWith('data:image/webp')
      ? webp
      : canvas.toDataURL('image/png')
  } else {
    src = await readAsDataURL(file)
  }

  if (bitmap instanceof ImageBitmap) bitmap.close()
  return { src, width, height }
}

export async function createImageElement(
  file: File,
  center: Point,
  style: ElementStyle,
): Promise<CanvasElement> {
  const prepared = await prepareImageFile(file)
  const displayScale = Math.min(
    1,
    MAX_DISPLAY_DIMENSION / prepared.width,
    MAX_DISPLAY_DIMENSION / prepared.height,
  )
  const width = Math.max(1, prepared.width * displayScale)
  const height = Math.max(1, prepared.height * displayScale)
  return {
    id: makeId(),
    type: 'image',
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
    strokeColor: style.strokeColor,
    fillColor: 'transparent',
    strokeWidth: style.strokeWidth,
    roughness: style.roughness,
    seed: makeSeed(),
    imageSrc: prepared.src,
  }
}
