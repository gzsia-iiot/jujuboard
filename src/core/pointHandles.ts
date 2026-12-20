import Konva from 'konva'
import { normalizeLinearPoints } from './renderers/utils.ts'
import type { BoardNode } from './types.ts'

type Point = Konva.Vector2d

const HANDLE_RADIUS = 6
const LINKED_COLOR = '#22c55e'
const round = (value: number) => Number(value.toFixed(2))

export const toPointList = (points: number[]): Point[] =>
  Array.from({ length: points.length / 2 }, (_, index) => ({
    x: points[index * 2]!,
    y: points[index * 2 + 1]!,
  }))

export const isSamePoint = (left: Point, right: Point) =>
  Math.abs(left.x - right.x) < 0.01 && Math.abs(left.y - right.y) < 0.01

/** 靠近相邻点的水平或垂直位置时自动对齐。force 表示无论多远都对齐较近的一个方向。 */
export const alignToNeighbors = (
  point: Point,
  neighbors: Point[],
  threshold: number,
  force: boolean,
): Point => {
  const findNearest = (axis: 'x' | 'y') =>
    neighbors.reduce<{ value: number; distance: number }>(
      (best, neighbor) => {
        const distance = Math.abs(neighbor[axis] - point[axis])
        return distance < best.distance ? { value: neighbor[axis], distance } : best
      },
      { value: point[axis], distance: Infinity },
    )
  const x = findNearest('x')
  const y = findNearest('y')
  const onX = { x: x.value, y: point.y }
  const onY = { x: point.x, y: y.value }
  const nearest = x.distance <= y.distance ? onX : onY

  if (x.distance <= threshold && y.distance <= threshold) {
    const corner = { x: x.value, y: y.value }
    // 两个方向都对齐后与相邻点重合时，只对齐一个方向。
    return neighbors.some((neighbor) => isSamePoint(neighbor, corner)) ? nearest : corner
  }
  if (x.distance <= threshold) return onX
  if (y.distance <= threshold) return onY
  return force && neighbors.length ? nearest : point
}

/** 在离 target 最近的线段上增加一个点，不改变线条的形状。离已有的点太近时返回 null。 */
export const insertPointNear = (points: Point[], target: Point, minDistance: number) => {
  let best: { index: number; point: Point; distance: number } | null = null
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1]!
    const end = points[index]!
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = dx * dx + dy * dy
    const ratio = length
      ? Math.min(1, Math.max(0, ((target.x - start.x) * dx + (target.y - start.y) * dy) / length))
      : 0
    const point = { x: start.x + dx * ratio, y: start.y + dy * ratio }
    const distance = Math.hypot(point.x - target.x, point.y - target.y)
    if (!best || distance < best.distance) best = { index, point, distance }
  }
  if (!best) return null
  const { index, point } = best
  if (points.some(({ x, y }) => Math.hypot(x - point.x, y - point.y) < minDistance)) return null
  return [...points.slice(0, index), point, ...points.slice(index)]
}

/** 修改线条的点时需要的坐标换算，拖动期间图元的位置会变，所以在开始时记录。 */
export class PointsEditor {
  readonly points: Point[]
  private readonly toCanvas: Konva.Transform
  private readonly toLocal: Konva.Transform
  private readonly toParent: Konva.Transform

  constructor(node: Konva.Node, localPoints: number[], canvas: Konva.Container) {
    this.toCanvas = node.getAbsoluteTransform(canvas).copy()
    this.toLocal = this.toCanvas.copy().invert()
    this.toParent = node.getTransform().copy()
    this.points = toPointList(localPoints).map((point) => this.toCanvas.point(point))
  }

