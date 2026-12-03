import { create } from 'zustand'
import {
  DEFAULT_FONT_SIZE,
  DEFAULT_STYLE,
  DEFAULT_VIEWPORT,
  FONT_FAMILY,
  ZOOM_MAX,
  ZOOM_MIN,
} from '../constants'
import { clamp } from '../lib/geometry'
import {
  clearBindingsTo,
  remapBindings,
  syncBoundArrows,
} from '../lib/bindings'
import { loadSavedScene } from '../lib/storage'
import { measureText } from '../lib/text'
import type {
  CanvasElement,
  ElementStyle,
  Point,
  SceneData,
  Tool,
  Viewport,
} from '../types'

const HISTORY_LIMIT = 60

interface HistoryState {
  elements: CanvasElement[]
  history: CanvasElement[][]
  historyBatch: number
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `element-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function cloneElement(element: CanvasElement): CanvasElement {
  return {
    ...element,
    points: element.points?.map(([x, y]) => [x, y] as [number, number]),
    startBinding: element.startBinding ? { ...element.startBinding } : undefined,
    endBinding: element.endBinding ? { ...element.endBinding } : undefined,
  }
}

function nextHistory(state: HistoryState): CanvasElement[][] {
  if (state.historyBatch > 0) return state.history
  return [...state.history, state.elements].slice(-HISTORY_LIMIT)
}

interface CanvasState {
  elements: CanvasElement[]
  viewport: Viewport
  tool: Tool
  style: ElementStyle
  textFont: string
  selectedIds: string[]
  history: CanvasElement[][]
  historyBatch: number
  clipboard: CanvasElement[]
  clipboardPasteCount: number

  setTool: (tool: Tool) => void
  setSelected: (ids: string[]) => void
  addElement: (element: CanvasElement) => void
  updateElements: (
    updates: Map<string, Partial<Omit<CanvasElement, 'id' | 'type'>>>,
  ) => void
  removeElement: (id: string) => void
  deleteSelected: () => void
  clearCanvas: () => void
  applyStyle: (patch: Partial<ElementStyle>) => void
  setTextFont: (fontFamily: string) => void
  setViewport: (viewport: Partial<Viewport>) => void
  zoomAtPoint: (point: Point, zoom: number) => void
  replaceScene: (scene: SceneData) => void
  beginHistoryBatch: () => void
  endHistoryBatch: () => void
  undo: () => void
  copySelected: () => number
  pasteClipboard: () => number
}

const saved = loadSavedScene()

export const useCanvasStore = create<CanvasState>((set, get) => ({
  elements: saved?.elements ?? [],
  viewport: saved?.viewport ?? DEFAULT_VIEWPORT,
  tool: 'select',
  style: DEFAULT_STYLE,
  textFont: FONT_FAMILY,
  selectedIds: [],
  history: [],
  historyBatch: 0,
  clipboard: [],
  clipboardPasteCount: 0,

  setTool: (tool) =>
    set((state) => ({
      tool,
      selectedIds: tool === 'select' ? state.selectedIds : [],
    })),

  setSelected: (selectedIds) => set({ selectedIds }),

  addElement: (element) =>
    set((state) => ({
      history: nextHistory(state),
      elements: [...state.elements, element],
      selectedIds: [element.id],
    })),

  updateElements: (updates) =>
    set((state) => {
      const nextElements = state.elements.map((element) => {
        const patch = updates.get(element.id)
        return patch ? { ...element, ...patch } : element
      })
      return {
        history: nextHistory(state),
        elements: syncBoundArrows(nextElements),
      }
    }),

  deleteSelected: () =>
    set((state) => {
      if (state.selectedIds.length === 0) return {}
      const selected = new Set(state.selectedIds)
      const removedIds = new Set(state.selectedIds)
      const remaining = state.elements.filter(
        (element) => !selected.has(element.id),
      )
      return {
        history: nextHistory(state),
        elements: clearBindingsTo(remaining, removedIds),
        selectedIds: [],
      }
    }),

  removeElement: (id) =>
    set((state) => {
      if (!state.elements.some((element) => element.id === id)) return {}
      return {
        history: nextHistory(state),
        elements: clearBindingsTo(
          state.elements.filter((element) => element.id !== id),
          new Set([id]),
        ),
        selectedIds: state.selectedIds.filter(
          (selectedId) => selectedId !== id,
        ),
      }
    }),

  clearCanvas: () =>
    set((state) => {
      if (state.elements.length === 0) {
        return state.selectedIds.length > 0 ? { selectedIds: [] } : {}
      }
      return {
        history: nextHistory(state),
        elements: [],
        selectedIds: [],
      }
    }),

  applyStyle: (patch) =>
    set((state) => {
      const selected = new Set(state.selectedIds)
      const appliesToSelection = selected.size > 0
      return {
        history: appliesToSelection ? nextHistory(state) : state.history,
        style: { ...state.style, ...patch },
        elements: appliesToSelection
          ? state.elements.map((element) =>
              selected.has(element.id) ? { ...element, ...patch } : element,
            )
          : state.elements,
      }
    }),

  setTextFont: (fontFamily) =>
    set((state) => {
      const selected = new Set(state.selectedIds)
      let changed = false
      const elements = state.elements.map((element) => {
        if (element.type !== 'text' || !selected.has(element.id)) {
          return element
        }
        changed = true
        const textSize = measureText(
          element.text ?? '',
          element.fontSize ?? DEFAULT_FONT_SIZE,
          fontFamily,
        )
        return {
          ...element,
          fontFamily,
          width: textSize.width,
          height: textSize.height,
        }
      })
      return {
        history: changed ? nextHistory(state) : state.history,
        textFont: fontFamily,
        elements: changed ? elements : state.elements,
      }
    }),

  setViewport: (viewport) =>
    set((state) => ({ viewport: { ...state.viewport, ...viewport } })),

  zoomAtPoint: (point, zoom) => {
    const viewport = get().viewport
    const nextZoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX)
    const worldX = (point.x - viewport.scrollX) / viewport.zoom
    const worldY = (point.y - viewport.scrollY) / viewport.zoom
    set({
      viewport: {
        zoom: nextZoom,
        scrollX: point.x - worldX * nextZoom,
        scrollY: point.y - worldY * nextZoom,
      },
    })
  },

  replaceScene: (scene) =>
    set((state) => ({
      history: nextHistory(state),
      elements: syncBoundArrows(scene.elements),
      viewport: scene.viewport ?? state.viewport,
      selectedIds: [],
      tool: 'select',
    })),

  beginHistoryBatch: () =>
    set((state) => {
      if (state.historyBatch > 0) {
        return { historyBatch: state.historyBatch + 1 }
      }
      return {
        historyBatch: 1,
        history: [...state.history, state.elements].slice(-HISTORY_LIMIT),
      }
    }),

  endHistoryBatch: () =>
    set((state) => {
      if (state.historyBatch === 0) return {}
      const nextBatch = state.historyBatch - 1
      if (nextBatch > 0) return { historyBatch: nextBatch }
      const history = [...state.history]
      if (
        history.length > 0 &&
        history[history.length - 1] === state.elements
      ) {
        history.pop()
      }
      return { historyBatch: 0, history }
    }),

  undo: () =>
    set((state) => {
      if (state.history.length === 0) return {}
      return {
        elements: state.history[state.history.length - 1],
        history: state.history.slice(0, -1),
        historyBatch: 0,
        selectedIds: [],
      }
    }),

  copySelected: () => {
    const state = get()
    if (state.selectedIds.length === 0) return 0
    const selected = new Set(state.selectedIds)
    const copied = state.elements
      .filter((element) => selected.has(element.id))
      .map(cloneElement)
    if (copied.length === 0) return 0
    set({ clipboard: copied, clipboardPasteCount: 0 })
    return copied.length
  },

  pasteClipboard: () => {
    const state = get()
    if (state.clipboard.length === 0) return 0

    const offset =
      (24 * (state.clipboardPasteCount + 1)) /
      Math.max(ZOOM_MIN, state.viewport.zoom)
    const idMap = new Map<string, string>()
    const copies = state.clipboard.map((element) => {
      const id = makeId()
      idMap.set(element.id, id)
      return {
        ...cloneElement(element),
        id,
        x: element.x + offset,
        y: element.y + offset,
      }
    })
    const remapped = remapBindings(copies, idMap)

    set((current) => ({
      history: nextHistory(current),
      elements: syncBoundArrows([...current.elements, ...remapped]),
      selectedIds: copies.map((element) => element.id),
      tool: 'select',
      clipboardPasteCount: current.clipboardPasteCount + 1,
    }))
    return copies.length
  },
}))
