import { STORAGE_KEY } from '../constants'
import type { CanvasElement, SceneData, Viewport } from '../types'
import { parseScene, serializeScene } from './scene'

export function loadSavedScene(): SceneData | null {
  if (typeof window === 'undefined') return null
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (!saved) return null
    return parseScene(saved)
  } catch (error) {
    console.warn('读取本地画布失败', error)
    return null
  }
}

export function saveScene(
  elements: CanvasElement[],
  viewport: Viewport,
): boolean {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      serializeScene(elements, viewport),
    )
    return true
  } catch (error) {
    console.warn('保存本地画布失败', error)
    return false
  }
}

export function clearSavedScene(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch (error) {
    console.warn('清除本地画布失败', error)
  }
}
