import Konva from 'konva'
import type { BoardNode } from '../types.ts'

export const toNumber = (value: unknown, fallback: number, minimum = -Infinity) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(minimum, number) : fallback
}

export const toText = (value: unknown, fallback = '') => {
  return typeof value === 'string' ? value : fallback
}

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

export const getPoints = (value: unknown, width: number) => {
  if (!Array.isArray(value)) return [0, 0, width, 0]

  const points: number[] = []
  for (let index = 0; index < value.length; index += 2) {
    const x = value[index]
    const y = value[index + 1]
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      points.push(x, y)
    }
  }
  return points.length >= 4 ? points : [0, 0, width, 0]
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
