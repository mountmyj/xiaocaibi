import rough from 'roughjs'
import type { RoughCanvas } from 'roughjs/bin/canvas'
import type { Drawable, Options } from 'roughjs/bin/core'
import { getStroke } from 'perfect-freehand'
import {
  CANVAS_BACKGROUND,
  DEFAULT_FONT_SIZE,
  FONT_FAMILY,
  TEXT_LINE_HEIGHT,
} from '../constants'
import {
  getElementCenter,
  getElementCorners,
  getElementsBounds,
  getSelectedBounds,
  worldToScreen,
} from '../lib/geometry'
import { getCachedImage, loadImage } from '../lib/images'
import { getTransformHandlePoints } from '../lib/transform'
import { getFont } from '../lib/text'
import type { Bounds, CanvasElement, Viewport } from '../types'

const generator = rough.generator()
const drawableCache = new WeakMap<
  CanvasElement,
  { key: string; drawables: Drawable[] }
>()
const freehandOutlines = new WeakMap<
  CanvasElement,
  { key: string; outline: number[][] }
>()

function zoomCacheKey(zoom: number): string {
  return String(Math.max(0.01, Math.round(zoom * 100) / 100))
}

function screenStrokeWidth(element: CanvasElement): number {
  return Math.max(1, element.strokeWidth)
}

function buildOptions(
  element: CanvasElement,
  withFill: boolean,
  zoom: number,
): Options {
  const hasFill = element.fillColor !== 'transparent'
  const screenStroke = screenStrokeWidth(element)
  const worldStroke = screenStroke / Math.max(0.01, zoom)
  const options: Options = {
    seed: element.seed,
    roughness: element.roughness,
    bowing: 0.8,
    stroke: element.strokeColor,
    strokeWidth: worldStroke,
    // 只画一遍轮廓，并锁住顶点，让四条边真正接在一起。
    disableMultiStroke: true,
    preserveVertices: true,
  }

  if (withFill && hasFill) {
    options.fill = element.fillColor
    options.fillStyle = 'hachure'
    options.fillWeight = Math.max(0.8, screenStroke * 0.8) / zoom
    options.hachureGap = Math.max(5, screenStroke * 4)
  }

  return options
}

function getDrawables(element: CanvasElement, zoom: number): Drawable[] {
  const key = zoomCacheKey(zoom)
  const cached = drawableCache.get(element)
  if (cached && cached.key === key) return cached.drawables

  let drawables: Drawable[] = []
  const options = buildOptions(element, true, zoom)

  if (element.type === 'rectangle') {
    if (element.width >= 1 && element.height >= 1) {
      drawables = [
        generator.rectangle(
          element.x,
          element.y,
          element.width,
          element.height,
          options,
        ),
      ]
    }
  } else if (element.type === 'ellipse') {
    if (element.width >= 1 && element.height >= 1) {
      // Rough.js 的 ellipse 使用中心点坐标，而不是左上角。
      drawables = [
        generator.ellipse(
          element.x + element.width / 2,
          element.y + element.height / 2,
          element.width,
          element.height,
          options,
        ),
      ]
    }
  } else if (element.type === 'line' || element.type === 'arrow') {
    const start = { x: element.x, y: element.y }
    const end = {
      x: element.x + element.width,
      y: element.y + element.height,
    }
    const lineOptions = buildOptions(element, false, zoom)
    drawables = [
      generator.line(start.x, start.y, end.x, end.y, lineOptions),
    ]

    if (element.type === 'arrow') {
      const length = Math.hypot(element.width, element.height)
      if (length > 1) {
        const angle = Math.atan2(element.height, element.width)
        const screenHeadLength =
          12 + screenStrokeWidth(element) * 3
        const headLength = Math.min(
          length * 0.4,
          screenHeadLength / Math.max(0.01, zoom),
        )
        const spread = Math.PI / 7
        const left = {
          x: end.x - headLength * Math.cos(angle - spread),
          y: end.y - headLength * Math.sin(angle - spread),
        }
        const right = {
          x: end.x - headLength * Math.cos(angle + spread),
          y: end.y - headLength * Math.sin(angle + spread),
        }
        drawables.push(
          generator.line(end.x, end.y, left.x, left.y, {
            ...lineOptions,
            seed: element.seed + 1,
          }),
          generator.line(end.x, end.y, right.x, right.y, {
            ...lineOptions,
            seed: element.seed + 2,
          }),
        )
      }
    }
  }

  drawableCache.set(element, { key, drawables })
  return drawables
}

