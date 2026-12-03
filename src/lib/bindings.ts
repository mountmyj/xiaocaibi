import {
  getElementBounds,
  getElementCenter,
  rotatePoint,
  toElementLocalPoint,
} from './geometry'
import type {
  BindableElementType,
  CanvasElement,
  ElementBinding,
  Point,
} from '../types'

const BINDABLE_TYPES = new Set<BindableElementType>([
  'rectangle',
  'ellipse',
  'image',
])

export function isBindableElement(
  element: CanvasElement | undefined,
): element is CanvasElement {
  return Boolean(
    element && BINDABLE_TYPES.has(element.type as BindableElementType),
  )
}

/** 返回箭头端点可吸附的图形；先命中后绘制的元素。 */
export function findBindableAtPoint(
  elements: CanvasElement[],
  point: Point,
  zoom: number,
): CanvasElement | null {
  const tolerance = 12 / Math.max(0.01, zoom)
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index]
    if (!isBindableElement(element)) continue
    const localPoint = toElementLocalPoint(point, element)
    const bounds = getElementBounds(element)
    if (
      localPoint.x >= bounds.x - tolerance &&
      localPoint.x <= bounds.x + bounds.width + tolerance &&
      localPoint.y >= bounds.y - tolerance &&
      localPoint.y <= bounds.y + bounds.height + tolerance
    ) {
      return element
    }
  }
  return null
}

/**
 * 从图形中心朝 toward 方向投射到边界，返回归一化锚点和世界坐标。
 * 矩形/图片用边界射线，椭圆用椭圆射线。
 */
export function getBoundaryAnchor(
  element: CanvasElement,
  toward: Point,
): { binding: ElementBinding; point: Point } {
  const bounds = getElementBounds(element)
  const center = getElementCenter(element)
  const localToward = toElementLocalPoint(toward, element)
  let dx = localToward.x - center.x
  let dy = localToward.y - center.y
  if (Math.hypot(dx, dy) < 0.001) {
    dx = 1
    dy = 0
  }

  const halfWidth = Math.max(0.001, bounds.width / 2)
  const halfHeight = Math.max(0.001, bounds.height / 2)
  let boundary: Point

  if (element.type === 'ellipse') {
    const scale =
      1 /
      Math.sqrt(
        (dx * dx) / (halfWidth * halfWidth) +
          (dy * dy) / (halfHeight * halfHeight),
      )
    boundary = {
      x: center.x + dx * scale,
      y: center.y + dy * scale,
    }
  } else {
    const tx =
      Math.abs(dx) > 0.0001 ? halfWidth / Math.abs(dx) : Number.POSITIVE_INFINITY
    const ty =
      Math.abs(dy) > 0.0001
        ? halfHeight / Math.abs(dy)
        : Number.POSITIVE_INFINITY
    const scale = Math.min(tx, ty)
    boundary = {
      x: center.x + dx * scale,
      y: center.y + dy * scale,
    }
  }

  const anchorX =
    bounds.width > 0 ? (boundary.x - bounds.x) / bounds.width : 0.5
  const anchorY =
    bounds.height > 0 ? (boundary.y - bounds.y) / bounds.height : 0.5
  const angle = element.rotation ?? 0
  return {
    binding: {
      elementId: element.id,
      anchorX: Math.min(1, Math.max(0, anchorX)),
      anchorY: Math.min(1, Math.max(0, anchorY)),
    },
    point: rotatePoint(boundary, center, angle),
  }
}

export function getAnchorWorldPoint(
  element: CanvasElement,
  binding: ElementBinding,
): Point {
  const bounds = getElementBounds(element)
  const localPoint = {
    x: bounds.x + binding.anchorX * bounds.width,
    y: bounds.y + binding.anchorY * bounds.height,
  }
  return rotatePoint(localPoint, getElementCenter(element), element.rotation ?? 0)
}

export function getArrowEndpoints(element: CanvasElement): {
  start: Point
  end: Point
} {
  return {
    start: { x: element.x, y: element.y },
    end: { x: element.x + element.width, y: element.y + element.height },
  }
}

/**
 * 箭头创建完成时，根据起点/终点附近是否有可绑定图形，生成吸附信息。
 * 两端的锚点都朝对方端点投射，保证箭头落在图形边缘。
 */