  /** 把画布坐标中的点换算成图元属性。图元的位置始终是左上角，宽高与点的范围一致。 */
  toProps(points: Point[]): Partial<BoardNode> {
    const local = points.flatMap((point) => {
      const { x, y } = this.toLocal.point(point)
      return [round(x), round(y)]
    })
    const normalized = normalizeLinearPoints(local, 1, 1)
    const origin = this.toParent.point({ x: normalized.minX, y: normalized.minY })
    return {
      x: round(origin.x),
      y: round(origin.y),
      width: round(normalized.width),
      height: round(normalized.height),
      points: normalized.points.map(round),
    }
  }
}

export interface PointHandleCallbacks {
  /** 返回 false 时不开始拖动。 */
  onStart: (index: number) => boolean
  /** 返回控制点最终应在的位置。 */
  onMove: (index: number, position: Point, keepStraight: boolean) => Point
  onEnd: () => void
  onRemove: (index: number) => void
}

/** 选中一条线时，显示在各个端点和拐点上的控制点。 */
export class PointHandles {
  readonly group = new Konva.Group({ name: 'point-handles' })
  private readonly callbacks: PointHandleCallbacks

  constructor(callbacks: PointHandleCallbacks) {
    this.callbacks = callbacks
  }

  /** linkedIndexes 是已经连到设备接口的端点，显示为实心。 */
  update(points: Point[], stageScale: number, linkedIndexes: number[] = []) {
    const current = [...this.group.getChildren()]
    current.slice(points.length).forEach((handle) => handle.destroy())
    for (let index = current.length; index < points.length; index += 1) {
      this.group.add(this.createHandle(index))
    }
    this.group.getChildren().forEach((handle, index) => {
      // 画布缩放后控制点的大小不变。
      handle.setAttrs({
        ...points[index],
        visible: true,
        fill: linkedIndexes.includes(index) ? LINKED_COLOR : '#ffffff',
        scaleX: 1 / stageScale,
        scaleY: 1 / stageScale,
      })
    })
  }

  /** 自动走线时拐点不断变化，拖动期间只显示两端。 */
  hideBends() {
    this.group.getChildren().slice(1, -1).forEach((handle) => handle.hide())
  }

  private createHandle(index: number) {
    const handle = new Konva.Circle({
      name: 'point-handle',
      radius: HANDLE_RADIUS,
      fill: '#ffffff',
      stroke: '#3b82f6',
      strokeWidth: 2,
      hitStrokeWidth: 10,
      draggable: true,
    })
    let isDragging = false
    handle.on('dragstart', (event) => {
      event.cancelBubble = true
      isDragging = this.callbacks.onStart(index)
      if (!isDragging) handle.stopDrag()
    })
    handle.on('dragmove', (event) => {
      event.cancelBubble = true
      if (!isDragging) return
      handle.position(
        this.callbacks.onMove(index, handle.position(), Boolean(event.evt?.shiftKey)),
      )
    })
    handle.on('dragend', (event) => {
      event.cancelBubble = true
      if (isDragging) this.callbacks.onEnd()
      isDragging = false
    })
    handle.on('dblclick dbltap', (event) => {
      event.cancelBubble = true
      if (!('button' in event.evt) || event.evt.button === 0) this.callbacks.onRemove(index)
    })
    return handle
  }
}

/** 拖动端点时，显示附近可以连接的接口。 */
export class PortMarkers {
  readonly group = new Konva.Group({ name: 'port-markers', listening: false })

  show(ports: Point[], active: Point | null, stageScale: number) {
    this.group.destroyChildren()
    for (const port of ports) {
      const isActive = port === active
      this.group.add(
        new Konva.Circle({
          name: 'port-marker',
          x: port.x,
          y: port.y,
          radius: isActive ? 10 : 4,
          fill: isActive ? 'rgba(34,197,94,0.3)' : '#ffffff',
          stroke: LINKED_COLOR,
          strokeWidth: 2,
          scaleX: 1 / stageScale,
          scaleY: 1 / stageScale,
        }),
      )
    }
  }

  clear() {
    this.group.destroyChildren()
  }
}
