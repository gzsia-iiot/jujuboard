import Konva from 'konva'
import { acceptsBranches, getEditablePoints, getNodePorts, updateKonvaNode } from './Node.ts'
import type { CanvasNode, PortSide } from './Node.ts'
import { createOrthogonalRoute } from './orthogonalRoute.ts'
import type { RouteEnd } from './orthogonalRoute.ts'
import { PointsEditor, isSamePoint } from './pointHandles.ts'
import { toNumber } from './renderers/utils.ts'
import type { BoardNode, ConnectorLink } from './types.ts'

type Point = Konva.Vector2d

/** 端点与接口的距离在这个范围内视为仍然相连，允许坐标取整产生的误差。 */
const LINK_TOLERANCE = 1
/** 连到另一根管道或电线上，而不是设备的接口。 */
const PATH_PORT = 'path'
/** 支管的支管也要跟随，导入的画面中可能首尾相连，需要限制层数。 */
const MAX_FOLLOW_DEPTH = 10
const LINK_KEYS = ['startLink', 'endLink'] as const
const GEOMETRY_KEYS = ['x', 'y', 'width', 'height', 'points', 'rotation', 'scaleX', 'scaleY'] as const

const SIDE_DIRECTIONS: Record<PortSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}

export interface PortPosition extends ConnectorLink, Point {
  /** 在画布上的朝向，设备倾斜时取最接近的水平或垂直方向。 */
  direction: Point
  /** 端点离接口多远以内视为仍然相连。 */
  tolerance: number
}

/** 会改变接口或线条位置的属性。 */
export const isGeometryUpdate = (props: Partial<BoardNode>) =>
  [...GEOMETRY_KEYS, 'radius'].some((key) => key in props)

/** 最接近的水平或垂直方向。 */
const toAxis = (dx: number, dy: number): Point =>
  Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) }

const isSamePath = (left: Point[], right: Point[]) =>
  left.length === right.length && left.every((point, index) => isSamePoint(point, right[index]!))

const getDistance = (left: Point, right: Point) => Math.hypot(left.x - right.x, left.y - right.y)

/** 导入的画面中可能有格式不正确的连接，按没有连接处理。 */
export const getConnectorLink = (
  schema: BoardNode,
  key: (typeof LINK_KEYS)[number],
): ConnectorLink | undefined => {
  const link = schema[key] as Partial<ConnectorLink> | null | undefined
  if (typeof link?.nodeId !== 'string' || typeof link.portId !== 'string') return undefined
  const { nodeId, portId, position } = link
  if (portId !== PATH_PORT) return { nodeId, portId }
  return typeof position === 'number' && position >= 0 && position <= 1
    ? { nodeId, portId, position }
    : undefined
}

export const isLinked = (schema: BoardNode) =>
  LINK_KEYS.some((key) => getConnectorLink(schema, key))

/** 修改连接的目标，返回 undefined 表示断开。 */
export const mapConnectorLinks = (
  schema: BoardNode,
  map: (link: ConnectorLink) => ConnectorLink | undefined,
): Partial<BoardNode> =>
  Object.fromEntries(
    LINK_KEYS.filter((key) => key in schema).map((key) => {
      const link = getConnectorLink(schema, key)
      return [key, link && map(link)]
    }),
  )

/** 移动一端，其他点不动。相邻的一段原来水平或垂直时，拐点跟着移动，这一段仍保持水平或垂直。 */
export const moveEndPoint = (points: Point[], isStart: boolean, target: Point): Point[] => {
  const ordered = isStart ? [...points] : [...points].reverse()
  const [end, bend, next] = ordered as [Point, Point, Point | undefined]
  const isFlat = (from: Point, to: Point, axis: 'x' | 'y') => Math.abs(from[axis] - to[axis]) < 0.5
  if (next) {
    // 后一段方向相同时移动拐点只会把倾斜换到后一段，没有意义。
    if (isFlat(end, bend, 'y') && !isFlat(bend, next, 'y')) ordered[1] = { x: bend.x, y: target.y }
    else if (isFlat(end, bend, 'x') && !isFlat(bend, next, 'x')) {
      ordered[1] = { x: target.x, y: bend.y }
    }
  }
  ordered[0] = { x: target.x, y: target.y }
  return isStart ? ordered : ordered.reverse()
}

