export type Tool =
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'freedraw'
  | 'text'

export type ElementType = Exclude<Tool, 'select'>

export interface Point {
  x: number
  y: number
}

export interface Viewport {
  scrollX: number
  scrollY: number
  zoom: number
}

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface ElementStyle {
  strokeColor: string
  fillColor: string
  /** 屏幕像素单位；渲染时按当前 zoom 反算世界线宽。 */
  strokeWidth: number
  roughness: number
}

/**
 * x/y/width/height 是元素的世界坐标包围盒。
 * 直线和箭头允许负的 width/height，用起点 + 偏移表达方向。
 * freedraw 的 points 是相对于元素 x/y 的坐标。
 */
export interface CanvasElement extends ElementStyle {
  id: string
  type: ElementType
  x: number
  y: number
  width: number
  height: number
  seed: number
  points?: [number, number][]
  text?: string
  fontSize?: number
  fontFamily?: string
}

export interface SceneData {
  elements: CanvasElement[]
  viewport?: Viewport
}
