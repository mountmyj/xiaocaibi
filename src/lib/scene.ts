import {
  DEFAULT_FONT_SIZE,
  DEFAULT_STYLE,
  FONT_FAMILY,
  FONT_OPTIONS,
  SCENE_VERSION,
  ZOOM_MAX,
  ZOOM_MIN,
} from '../constants'
import type {
  CanvasElement,
  ElementBinding,
  ElementType,
  SceneData,
  Viewport,
} from '../types'
import { syncBoundArrows } from './bindings'
import { clamp, normalizeAngle } from './geometry'
import { measureText } from './text'

const ELEMENT_TYPES: ElementType[] = [
  'rectangle',
  'ellipse',
  'line',
  'arrow',
  'freedraw',
  'text',
  'image',
]

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|transparent)$/i
const FONT_FAMILIES = new Set(FONT_OPTIONS.map((option) => option.family))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && COLOR_PATTERN.test(value.trim())
    ? value.trim()
    : fallback
}

function safeFontFamily(value: unknown): string {
  return typeof value === 'string' && FONT_FAMILIES.has(value)
    ? value
    : FONT_FAMILY
}

function parseBinding(value: unknown): ElementBinding | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value.elementId !== 'string' || !value.elementId.trim()) {
    return undefined
  }
  const anchorX = finiteNumber(value.anchorX, NaN)
  const anchorY = finiteNumber(value.anchorY, NaN)
  if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) return undefined
  return {
    elementId: value.elementId.trim().slice(0, 120),
    anchorX: clamp(anchorX, 0, 1),
    anchorY: clamp(anchorY, 0, 1),
  }
}

function makeId(index: number): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `element-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`
}

function sanitizeViewport(value: unknown): Viewport | undefined {
  if (!isRecord(value)) return undefined
  const scrollX = finiteNumber(value.scrollX, NaN)
  const scrollY = finiteNumber(value.scrollY, NaN)
  const zoom = finiteNumber(value.zoom, NaN)
  if (!Number.isFinite(scrollX) || !Number.isFinite(scrollY)) return undefined
  if (!Number.isFinite(zoom)) return undefined
  return {
    scrollX,
    scrollY,
    zoom: clamp(zoom, ZOOM_MIN, ZOOM_MAX),
  }
}

function sanitizeElement(
  value: unknown,
  index: number,
  usedIds: Set<string>,
): CanvasElement | null {
  if (!isRecord(value)) return null
  if (!ELEMENT_TYPES.includes(value.type as ElementType)) return null

  const type = value.type as ElementType
  const x = finiteNumber(value.x, NaN)
  const y = finiteNumber(value.y, NaN)
  let width = finiteNumber(value.width, NaN)
  let height = finiteNumber(value.height, NaN)
  if (![x, y, width, height].every(Number.isFinite)) return null

  let id =
    typeof value.id === 'string' && value.id.trim()
      ? value.id.trim().slice(0, 120)
      : makeId(index)
  if (usedIds.has(id)) id = makeId(index)
  usedIds.add(id)

  const fontSize = clamp(
    finiteNumber(value.fontSize, DEFAULT_FONT_SIZE),
    8,
    240,
  )
  const rotation = normalizeAngle(finiteNumber(value.rotation, 0))
  const arrowBindings =
    type === 'arrow'
      ? {
          startBinding: parseBinding(value.startBinding),
          endBinding: parseBinding(value.endBinding),
        }
      : {}
  const base: CanvasElement = {
    id,
    type,
    x,
    y,
    width,
    height,
    strokeColor: safeColor(value.strokeColor, DEFAULT_STYLE.strokeColor),
    fillColor: safeColor(value.fillColor, DEFAULT_STYLE.fillColor),
    strokeWidth: clamp(
      finiteNumber(value.strokeWidth, DEFAULT_STYLE.strokeWidth),
      1,
      24,
    ),
    roughness: clamp(
      finiteNumber(value.roughness, DEFAULT_STYLE.roughness),
      0,
      3,
    ),
    seed: Math.max(1, Math.round(finiteNumber(value.seed, Math.random() * 1e9))),
    ...(rotation ? { rotation } : {}),
    ...arrowBindings,
  }

  if (type === 'image') {
    const imageSrc = typeof value.imageSrc === 'string' ? value.imageSrc : ''
    if (!imageSrc.startsWith('data:image/') || imageSrc.length > 12_000_000) {
      return null
    }
    const left = Math.min(x, x + width)
    const top = Math.min(y, y + height)
    width = Math.abs(width)
    height = Math.abs(height)
    if (width < 1 || height < 1) return null
    return {
      ...base,
      x: left,
      y: top,
      width,
      height,
      imageSrc,
      fillColor: 'transparent',
    }
  }

  if (type === 'text') {
    const text = typeof value.text === 'string' ? value.text.slice(0, 10000) : ''
    if (!text.trim()) return null
    const fontFamily = safeFontFamily(value.fontFamily)
    const size = measureText(text, fontSize, fontFamily)
    return {
      ...base,
      text,
      fontSize,
      fontFamily,
      width: size.width,
      height: size.height,
    }
  }

  if (type === 'freedraw') {
    if (!Array.isArray(value.points)) return null
    const points = value.points
      .slice(0, 20000)
      .filter(
        (point): point is [number, number] =>
          Array.isArray(point) &&
          point.length >= 2 &&
          Number.isFinite(point[0]) &&
          Number.isFinite(point[1]),
      )
    if (points.length === 0) return null

    const minX = Math.min(...points.map((point) => point[0]))
    const minY = Math.min(...points.map((point) => point[1]))
    const maxX = Math.max(...points.map((point) => point[0]))
    const maxY = Math.max(...points.map((point) => point[1]))

    return {
      ...base,
      x: x + minX,
      y: y + minY,
      width: maxX - minX,
      height: maxY - minY,
      points: points.map((point) => [point[0] - minX, point[1] - minY]),
    }
  }

  if (type === 'rectangle' || type === 'ellipse') {
    const left = Math.min(x, x + width)
    const top = Math.min(y, y + height)
    width = Math.abs(width)
    height = Math.abs(height)
    return { ...base, x: left, y: top, width, height }
  }

  return { ...base, x, y, width, height }
}

export function createSceneDocument(
  elements: CanvasElement[],
  viewport: Viewport,
): object {
  return {
    format: 'xiaocaibi',
    version: SCENE_VERSION,
    exportedAt: new Date().toISOString(),
    viewport,
    elements,
  }
}

export function serializeScene(
  elements: CanvasElement[],
  viewport: Viewport,
): string {
  return JSON.stringify(createSceneDocument(elements, viewport))
}

export function parseScene(text: string): SceneData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('文件不是有效的 JSON')
  }

  const source = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.elements)
      ? raw.elements
      : null

  if (!source) {
    throw new Error('没有找到 elements 数组，可能不是小彩笔画布文件')
  }
  if (source.length > 20000) {
    throw new Error('图形数量过多，无法导入')
  }

  const usedIds = new Set<string>()
  const elements = source
    .map((value, index) => sanitizeElement(value, index, usedIds))
    .filter((element): element is CanvasElement => element !== null)

  if (source.length > 0 && elements.length === 0) {
    throw new Error('文件里没有可识别的图形')
  }

  return {
    elements: syncBoundArrows(elements),
    viewport: isRecord(raw) ? sanitizeViewport(raw.viewport) : undefined,
  }
}
