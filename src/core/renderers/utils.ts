import Konva from 'konva'
import type { CanvasNode, NodePort } from '../Node.ts'
import type { BoardNode } from '../types.ts'

export const toNumber = (value: unknown, fallback: number, minimum = -Infinity) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(minimum, number) : fallback
}

export const toText = (value: unknown, fallback = '') => {
  return typeof value === 'string' ? value : fallback
}

/** 用于显示内容：公式和映射可能输出数字或布尔值。 */
export const toDisplayText = (value: unknown) => (value == null ? '' : String(value))

export const toLineCap = (value: unknown): 'butt' | 'round' | 'square' => {
  return value === 'butt' || value === 'square' ? value : 'round'
}

export const toLineJoin = (value: unknown): 'round' | 'bevel' | 'miter' => {
  return value === 'bevel' || value === 'miter' ? value : 'round'
}

export const getNodeSize = (schema: BoardNode, defaultWidth: number, defaultHeight: number) => ({
  width: toNumber(schema.width, defaultWidth, 1),
  height: toNumber(schema.height, defaultHeight, 1),
})

export const getRootConfig = (schema: BoardNode, width: number, height: number) => ({
  id: schema.id,
  name: schema.name,
  component: schema.component,
  x: toNumber(schema.x, 0),
  y: toNumber(schema.y, 0),
  width,
  height,
  scaleX: toNumber(schema.scaleX, 1),
  scaleY: toNumber(schema.scaleY, 1),
  rotation: toNumber(schema.rotation, 0),
  opacity: toNumber(schema.opacity, 1),
  visible: schema.properties.visible,
})

/** 没有专门定义接口的图形，使用四条边的中点。 */
export const getSidePorts = (node: CanvasNode): NodePort[] => {
  const { x, y, width, height } = (node as Konva.Shape).getSelfRect()
  return [
    { id: 'top', side: 'top', x: x + width / 2, y },
    { id: 'right', side: 'right', x: x + width, y: y + height / 2 },
    { id: 'bottom', side: 'bottom', x: x + width / 2, y: y + height },
    { id: 'left', side: 'left', x, y: y + height / 2 },
  ]
}

export const createHitArea = (width: number, height: number) =>
  new Konva.Rect({
    name: 'hit-area',
    x: 0,
    y: 0,
    width,
    height,
    fill: 'rgba(0, 0, 0, 0.001)',
    strokeWidth: 0,
    listening: true,
  })

/** 把折点缩放到指定的宽高，修改宽高时线条才会跟着变。水平或垂直的方向没有长度，不缩放。 */
const fitPoints = (points: number[], size: Pick<BoardNode, 'width' | 'height'>) => {
  const fitAxis = (offset: 0 | 1, target: unknown) => {
    const values = points.filter((_, index) => index % 2 === offset)
    const min = Math.min(...values)
    const extent = Math.max(...values) - min
    const scale = extent > 0 ? toNumber(target, extent, 1) / extent : 1
    return values.map((value) => min + (value - min) * scale)
  }
  const xs = fitAxis(0, size.width)
  const ys = fitAxis(1, size.height)
  return xs.flatMap((x, index) => [x, ys[index]!])
}

export const getPoints = (schema: BoardNode) => {
  const value = schema.points
  const width = toNumber(schema.width, 220, 1)
  if (!Array.isArray(value)) return [0, 0, width, 0]

  const points: number[] = []
  for (let index = 0; index < value.length; index += 2) {
    const x = value[index]
    const y = value[index + 1]
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      points.push(x, y)
    }
  }
  return points.length >= 4
    ? fitPoints(points, schema)
    : [0, 0, width, 0]
}

export const normalizeLinearPoints = (points: number[], scaleX: number, scaleY: number) => {
  const scaled: Array<{ x: number; y: number }> = []
  for (let index = 0; index < points.length; index += 2) {
    scaled.push({ x: points[index] * scaleX, y: points[index + 1] * scaleY })
  }

  const xs = scaled.map((point) => point.x)
  const ys = scaled.map((point) => point.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)

  return {
    minX,
    minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    points: scaled.flatMap((point) => [point.x - minX, point.y - minY]),
  }
}
