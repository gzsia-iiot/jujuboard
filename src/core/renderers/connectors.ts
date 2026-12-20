import Konva from 'konva'
import type { GetSet } from 'konva/lib/types'
import type { CanvasNode, NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { updateAbnormalLine } from './bindingStatus.ts'
import {
  getNodeSize,
  getPoints,
  getRootConfig,
  normalizeLinearPoints,
  toLineCap,
  toLineJoin,
  toNumber,
  toText,
} from './utils.ts'

/** 拐角处改为圆弧时，圆弧的半径。相邻的线段太短时自动减小，两个拐角之间的线段各用一半。 */
export const getBendRadius = (points: number[], index: number, radius: number) => {
  const [x0, y0, x1, y1, x2, y2] = points.slice(index * 2 - 2, index * 2 + 4) as number[]
  const before = Math.hypot(x0! - x1!, y0! - y1!)
  const after = Math.hypot(x2! - x1!, y2! - y1!)
  if (!before || !after) return 0
  const cos = ((x0! - x1!) * (x2! - x1!) + (y0! - y1!) * (y2! - y1!)) / (before * after)
  // 夹角一半的正切值，接近 0 表示原路折回，无法画圆弧。
  const tan = Math.sqrt(Math.max(0, 1 - cos) / Math.max(1e-9, 1 + cos))
  const isFirst = index === 1
  const isLast = index === points.length / 2 - 2
  return Math.min(radius, Math.min(isFirst ? before : before / 2, isLast ? after : after / 2) * tan)
}

/** 可点击的宽度在屏幕上至少这么多像素。 */
const MIN_HIT_WIDTH = 24

export class ConnectorLine extends Konva.Line {
  /** 线宽随画面缩放，但画面缩小后细线仍要容易点中。 */
  override hitStrokeWidth: GetSet<number | 'auto', this> = (() => {
    const scale = this.getAbsoluteScale().x || 1
    return Math.max(this.strokeWidth(), MIN_HIT_WIDTH / scale)
  }) as never

  cornerRadius() {
    return toNumber(this.attrs.cornerRadius, 0, 0)
  }

  override _sceneFunc(context: Konva.Context) {
    const points = this.points()
    const radius = this.cornerRadius()
    if (!radius || points.length < 6) {
      super._sceneFunc(context)
      return
    }
    context.beginPath()
    context.moveTo(points[0]!, points[1]!)
    const last = points.length / 2 - 1
    for (let index = 1; index < last; index += 1) {
      const x = points[index * 2]!
      const y = points[index * 2 + 1]!
      const bend = getBendRadius(points, index, radius)
      context.arcTo(x, y, points[index * 2 + 2]!, points[index * 2 + 3]!, bend)
    }
    context.lineTo(points[last * 2]!, points[last * 2 + 1]!)
    context.strokeShape(this)
  }

  /** 水平或垂直的线条有一边为 0，选框无法缩放没有面积的图形，至少按 1 像素计算。 */
  override getSelfRect() {
    const { x, y, width, height } = super.getSelfRect()
    return {
      x: width < 1 ? x - (1 - width) / 2 : x,
      y: height < 1 ? y - (1 - height) / 2 : y,
      width: Math.max(1, width),
      height: Math.max(1, height),
    }
  }
}

const round = (value: number) => Number(value.toFixed(2))

const getLine = (node: CanvasNode) =>
  node instanceof Konva.Group ? node.findOne<Konva.Line>('.line') : (node as Konva.Line)

const normalizeConnectorTransform = (node: CanvasNode, schema: BoardNode) => {
  const line = getLine(node)
  const points = line?.points() ?? getPoints(schema)
  const normalized = normalizeLinearPoints(points, node.scaleX(), node.scaleY())

  return {
    x: round(node.x() + normalized.minX),
    y: round(node.y() + normalized.minY),
    width: round(normalized.width),
    height: round(normalized.height),
    points: normalized.points.map(round),
    scaleX: 1,
    scaleY: 1,
    rotation: node.rotation(),
  }
}

/** 直接拖动端点和拐点，不需要缩放控制点，两者还会重叠在一起。 */
export const connectorEditing: Pick<
  NodeRenderer,
  'normalizeTransform' | 'getResizeAnchors' | 'getEditablePoints'
> = {
  normalizeTransform: normalizeConnectorTransform,
  getResizeAnchors: () => [],
  getEditablePoints: (node) => getLine(node)?.points(),
}

export const createLineGroup = (schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  const group = new Konva.Group(getRootConfig(schema, width, height))
  group.add(new ConnectorLine({ name: 'line' }))
  updateLineGroup(group, schema)
  return group
}

export const updateLineGroup = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  group.size({ width, height })
  group.findOne<Konva.Line>('.line')?.setAttrs({
    points: getPoints(schema),
    bezier: false,
    stroke: toText(schema.stroke, '#0f172a'),
    strokeWidth: toNumber(schema.strokeWidth, 4, 0),
    lineCap: toLineCap(schema.lineCap),
    lineJoin: toLineJoin(schema.lineJoin),
    visible: schema.properties.visible,
  })
}

export const lineRenderer: NodeRenderer = {
  create: createLineGroup,
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    updateLineGroup(group, schema)
    const line = group.findOne<Konva.Line>('.line')
    if (line) updateAbnormalLine(line, schema)
  },
  ...connectorEditing,
}

export const arrowRenderer: NodeRenderer = {
  create: (schema) => {
    const width = toNumber(schema.width, 220, 1)
    return new Konva.Arrow({
      ...getRootConfig(schema, width, toNumber(schema.height, 1, 1)),
      points: getPoints(schema),
      pointerLength: toNumber(schema.pointerLength, 14, 1),
      pointerWidth: toNumber(schema.pointerWidth, 14, 1),
      fill: toText(schema.fill, '#0f766e'),
      stroke: toText(schema.stroke, '#0f766e'),
      strokeWidth: toNumber(schema.strokeWidth, 4, 0),
      lineCap: toLineCap(schema.lineCap),
      lineJoin: toLineJoin(schema.lineJoin),
      hitStrokeWidth: toNumber(schema.hitStrokeWidth, 24, 1),
      bezier: false,
    })
  },
  update: (node, _props, schema) => {
    node.setAttr('points', getPoints(schema))
    updateAbnormalLine(node as Konva.Line, schema)
  },
  ...connectorEditing,
}
