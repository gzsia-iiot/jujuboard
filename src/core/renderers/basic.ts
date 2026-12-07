import Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { createHitArea, getNodeSize, getRootConfig, toNumber, toText } from './utils.ts'

export const rectRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 100, 60)
    return new Konva.Rect({
      ...getRootConfig(schema, width, height),
      fill: toText(schema.fill, '#1890ff'),
      stroke: toText(schema.stroke, 'transparent'),
      strokeWidth: toNumber(schema.strokeWidth, 0, 0),
      cornerRadius: toNumber(schema.cornerRadius, 0, 0),
    })
  },
}

export const circleRenderer: NodeRenderer = {
  create: (schema) =>
    new Konva.Circle({
      ...getRootConfig(schema, 0, 0),
      radius: toNumber(schema.radius, 30, 1),
      fill: toText(schema.fill, '#1890ff'),
      stroke: toText(schema.stroke, 'transparent'),
      strokeWidth: toNumber(schema.strokeWidth, 0, 0),
    }),
}

export const starRenderer: NodeRenderer = {
  create: (schema) =>
    new Konva.Star({
      ...getRootConfig(schema, 0, 0),
      numPoints: toNumber(schema.numPoints, 5, 2),
      innerRadius: toNumber(schema.innerRadius, 26, 1),
      outerRadius: toNumber(schema.outerRadius, 60, 1),
      fill: toText(schema.fill, 'transparent'),
      stroke: toText(schema.stroke, '#92400e'),
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
    }),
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
    text: toText(schema.text),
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

export const textRenderer: NodeRenderer = {
  create: createTextGroup,
  update: (node, _props, schema) => updateTextGroup(node as Konva.Group, schema),
}
