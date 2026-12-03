import { ZOOM_MIN } from '../constants'
import type { Bounds, CanvasElement, Point, Viewport } from '../types'

const TWO_PI = Math.PI * 2

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizeAngle(angle: number): number {
  let next = angle % TWO_PI
  if (next > Math.PI) next -= TWO_PI
  if (next < -Math.PI) next += TWO_PI
  return next
}

export function normalizeBounds(
  x: number,
  y: number,
  width: number,
  height: number,
): Bounds {
  return {
    x: Math.min(x, x + width),
    y: Math.min(y, y + height),
    width: Math.abs(width),
    height: Math.abs(height),
  }
}

export function rotatePoint(
  point: Point,
  center: Point,
  angle: number,
): Point {
  if (angle === 0) return point
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dx = point.x - center.x
  const dy = point.y - center.y
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  }
}

/** 元素未旋转时的局部包围盒。 */
export function getElementBounds(element: CanvasElement): Bounds {
  return normalizeBounds(element.x, element.y, element.width, element.height)
}

export function getElementCenter(element: CanvasElement): Point {
  const bounds = getElementBounds(element)
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  }
}

/** 元素的四个局部角点，按左上、右上、右下、左下排列；已应用 rotation。 */
export function getElementCorners(element: CanvasElement): Point[] {
  const bounds = getElementBounds(element)
  const topLeft = { x: bounds.x, y: bounds.y }
  const topRight = { x: bounds.x + bounds.width, y: bounds.y }
  const bottomRight = {
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height,
  }
  const bottomLeft = { x: bounds.x, y: bounds.y + bounds.height }
  const center = getElementCenter(element)
  const angle = element.rotation ?? 0
  return [topLeft, topRight, bottomRight, bottomLeft].map((corner) =>
    rotatePoint(corner, center, angle),
  )
}

/** 元素旋转后的轴对齐包围盒，用于导出、适配视口和框选。 */
export function getElementAABB(element: CanvasElement): Bounds {
  if (!element.rotation) return getElementBounds(element)
  const corners = getElementCorners(element)
  const xs = corners.map((point) => point.x)
  const ys = corners.map((point) => point.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** 把世界坐标点转换到元素未旋转的局部坐标系。 */
export function toElementLocalPoint(
  point: Point,
  element: CanvasElement,
): Point {
  const angle = element.rotation ?? 0
  if (!angle) return point
  return rotatePoint(point, getElementCenter(element), -angle)
}

export function getElementsBounds(elements: CanvasElement[]): Bounds | null {
  if (elements.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const element of elements) {
    const bounds = getElementAABB(element)
    minX = Math.min(minX, bounds.x)
    minY = Math.min(minY, bounds.y)
    maxX = Math.max(maxX, bounds.x + bounds.width)
    maxY = Math.max(maxY, bounds.y + bounds.height)
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function getSelectedBounds(
  elements: CanvasElement[],
  ids: string[],
): Bounds | null {
  const selected = new Set(ids)
  return getElementsBounds(elements.filter((el) => selected.has(el.id)))
}

export function screenToWorld(point: Point, viewport: Viewport): Point {
  return {
    x: (point.x - viewport.scrollX) / viewport.zoom,
    y: (point.y - viewport.scrollY) / viewport.zoom,
  }
}

export function worldToScreen(point: Point, viewport: Viewport): Point {
  return {
    x: point.x * viewport.zoom + viewport.scrollX,
    y: point.y * viewport.zoom + viewport.scrollY,
  }
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy

  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y)
  }

  const t = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
    0,
    1,
  )
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy))
}

export function isPointInBounds(point: Point, bounds: Bounds): boolean {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  )
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  )
}

export function inflateBounds(bounds: Bounds, amount: number): Bounds {
  return {
    x: bounds.x - amount,
    y: bounds.y - amount,
    width: bounds.width + amount * 2,
    height: bounds.height + amount * 2,
  }
}

export function getElementAtPoint(
  elements: CanvasElement[],
  point: Point,
  viewportZoom: number,
): CanvasElement | null {
  const screenTolerance = 8

  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index]
    const localPoint = toElementLocalPoint(point, element)
    const bounds = getElementBounds(element)
    // strokeWidth 现在是屏幕像素，命中容差也要按缩放换算。
    const tolerance =
      (screenTolerance + element.strokeWidth / 2) / viewportZoom

    if (element.type === 'line' || element.type === 'arrow') {
      const start = { x: element.x, y: element.y }
      const end = {
        x: element.x + element.width,
        y: element.y + element.height,
      }
      if (distanceToSegment(localPoint, start, end) <= tolerance) {
        return element
      }
      continue
    }

    if (element.type === 'freedraw') {
      const points = element.points ?? []
      if (points.length < 2) {
        if (isPointInBounds(localPoint, inflateBounds(bounds, tolerance))) {
          return element
        }
        continue
      }
      for (let i = 1; i < points.length; i += 1) {
        const start = {
          x: element.x + points[i - 1][0],
          y: element.y + points[i - 1][1],
        }
        const end = {
          x: element.x + points[i][0],
          y: element.y + points[i][1],
        }
        if (distanceToSegment(localPoint, start, end) <= tolerance) {
          return element
        }
      }
      continue
    }

    if (isPointInBounds(localPoint, inflateBounds(bounds, tolerance))) {
      return element
    }
  }

  return null
}

export function getElementsInBox(
  elements: CanvasElement[],
  box: Bounds,
): CanvasElement[] {
  return elements.filter((element) =>
    boundsIntersect(getElementAABB(element), box),
  )
}

export function fitViewport(
  bounds: Bounds,
  width: number,
  height: number,
  padding = 120,
): Viewport {
  const availableWidth = Math.max(1, width - padding * 2)
  const availableHeight = Math.max(1, height - padding * 2)
  const zoom = clamp(
    Math.min(
      availableWidth / Math.max(1, bounds.width),
      availableHeight / Math.max(1, bounds.height),
      1,
    ),
    ZOOM_MIN,
    1,
  )

  return {
    zoom,
    scrollX: width / 2 - (bounds.x + bounds.width / 2) * zoom,
    scrollY: height / 2 - (bounds.y + bounds.height / 2) * zoom,
  }
}
