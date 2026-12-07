import Konva from 'konva'
import type { CanvasNode, NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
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

const getLine = (node: CanvasNode) =>
  node instanceof Konva.Group ? node.findOne<Konva.Line>('.line') : (node as Konva.Line)

export const normalizeConnectorTransform = (node: CanvasNode, schema: BoardNode) => {
  const line = getLine(node)
  const points = line?.points() ?? getPoints(schema.points, toNumber(schema.width, 220, 1))
  const normalized = normalizeLinearPoints(points, node.scaleX(), node.scaleY())

  return {
    x: node.x() + normalized.minX,
    y: node.y() + normalized.minY,
    width: normalized.width,
    height: normalized.height,
    points: normalized.points,
    scaleX: 1,
    scaleY: 1,
    rotation: node.rotation(),
  }
}

export const createLineGroup = (schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  const group = new Konva.Group(getRootConfig(schema, width, height))
  group.add(new Konva.Line({ name: 'line' }))
  updateLineGroup(group, schema)
  return group
}

export const updateLineGroup = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  group.size({ width, height })
  group.findOne<Konva.Line>('.line')?.setAttrs({
    points: getPoints(schema.points, width),
    hitStrokeWidth: toNumber(schema.hitStrokeWidth, 24, 1),
    bezier: false,
    strokeScaleEnabled: false,
    stroke: toText(schema.stroke, '#0f172a'),
    strokeWidth: toNumber(schema.strokeWidth, 4, 0),
    lineCap: toLineCap(schema.lineCap),
    lineJoin: toLineJoin(schema.lineJoin),
    visible: schema.properties.visible,
  })
}

export const lineRenderer: NodeRenderer = {
  create: createLineGroup,
  update: (node, _props, schema) => updateLineGroup(node as Konva.Group, schema),
  normalizeTransform: normalizeConnectorTransform,
}

export const polylineRenderer: NodeRenderer = {
  create: (schema) => {
    const width = toNumber(schema.width, 220, 1)
    const height = toNumber(schema.height, 120, 1)
    const firstBendX = toNumber(schema.firstBendX, Math.round(width * 0.34))
    const secondBendX = toNumber(schema.secondBendX, Math.round(width * 0.68))
    const bendY = toNumber(schema.bendY, height)
    return new Konva.Line({
      ...getRootConfig(schema, width, height),
      points: [0, 0, firstBendX, 0, secondBendX, bendY, width, bendY],
      stroke: toText(schema.stroke, '#0f172a'),
      strokeWidth: toNumber(schema.strokeWidth, 4, 0),
      lineCap: toLineCap(schema.lineCap),
      lineJoin: toLineJoin(schema.lineJoin),
      hitStrokeWidth: toNumber(schema.hitStrokeWidth, 24, 1),
    })
  },
  normalizeTransform: normalizeConnectorTransform,
}

export const arrowRenderer: NodeRenderer = {
  create: (schema) => {
    const width = toNumber(schema.width, 220, 1)
    return new Konva.Arrow({
      ...getRootConfig(schema, width, toNumber(schema.height, 1, 1)),
      points: getPoints(schema.points, width),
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
    node.setAttr('points', getPoints(schema.points, toNumber(schema.width, 220, 1)))
  },
  normalizeTransform: normalizeConnectorTransform,
}
