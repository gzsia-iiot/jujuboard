import Konva from 'konva'
import { parseBooleanValue } from '../../utils/booleanValue.ts'
import type { NodePort, NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { getAbnormalBindingStatus, updateAbnormalOutline } from './bindingStatus.ts'
import { createHitArea, getNodeSize, getRootConfig, toNumber, toText } from './utils.ts'

/** 叶片较少的图形在 60 帧下，超过这个转速会看起来变慢或倒转。 */
const MAX_SPEED = 120
const DEFAULT_SPEED = 60
/** 阀门每秒转过的角度，全开全关需要 1 秒。 */
const SWING_SPEED = 90
const OPEN_ANGLE = 90
export const OUTLINE = '#334155'

/**
 * 外壳不动、只有一部分会动的设备。图形用名称区分：
 * - housing：外壳的主要轮廓，数据异常时显示为虚线
 * - body-part：使用外壳颜色
 * - moving-part：使用运行或停止颜色
 */
export interface EquipmentShape {
  /** 绘制图形时使用的尺寸，显示时等比例缩放到图元大小。 */
  width: number
  height: number
  /** 表示运行或打开的属性。 */
  activeKey: string
  /** spin 在运行时持续转动；swing 在打开和关闭两个位置之间转动。 */
  motion: 'spin' | 'swing'
  create: () => Array<Konva.Shape | Konva.Group>
  /** 管道和电线的接口，使用绘制图形时的坐标。 */
  ports: NodePort[]
  /** 把会动的部分画到指定角度。 */
  setAngle: (content: Konva.Group, angle: number) => void
}

type EquipmentState = { schema: BoardNode; angle: number; animation: Konva.Animation | null }

const normalizeAngle = (angle: number) => angle % 360

export const createEquipmentRenderer = (shape: EquipmentShape): NodeRenderer => {
  const states = new WeakMap<Konva.Group, EquipmentState>()

  const isSwitchedOn = (schema: BoardNode) => parseBooleanValue(schema[shape.activeKey]) === true
  const getTargetAngle = (schema: BoardNode) => (isSwitchedOn(schema) ? OPEN_ANGLE : 0)

  const updateShape = (group: Konva.Group, schema: BoardNode) => {
    const { width, height } = getNodeSize(schema, shape.width, shape.height)
    const scale = Math.min(width / shape.width, height / shape.height)
    group.size({ width, height })
    group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
    group.findOne<Konva.Group>('.content')?.setAttrs({
      x: (width - shape.width * scale) / 2,
      y: (height - shape.height * scale) / 2,
      scaleX: scale,
      scaleY: scale,
    })

    const bodyFill = toText(schema.fill, '#7c9cbf')
    group.find<Konva.Shape>('.body-part').forEach((part) => part.fill(bodyFill))
    updateAbnormalOutline(group.findOne<Konva.Shape>('.housing')!, schema, OUTLINE, 2)

    const movingFill =
      getAbnormalBindingStatus(schema)?.color ??
      (isSwitchedOn(schema)
        ? toText(schema.activeFill, '#22c55e')
        : toText(schema.inactiveFill, '#cbd5e1'))
    group.find<Konva.Shape>('.moving-part').forEach((part) => part.fill(movingFill))
  }

  const drawAngle = (group: Konva.Group, state: EquipmentState, angle: number) => {
    state.angle = angle
    shape.setAngle(group.findOne<Konva.Group>('.content')!, angle)
  }

  /** 返回下一帧的角度。 */
  const getNextAngle = ({ schema, angle }: EquipmentState, elapsed: number) => {
    if (shape.motion === 'swing') {
      const target = getTargetAngle(schema)
      const step = (SWING_SPEED * elapsed) / 1000
      return angle < target ? Math.min(target, angle + step) : Math.max(target, angle - step)
    }
    const rpm = Math.min(MAX_SPEED, toNumber(schema.speed, DEFAULT_SPEED, 0))
    const step = (rpm * 360 * elapsed) / 60_000
    return normalizeAngle(angle + (parseBooleanValue(schema.reverse) ? -step : step))
  }

  const stopAnimation = (state: EquipmentState) => {
    state.animation?.stop()
    state.animation = null
  }

  const syncAnimation = (group: Konva.Group) => {
    const state = states.get(group)
    if (!state) return
    const { schema } = state
    const layer = group.getLayer()
    const isRuntime = group.getAttr('rendererMode') === 'runtime'
    if (shape.motion === 'swing' && !isRuntime) drawAngle(group, state, getTargetAngle(schema))

    // 数据异常时不知道设备的状态，不能显示成正在动作。还没有收到数据时由空值回退决定，默认停止。
    const shouldMove =
      shape.motion === 'swing' ? state.angle !== getTargetAngle(schema) : isSwitchedOn(schema)
    if (
      !layer ||
      !isRuntime ||
      !shouldMove ||
      schema.properties.visible === false ||
      getAbnormalBindingStatus(schema)
    ) {
      stopAnimation(state)
      return
    }
    if (state.animation) return

    state.animation = new Konva.Animation((frame) => {
      const next = getNextAngle(state, frame?.timeDiff ?? 0)
      if (next === state.angle) return false
      drawAngle(group, state, next)
      if (shape.motion === 'swing' && next === getTargetAngle(state.schema)) stopAnimation(state)
    }, layer)
    state.animation.start()
  }

  /** 之前不知道阀门位置时直接显示到位，否则每次打开画面，阀门都像刚刚动作过。 */
  const isPositionUnknown = (schema: BoardNode) => {
    const snapshots = schema.bindingSnapshots as Record<string, unknown> | undefined
    return !snapshots?.[shape.activeKey] || Boolean(getAbnormalBindingStatus(schema))
  }

  return {
    create: (schema) => {
      const { width, height } = getNodeSize(schema, shape.width, shape.height)
      const group = new Konva.Group(getRootConfig(schema, width, height))
      const content = new Konva.Group({ name: 'content', listening: false })
      content.add(...shape.create())
      content.findOne<Konva.Shape>('.housing')?.setAttrs({ stroke: OUTLINE, strokeWidth: 2 })
      group.add(createHitArea(width, height), content)
      const state: EquipmentState = { schema, angle: 0, animation: null }
      states.set(group, state)
      updateShape(group, schema)
      drawAngle(group, state, shape.motion === 'swing' ? getTargetAngle(schema) : 0)
      return group
    },
    mount: (node) => syncAnimation(node as Konva.Group),
    update: (node, _props, schema, previous = schema) => {
      const group = node as Konva.Group
      const state = states.get(group)
      if (!state) return
      const shouldJump = shape.motion === 'swing' && isPositionUnknown(previous)
      state.schema = schema
      updateShape(group, schema)
      if (shouldJump) drawAngle(group, state, getTargetAngle(schema))
      syncAnimation(group)
    },
    getPorts: (node) => {
      const transform = (node as Konva.Group).findOne<Konva.Group>('.content')!.getTransform()
      return shape.ports.map((port) => ({ ...port, ...transform.point(port) }))
    },
    destroy: (node) => {
      const group = node as Konva.Group
      const state = states.get(group)
      if (state) stopAnimation(state)
      states.delete(group)
    },
  }
}
