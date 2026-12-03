import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  DEFAULT_FONT_SIZE,
  DEFAULT_STYLE,
  FONT_FAMILY,
  TEXT_LINE_HEIGHT,
} from '../constants'
import {
  getElementAtPoint,
  getElementCenter,
  getElementsInBox,
  normalizeBounds,
  screenToWorld,
  worldToScreen,
} from '../lib/geometry'
import {
  applyArrowBindings,
  arrowHasExternalBinding,
} from '../lib/bindings'
import { createImageElement, isImageFile } from '../lib/images'
import { recognizeFreehand } from '../lib/recognize'
import { measureText } from '../lib/text'
import {
  getHandleAtPoint,
  resizeElement,
  rotateElement,
  type ResizeHandle,
} from '../lib/transform'
import { renderCanvas } from '../render/scene'
import { useCanvasStore } from '../store/useCanvasStore'
import type {
  Bounds,
  CanvasElement,
  ElementType,
  Point,
  Tool,
  Viewport,
} from '../types'

const TOOL_SHORTCUTS: Record<string, Tool> = {
  v: 'select',
  r: 'rectangle',
  o: 'ellipse',
  l: 'line',
  a: 'arrow',
  p: 'freedraw',
  t: 'text',
}

interface PanInteraction {
  mode: 'pan'
  pointerId: number
  startScreen: Point
  startViewport: Viewport
}

interface DrawInteraction {
  mode: 'draw'
  pointerId: number
  startWorld: Point
  rawPoints: [number, number][]
}

interface MoveInteraction {
  mode: 'move'
  pointerId: number
  startWorld: Point
  originals: Map<string, Point>
}

interface MarqueeInteraction {
  mode: 'marquee'
  pointerId: number
  startWorld: Point
  baseSelection: string[]
}

interface ResizeInteraction {
  mode: 'resize'
  pointerId: number
  handle: ResizeHandle
  original: CanvasElement
}

interface RotateInteraction {
  mode: 'rotate'
  pointerId: number
  startAngle: number
  original: CanvasElement
}

type Interaction =
  | PanInteraction
  | DrawInteraction
  | MoveInteraction
  | MarqueeInteraction
  | ResizeInteraction
  | RotateInteraction

interface TextEditing {
  id?: string
  x: number
  y: number
  value: string
  fontSize: number
  fontFamily: string
  strokeColor: string
}

type CanvasPointerEvent = Pick<
  React.PointerEvent<HTMLCanvasElement>,
  'pointerId' | 'clientX' | 'clientY' | 'shiftKey' | 'preventDefault'