function getFreehandOutline(
  element: CanvasElement,
  zoom: number,
): number[][] {
  const key = zoomCacheKey(zoom)
  const cached = freehandOutlines.get(element)
  if (cached && cached.key === key) return cached.outline

  const points = element.points ?? []
  const phase = (element.seed % 997) / 149
  const inputPoints: [number, number, number][] = points.map(
    ([x, y], index) => {
      const slowWave = Math.sin(index * 0.21 + phase) * 0.095
      const fastWave = Math.sin(index * 0.067 + phase * 1.7) * 0.045
      const pressure = Math.max(
        0.26,
        Math.min(0.78, 0.52 + slowWave + fastWave),
      )
      return [x, y, pressure]
    },
  )
  const size =
    Math.max(2.1, screenStrokeWidth(element) * 1.55) /
    Math.max(0.01, zoom)
  const outline = getStroke(inputPoints, {
    size,
    thinning: 0.6,
    smoothing: 0.55,
    streamline: 0.38,
    simulatePressure: false,
    last: true,
    start: { taper: 12, cap: true },
    end: { taper: 14, cap: true },
  })
  freehandOutlines.set(element, { key, outline })
  return outline
}

function drawFreehand(
  context: CanvasRenderingContext2D,
  element: CanvasElement,
  zoom: number,
): void {
  const points = element.points ?? []
  if (points.length === 0) return

  context.save()
  context.fillStyle = element.strokeColor

  if (points.length === 1) {
    const radius =
      Math.max(1, screenStrokeWidth(element) * 0.7) /
      Math.max(0.01, zoom)
    context.beginPath()
    context.arc(
      element.x + points[0][0],
      element.y + points[0][1],
      radius,
      0,
      Math.PI * 2,
    )
    context.fill()
    context.restore()
    return
  }

  const outline = getFreehandOutline(element, zoom)
  if (outline.length === 0) {
    context.restore()
    return
  }

  context.translate(element.x, element.y)
  context.beginPath()
  context.moveTo(outline[0][0], outline[0][1])
  for (let index = 1; index < outline.length; index += 1) {
    context.lineTo(outline[index][0], outline[index][1])
  }
  context.closePath()
  context.fill()
  context.restore()
}

function drawText(
  context: CanvasRenderingContext2D,
  element: CanvasElement,
): void {
  const fontSize = element.fontSize ?? DEFAULT_FONT_SIZE
  const fontFamily = element.fontFamily ?? FONT_FAMILY
  const lines = (element.text ?? '').split('\n')

  context.save()
  context.fillStyle = element.strokeColor
  context.font = getFont(fontSize, fontFamily)
  context.textBaseline = 'top'
  lines.forEach((line, index) => {
    if (line) {
      context.fillText(
        line,
        element.x,
        element.y + index * fontSize * TEXT_LINE_HEIGHT,
      )
    }
  })
  context.restore()
}

function drawImageElement(
  context: CanvasRenderingContext2D,
  element: CanvasElement,
  onAssetLoad?: () => void,
): void {
  const image = getCachedImage(element.imageSrc)
  if (!image) {
    if (element.imageSrc) {
      void loadImage(element.imageSrc)
        .then(() => onAssetLoad?.())
        .catch(() => {})
    }
    return
  }
  context.save()
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    element.x,
    element.y,
    element.width,
    element.height,
  )
  context.restore()
}

