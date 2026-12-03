import { ZOOM_MIN } from '../constants'
import type { Bounds, CanvasElement, Point, Viewport } from '../types'

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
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

export function getElementBounds(element: CanvasElement): Bounds {
  return normalizeBounds(element.x, element.y, element.width, element.height)
}

export function getElementsBounds(elements: CanvasElement[]): Bounds | null {
  if (elements.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const element of elements) {
    const bounds = getElementBounds(element)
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
      if (distanceToSegment(point, start, end) <= tolerance) {
        return element
      }
      continue
    }

    if (element.type === 'freedraw') {
      const points = element.points ?? []
      if (points.length < 2) {
        if (isPointInBounds(point, inflateBounds(bounds, tolerance))) {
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
        if (distanceToSegment(point, start, end) <= tolerance) {
          return element
        }
      }
      continue
    }

    if (isPointInBounds(point, bounds)) {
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
    boundsIntersect(getElementBounds(element), box),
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
