import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn.js'
import 'dayjs/locale/en.js'
import 'dayjs/locale/zh-hk.js'
import type Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { createTextGroup, updateTextGroup } from './basic.ts'
import { toText } from './utils.ts'

type TimeState = {
  schema: BoardNode
  timer: ReturnType<typeof setInterval> | null
}

const timeStates = new WeakMap<Konva.Group, TimeState>()

const renderTime = (node: Konva.Group, schema: BoardNode) => {
  const lang = toText(schema.lang, 'zh-cn')
  const format = toText(schema.format, 'HH:mm:ss') || 'HH:mm:ss'
  updateTextGroup(node, { ...schema, text: dayjs().locale(lang).format(format) })
}

export const timeRenderer: NodeRenderer = {
  create: (schema) => {
    const group = createTextGroup(schema)
    timeStates.set(group, { schema, timer: null })
    return group
  },
  mount: (node, schema) => {
    const group = node as Konva.Group
    const state = timeStates.get(group)
    if (!state) return

    state.schema = schema
    renderTime(group, schema)
    state.timer = setInterval(() => {
      const current = timeStates.get(group)
      if (!current) return
      renderTime(group, current.schema)
      group.getLayer()?.batchDraw()
    }, 1000)
  },
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const state = timeStates.get(group)
    if (state) state.schema = schema
    renderTime(group, schema)
  },
  destroy: (node) => {
    const group = node as Konva.Group
    const state = timeStates.get(group)
    if (state?.timer) clearInterval(state.timer)
    timeStates.delete(group)
  },
}