function drawElement(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  element: CanvasElement,
  zoom: number,
  onAssetLoad?: () => void,
): void {
  const angle = element.rotation ?? 0
  context.save()
  if (angle) {
    const center = getElementCenter(element)
    context.translate(center.x, center.y)
    context.rotate(angle)
    context.translate(-center.x, -center.y)
  }

  if (element.type === 'freedraw') {
    drawFreehand(context, element, zoom)
  } else if (element.type === 'text') {
    drawText(context, element)
  } else if (element.type === 'image') {
    drawImageElement(context, element, onAssetLoad)
  } else {
    getDrawables(element, zoom).forEach((drawable) =>
      roughCanvas.draw(drawable),
    )
  }
  context.restore()
}

function drawGrid(
  context: CanvasRenderingContext2D,
  viewport: Viewport,
  width: number,
  height: number,
): void {
  let step = 24 * viewport.zoom
  while (step < 18) step *= 2
  while (step > 46) step /= 2

  const offsetX = ((viewport.scrollX % step) + step) % step
  const offsetY = ((viewport.scrollY % step) + step) % step
  const radius = 0.9

  context.save()
  context.fillStyle = 'rgba(92, 82, 63, 0.16)'
  context.beginPath()
  for (let x = offsetX; x < width; x += step) {
    for (let y = offsetY; y < height; y += step) {
      context.rect(x - radius, y - radius, radius * 2, radius * 2)
    }
  }
  context.fill()
  context.restore()
}

function drawSelection(
  context: CanvasRenderingContext2D,
  elements: CanvasElement[],
  selectedIds: string[],
  viewport: Viewport,
): void {
  if (selectedIds.length === 0) return
  const zoom = viewport.zoom
  const selected =
    selectedIds.length === 1
      ? elements.find((element) => element.id === selectedIds[0])
      : undefined

  context.save()
  context.strokeStyle = '#4c6ef5'
  context.lineWidth = 1.5 / zoom
  context.setLineDash([6 / zoom, 4 / zoom])

  if (!selected) {
    const bounds = getSelectedBounds(elements, selectedIds)
    if (!bounds) {
      context.restore()
      return
    }
    const padding = 4 / zoom
    context.strokeRect(
      bounds.x - padding,
      bounds.y - padding,
      bounds.width + padding * 2,
      bounds.height + padding * 2,
    )
    context.restore()
    return
  }

  const corners = getElementCorners(selected)
  context.beginPath()
  context.moveTo(corners[0].x, corners[0].y)
  for (let index = 1; index < corners.length; index += 1) {
    context.lineTo(corners[index].x, corners[index].y)
  }
  context.closePath()
  context.stroke()

  const handles = getTransformHandlePoints(selected, zoom)
  const rotateHandle = handles.find((item) => item.handle === 'rotate')
  const topMiddle = {
    x: (corners[0].x + corners[1].x) / 2,
    y: (corners[0].y + corners[1].y) / 2,
  }
  if (rotateHandle) {
    context.setLineDash([])
    context.beginPath()
    context.moveTo(topMiddle.x, topMiddle.y)
    context.lineTo(rotateHandle.point.x, rotateHandle.point.y)
    context.stroke()
  }

  const size = 7 / zoom
  context.setLineDash([])
  context.fillStyle = '#fffdf8'
  context.lineWidth = 1.2 / zoom
  for (const item of handles) {
    if (item.handle === 'rotate') {
      context.beginPath()
      context.arc(item.point.x, item.point.y, size * 0.62, 0, Math.PI * 2)
      context.fill()
      context.stroke()
      continue
    }
    context.fillRect(
      item.point.x - size / 2,
      item.point.y - size / 2,
      size,
      size,
    )
    context.strokeRect(
      item.point.x - size / 2,
      item.point.y - size / 2,
      size,
      size,
    )
  }

  if (
    selected.type === 'arrow' &&
    (selected.startBinding || selected.endBinding)
  ) {
    const start = { x: selected.x, y: selected.y }
    const end = {
      x: selected.x + selected.width,
      y: selected.y + selected.height,
    }
    context.fillStyle = '#4c6ef5'
    for (const point of [start, end]) {
      context.beginPath()
      context.arc(point.x, point.y, 3 / zoom, 0, Math.PI * 2)
      context.fill()
    }
  }

  context.restore()
}

