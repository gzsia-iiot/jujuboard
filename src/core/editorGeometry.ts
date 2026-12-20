import type { BoardNode, CanvasRect } from './types.ts'

export type EditorAxis = 'x' | 'y'
export type LayerDirection = 'up' | 'down' | 'top' | 'bottom'
export type AlignAction =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'center-horizontal'
  | 'center-vertical'

export interface SnapStop {
  axis: EditorAxis
  key: 'start' | 'center' | 'end'
  kind: 'canvas' | 'element'
  label: string
  sourceId: string
  value: number
}

export interface SnapMatch {
  axis: EditorAxis
  delta: number
  distance: number
  guideValue: number
  snappedStart: number
  source: SnapStop
  target: SnapStop
}

export interface SelectionLayoutItem {
  id: string
  x: number
  y: number
  bounds: CanvasRect
  offsetX: number
  offsetY: number
}

const axisStart = (bounds: CanvasRect, axis: EditorAxis) => (axis === 'x' ? bounds.x : bounds.y)
const axisSize = (bounds: CanvasRect, axis: EditorAxis) =>
  axis === 'x' ? bounds.width : bounds.height

export const createBoundsSnapStops = (
  bounds: CanvasRect,
  axis: EditorAxis,
  options: { kind?: 'canvas' | 'element'; sourceId?: string; labels?: string[] } = {},
): SnapStop[] => {
  const start = axisStart(bounds, axis)
  const size = axisSize(bounds, axis)
  const labels = options.labels ?? []
  const definitions = [
    { key: 'start' as const, ratio: 0, label: labels[0] ?? (axis === 'x' ? '左边缘' : '上边缘') },
    {
      key: 'center' as const,
      ratio: 0.5,
      label: labels[1] ?? (axis === 'x' ? '水平中心' : '垂直中心'),
    },
    { key: 'end' as const, ratio: 1, label: labels[2] ?? (axis === 'x' ? '右边缘' : '下边缘') },
  ]

  return definitions.map((definition) => ({
    axis,
    key: definition.key,
    kind: options.kind ?? 'element',
    label: definition.label,
    sourceId: options.sourceId ?? '',
    value: start + size * definition.ratio,
  }))
}

export const findNearestSnapGuide = (
  bounds: CanvasRect,
  axis: EditorAxis,
  candidates: SnapStop[],
  threshold: number,
): SnapMatch | null => {
  const sources = createBoundsSnapStops(bounds, axis)
  let best: SnapMatch | null = null

  for (const source of sources) {
    for (const target of candidates) {
      const delta = target.value - source.value
      const distance = Math.abs(delta)
      if (distance > threshold) continue

      if (!best || distance < best.distance || (distance === best.distance && target.kind === 'canvas')) {
        best = {
          axis,
          delta,
          distance,
          guideValue: target.value,
          snappedStart: axisStart(bounds, axis) + delta,
          source,
          target,
        }
      }
    }
  }
  return best
}

