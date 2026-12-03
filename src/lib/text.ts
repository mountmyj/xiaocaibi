import { FONT_FAMILY, TEXT_LINE_HEIGHT } from '../constants'

let measureCanvas: HTMLCanvasElement | null = null

function getMeasureContext(): CanvasRenderingContext2D {
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas')
  }
  const context = measureCanvas.getContext('2d')
  if (!context) {
    throw new Error('当前浏览器不支持 Canvas 2D')
  }
  return context
}

export function getFont(
  fontSize: number,
  fontFamily = FONT_FAMILY,
): string {
  return `${fontSize}px ${fontFamily}`
}

export function measureText(
  text: string,
  fontSize: number,
  fontFamily = FONT_FAMILY,
): { width: number; height: number } {
  const context = getMeasureContext()
  context.font = getFont(fontSize, fontFamily)
  const lines = text.split('\n')
  const width = Math.max(
    1,
    ...lines.map((line) => context.measureText(line || ' ').width),
  )
  const height = Math.max(1, lines.length * fontSize * TEXT_LINE_HEIGHT)
  return { width, height }
}
