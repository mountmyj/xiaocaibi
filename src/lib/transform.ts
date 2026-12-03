import { measureText } from './text'
import {
  clamp,
  getElementBounds,
  getElementCenter,
  normalizeAngle,
  rotatePoint,
} from './geometry'
import type { CanvasElement, Point } from '../types'

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export type TransformHandle = ResizeHandle | 'rotate'

export interface HandlePoint {
  handle: TransformHandle
  point: Point
}

const CORNER_HANDLES: ResizeHandle[] = ['nw', 'ne', 'se', 'sw']
const EDGE_HANDLES: ResizeHandle[] = ['n', 'e', 's', 'w']
const MIN_SIZE = 8
const ROTATE_OFFSET = 30

function isCorner(handle: ResizeHandle): boolean {
  return handle.length === 2
}

/** 控制点按“左上、上、右上、右、右下、下、左下、左”排列。 */
export function getTransformHandlePoints(
  element: CanvasElement,
  zoom: number,
): HandlePoint[] {
  const bounds = getElementBounds(element)
  const center = getElementCenter(element)
  const angle = element.rotation ?? 0
  const left = bounds.x
  const top = bounds.y
  const right = bounds.x + bounds.width
  const bottom = bounds.y + bounds.height
  const midX = bounds.x + bounds.width / 2
  const midY = bounds.y + bounds.height / 2

  const localHandles: Record<ResizeHandle, Point> = {
    nw: { x: left, y: top },
    n: { x: midX, y: top },
    ne: { x: right, y: top },
    e: { x: right, y: midY },
    se: { x: right, y: bottom },
    s: { x: midX, y: bottom },
    sw: { x: left, y: bottom },
    w: { x: left, y: midY },
  }

  const handles: ResizeHandle[] =
    element.type === 'text'
      ? CORNER_HANDLES
      : [...CORNER_HANDLES, ...EDGE_HANDLES]
  const result: HandlePoint[] = handles.map((handle) => ({
    handle,
    point: rotatePoint(localHandles[handle], center, angle),
  }))

  const rotateLocal = {
    x: midX,
    y: top - ROTATE_OFFSET / Math.max(0.01, zoom),
  }
  result.push({
    handle: 'rotate',
    point: rotatePoint(rotateLocal, center, angle),
  })
  return result
}

export function getHandleAtPoint(
  element: CanvasElement,
  point: Point,
  zoom: number,
): TransformHandle | null {
  const radius = 10 / Math.max(0.01, zoom)
  const handles = getTransformHandlePoints(element, zoom)
  // 旋转点优先，避免与上方边中点冲突。
  for (const item of handles) {
    if (item.handle !== 'rotate') continue
    if (Math.hypot(point.x - item.point.x, point.y - item.point.y) <= radius) {
      return 'rotate'
    }
  }
  for (const item of handles) {
    if (item.handle === 'rotate') continue
    if (Math.hypot(point.x - item.point.x, point.y - item.point.y) <= radius) {
      return item.handle
    }
  }
  return null
}

function anchorForHandle(
  handle: ResizeHandle,
  bounds: { x: number; y: number; width: number; height: number },
): { point: Point; dirX: number; dirY: number; hasX: boolean; hasY: boolean } {
  const left = bounds.x
  const top = bounds.y
  const right = bounds.x + bounds.width
  const bottom = bounds.y + bounds.height
  const midX = bounds.x + bounds.width / 2
  const midY = bounds.y + bounds.height / 2

  switch (handle) {
    case 'nw':
      return {
        point: { x: right, y: bottom },
        dirX: -1,
        dirY: -1,
        hasX: true,
        hasY: true,
      }
    case 'n':
      return {
        point: { x: midX, y: bottom },
        dirX: 0,
        dirY: -1,
        hasX: false,
        hasY: true,
      }
    case 'ne':
      return {
        point: { x: left, y: bottom },
        dirX: 1,
        dirY: -1,
        hasX: true,
        hasY: true,
      }
    case 'e':
      return {
        point: { x: left, y: midY },
        dirX: 1,
        dirY: 0,
        hasX: true,
        hasY: false,
      }
    case 'se':
      return {
        point: { x: left, y: top },
        dirX: 1,
        dirY: 1,
        hasX: true,
        hasY: true,
      }
    case 's':
      return {
        point: { x: midX, y: top },
        dirX: 0,
        dirY: 1,
        hasX: false,
        hasY: true,
      }
    case 'sw':
      return {
        point: { x: right, y: top },
        dirX: -1,
        dirY: 1,
        hasX: true,
        hasY: true,
      }
    case 'w':
      return {
        point: { x: right, y: midY },
        dirX: -1,
        dirY: 0,
        hasX: true,
        hasY: false,
      }
    default:
      return {
        point: { x: midX, y: midY },
        dirX: 0,
        dirY: 0,
        hasX: false,
        hasY: false,
      }
  }
}