export const getSelectionBounds = (
  items: Array<Pick<SelectionLayoutItem, 'bounds'>>,
): CanvasRect | null => {
  if (!items.length) return null

  const minX = Math.min(...items.map((item) => item.bounds.x))
  const minY = Math.min(...items.map((item) => item.bounds.y))
  const maxX = Math.max(...items.map((item) => item.bounds.x + item.bounds.width))
  const maxY = Math.max(...items.map((item) => item.bounds.y + item.bounds.height))
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

interface CanvasSize {
  width: number
  height: number
}

const fitAxis = (start: number, size: number, limit: number) => {
  const max = Math.max(0, limit - size)
  if (start < 0) return Math.ceil(-start)
  return start > max ? Math.max(-start, Math.floor(max - start)) : 0
}

/** 把范围移回画布内所需的距离，比画布大时对齐左上角。 */
export const getFitOffset = (bounds: CanvasRect, canvas: CanvasSize) => ({
  x: fitAxis(bounds.x, bounds.width, canvas.width),
  y: fitAxis(bounds.y, bounds.height, canvas.height),
})

/** 从原图元所在的格子开始逐行排列，返回每个副本与原图元的距离。 */
export const getGridOffsets = (bounds: CanvasRect, count: number, columns: number, gap: number) =>
  Array.from({ length: count }, (_, index) => ({
    x: ((index + 1) % columns) * Math.ceil(bounds.width + gap),
    y: Math.floor((index + 1) / columns) * Math.ceil(bounds.height + gap),
  }))

/** 副本向右下错开；会超出画布的方向改为向左或向上，仍放不下时贴着画布边缘。 */
export const getCopyOffset = (bounds: CanvasRect, canvas: CanvasSize, distance: number) => {
  const getAxis = (start: number, size: number, limit: number) => {
    const fits = (offset: number) => start + offset >= 0 && start + offset + size <= limit
    if (fits(distance)) return distance
    if (fits(-distance)) return -distance
    return distance + fitAxis(start + distance, size, limit)
  }
  return {
    x: getAxis(bounds.x, bounds.width, canvas.width),
    y: getAxis(bounds.y, bounds.height, canvas.height),
  }
}

export const createAlignUpdates = (
  items: SelectionLayoutItem[],
  action: AlignAction,
): Array<{ id: string; props: Partial<BoardNode> }> => {
  const bounds = getSelectionBounds(items)
  if (!bounds || items.length < 2) return []

  return items.map((item) => {
    switch (action) {
      case 'left':
        return { id: item.id, props: { x: bounds.x - item.offsetX } }
      case 'right':
        return { id: item.id, props: { x: bounds.x + bounds.width - item.bounds.width - item.offsetX } }
      case 'top':
        return { id: item.id, props: { y: bounds.y - item.offsetY } }
      case 'bottom':
        return { id: item.id, props: { y: bounds.y + bounds.height - item.bounds.height - item.offsetY } }
      case 'center-horizontal':
        return { id: item.id, props: { x: bounds.x + bounds.width / 2 - item.bounds.width / 2 - item.offsetX } }
      case 'center-vertical':
        return { id: item.id, props: { y: bounds.y + bounds.height / 2 - item.bounds.height / 2 - item.offsetY } }
    }
  })
}

export const createDistributeUpdates = (
  items: SelectionLayoutItem[],
  axis: EditorAxis,
): Array<{ id: string; props: Partial<BoardNode> }> => {
  if (items.length < 3) return []

  const horizontal = axis === 'x'
  const sorted = [...items].sort((left, right) =>
    horizontal ? left.bounds.x - right.bounds.x : left.bounds.y - right.bounds.y,
  )
  const first = sorted[0]
  const last = sorted.at(-1)!
  const availableSpan = horizontal
    ? last.bounds.x + last.bounds.width - first.bounds.x
    : last.bounds.y + last.bounds.height - first.bounds.y
  const occupiedSpan = sorted.reduce(
    (sum, item) => sum + (horizontal ? item.bounds.width : item.bounds.height),
    0,
  )
  const gap = (availableSpan - occupiedSpan) / (sorted.length - 1)
  if (!Number.isFinite(gap)) return []

  let cursor = horizontal ? first.bounds.x + first.bounds.width : first.bounds.y + first.bounds.height
  return sorted.slice(1, -1).map((item) => {
    const position = cursor + gap
    cursor += horizontal ? item.bounds.width : item.bounds.height
    return {
      id: item.id,
      props: horizontal
        ? { x: position - item.offsetX }
        : { y: position - item.offsetY },
    }
  })
}

export const getNextLayerOrder = (order: string[], selectedIds: Set<string>, direction: LayerDirection) => {
  if (direction === 'top' || direction === 'bottom') {
    const selected = order.filter((id) => selectedIds.has(id))
    const remaining = order.filter((id) => !selectedIds.has(id))
    return direction === 'top' ? [...remaining, ...selected] : [...selected, ...remaining]
  }

  const next = [...order]
  if (direction === 'up') {
    for (let index = next.length - 2; index >= 0; index -= 1) {
      if (selectedIds.has(next[index]) && !selectedIds.has(next[index + 1])) {
        ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
      }
    }
  } else {
    for (let index = 1; index < next.length; index += 1) {
      if (selectedIds.has(next[index]) && !selectedIds.has(next[index - 1])) {
        ;[next[index], next[index - 1]] = [next[index - 1], next[index]]
      }
    }
  }
  return next
}