export const findNearestPort = (ports: PortPosition[], point: Point, maxDistance: number) =>
  ports.reduce<PortPosition | null>((best, port) => {
    const distance = getDistance(port, point)
    if (distance > maxDistance || (best && getDistance(best, point) <= distance)) return best
    return port
  }, null)

interface CanvasNodes {
  schemas: ReadonlyMap<string, BoardNode>
  nodes: ReadonlyMap<string, CanvasNode>
  layer: Konva.Layer
  /** 编辑器中显示的内容可能与画面数据不同，例如选中的隐藏图元。 */
  getView: (schema: BoardNode) => BoardNode
}

/** 维护线条端点与设备接口的连接。连接保存在线条上，设备不知道自己连着哪些线条。 */
export class ConnectorLinks {
  private readonly canvas: CanvasNodes

  constructor(canvas: CanvasNodes) {
    this.canvas = canvas
  }

  getPorts(nodeId: string): PortPosition[] {
    const node = this.canvas.nodes.get(nodeId)
    const ports = node && getNodePorts(node)
    if (!ports?.length) return []
    const transform = node!.getAbsoluteTransform(this.canvas.layer)
    return ports.map(({ id, side, x, y }) => {
      const position = transform.point({ x, y })
      const { x: sideX, y: sideY } = SIDE_DIRECTIONS[side]
      const outside = transform.point({ x: x + sideX, y: y + sideY })
      const dx = outside.x - position.x
      const dy = outside.y - position.y
      const direction = toAxis(dx, dy)
      return { nodeId, portId: id, ...position, direction, tolerance: LINK_TOLERANCE }
    })
  }

  /** toward 是线条的去向，连到另一根管道上时从靠近它的一侧接出。 */
  private findPort(link: ConnectorLink | undefined, toward: Point): PortPosition | undefined {
    if (!link) return undefined
    if (link.position !== undefined) return this.getPathPort(link.nodeId, link.position, toward)
    return this.getPorts(link.nodeId).find(({ portId }) => portId === link.portId)
  }

  /** 线条在画布上的各段，以及到每段起点的长度。 */
  private getSegments(nodeId: string) {
    const node = this.canvas.nodes.get(nodeId)
    const localPoints = node && getEditablePoints(node)
    if (!localPoints) return null
    const { points } = new PointsEditor(node!, localPoints, this.canvas.layer)
    let total = 0
    const segments = points.slice(1).map((to, index) => {
      const from = points[index]!
      const length = getDistance(from, to)
      const segment = { from, to, length, offset: total }
      total += length
      return segment
    })
    return { segments: segments.filter(({ length }) => length > 0), total }
  }

  private getHalfWidth(nodeId: string) {
    return toNumber(this.canvas.schemas.get(nodeId)?.strokeWidth, 6, 0) / 2
  }

