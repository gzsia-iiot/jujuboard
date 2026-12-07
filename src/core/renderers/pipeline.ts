import Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { normalizeConnectorTransform } from './connectors.ts'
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

const updatePipeline = (group: Konva.Group, schema: BoardNode) => {
  const { width, height } = getNodeSize(schema, 220, 1)
  const points = getPoints(schema.points, width)
  group.size({ width, height })
  group.findOne<Konva.Line>('.line')?.setAttrs({
    points,
    hitStrokeWidth: toNumber(schema.hitStrokeWidth, 24, 1),
    bezier: false,
    strokeScaleEnabled: false,
    stroke: toText(schema.stroke, '#64748b'),
    strokeWidth: toNumber(schema.strokeWidth, 6, 0),
    lineCap: toLineCap(schema.lineCap),
    lineJoin: toLineJoin(schema.lineJoin),
    visible: schema.properties.visible,
  })
  group.findOne<Konva.Line>('.flow-line')?.setAttrs({
    points,
    strokeScaleEnabled: false,
    stroke: toText(schema.flowColor, '#38bdf8'),
    strokeWidth: toNumber(schema.flowWidth, Math.max(1, toNumber(schema.strokeWidth, 6) - 2), 1),
    lineCap: toLineCap(schema.lineCap),
    lineJoin: toLineJoin(schema.lineJoin),
    dash: [toNumber(schema.flowDashLength, 12, 1), toNumber(schema.flowDashGap, 8, 1)],
    listening: false,
    visible: schema.properties.visible,
  })
}

const syncAnimation = (group: Konva.Group) => {
  const state = pipelineStates.get(group)
  if (!state) return

  const shouldAnimate =
    group.getAttr('rendererMode') === 'runtime' && state.schema.flowEnabled !== false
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
    if (!current || !frame || current.schema.flowEnabled === false) return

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
      new Konva.Line({ name: 'line' }),
      new Konva.Line({ name: 'flow-line', listening: false }),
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
  normalizeTransform: normalizeConnectorTransform,
  destroy: (node) => {
    const group = node as Konva.Group
    pipelineStates.get(group)?.animation?.stop()
    pipelineStates.delete(group)
  },
}