>

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `element-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function makeSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000) + 1
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const field = target.closest(
    'input, textarea, select, [contenteditable="true"]',
  )
  if (!field) return false
  if (field instanceof HTMLInputElement && field.type === 'range') {
    return false
  }
  return true
}

function isButtonTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && Boolean(target.closest('button, a'))
  )
}

function constrainLine(dx: number, dy: number): Point {
  const length = Math.hypot(dx, dy)
  if (length < 0.001) return { x: 0, y: 0 }
  const angle = Math.atan2(dy, dx)
  const step = Math.PI / 4
  const snapped = Math.round(angle / step) * step
  return {
    x: Math.cos(snapped) * length,
    y: Math.sin(snapped) * length,
  }
}

function isValidDrawnElement(element: CanvasElement): boolean {
  if (element.type === 'freedraw') return true
  if (element.type === 'line' || element.type === 'arrow') {
    return Math.hypot(element.width, element.height) >= 3
  }
  return element.width >= 3 && element.height >= 3
}

export default function CanvasBoard() {
  const elements = useCanvasStore((state) => state.elements)
  const viewport = useCanvasStore((state) => state.viewport)
  const tool = useCanvasStore((state) => state.tool)
  const selectedIds = useCanvasStore((state) => state.selectedIds)
  const setTool = useCanvasStore((state) => state.setTool)
  const setSelected = useCanvasStore((state) => state.setSelected)
  const addElement = useCanvasStore((state) => state.addElement)
  const updateElements = useCanvasStore((state) => state.updateElements)
  const removeElement = useCanvasStore((state) => state.removeElement)
  const setViewport = useCanvasStore((state) => state.setViewport)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const interactionRef = useRef<Interaction | null>(null)
  const draftRef = useRef<CanvasElement | null>(null)
  const marqueeRef = useRef<Bounds | null>(null)
  const editingRef = useRef<TextEditing | null>(null)
  const spaceRef = useRef(false)
  const selectAllRef = useRef(false)
  const pointerMoveRef = useRef<(event: CanvasPointerEvent) => void>(() => {})
  const pointerUpRef = useRef<(event: CanvasPointerEvent) => void>(() => {})
  const pointerCancelRef = useRef<() => void>(() => {})
  const historyBatchActiveRef = useRef(false)

  const [size, setSize] = useState({ width: 0, height: 0 })
  const [draft, setDraft] = useState<CanvasElement | null>(null)
  const [marquee, setMarquee] = useState<Bounds | null>(null)
  const [assetVersion, setAssetVersion] = useState(0)
  const [editing, setEditing] = useState<TextEditing | null>(null)
  const [spacePressed, setSpacePressed] = useState(false)
  const [panning, setPanning] = useState(false)

  const editingOpen = editing !== null
  const editingValue = editing?.value
  const editingFontSize = editing?.fontSize

  const setDraftElement = useCallback((element: CanvasElement | null) => {
    draftRef.current = element
    setDraft(element)
  }, [])

  const setMarqueeBox = useCallback((box: Bounds | null) => {
    marqueeRef.current = box
    setMarquee(box)
  }, [])

  const finishHistoryBatch = useCallback(() => {
    if (!historyBatchActiveRef.current) return
    historyBatchActiveRef.current = false
    useCanvasStore.getState().endHistoryBatch()
  }, [])

  const addImageFile = useCallback(async (file: File, worldPoint: Point) => {
    const state = useCanvasStore.getState()
    try {
      const element = await createImageElement(file, worldPoint, state.style)
      useCanvasStore.getState().addElement(element)
      useCanvasStore.getState().setTool('select')
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '图片导入失败'
      window.alert(`导入图片失败：${message}`)
    }
  }, [])

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return

    const updateSize = () => {
      const rect = wrapper.getBoundingClientRect()
      setSize((previous) =>
        previous.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height },
      )
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(wrapper)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.width === 0 || size.height === 0) return
    renderCanvas(canvas, {
      elements,
      viewport,
      width: size.width,
      height: size.height,
      selectedIds,
      draft,
      marquee,
      hiddenIds: editing?.id ? [editing.id] : [],
      onAssetLoad: () => setAssetVersion((version) => version + 1),
    })
  }, [
    elements,
    viewport,
    size.width,
    size.height,
    selectedIds,
    draft,
    marquee,
    editing?.id,
    assetVersion,
  ])

  const openTextEditor = useCallback(
    (worldPoint: Point, element?: CanvasElement) => {
      const style = useCanvasStore.getState().style
      const next: TextEditing = element
        ? {
            id: element.id,
            x: element.x,
            y: element.y,
            value: element.text ?? '',
            fontSize: element.fontSize ?? DEFAULT_FONT_SIZE,
            fontFamily: element.fontFamily ?? FONT_FAMILY,
            strokeColor: element.strokeColor,
          }
        : {
            x: worldPoint.x,
            y: worldPoint.y,
            value: '',
            fontSize: DEFAULT_FONT_SIZE,
            fontFamily: useCanvasStore.getState().textFont,
            strokeColor: style.strokeColor,
          }

      selectAllRef.current = Boolean(element)
      editingRef.current = next
      setEditing(next)
      if (!element) {
        useCanvasStore.getState().setSelected([])
      }
    },
    [],
  )

  const cancelText = useCallback(() => {
    editingRef.current = null
    setEditing(null)
  }, [])

  const commitText = useCallback(() => {
    const current = editingRef.current
    if (!current) return
    editingRef.current = null
    setEditing(null)

    const value = current.value.replace(/\r\n/g, '\n').replace(/\s+$/, '')
    if (!value.trim()) {
      if (current.id) removeElement(current.id)
      return
    }

    const textSize = measureText(value, current.fontSize, current.fontFamily)
    if (current.id) {
      updateElements(
        new Map([
          [
            current.id,
            {
              text: value,
              width: textSize.width,
              height: textSize.height,
            },
          ],
        ]),
      )
      setSelected([current.id])
    } else {
      addElement({
        id: makeId(),
        type: 'text',
        x: current.x,
        y: current.y,
        width: textSize.width,
        height: textSize.height,
        strokeColor: current.strokeColor,
        fillColor: 'transparent',
        strokeWidth: DEFAULT_STYLE.strokeWidth,
        roughness: DEFAULT_STYLE.roughness,
        seed: makeSeed(),
        text: value,
        fontSize: current.fontSize,
        fontFamily: current.fontFamily,
      })
    }
  }, [addElement, removeElement, setSelected, updateElements])

  useEffect(() => {
    if (!editingOpen) return
    const frame = requestAnimationFrame(() => {
      const textarea = textareaRef.current
      if (!textarea) return
      textarea.focus({ preventScroll: true })
      if (selectAllRef.current) {
        textarea.select()
        selectAllRef.current = false
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [editingOpen])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = '0px'
    textarea.style.height = `${Math.max(
      textarea.scrollHeight,
      editingFontSize
        ? editingFontSize * viewport.zoom * TEXT_LINE_HEIGHT + 8
        : 0,
    )}px`
  }, [editingValue, editingFontSize, viewport.zoom])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const point = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      }
      let delta = event.deltaY
      if (event.deltaMode === 1) delta *= 16
      if (event.deltaMode === 2) delta *= 100
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015))
      const currentZoom = useCanvasStore.getState().viewport.zoom
      useCanvasStore.getState().zoomAtPoint(point, currentZoom * factor)
    }

    canvas.addEventListener('wheel', handleWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', handleWheel)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[data-modal-open="true"]')) return
      if (isTextInputTarget(event.target)) return

      const modifier = event.ctrlKey || event.metaKey
      if (modifier && !event.altKey) {
        const key = event.key.toLowerCase()
        if (key === 'z' && !event.shiftKey) {
          event.preventDefault()
          if (!interactionRef.current) {
            useCanvasStore.getState().undo()
          }
          return
        }
        if (key === 'c') {
          if (useCanvasStore.getState().selectedIds.length > 0) {
            event.preventDefault()
            useCanvasStore.getState().copySelected()
          }
          return
        }
        if (key === 'v') {
          if (useCanvasStore.getState().clipboard.length === 0) return
          event.preventDefault()
          if (!interactionRef.current) {
            useCanvasStore.getState().pasteClipboard()
          }
          return
        }
      }

      if (event.code === 'Space') {
        if (isButtonTarget(event.target)) return
        event.preventDefault()
        if (!spaceRef.current) {
          spaceRef.current = true
          setSpacePressed(true)
        }
        return
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (useCanvasStore.getState().selectedIds.length > 0) {
          event.preventDefault()
          useCanvasStore.getState().deleteSelected()
        }
        return
      }

      if (event.key === 'Escape') {
        const interaction = interactionRef.current
        if (interaction) {
          const canvas = canvasRef.current
          if (canvas?.hasPointerCapture(interaction.pointerId)) {
            canvas.releasePointerCapture(interaction.pointerId)
          }
        }
        interactionRef.current = null
        finishHistoryBatch()
        setDraftElement(null)
        setMarqueeBox(null)
        setPanning(false)
        useCanvasStore.getState().setSelected([])
        useCanvasStore.getState().setTool('select')
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return
      const nextTool = TOOL_SHORTCUTS[event.key.toLowerCase()]
      if (nextTool) {
        event.preventDefault()
        setTool(nextTool)
      }
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        spaceRef.current = false
        setSpacePressed(false)
      }
    }

    const handleBlur = () => {
      spaceRef.current = false
      setSpacePressed(false)
      const interaction = interactionRef.current
      if (interaction) {
        const canvas = canvasRef.current
        if (canvas?.hasPointerCapture(interaction.pointerId)) {
          canvas.releasePointerCapture(interaction.pointerId)
        }
        interactionRef.current = null
        setDraftElement(null)
        setMarqueeBox(null)
        setPanning(false)
        finishHistoryBatch()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [finishHistoryBatch, setDraftElement, setMarqueeBox, setTool])

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (editingRef.current) return
      if (document.querySelector('[data-modal-open="true"]')) return
      const items = Array.from(event.clipboardData?.items ?? [])
      const imageItem = items.find((item) => item.type.startsWith('image/'))
      const file = imageItem?.getAsFile()
      if (!file) return
      event.preventDefault()
      const viewport = useCanvasStore.getState().viewport
      const point = screenToWorld(
        { x: window.innerWidth / 2, y: window.innerHeight / 2 },
        viewport,
      )
      void addImageFile(file, point)
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [addImageFile])

  const getScreenPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = canvasRef.current?.getBoundingClientRect()
      return {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      }
    },
    [],
  )

  const handlePointerDown = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    if (event.button === 2) return
    if (editingRef.current) {
      commitText()
      return
    }

    const canvas = canvasRef.current
    if (!canvas) return
    canvas.focus({ preventScroll: true })

    const screenPoint = getScreenPoint(event.clientX, event.clientY)
    const state = useCanvasStore.getState()

    if (event.button === 1 || spaceRef.current) {
      event.preventDefault()
      setPanning(true)
      interactionRef.current = {
        mode: 'pan',
        pointerId: event.pointerId,
        startScreen: screenPoint,
        startViewport: state.viewport,
      }
      canvas.setPointerCapture(event.pointerId)
      return
    }

    if (event.button !== 0) return

    const worldPoint = screenToWorld(screenPoint, state.viewport)

    if (state.tool === 'text') {
      event.preventDefault()
      openTextEditor(worldPoint)
      return
    }

    if (state.tool === 'select') {
      if (state.selectedIds.length === 1) {
        const selected = state.elements.find(
          (element) => element.id === state.selectedIds[0],
        )
        const handle = selected
          ? getHandleAtPoint(selected, worldPoint, state.viewport.zoom)
          : null
        if (selected && handle) {
          event.preventDefault()
          const original =
            selected.type === 'arrow'
              ? {
                  ...selected,
                  startBinding: undefined,
                  endBinding: undefined,
                }
              : selected
          state.beginHistoryBatch()
          historyBatchActiveRef.current = true
          if (handle === 'rotate') {
            const center = getElementCenter(original)
            interactionRef.current = {
              mode: 'rotate',
              pointerId: event.pointerId,
              startAngle: Math.atan2(
                worldPoint.y - center.y,
                worldPoint.x - center.x,
              ),
              original,
            }
          } else {
            interactionRef.current = {
              mode: 'resize',
              pointerId: event.pointerId,
              handle,
              original,
            }
          }
          canvas.setPointerCapture(event.pointerId)
          return
        }
      }

      const hit = getElementAtPoint(
        state.elements,
        worldPoint,
        state.viewport.zoom,
      )

      if (hit) {
        event.preventDefault()
        let nextSelection: string[]
        let shouldMove = true

        if (event.shiftKey) {
          if (state.selectedIds.includes(hit.id)) {
            nextSelection = state.selectedIds.filter((id) => id !== hit.id)
            shouldMove = false
          } else {
            nextSelection = [...state.selectedIds, hit.id]
          }
        } else if (state.selectedIds.includes(hit.id)) {
          nextSelection = state.selectedIds
        } else {
          nextSelection = [hit.id]
        }

        state.setSelected(nextSelection)
        if (shouldMove) {
          const nextSet = new Set(nextSelection)
          const originals = new Map<string, Point>()
          for (const element of state.elements) {
            if (nextSet.has(element.id)) {
              originals.set(element.id, { x: element.x, y: element.y })
            }
          }
          interactionRef.current = {
            mode: 'move',
            pointerId: event.pointerId,
            startWorld: worldPoint,
            originals,
          }
          state.beginHistoryBatch()
          historyBatchActiveRef.current = true
          const movingSet = new Set(nextSelection)
          const detachPatches = new Map<
            string,
            Partial<Omit<CanvasElement, 'id' | 'type'>>
          >()
          for (const element of state.elements) {
            if (
              movingSet.has(element.id) &&
              arrowHasExternalBinding(element, movingSet)
            ) {
              detachPatches.set(element.id, {
                startBinding: undefined,
                endBinding: undefined,
              })
            }
          }
          if (detachPatches.size > 0) {
            state.updateElements(detachPatches)
          }
          canvas.setPointerCapture(event.pointerId)
        }
        return
      }

      event.preventDefault()
      const baseSelection = event.shiftKey ? state.selectedIds : []
      if (!event.shiftKey) state.setSelected([])
      interactionRef.current = {
        mode: 'marquee',
        pointerId: event.pointerId,
        startWorld: worldPoint,
        baseSelection,
      }
      canvas.setPointerCapture(event.pointerId)
      return
    }

    const elementType = state.tool as ElementType
    const newDraft: CanvasElement = {
      id: makeId(),
      type: elementType,
      x: worldPoint.x,
      y: worldPoint.y,
      width: 0,
      height: 0,
      strokeColor: state.style.strokeColor,
      fillColor: state.style.fillColor,
      strokeWidth: state.style.strokeWidth,
      roughness: state.style.roughness,
      seed: makeSeed(),
      ...(elementType === 'freedraw'
        ? { points: [[0, 0]] as [number, number][] }
        : {}),
    }

    event.preventDefault()
    state.setSelected([])
    setDraftElement(newDraft)
    interactionRef.current = {
      mode: 'draw',
      pointerId: event.pointerId,
      startWorld: worldPoint,
      rawPoints: [[0, 0]],
    }
    canvas.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (
    event: CanvasPointerEvent,
  ) => {
    const interaction = interactionRef.current
    if (!interaction || interaction.pointerId !== event.pointerId) return

    event.preventDefault()
    const screenPoint = getScreenPoint(event.clientX, event.clientY)
    const state = useCanvasStore.getState()

    if (interaction.mode === 'pan') {
      setViewport({
        scrollX:
          interaction.startViewport.scrollX +
          (screenPoint.x - interaction.startScreen.x),
        scrollY:
          interaction.startViewport.scrollY +
          (screenPoint.y - interaction.startScreen.y),
      })
      return
    }

    const worldPoint = screenToWorld(screenPoint, state.viewport)

    if (interaction.mode === 'resize') {
      const next = resizeElement(
        interaction.original,
        interaction.handle,
        worldPoint,
        event.shiftKey,
      )
      updateElements(new Map([[next.id, next]]))
      return
    }

    if (interaction.mode === 'rotate') {
      const next = rotateElement(
        interaction.original,
        worldPoint,
        interaction.startAngle,
        interaction.original.rotation ?? 0,
        event.shiftKey,
      )
      updateElements(new Map([[next.id, next]]))
      return
    }

    if (interaction.mode === 'move') {
      let dx = worldPoint.x - interaction.startWorld.x
      let dy = worldPoint.y - interaction.startWorld.y
      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }

      const updates = new Map<
        string,
        Partial<Omit<CanvasElement, 'id' | 'type'>>
      >()
      interaction.originals.forEach((origin, id) => {
        updates.set(id, { x: origin.x + dx, y: origin.y + dy })
      })
      updateElements(updates)
      return
    }

    if (interaction.mode === 'marquee') {
      setMarqueeBox(
        normalizeBounds(
          interaction.startWorld.x,
          interaction.startWorld.y,
          worldPoint.x - interaction.startWorld.x,
          worldPoint.y - interaction.startWorld.y,
        ),
      )
      return
    }

    const currentDraft = draftRef.current
    if (!currentDraft) return
    const start = interaction.startWorld

    if (currentDraft.type === 'freedraw') {
      const point: [number, number] = [
        worldPoint.x - start.x,
        worldPoint.y - start.y,
      ]
      const last = interaction.rawPoints[interaction.rawPoints.length - 1]
      const minDistance = 0.7 / state.viewport.zoom
      if (
        !last ||
        Math.hypot(point[0] - last[0], point[1] - last[1]) >= minDistance
      ) {
        interaction.rawPoints.push(point)
      }

      const xs = interaction.rawPoints.map(([x]) => x)
      const ys = interaction.rawPoints.map(([, y]) => y)
      const minX = Math.min(...xs)
      const minY = Math.min(...ys)
      const maxX = Math.max(...xs)
      const maxY = Math.max(...ys)
      setDraftElement({
        ...currentDraft,
        x: start.x + minX,
        y: start.y + minY,
        width: maxX - minX,
        height: maxY - minY,
        points: interaction.rawPoints.map(([x, y]) => [x - minX, y - minY]),
      })
      return
    }

    let dx = worldPoint.x - start.x
    let dy = worldPoint.y - start.y

    if (event.shiftKey) {
      if (currentDraft.type === 'rectangle' || currentDraft.type === 'ellipse') {
        const side = Math.max(Math.abs(dx), Math.abs(dy))
        dx = (dx < 0 ? -1 : 1) * side
        dy = (dy < 0 ? -1 : 1) * side
      } else {
        const constrained = constrainLine(dx, dy)
        dx = constrained.x
        dy = constrained.y
      }
    }

    if (currentDraft.type === 'rectangle' || currentDraft.type === 'ellipse') {
      const box = normalizeBounds(start.x, start.y, dx, dy)
      setDraftElement({
        ...currentDraft,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      })
    } else {
      setDraftElement({
        ...currentDraft,
        x: start.x,
        y: start.y,
        width: dx,
        height: dy,
      })
    }
  }

  const handlePointerUp = (event: CanvasPointerEvent) => {
    const interaction = interactionRef.current
    if (!interaction || interaction.pointerId !== event.pointerId) return

    const canvas = canvasRef.current
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId)
    }
    interactionRef.current = null

    if (interaction.mode === 'draw') {
      const finalDraft = draftRef.current
      if (finalDraft && isValidDrawnElement(finalDraft)) {
        let finalElement = finalDraft
        if (finalDraft.type === 'freedraw') {
          const recognized = recognizeFreehand(
            finalDraft,
            useCanvasStore.getState().viewport.zoom,
          )
          if (recognized) {
            finalElement = {
              id: finalDraft.id,
              type: recognized.type,
              x: recognized.x,
              y: recognized.y,
              width: recognized.width,
              height: recognized.height,
              strokeColor: finalDraft.strokeColor,
              fillColor:
                recognized.type === 'arrow'
                  ? 'transparent'
                  : finalDraft.fillColor,
              strokeWidth: finalDraft.strokeWidth,
              roughness: finalDraft.roughness,
              seed: finalDraft.seed,
            }
          }
        }
        if (finalElement.type === 'arrow' && finalDraft.type === 'arrow') {
          finalElement = applyArrowBindings(
            finalElement,
            useCanvasStore.getState().elements,
            useCanvasStore.getState().viewport.zoom,
          )
        }
        addElement(finalElement)
        setSelected([])
      }
      setDraftElement(null)
    } else if (interaction.mode === 'marquee') {
      const box = marqueeRef.current
      if (
        box &&
        box.width * useCanvasStore.getState().viewport.zoom >= 3 &&
        box.height * useCanvasStore.getState().viewport.zoom >= 3
      ) {
        const hits = getElementsInBox(
          useCanvasStore.getState().elements,
          box,
        ).map((element) => element.id)
        setSelected(
          Array.from(new Set([...interaction.baseSelection, ...hits])),
        )
      }
      setMarqueeBox(null)
    }

    setPanning(false)
    finishHistoryBatch()
  }

  const handlePointerCancel = () => {
    const interaction = interactionRef.current
    if (interaction) {
      const canvas = canvasRef.current
      if (canvas?.hasPointerCapture(interaction.pointerId)) {
        canvas.releasePointerCapture(interaction.pointerId)
      }
    }
    interactionRef.current = null
    finishHistoryBatch()
    setDraftElement(null)
    setMarqueeBox(null)
    setPanning(false)
  }

  useLayoutEffect(() => {
    pointerMoveRef.current = handlePointerMove
    pointerUpRef.current = handlePointerUp
    pointerCancelRef.current = handlePointerCancel
  })

  useEffect(() => {
    // 监听 window 而不是 canvas：从画布拖到工具栏/属性面板上松开也能正常收笔。
    const onPointerMove = (event: PointerEvent) => {
      pointerMoveRef.current(event)
    }
    const onPointerUp = (event: PointerEvent) => {
      pointerUpRef.current(event)
    }
    const onPointerCancel = () => {
      pointerCancelRef.current()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [])

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(event.dataTransfer.files)
    if (files.length === 0) return
    event.preventDefault()
    const file = files.find(isImageFile)
    if (!file) return
    const screenPoint = getScreenPoint(event.clientX, event.clientY)
    const worldPoint = screenToWorld(
      screenPoint,
      useCanvasStore.getState().viewport,
    )
    void addImageFile(file, worldPoint)
  }

  const handleDoubleClick = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    if (editingRef.current) return
    const state = useCanvasStore.getState()
    if (state.tool !== 'select') return

    const screenPoint = getScreenPoint(event.clientX, event.clientY)
    const worldPoint = screenToWorld(screenPoint, state.viewport)
    const hit = getElementAtPoint(
      state.elements,
      worldPoint,
      state.viewport.zoom,
    )
    if (hit?.type === 'text') {
      event.preventDefault()
      openTextEditor(worldPoint, hit)
    }
  }

  const editorScreenPoint = editing
    ? worldToScreen({ x: editing.x, y: editing.y }, viewport)
    : null
  const editorFontSize = editing
    ? Math.max(12, editing.fontSize * viewport.zoom)
    : DEFAULT_FONT_SIZE
  const editorWidth = Math.max(
    170,
    Math.min(420, 360 * viewport.zoom),
  )

  let cursorClass = 'cursor-default'
  if (spacePressed) {
    cursorClass = panning ? 'cursor-grabbing' : 'cursor-grab'
  } else if (tool === 'text') {
    cursorClass = 'cursor-text'
  } else if (tool !== 'select') {
    cursorClass = 'cursor-crosshair'
  }

  return (
    <div
      ref={wrapperRef}
      className="absolute inset-0 overflow-hidden bg-paper"
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes('Files')) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        aria-label="小彩笔画布"
        tabIndex={0}
        className={`block h-full w-full touch-none select-none outline-none ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(event) => event.preventDefault()}
      />

      {elements.length === 0 && !editing && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
          <div className="-rotate-1 rounded-2xl border border-dashed border-stone-300/90 bg-white/55 px-7 py-5 text-center shadow-sm backdrop-blur-[1px]">
            <p className="font-hand text-2xl text-stone-500">
              从左边挑一支笔，随便画点什么
            </p>
            <p className="mt-1 text-xs tracking-wide text-stone-400">
              空格 + 拖拽平移 · 滚轮缩放 · Shift 多选
            </p>
            <p className="mt-1 text-[10px] text-stone-400">
              画笔可自动识别圆形、矩形和箭头
            </p>
          </div>
        </div>
      )}

      {editing && editorScreenPoint && (
        <textarea
          ref={textareaRef}
          value={editing.value}
          onChange={(event) => {
            const current = editingRef.current
            if (!current) return
            const next = { ...current, value: event.target.value }
            editingRef.current = next
            setEditing(next)
          }}
          onBlur={commitText}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              cancelText()
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              commitText()
            }
          }}
          placeholder="输入文字…"
          spellCheck={false}
          autoFocus
          className="absolute z-20 resize-none overflow-hidden rounded-sm border border-dashed border-[#4c6ef5] bg-[#fffdf8]/95 px-1.5 py-1 text-ink shadow-sm outline-none placeholder:text-stone-300"
          style={{
            left: editorScreenPoint.x,
            top: editorScreenPoint.y,
            width: editorWidth,
            fontSize: editorFontSize,
            lineHeight: TEXT_LINE_HEIGHT,
            fontFamily: editing.fontFamily,
          }}
        />
      )}
    </div>
  )
}
