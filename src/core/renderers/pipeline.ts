import Konva from 'konva'
import { parseBooleanValue } from '../../utils/booleanValue.ts'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { getAbnormalBindingStatus } from './bindingStatus.ts'
import { ConnectorLine, connectorEditing } from './connectors.ts'
import {
  getNodeSize,
  getPoints,
  getRootConfig,
  toLineCap,
  toLineJoin,
  toNumber,
  toText,
} from './utils.ts'

type PipelineState = {
  schema: BoardNode
  animation: Konva.Animation | null
}

const pipelineStates = new WeakMap<Konva.Group, PipelineState>()

/** 管线太细时看不出明暗，只显示颜色。 */
const MIN_SHADED_WIDTH = 8

const updatePipeline = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  const strokeWidth = toNumber(schema.strokeWidth, 6, 0)
  const path = {
    points: getPoints(schema),
    cornerRadius: toNumber(schema.cornerRadius, 0, 0),
    lineCap: toLineCap(schema.lineCap),
    lineJoin: toLineJoin(schema.lineJoin),
    visible: schema.properties.visible,
  }
  const stroke = toText(schema.stroke, '#64748b')
  group.size({ width, height })
  group.findOne<Konva.Line>('.line')?.setAttrs({
    ...path,
    stroke,
    strokeWidth,
  })
  // 依次叠加暗边、管身和高光，换成任何颜色都有圆管的立体感。
  const isShaded = path.visible && strokeWidth >= MIN_SHADED_WIDTH
  const layers = [
    ['.edge', 1, 'rgba(15,23,42,0.45)'],
    ['.body', 0.76, stroke],
    ['.shine', 0.36, 'rgba(255,255,255,0.4)'],
  ] as const
  for (const [selector, ratio, color] of layers) {
    group.findOne<Konva.Line>(selector)?.setAttrs({
      ...path,
      stroke: color,
      strokeWidth: strokeWidth * ratio,
      visible: isShaded,
    })
  }
  // 流动段本来就是虚线，数据异常时改用状态颜色，动画保持最后一次的状态。
  const status = getAbnormalBindingStatus(schema)
  group.findOne<Konva.Line>('.flow-line')?.setAttrs({
    ...path,
    stroke: status?.color ?? toText(schema.flowColor, '#38bdf8'),
    strokeWidth: toNumber(schema.flowWidth, Math.max(1, strokeWidth - 2), 1),
    dash: [toNumber(schema.flowDashLength, 12, 1), toNumber(schema.flowDashGap, 8, 1)],
  })
}

const syncAnimation = (group: Konva.Group) => {
  const state = pipelineStates.get(group)
  if (!state) return

  const shouldAnimate =
    group.getAttr('rendererMode') === 'runtime' &&
    parseBooleanValue(state.schema.flowEnabled) !== false
  const layer = group.getLayer()
  if (!shouldAnimate || !layer) {
    state.animation?.stop()
    state.animation = null
    return
  }
  if (state.animation) return

  const flowLine = group.findOne<Konva.Line>('.flow-line')
  if (!flowLine) return
  state.animation = new Konva.Animation((frame) => {
    const current = pipelineStates.get(group)
    if (!current || !frame || parseBooleanValue(current.schema.flowEnabled) === false) return

    const speed = toNumber(current.schema.flowSpeed, 60)
    const direction = current.schema.flowReverse ? -1 : 1
    flowLine.dashOffset(flowLine.dashOffset() - (speed * frame.timeDiff * direction) / 1000)
  }, layer)
  state.animation.start()
}

export const pipelineRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 220, 1)
    const group = new Konva.Group(getRootConfig(schema, width, height))
    group.add(
      new ConnectorLine({ name: 'line' }),
      ...['edge', 'body', 'shine'].map((name) => new ConnectorLine({ name, listening: false })),
      new ConnectorLine({ name: 'flow-line', listening: false }),
    )
    pipelineStates.set(group, { schema, animation: null })
    updatePipeline(group, schema)
    return group
  },
  mount: (node) => syncAnimation(node as Konva.Group),
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const state = pipelineStates.get(group)
    if (state) state.schema = schema
    updatePipeline(group, schema)
    syncAnimation(group)
  },
  ...connectorEditing,
  acceptsBranches: true,
  destroy: (node) => {
    const group = node as Konva.Group
    pipelineStates.get(group)?.animation?.stop()
    pipelineStates.delete(group)
  },
}
