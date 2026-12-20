import Konva from 'konva'
import { getStatusTextColor } from '../../elements/statusColors.ts'
import type { CanvasNode, NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { getAbnormalBindingStatus, updateAbnormalOutline } from './bindingStatus.ts'
import {
  createHitArea,
  getNodeSize,
  getRootConfig,
  getSidePorts,
  toDisplayText,
  toNumber,
  toText,
} from './utils.ts'

type Outline = { stroke: string; strokeWidth: number }

const createShapeRenderer = (
  getOutline: (schema: BoardNode) => Outline,
  createShape: (schema: BoardNode, outline: Outline) => Konva.Shape,
): NodeRenderer => ({
  create: (schema) => createShape(schema, getOutline(schema)),
  update: (node, _props, schema) => {
    const { stroke, strokeWidth } = getOutline(schema)
    updateAbnormalOutline(node as Konva.Shape, schema, stroke, strokeWidth)
  },
})

const getPlainOutline = (schema: BoardNode): Outline => ({
  stroke: toText(schema.stroke, 'transparent'),
  strokeWidth: toNumber(schema.strokeWidth, 0, 0),
})

const createRect = (schema: BoardNode, outline: Outline) => {
  const { width, height } = getNodeSize(schema, 100, 60)
  return new Konva.Rect({
    ...getRootConfig(schema, width, height),
    ...outline,
    fill: toText(schema.fill, '#1890ff'),
    cornerRadius: toNumber(schema.cornerRadius, 0, 0),
  })
}

export const rectRenderer: NodeRenderer = {
  ...createShapeRenderer(getPlainOutline, createRect),
  getPorts: getSidePorts,
}

/**
 * 把缩放换算成半径。横向和纵向拉伸不同时，半径按横向计算，剩下的比例留在 scaleY，
 * 圆形仍然可以拉成椭圆。
 */
const createRadiusNormalizer =
  (defaults: Record<string, number>): NonNullable<NodeRenderer['normalizeTransform']> =>
  (node: CanvasNode, schema) => {
    const radii = Object.entries(defaults).map(
      ([key, fallback]) => [key, toNumber(schema[key], fallback, 1) * node.scaleX()] as const,
    )
    return {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      rotation: Math.round(node.rotation()),
      ...Object.fromEntries(
        radii.map(([key, value]) => [key, Math.max(1, Number(value.toFixed(1)))]),
      ),
      scaleX: 1,
      scaleY: Number((node.scaleY() / node.scaleX()).toFixed(3)),
    }
  }

export const circleRenderer: NodeRenderer = {
  ...createShapeRenderer(
    getPlainOutline,
    (schema, outline) =>
      new Konva.Circle({
        ...getRootConfig(schema, 0, 0),
        ...outline,
        radius: toNumber(schema.radius, 30, 1),
        fill: toText(schema.fill, '#1890ff'),
      }),
  ),
  normalizeTransform: createRadiusNormalizer({ radius: 30 }),
  getPorts: getSidePorts,
}

export const starRenderer: NodeRenderer = {
  ...createShapeRenderer(
    (schema) => ({
      stroke: toText(schema.stroke, '#92400e'),
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
    }),
    (schema, outline) =>
      new Konva.Star({
        ...getRootConfig(schema, 0, 0),
        ...outline,
        numPoints: toNumber(schema.numPoints, 5, 2),
        innerRadius: toNumber(schema.innerRadius, 26, 1),
        outerRadius: toNumber(schema.outerRadius, 60, 1),
        fill: toText(schema.fill, 'transparent'),
      }),
  ),
  normalizeTransform: createRadiusNormalizer({ innerRadius: 26, outerRadius: 60 }),
}

export const createTextGroup = (schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 150, 40)
  const group = new Konva.Group(getRootConfig(schema, width, height))
  const background = new Konva.Rect({ name: 'background', listening: false })
  const text = new Konva.Text({ name: 'label', listening: false })
  group.add(createHitArea(width, height), background, text)
  updateTextGroup(group, schema)
  return group
}

export const updateTextGroup = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 150, 40)
  group.size({ width, height })
  group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
  group.findOne<Konva.Rect>('.background')?.setAttrs({
    x: 0,
    y: 0,
    width,
    height,
    fill: toText(schema.backgroundFill, 'transparent'),
    stroke: toText(schema.stroke, 'transparent'),
    strokeWidth: toNumber(schema.strokeWidth, 0, 0),
    cornerRadius: toNumber(schema.cornerRadius, 0, 0),
    visible: schema.properties.visible,
  })
  group.findOne<Konva.Text>('.label')?.setAttrs({
    x: 0,
    y: 0,
    width,
    height,
    padding: toNumber(schema.padding, 12, 0),
    align: toText(schema.align, 'left'),
    verticalAlign: toText(schema.verticalAlign, 'middle'),
    text: toDisplayText(schema.text),
    fontSize: toNumber(schema.fontSize, 22, 1),
    fontStyle: toText(schema.fontStyle, 'normal'),
    fontFamily: toText(schema.fontFamily, 'Arial'),
    fill: toText(schema.fill, '#0f172a'),
    lineHeight: toNumber(schema.lineHeight, 1.2),
    wrap: toText(schema.wrap, 'word'),
    ellipsis: true,
    visible: schema.properties.visible,
  })
}

const STATUS_HEIGHT = 14
const MIN_HEIGHT_WITH_STATUS = 36

// 绑定数据异常时改变文字颜色，高度足够时再显示原因。
const updateTextStatus = (group: Konva.Group, schema: BoardNode) => {
  const status = getAbnormalBindingStatus(schema)
  const height = group.height()
  const showLabel = Boolean(status) && height >= MIN_HEIGHT_WITH_STATUS
  const color =
    status &&
    getStatusTextColor(status.tone, {
      background: toText(schema.backgroundFill),
      text: toText(schema.fill, '#0f172a'),
    })
  if (color) group.findOne<Konva.Text>('.label')?.fill(color)
  if (showLabel) group.findOne<Konva.Text>('.label')?.height(height - STATUS_HEIGHT)
  group.findOne<Konva.Text>('.status')?.setAttrs({
    y: height - STATUS_HEIGHT,
    width: group.width(),
    height: STATUS_HEIGHT,
    align: toText(schema.align, 'left'),
    padding: 0,
    text: status?.label ?? '',
    fontSize: 11,
    fontFamily: toText(schema.fontFamily, 'Arial'),
    fill: color ?? undefined,
    visible: showLabel && schema.properties.visible,
  })
}

export const textRenderer: NodeRenderer = {
  create: (schema) => {
    const group = createTextGroup(schema)
    group.add(new Konva.Text({ name: 'status', listening: false }))
    updateTextStatus(group, schema)
    return group
  },
  update: (node, _props, schema) => {
    updateTextGroup(node as Konva.Group, schema)
    updateTextStatus(node as Konva.Group, schema)
  },
}
