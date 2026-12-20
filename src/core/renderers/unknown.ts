import Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import { TEMPLATE_COMPONENT } from '../templates/templateComponent.ts'
import type { BoardNode } from '../types.ts'
import { createHitArea, getNodeSize, getRootConfig } from './utils.ts'

const updatePlaceholder = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 160, 60)
  group.size({ width, height })
  group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
  group.findOne<Konva.Rect>('.frame')?.size({ width, height })
  group.findOne<Konva.Text>('.label')?.size({ width, height })
}

const getLabel = ({ component, name }: BoardNode) =>
  component === TEMPLATE_COMPONENT ? `设备模板不可用：${name}` : `未知组件：${component}`

/** 没有定义的组件显示为占位框，不能看起来像正常的图形。 */
export const unknownRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 160, 60)
    const group = new Konva.Group(getRootConfig(schema, width, height))
    group.add(
      createHitArea(width, height),
      new Konva.Rect({
        name: 'frame',
        fill: '#fef2f2',
        stroke: '#ef4444',
        strokeWidth: 1,
        dash: [6, 4],
        listening: false,
      }),
      new Konva.Text({
        name: 'label',
        text: getLabel(schema),
        fontSize: 12,
        fill: '#b91c1c',
        align: 'center',
        verticalAlign: 'middle',
        padding: 4,
        ellipsis: true,
        listening: false,
      }),
    )
    updatePlaceholder(group, schema)
    return group
  },
  update: (node, _props, schema) => updatePlaceholder(node as Konva.Group, schema),
}