/**
 * 以“对角/对边固定”的方式缩放元素。
 * 旋转时仍在元素局部坐标系计算，因此控制点会跟着图形一起旋转。
 */
export function resizeElement(
  original: CanvasElement,
  handle: ResizeHandle,
  pointer: Point,
  shiftKey = false,
): CanvasElement {
  const bounds = getElementBounds(original)
  const center = getElementCenter(original)
  const angle = original.rotation ?? 0
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const u = { x: cos, y: sin }
  const v = { x: -sin, y: cos }
  const anchor = anchorForHandle(handle, bounds)
  const anchorWorld = rotatePoint(anchor.point, center, angle)
  const toPointer = {
    x: pointer.x - anchorWorld.x,
    y: pointer.y - anchorWorld.y,
  }
  const alongX = toPointer.x * u.x + toPointer.y * u.y
  const alongY = toPointer.x * v.x + toPointer.y * v.y

  let width = anchor.hasX
    ? Math.max(MIN_SIZE, alongX * anchor.dirX)
    : bounds.width
  let height = anchor.hasY
    ? Math.max(MIN_SIZE, alongY * anchor.dirY)
    : bounds.height

  if (shiftKey && isCorner(handle) && bounds.width > 0 && bounds.height > 0) {
    const scale = Math.max(width / bounds.width, height / bounds.height)
    width = Math.max(MIN_SIZE, bounds.width * scale)
    height = Math.max(MIN_SIZE, bounds.height * scale)
  }

  const nextCenter = { ...anchorWorld }
  if (anchor.hasX) {
    nextCenter.x += u.x * (width / 2) * anchor.dirX
    nextCenter.y += u.y * (width / 2) * anchor.dirX
  }
  if (anchor.hasY) {
    nextCenter.x += v.x * (height / 2) * anchor.dirY
    nextCenter.y += v.y * (height / 2) * anchor.dirY
  }

  const topLeft = {
    x: nextCenter.x - width / 2,
    y: nextCenter.y - height / 2,
  }
  const rotation = original.rotation

  if (original.type === 'text') {
    const scale = height / Math.max(1, bounds.height)
    const fontSize = clamp((original.fontSize ?? 22) * scale, 8, 240)
    const textSize = measureText(
      original.text ?? '',
      fontSize,
      original.fontFamily,
    )
    return {
      ...original,
      x: nextCenter.x - textSize.width / 2,
      y: nextCenter.y - textSize.height / 2,
      width: textSize.width,
      height: textSize.height,
      fontSize,
      rotation,
    }
  }

  if (original.type === 'freedraw') {
    const scaleX = width / Math.max(1, bounds.width)
    const scaleY = height / Math.max(1, bounds.height)
    return {
      ...original,
      x: topLeft.x,
      y: topLeft.y,
      width,
      height,
      points: (original.points ?? []).map(([x, y]) => [
        x * scaleX,
        y * scaleY,
      ]),
      rotation,
    }
  }

  const flipX = original.width < 0
  const flipY = original.height < 0
  return {
    ...original,
    x: flipX ? topLeft.x + width : topLeft.x,
    y: flipY ? topLeft.y + height : topLeft.y,
    width: flipX ? -width : width,
    height: flipY ? -height : height,
    rotation,
  }
}

export function rotateElement(
  original: CanvasElement,
  pointer: Point,
  startAngle: number,
  startRotation: number,
  shiftKey: boolean,
): CanvasElement {
  const center = getElementCenter(original)
  const currentAngle = Math.atan2(pointer.y - center.y, pointer.x - center.x)
  let rotation = startRotation + currentAngle - startAngle
  if (shiftKey) {
    const step = Math.PI / 12
    rotation = Math.round(rotation / step) * step
  }
  return { ...original, rotation: normalizeAngle(rotation) }
}
