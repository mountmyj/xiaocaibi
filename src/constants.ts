import type { ElementStyle, Viewport } from './types'

export const APP_NAME = '小彩笔'
export const STORAGE_KEY = 'xiaocaibi:scene:v1'
export const SCENE_VERSION = 1

export const ZOOM_MIN = 0.01
export const ZOOM_MAX = 100
export const STROKE_WIDTH_MIN = 1
export const STROKE_WIDTH_MAX = 12
export const DEFAULT_FONT_SIZE = 22
export const TEXT_LINE_HEIGHT = 1.25

export interface FontOption {
  label: string
  family: string
}

export const FONT_OPTIONS: FontOption[] = [
  {
    label: '手写',
    family:
      '"Segoe Print", "Comic Sans MS", "KaiTi", "STKaiti", "Microsoft YaHei", cursive',
  },
  {
    label: '黑体',
    family:
      '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", sans-serif',
  },
  {
    label: '宋体',
    family: '"Songti SC", "SimSun", "STSong", "Noto Serif CJK SC", serif',
  },
  {
    label: '等宽',
    family:
      '"Cascadia Code", "Consolas", "SFMono-Regular", "Courier New", monospace',
  },
]

export const FONT_FAMILY = FONT_OPTIONS[0].family

export const DEFAULT_VIEWPORT: Viewport = {
  scrollX: 0,
  scrollY: 0,
  zoom: 1,
}

export const DEFAULT_STYLE: ElementStyle = {
  strokeColor: '#2b2a26',
  fillColor: 'transparent',
  strokeWidth: 2,
  roughness: 1.2,
}

export const STROKE_COLORS = [
  '#2b2a26',
  '#e03131',
  '#f08c00',
  '#2f9e44',
  '#1971c2',
  '#7048e8',
  '#d6336c',
]

export const FILL_COLORS = [
  'transparent',
  '#ffd8a8',
  '#ffc9c9',
  '#ffec99',
  '#b2f2bb',
  '#a5d8ff',
  '#d0bfff',
  '#fcc2d7',
]

export const CANVAS_BACKGROUND = '#faf7f0'