export function applyArrowBindings(
  arrow: CanvasElement,
  elements: CanvasElement[],
  zoom: number,
): CanvasElement {
  if (arrow.type !== 'arrow') return arrow
  const rawStart = { x: arrow.x, y: arrow.y }
  const rawEnd = { x: arrow.x + arrow.width, y: arrow.y + arrow.height }
  const startTarget = findBindableAtPoint(elements, rawStart, zoom)
  const endTarget = findBindableAtPoint(elements, rawEnd, zoom)
  if (startTarget?.id === endTarget?.id) return arrow

  let start = rawStart
  let end = rawEnd
  let startBinding: ElementBinding | undefined
  let endBinding: ElementBinding | undefined

  if (endTarget) {
    const anchor = getBoundaryAnchor(endTarget, rawStart)
    end = anchor.point
    endBinding = anchor.binding
  }
  if (startTarget) {
    const anchor = getBoundaryAnchor(startTarget, end)
    start = anchor.point
    startBinding = anchor.binding
  }
  if (endTarget) {
    const anchor = getBoundaryAnchor(endTarget, start)
    end = anchor.point
    endBinding = anchor.binding
  }

  return {
    ...arrow,
    x: start.x,
    y: start.y,
    width: end.x - start.x,
    height: end.y - start.y,
    startBinding,
    endBinding,
  }
}

/** 图形移动/缩放/旋转后，更新所有绑定到它的箭头端点。 */
export function syncBoundArrows(elements: CanvasElement[]): CanvasElement[] {
  const hasBindings = elements.some(
    (element) =>
      element.type === 'arrow' &&
      Boolean(element.startBinding || element.endBinding),
  )
  if (!hasBindings) return elements

  const byId = new Map(elements.map((element) => [element.id, element]))
  let changed = false

  const next = elements.map((element) => {
    if (element.type !== 'arrow') return element

    let startBinding = element.startBinding
    let endBinding = element.endBinding
    const startTarget = startBinding
      ? byId.get(startBinding.elementId)
      : undefined
    const endTarget = endBinding ? byId.get(endBinding.elementId) : undefined

    if (!isBindableElement(startTarget)) startBinding = undefined
    if (!isBindableElement(endTarget)) endBinding = undefined
    if (
      startBinding &&
      endBinding &&
      startBinding.elementId === endBinding.elementId
    ) {
      endBinding = undefined
    }

    const endpoints = getArrowEndpoints(element)
    const start = startBinding
      ? getAnchorWorldPoint(startTarget as CanvasElement, startBinding)
      : endpoints.start
    const end = endBinding
      ? getAnchorWorldPoint(endTarget as CanvasElement, endBinding)
      : endpoints.end

    const geometryChanged =
      Math.abs(start.x - element.x) > 0.001 ||
      Math.abs(start.y - element.y) > 0.001 ||
      Math.abs(end.x - (element.x + element.width)) > 0.001 ||
      Math.abs(end.y - (element.y + element.height)) > 0.001
    const bindingChanged =
      startBinding !== element.startBinding || endBinding !== element.endBinding

    if (!geometryChanged && !bindingChanged) return element
    changed = true
    return {
      ...element,
      x: start.x,
      y: start.y,
      width: end.x - start.x,
      height: end.y - start.y,
      startBinding,
      endBinding,
    }
  })

  return changed ? next : elements
}

/** 删除图形后，断开指向它的箭头，但保留箭头当前位置。 */
export function clearBindingsTo(
  elements: CanvasElement[],
  removedIds: Set<string>,
): CanvasElement[] {
  let changed = false
  const next = elements.map((element) => {
    if (element.type !== 'arrow') return element
    const removeStart =
      element.startBinding && removedIds.has(element.startBinding.elementId)
    const removeEnd =
      element.endBinding && removedIds.has(element.endBinding.elementId)
    if (!removeStart && !removeEnd) return element
    changed = true
    return {
      ...element,
      startBinding: removeStart ? undefined : element.startBinding,
      endBinding: removeEnd ? undefined : element.endBinding,
    }
  })
  return changed ? next : elements
}

/** 复制/粘贴时，把绑定目标映射到新 id；目标不在剪贴板内则断开。 */
export function remapBindings(
  elements: CanvasElement[],
  idMap: Map<string, string>,
): CanvasElement[] {
  return elements.map((element) => {
    if (element.type !== 'arrow') return element
    const remap = (binding: ElementBinding | undefined) => {
      if (!binding) return undefined
      const nextId = idMap.get(binding.elementId)
      return nextId ? { ...binding, elementId: nextId } : undefined
    }
    let startBinding = remap(element.startBinding)
    let endBinding = remap(element.endBinding)
    if (
      startBinding &&
      endBinding &&
      startBinding.elementId === endBinding.elementId
    ) {
      endBinding = undefined
    }
    return { ...element, startBinding, endBinding }
  })
}

export function arrowHasExternalBinding(
  element: CanvasElement,
  movingIds: Set<string>,
): boolean {
  if (element.type !== 'arrow') return false
  return Boolean(
    (element.startBinding &&
      !movingIds.has(element.startBinding.elementId)) ||
      (element.endBinding && !movingIds.has(element.endBinding.elementId)),
  )
}
