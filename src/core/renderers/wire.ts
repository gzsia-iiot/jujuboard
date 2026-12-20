import Konva from 'konva'
import { parseBooleanValue } from '../../utils/booleanValue.ts'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { getAbnormalBindingStatus, updateAbnormalLine } from './bindingStatus.ts'
import { ConnectorLine, connectorEditing } from './connectors.ts'
import { getNodeSize, getPoints, getRootConfig, toNumber, toText } from './utils.ts'

/** 连接点不计入图元的范围，否则选框和对齐会以圆点的边缘为准。 */
class JunctionDot extends Konva.Circle {
  override getSelfRect() {
    return { x: 0, y: 0, width: 0, height: 0 }
  }
}

const updateWire = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  const points = getPoints(schema)
  const strokeWidth = toNumber(schema.strokeWidth, 3, 1)
  // 数据异常时不知道是否带电，不能显示成带电或断电的颜色。
  const color =
    getAbnormalBindingStatus(schema)?.color ??
    (parseBooleanValue(schema.energized) === true
      ? toText(schema.stroke, '#f97316')
      : toText(schema.inactiveStroke, '#94a3b8'))

  group.size({ width, height })
  const line = group.findOne<Konva.Line>('.line')!
  line.setAttrs({
    points,
    stroke: color,
    strokeWidth,
    lineCap: 'round',
    lineJoin: 'round',
  })
  updateAbnormalLine(line, schema)

  const ends = [
    { name: 'start-dot', position: 0, isShown: schema.startDot, link: schema.startLink },
    { name: 'end-dot', position: points.length - 2, isShown: schema.endDot, link: schema.endLink },
  ]
  for (const { name, position, isShown, link } of ends) {
    group.findOne<Konva.Circle>(`.${name}`)!.setAttrs({
      x: points[position],
      y: points[position + 1],
      radius: strokeWidth + 2,
      fill: color,
      // 连到另一根电线上时总是显示圆点，与没有相连的交叉区分开。
      visible: parseBooleanValue(isShown) === true || typeof link?.position === 'number',
    })
  }
}

/** 电线只用颜色表示带电和断电，电流没有直观的方向，不做流动动画。 */
export const wireRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 220, 1)
    const group = new Konva.Group(getRootConfig(schema, width, height))
    group.add(
      new ConnectorLine({ name: 'line' }),
      new JunctionDot({ name: 'start-dot', listening: false }),
      new JunctionDot({ name: 'end-dot', listening: false }),
    )
    updateWire(group, schema)
    return group
  },
  update: (node, _props, schema) => updateWire(node as Konva.Group, schema),
  ...connectorEditing,
  acceptsBranches: true,
}