  private getPathPort(nodeId: string, position: number, toward: Point): PortPosition | undefined {
    const path = this.getSegments(nodeId)
    if (!path?.segments.length) return undefined
    const { segments, total } = path
    const distance = position * total
    const segment =
      segments.find(({ offset, length }) => distance <= offset + length) ??
      segments[segments.length - 1]!
    const { from, to, length } = segment
    const ratio = Math.min(1, Math.max(0, (distance - segment.offset) / length))
    const unit = { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
    const center = { x: from.x + unit.x * ratio * length, y: from.y + unit.y * ratio * length }
    const halfWidth = this.getHalfWidth(nodeId)
    const base = {
      nodeId,
      portId: PATH_PORT,
      position,
      tolerance: LINK_TOLERANCE + halfWidth * 2,
    }
    if (position === 0 || position === 1) {
      // 接在另一根管道的末端，沿原来的方向延伸。
      const sign = position === 0 ? -1 : 1
      return { ...base, ...center, direction: toAxis(unit.x * sign, unit.y * sign) }
    }
    const side = (toward.x - center.x) * -unit.y + (toward.y - center.y) * unit.x < 0 ? -1 : 1
    const normal = { x: -unit.y * side, y: unit.x * side }
    // 较粗的管道只接到管壁，否则支管会盖住主管。
    const inset = halfWidth >= 4 ? halfWidth - 1 : 0
    return {
      ...base,
      x: center.x + normal.x * inset,
      y: center.y + normal.y * inset,
      direction: toAxis(normal.x, normal.y),
    }
  }

  /** 查找可以接上去的同类线条，跟随自己移动的线条除外，避免互相跟随。 */
  findBranchPort(id: string, point: Point, toward: Point, maxDistance: number) {
    const { component } = this.canvas.schemas.get(id)!
    if (!acceptsBranches(component)) return null
    const excludedIds = this.getAllFollowerIds(new Set([id])).add(id)
    let best: { nodeId: string; position: number; distance: number } | null = null
    for (const schema of this.canvas.schemas.values()) {
      const isCandidate =
        schema.component === component && schema.properties.visible && !excludedIds.has(schema.id)
      const path = isCandidate ? this.getSegments(schema.id) : null
      if (!path?.total) continue
      const limit = Math.max(maxDistance, this.getHalfWidth(schema.id))
      for (const { from, to, length, offset } of path.segments) {
        const along =
          ((point.x - from.x) * (to.x - from.x) + (point.y - from.y) * (to.y - from.y)) / length
        const reach = Math.min(length, Math.max(0, along))
        const distance = getDistance(point, {
          x: from.x + ((to.x - from.x) * reach) / length,
          y: from.y + ((to.y - from.y) * reach) / length,
        })
        if (distance > limit || (best && distance >= best.distance)) continue
        const total = offset + reach
        // 靠近末端时接到末端。
        const position =
          total <= maxDistance ? 0 : path.total - total <= maxDistance ? 1 : total / path.total
        best = { nodeId: schema.id, position: Number(position.toFixed(5)), distance }
      }
    }
    return best ? (this.getPathPort(best.nodeId, best.position, toward) ?? null) : null
  }

  /** 两端之间只有水平和垂直线段的路线。 */
  getRoute(start: Point, end: Point, startLink?: ConnectorLink, endLink?: ConnectorLink) {
    const getEnd = (point: Point, toward: Point, link?: ConnectorLink): RouteEnd => {
      const port = this.findPort(link, toward)
      if (!port) return { point }
      if (port.position !== undefined) return { point, direction: port.direction }
      const node = this.canvas.nodes.get(port.nodeId)!
      // 设备图形可能比选框小，以看得见的部分为准。
      const shape = node instanceof Konva.Group ? (node.findOne('.content') ?? node) : node
      return {
        point,
        direction: port.direction,
        body: shape.getClientRect({ relativeTo: this.canvas.layer, skipStroke: true }),
      }
    }
    return createOrthogonalRoute(getEnd(start, end, startLink), getEnd(end, start, endLink))
  }

  /** 相连的两个接口方向相对且快要对齐时，设备需要移动的距离，避免管道上出现很小的弯。 */
  getLevelShift(nodeId: string, maxDistance: number): { x?: number; y?: number } {
    const shift: { x?: number; y?: number } = {}
    for (const schema of this.canvas.schemas.values()) {
      if (!schema.autoRoute) continue
      const ends = LINK_KEYS.map((key) => {
        const link = getConnectorLink(schema, key)
        return link && this.getPorts(link.nodeId).find(({ portId }) => portId === link.portId)
      })
      const own = ends.find((port) => port?.nodeId === nodeId)
      const other = ends.find((port) => port && port.nodeId !== nodeId)
      if (!own || !other) continue
      if (own.direction.x !== -other.direction.x || own.direction.y !== -other.direction.y) continue
      const axis = own.direction.x ? 'y' : 'x'
      const distance = other[axis] - own[axis]
      if (Math.abs(distance) > maxDistance) continue
      if (Math.abs(distance) < Math.abs(shift[axis] ?? Infinity)) shift[axis] = distance
    }
    return shift
  }

  /** 全部可见图元的接口。 */
  getAllPorts() {
    return [...this.canvas.schemas.values()].flatMap(({ id, properties }) =>
      properties.visible ? this.getPorts(id) : [],
    )
  }

  /** 连着这些图元的线条。 */
  getFollowerIds(nodeIds: ReadonlySet<string>) {
    return [...this.canvas.schemas.values()]
      .filter((schema) =>
        LINK_KEYS.some((key) => nodeIds.has(getConnectorLink(schema, key)?.nodeId ?? '')),
      )
      .map(({ id }) => id)
  }

  /** 直接和间接跟随的全部线条。 */
  getAllFollowerIds(nodeIds: ReadonlySet<string>) {
    const result = new Set<string>()
    let level = this.getFollowerIds(nodeIds)
    while (level.length) {
      level.forEach((id) => result.add(id))
      level = this.getFollowerIds(new Set(level)).filter((id) => !result.has(id))
    }
    return result
  }

  /**
   * 图元移动后，修改相连的线条，再修改连在这些线条上的线条：
   * - 设备或主管移动了，端点跟着走
   * - 用户只移动了线条，离开接口的一端断开
   * - 自动走直角的线条重新计算路线，rerouteIds 是刚刚打开这项设置的线条
   */
  follow(
    movedIds: ReadonlySet<string>,
    apply: (id: string, props: Partial<BoardNode>) => void,
    rerouteIds: ReadonlySet<string> = new Set(),
  ) {
    const changedIds = new Set(movedIds)
    let level = new Set(movedIds)
    for (let depth = 0; depth < MAX_FOLLOW_DEPTH; depth += 1) {
      const next = new Set<string>()
      for (const schema of this.canvas.schemas.values()) {
        const { id } = schema
        const links = LINK_KEYS.map((key) => getConnectorLink(schema, key))
        const isTargetMoved = links.some((link) => link && level.has(link.nodeId))
        const isRerouted = depth === 0 && rerouteIds.has(id)
        const isFirstMove = depth === 0 && movedIds.has(id) && links.some(Boolean)
        if (!isTargetMoved && !isFirstMove && !isRerouted) continue
        const props = this.getUpdate(schema, links, {
          changedIds,
          isMovedByUser: movedIds.has(id),
          isTargetMoved,
          isRerouted,
        })
        if (!props) continue
        apply(id, props)
        changedIds.add(id)
        next.add(id)
      }
      if (!next.size) return
      level = next
    }
  }

  private getUpdate(
    schema: BoardNode,
    links: Array<ConnectorLink | undefined>,
    change: {
      changedIds: ReadonlySet<string>
      isMovedByUser: boolean
      isTargetMoved: boolean
      isRerouted: boolean
    },
  ): Partial<BoardNode> | null {
    const node = this.canvas.nodes.get(schema.id)
    const localPoints = node && getEditablePoints(node)
    if (!localPoints) return null
    const editor = new PointsEditor(node!, localPoints, this.canvas.layer)
    let { points } = editor
    let isSeated = true
    const detached: Partial<BoardNode> = {}
    links.forEach((link, index) => {
      const ordered = index === 0 ? points : [...points].reverse()
      const end = ordered[0]!
      const toward = schema.autoRoute ? ordered[ordered.length - 1]! : ordered[1]!
      const port = this.findPort(link, toward)
      if (!link || !port) return
      const distance = getDistance(port, end)
      if (change.isMovedByUser && !change.changedIds.has(link.nodeId) && distance >= port.tolerance) {
        detached[LINK_KEYS[index]!] = undefined
      } else if (distance >= LINK_TOLERANCE) {
        points = moveEndPoint(points, index === 0, port)
        isSeated = false
      }
    })
    // 线条和设备一起移动后仍然对得上时保持原样，不重新走线。
    const isRouteChanged = !isSeated || (change.isTargetMoved && !change.isMovedByUser)
    if (change.isRerouted || (schema.autoRoute && isRouteChanged)) {
      const [startLink, endLink] = links
      points = this.getRoute(points[0]!, points[points.length - 1]!, startLink, endLink)
    }
    const props = {
      ...(isSamePath(points, editor.points) ? {} : editor.toProps(points)),
      ...detached,
    }
    return Object.keys(props).length ? props : null
  }

  /** 拖动设备期间只更新画布上的线条，松开后再写入画面数据。一起拖动的线条已经在移动。 */
  preview(movingIds: ReadonlySet<string>) {
    this.resetPreview(movingIds)
    this.follow(movingIds, (id, props) => {
      if (movingIds.has(id)) return
      const schema = this.canvas.schemas.get(id)!
      updateKonvaNode(this.canvas.nodes.get(id)!, props, this.canvas.getView(schema))
    })
  }

  /** 上一次预览已经移动了线条，重新计算时要从画面数据中的位置开始。 */
  resetPreview(movingIds: ReadonlySet<string>) {
    for (const id of this.getAllFollowerIds(movingIds)) {
      if (movingIds.has(id)) continue
      const schema = this.canvas.schemas.get(id)!
      const props = Object.fromEntries(
        GEOMETRY_KEYS.filter((key) => key in schema).map((key) => [key, schema[key]]),
      )
      updateKonvaNode(this.canvas.nodes.get(id)!, props, this.canvas.getView(schema))
    }
  }
}