function drawMarquee(
  context: CanvasRenderingContext2D,
  box: Bounds,
  viewport: Viewport,
): void {
  const topLeft = worldToScreen({ x: box.x, y: box.y }, viewport)
  const width = box.width * viewport.zoom
  const height = box.height * viewport.zoom

  context.save()
  context.fillStyle = 'rgba(76, 110, 245, 0.08)'
  context.strokeStyle = 'rgba(76, 110, 245, 0.85)'
  context.lineWidth = 1.2
  context.setLineDash([5, 4])
  context.fillRect(topLeft.x, topLeft.y, width, height)
  context.strokeRect(topLeft.x, topLeft.y, width, height)
  context.restore()
}

export interface RenderOptions {
  elements: CanvasElement[]
  viewport: Viewport
  width: number
  height: number
  selectedIds?: string[]
  draft?: CanvasElement | null
  marquee?: Bounds | null
  hiddenIds?: string[]
  showGrid?: boolean
  onAssetLoad?: () => void
}

export function renderCanvas(
  canvas: HTMLCanvasElement,
  options: RenderOptions,
): void {
  const {
    elements,
    viewport,
    width,
    height,
    selectedIds = [],
    draft = null,
    marquee = null,
    hiddenIds = [],
    showGrid = true,
    onAssetLoad,
  } = options

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 3)
  const pixelWidth = Math.max(1, Math.round(width * pixelRatio))
  const pixelHeight = Math.max(1, Math.round(height * pixelRatio))

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }

  const context = canvas.getContext('2d')
  if (!context) return

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, pixelWidth, pixelHeight)
  context.fillStyle = CANVAS_BACKGROUND
  context.fillRect(0, 0, pixelWidth, pixelHeight)

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  if (showGrid) {
    drawGrid(context, viewport, width, height)
  }

  const hidden = new Set(hiddenIds)
  const visible = elements.filter((element) => !hidden.has(element.id))
  const roughCanvas = rough.canvas(canvas)

  context.save()
  context.translate(viewport.scrollX, viewport.scrollY)
  context.scale(viewport.zoom, viewport.zoom)
  for (const element of visible) {
    drawElement(context, roughCanvas, element, viewport.zoom, onAssetLoad)
  }
  if (draft) {
    drawElement(context, roughCanvas, draft, viewport.zoom, onAssetLoad)
  }
  drawSelection(context, visible, selectedIds, viewport)
  context.restore()

  if (marquee) {
    drawMarquee(context, marquee, viewport)
  }
}

export async function renderElementsToCanvas(
  elements: CanvasElement[],
): Promise<HTMLCanvasElement | null> {
  const bounds = getElementsBounds(elements)
  if (!bounds) return null

  await Promise.all(
    elements
      .filter(
        (element): element is CanvasElement & { imageSrc: string } =>
          element.type === 'image' && Boolean(element.imageSrc),
      )
      .map((element) => loadImage(element.imageSrc).catch(() => null)),
  )

  const padding = 40
  const contentWidth = Math.max(1, bounds.width) + padding * 2
  const contentHeight = Math.max(1, bounds.height) + padding * 2
  const maxDimension = 4096
  const scale = Math.min(
    2,
    maxDimension / contentWidth,
    maxDimension / contentHeight,
  )
  const pixelWidth = Math.max(1, Math.ceil(contentWidth * scale))
  const pixelHeight = Math.max(1, Math.ceil(contentHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = CANVAS_BACKGROUND
  context.fillRect(0, 0, pixelWidth, pixelHeight)
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.translate(-bounds.x + padding, -bounds.y + padding)

  const roughCanvas = rough.canvas(canvas)
  elements.forEach((element) => drawElement(context, roughCanvas, element, 1))

  return canvas
}
