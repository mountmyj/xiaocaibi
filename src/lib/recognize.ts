import type { CanvasElement } from '../types'

export interface RecognizedShape {
  type: 'rectangle' | 'ellipse' | 'arrow'
  x: number
  y: number
  width: number
  height: number
}

interface FreehandPoint {
  x: number
  y: number
}

const MIN_SCREEN_SIZE = 36

function distance(a: FreehandPoint, b: FreehandPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function pathLengthOf(points: FreehandPoint[]): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    total += distance(points[index - 1], points[index])
  }
  return total
}

function samplePoints(
  points: FreehandPoint[],
  maxPoints = 400,
): FreehandPoint[] {
  if (points.length <= maxPoints) return points
  const sampled: FreehandPoint[] = []
  const stride = Math.ceil(points.length / maxPoints)
  for (let index = 0; index < points.length; index += stride) {
    sampled.push(points[index])
  }
  const last = points[points.length - 1]
  if (sampled[sampled.length - 1] !== last) sampled.push(last)
  return sampled
}

function simplify(points: FreehandPoint[], epsilon: number): FreehandPoint[] {
  if (points.length <= 2) return points

  let maxDistance = 0
  let maxIndex = 0
  const start = points[0]
  const end = points[points.length - 1]
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy

  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]
    let perpendicular: number
    if (lengthSquared === 0) {
      perpendicular = distance(point, start)
    } else {
      const t = Math.max(
        0,
        Math.min(
          1,
          ((point.x - start.x) * dx + (point.y - start.y) * dy) /
            lengthSquared,
        ),
      )
      perpendicular = Math.hypot(
        point.x - (start.x + t * dx),
        point.y - (start.y + t * dy),
      )
    }
    if (perpendicular > maxDistance) {
      maxDistance = perpendicular
      maxIndex = index
    }
  }

  if (maxDistance <= epsilon) return [start, end]

  const left = simplify(points.slice(0, maxIndex + 1), epsilon)
  const right = simplify(points.slice(maxIndex), epsilon)
  return [...left, ...right.slice(1)]
}

function countSharpTurns(points: FreehandPoint[]): number {
  if (points.length < 3) return 0
  let sharpTurns = 0
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    const next = points[index + 1]
    const incoming = {
      x: current.x - previous.x,
      y: current.y - previous.y,
    }
    const outgoing = {
      x: next.x - current.x,
      y: next.y - current.y,
    }
    const incomingLength = Math.hypot(incoming.x, incoming.y)
    const outgoingLength = Math.hypot(outgoing.x, outgoing.y)
    if (incomingLength < 1 || outgoingLength < 1) continue
    const cosine =
      (incoming.x * outgoing.x + incoming.y * outgoing.y) /
      (incomingLength * outgoingLength)
    const angle = Math.acos(Math.max(-1, Math.min(1, cosine)))
    if (angle > 1.15) sharpTurns += 1
  }
  return sharpTurns
}

function looksLikeEllipse(
  points: FreehandPoint[],
  simplified: FreehandPoint[],
  x: number,
  y: number,
  width: number,
  height: number,
  pathLength: number,
): boolean {
  const rx = width / 2
  const ry = height / 2
  if (rx < 1 || ry < 1) return false

  const centerX = x + rx
  const centerY = y + ry
  const bins = new Set<number>()
  let sum = 0
  let sumSquares = 0
  let count = 0

  for (const point of points) {
    const nx = (point.x - centerX) / rx
    const ny = (point.y - centerY) / ry
    const radius = Math.hypot(nx, ny)
    if (!Number.isFinite(radius)) continue

    sum += radius
    sumSquares += radius * radius
    count += 1
    const angle = Math.atan2(ny, nx)
    bins.add(
      Math.min(
        15,
        Math.max(0, Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 16)),
      ),
    )
  }

  if (count < 10) return false
  const mean = sum / count
  const deviation = Math.sqrt(Math.max(0, sumSquares / count - mean * mean))
  if (mean < 0.91 || mean > 1.1) return false
  if (deviation > 0.125) return false
  if (bins.size < 13) return false
  if (simplified.length > 2 && countSharpTurns(simplified) >= 3) return false

  const approximateCircumference =
    Math.PI * Math.sqrt(2 * (rx * rx + ry * ry))
  const lengthRatio = pathLength / Math.max(1, approximateCircumference)
  return lengthRatio > 0.72 && lengthRatio < 1.4
}

function looksLikeRectangle(
  points: FreehandPoint[],
  simplified: FreehandPoint[],
  x: number,
  y: number,
  width: number,
  height: number,
  diagonal: number,
  pathLength: number,
  zoom: number,
): boolean {
  if (width < 2 || height < 2) return false

  const sideTolerance = Math.max(5 / zoom, diagonal * 0.095)
  const cornerTolerance = Math.max(5 / zoom, diagonal * 0.13)
  const sides = new Set<'left' | 'right' | 'top' | 'bottom'>()
  const corners = new Set<number>()
  const cornerPositions = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]

  for (const point of points) {
    if (
      Math.abs(point.x - x) <= sideTolerance &&
      point.y >= y - sideTolerance &&
      point.y <= y + height + sideTolerance
    ) {
      sides.add('left')
    }
    if (
      Math.abs(point.x - (x + width)) <= sideTolerance &&
      point.y >= y - sideTolerance &&
      point.y <= y + height + sideTolerance
    ) {
      sides.add('right')
    }
    if (
      Math.abs(point.y - y) <= sideTolerance &&
      point.x >= x - sideTolerance &&
      point.x <= x + width + sideTolerance
    ) {
      sides.add('top')
    }
    if (
      Math.abs(point.y - (y + height)) <= sideTolerance &&
      point.x >= x - sideTolerance &&
      point.x <= x + width + sideTolerance
    ) {
      sides.add('bottom')
    }

    cornerPositions.forEach((corner, index) => {
      if (distance(point, corner) <= cornerTolerance) corners.add(index)
    })
  }

  if (sides.size < 4 || corners.size < 3) return false

  // 圆形/椭圆不会被简化成很少的折点；矩形或圆角矩形会。
  const endpointGap = distance(simplified[0], simplified[simplified.length - 1])
  const vertexCount =
    simplified.length - (endpointGap < sideTolerance * 1.5 ? 1 : 0)
  if (vertexCount < 4 || vertexCount > 10) return false

  const perimeter = 2 * (width + height)
  const lengthRatio = pathLength / Math.max(1, perimeter)
  return lengthRatio > 0.65 && lengthRatio < 1.75
}

