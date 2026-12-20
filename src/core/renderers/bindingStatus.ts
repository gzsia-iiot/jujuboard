import type Konva from 'konva'
import { resolveComponentDisplayState, resolveComponentTone } from '../../elements/componentStateProtocol.ts'
import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import { getStatusMarkColor } from '../../elements/statusColors.ts'
import { selectBindingSnapshot } from '../bindings/bindingOutput.ts'
import type { BoardNode, TagSnapshot } from '../types.ts'

/** 节点绑定数据异常时的文字和颜色，取所有绑定中最差的状态；正常时返回 null。 */
export const getAbnormalBindingStatus = (schema: BoardNode) => {
  const snapshots = Object.values(
    (schema.bindingSnapshots ?? {}) as Record<string, TagSnapshot | null>,
  )
  if (!snapshots.length) return null

  const visualState = resolveSnapshotVisualState({ snapshot: selectBindingSnapshot(snapshots) })
  if (!visualState.statusLabel) return null

  const tone = resolveComponentTone(resolveComponentDisplayState({ visualState }))
  return { label: visualState.statusLabel, tone, color: getStatusMarkColor(tone)! }
}

const markedShapes = new WeakSet<Konva.Shape>()

/**
 * 数据异常时加虚线框，颜色表示原因，填充保留最后一次的状态。
 * 恢复后还原描边；从未标记过的图形不改动，避免影响编辑器中的样式。
 */
export const updateAbnormalOutline = (
  shape: Konva.Shape,
  schema: BoardNode,
  stroke: string,
  strokeWidth: number,
) => {
  const status = getAbnormalBindingStatus(schema)
  if (!status && !markedShapes.has(shape)) return

  if (status) markedShapes.add(shape)
  else markedShapes.delete(shape)
  shape.stroke(status?.color ?? stroke)
  shape.strokeWidth(status ? 4 : strokeWidth)
  shape.dash(status ? [10, 6] : [])
  // 图形缩小后标记仍要看得清。
  shape.strokeScaleEnabled(!status)
}

/** 线条的颜色就是状态，数据异常时保留颜色，改为虚线。 */
export const updateAbnormalLine = (line: Konva.Line, schema: BoardNode) => {
  const status = getAbnormalBindingStatus(schema)
  if (!status && !markedShapes.has(line)) return

  if (status) markedShapes.add(line)
  else markedShapes.delete(line)
  // 圆头端点会向间隔内伸出一个线宽，间隔必须更长才看得出虚线。
  const width = Math.max(1, line.strokeWidth())
  line.dash(status ? [width * 3, width * 2 + 4] : [])
}
