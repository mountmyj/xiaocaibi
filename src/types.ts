export type Tool =
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'freedraw'
  | 'text'

export type ElementType = Exclude<Tool, 'select'> | 'image'

export type BindableElementType = 'rectangle' | 'ellipse' | 'image'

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

/** 箭头端点吸附到图形时的归一化局部坐标。 */
export interface ElementBinding {
  elementId: string
  anchorX: number
  anchorY: number
}

/**
 * x/y/width/height 是元素未旋转时的世界坐标包围盒。
 * 直线和箭头允许负的 width/height，用起点 + 偏移表达方向。
 * freedraw 的 points 是相对于元素 x/y 的坐标。
 * rotation 是绕包围盒中心旋转的弧度。
 */
export interface CanvasElement extends ElementStyle {
  id: string
  type: ElementType
  x: number
  y: number
  width: number
  height: number
  seed: number
  rotation?: number
  points?: [number, number][]
  text?: string
  fontSize?: number
  fontFamily?: string
  imageSrc?: string
  startBinding?: ElementBinding
  endBinding?: ElementBinding
}

export interface SceneData {
  elements: CanvasElement[]
  viewport?: Viewport
}