function detectArrow(
  points: FreehandPoint[],
  diagonal: number,
  zoom: number,
): RecognizedShape | null {
  if (points.length < 4) return null

  const simplified = simplify(points, Math.max(1.5 / zoom, diagonal * 0.018))
  if (simplified.length < 3 || simplified.length > 7) return null

  const lengths: number[] = []
  let total = 0
  for (let index = 1; index < simplified.length; index += 1) {
    const segment = distance(simplified[index - 1], simplified[index])
    lengths.push(segment)
    total += segment
  }
  if (total < 50 / zoom) return null

  let tipIndex = 1
  let farthest = 0
  for (let index = 1; index < simplified.length - 1; index += 1) {
    const fromStart = distance(simplified[0], simplified[index])
    if (fromStart > farthest) {
      farthest = fromStart
      tipIndex = index
    }
  }

  const tipDistance = distance(simplified[0], simplified[tipIndex])
  if (tipDistance < 38 / zoom) return null

  // 杆身必须是一条接近直的线，锯齿线在这里会被排除。
  if (tipIndex > 2) return null
  const shaftLength = lengths
    .slice(0, tipIndex)
    .reduce((sum, value) => sum + value, 0)
  if (shaftLength > tipDistance * 1.12) return null

  const headSegments = lengths.slice(tipIndex)
  if (headSegments.length > 2) return null
  const headLength = headSegments.reduce((sum, value) => sum + value, 0)
  if (headLength < total * 0.03 || headLength > total * 0.32) {
    return null
  }

  const previous = simplified[tipIndex - 1]
  const tip = simplified[tipIndex]
  const next = simplified[tipIndex + 1]
  if (!next) return null

  const incoming = {
    x: tip.x - previous.x,
    y: tip.y - previous.y,
  }
  const outgoing = {
    x: next.x - tip.x,
    y: next.y - tip.y,
  }
  const incomingLength = Math.hypot(incoming.x, incoming.y)
  const outgoingLength = Math.hypot(outgoing.x, outgoing.y)
  if (incomingLength < 1 || outgoingLength < 1) return null

  const cosine =
    (incoming.x * outgoing.x + incoming.y * outgoing.y) /
    (incomingLength * outgoingLength)
  const turnAngle = Math.acos(Math.max(-1, Math.min(1, cosine)))
  if (turnAngle < 0.9) return null

  return {
    type: 'arrow',
    x: simplified[0].x,
    y: simplified[0].y,
    width: tip.x - simplified[0].x,
    height: tip.y - simplified[0].y,
  }
}

/**
 * 保守识别：
 * - 闭合且接近四边四角 -> 矩形（优先，避免方笔迹被误判为圆）
 * - 闭合且径向均匀、无尖角 -> 椭圆/圆形
 * - 直杆 + 尖端短折返 -> 箭头
 */
export function recognizeFreehand(
  element: CanvasElement,
  zoom: number,
): RecognizedShape | null {
  if (element.type !== 'freedraw') return null
  if ((element.points?.length ?? 0) < 6) return null

  const width = element.width
  const height = element.height
  const diagonal = Math.hypot(width, height)
  if (diagonal * zoom < MIN_SCREEN_SIZE) return null

  const absolutePoints: FreehandPoint[] = (element.points ?? []).map(
    ([x, y]) => ({ x: element.x + x, y: element.y + y }),
  )
  const points = samplePoints(absolutePoints)
  const pathLength = pathLengthOf(points)
  if (pathLength < diagonal * 0.6) return null

  const start = points[0]
  const end = points[points.length - 1]
  const closed =
    distance(start, end) <= Math.max(12 / zoom, diagonal * 0.2)

  if (closed) {
    const simplified = simplify(
      points,
      Math.max(1.5 / zoom, diagonal * 0.025),
    )

    if (
      looksLikeRectangle(
        points,
        simplified,
        element.x,
        element.y,
        width,
        height,
        diagonal,
        pathLength,
        zoom,
      )
    ) {
      return {
        type: 'rectangle',
        x: element.x,
        y: element.y,
        width,
        height,
      }
    }

    if (
      looksLikeEllipse(
        points,
        simplified,
        element.x,
        element.y,
        width,
        height,
        pathLength,
      )
    ) {
      const aspect = width / Math.max(1, height)
      if (aspect > 0.82 && aspect < 1.22) {
        const side = (width + height) / 2
        const centerX = element.x + width / 2
        const centerY = element.y + height / 2
        return {
          type: 'ellipse',
          x: centerX - side / 2,
          y: centerY - side / 2,
          width: side,
          height: side,
        }
      }
      return {
        type: 'ellipse',
        x: element.x,
        y: element.y,
        width,
        height,
      }
    }
    return null
  }

  return detectArrow(points, diagonal, zoom)
}
