import { isBadSnapshotQuality, resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import { createTagSnapshot } from '../../runtime/tagSnapshot.ts'
import { normalizeDataBindings } from '../../utils/propertyBindings.js'
import {
  VISIBLE_PROPERTY,
  compileBinding,
  isBlank,
  isEmptyTagValue,
  isInvalidBoolean,
  isUnmatched,
  resolveVisibility,
} from '../bindings/BindingCompiler.ts'
import type { CompiledBinding } from '../bindings/BindingCompiler.ts'
import {
  getBindingStatusLabel,
  isSameBindingValue,
  selectBindingSnapshot,
} from '../bindings/bindingOutput.ts'
import type { BindingOutput } from '../bindings/bindingOutput.ts'
import { withNodeDisplay } from '../bindings/variableDisplay.ts'
import type { BoardNode, DataBindingRule, TagSnapshot } from '../types.ts'
import { getPath, setPath } from './objectPath.ts'
import { NO_SOURCE_STATES } from './TagStore.ts'
import type { TagStore } from './TagStore.ts'

interface BindingTarget {
  compiled: CompiledBinding
  rule: DataBindingRule
  /** 画面中设置的可见性，没有接入数据源时使用。 */
  designVisible: boolean
  /** 画面中设置的值，颜色没有可用的输出时使用。 */
  designValue: unknown
}

export interface BindingSource {
  schema: BoardNode
  contextVars: Record<string, string>
}

export interface BindingUpdate {
  nodeId: string
  props: Partial<BoardNode>
  /** false 表示输出未变、只需记录最新快照，不必重绘。 */
  outputChanged: boolean
}

export type NodeViewReader = (nodeId: string) => BoardNode | undefined

const getOutputKey = ({ nodeId, ruleId }: CompiledBinding) => `${nodeId}:${ruleId}`

/** 把 Tag 变化换算成节点属性变化，不接触 Konva 和 DOM。 */
export class BindingEngine {
  private index = new Map<string, BindingTarget[]>()
  private dirtyTargets = new Set<BindingTarget>()
  private lastOutputs = new Map<string, BindingOutput>()
  /** 打开画面后先等待首批数据，期间不提示无数据，避免每次打开都闪一下。 */
  private waitingForFirstData = false
  private readonly tags: TagStore
  private readonly getView: NodeViewReader

  constructor(tags: TagStore, getView: NodeViewReader) {
    this.tags = tags
    this.getView = getView
  }

  load(sources: Iterable<BindingSource>) {
    this.clear()
    this.waitingForFirstData = true
    for (const { schema, contextVars } of sources) {
      for (const rule of normalizeDataBindings(schema.dataBinding) as DataBindingRule[]) {
        if (!rule.enabled) continue
        const target = {
          compiled: compileBinding(schema.id, withNodeDisplay(schema, rule), contextVars),
          rule,
          designVisible: schema.properties.visible,
          designValue: getPath(schema, rule.property),
        }
        for (const tagId of target.compiled.deps) {
          const targets = this.index.get(tagId)
          if (targets) targets.push(target)
          else this.index.set(tagId, [target])
        }
      }
    }
    this.markAll()
  }

  getTagIds() {
    return [...this.index.keys()]
  }

  hasPending() {
    return this.dirtyTargets.size > 0
  }

  markTags(tagIds: string[]) {
    for (const tagId of tagIds) {
      this.index.get(tagId)?.forEach((target) => this.dirtyTargets.add(target))
    }
  }

  markAll() {
    this.markTags(this.getTagIds())
  }

  /** 结束等待。一直没有数据的 Tag 不会触发刷新，需要在这里重新计算。 */
  endFirstDataWait() {
    this.waitingForFirstData = false
    this.markAll()
  }

  /** 计算全部待更新绑定，同一节点的多条规则合并为一次更新。 */
  flush(): BindingUpdate[] {
    const updates = new Map<string, BindingUpdate>()
    for (const target of this.dirtyTargets) {
      const { compiled, rule } = target
      const view = this.getView(compiled.nodeId)
      if (!view) continue

      const snapshot = this.getTargetSnapshot(target)
      const isValue = compiled.targetProp === 'value'
      const output: BindingOutput = {
        value:
          compiled.targetProp === VISIBLE_PROPERTY
            ? this.evaluateVisibility(target)
            : this.evaluate(target, view),
        statusLabel: getBindingStatusLabel(snapshot),
      }
      const outputKey = getOutputKey(compiled)
      const previous = this.lastOutputs.get(outputKey)

      let update = updates.get(compiled.nodeId)
      if (!update) {
        update = { nodeId: compiled.nodeId, props: {}, outputChanged: false }
        updates.set(compiled.nodeId, update)
      }
      update.props.bindingSnapshots = {
        ...(update.props.bindingSnapshots as Record<string, unknown> | undefined),
        [rule.property]: snapshot,
      }
      if (previous && isSameBindingValue(previous, output)) continue

      this.lastOutputs.set(outputKey, output)
      update.outputChanged = true
      setPath(update.props, isValue ? 'bindingValues.value' : rule.property, output.value)
    }
    this.dirtyTargets.clear()
    return [...updates.values()]
  }

  clear() {
    this.index.clear()
    this.dirtyTargets.clear()
    this.lastOutputs.clear()
  }

  private evaluate({ compiled, rule, designValue }: BindingTarget, view: BoardNode) {
    const isDirect = (rule.mode ?? 'direct') === 'direct'
    const literalValue =
      compiled.targetProp === 'value'
        ? (getPath(view.bindingValues, 'value') ?? rule.fallbackValue)
        : getPath(view, compiled.targetProp)
    const output = compiled.evaluate((tagId) => {
      const source = this.tags.getSnapshot(tagId)
      // 直接绑定保留原值并标出坏质量；映射和公式不能用坏值推导结论。
      if (!source || (!isDirect && isBadSnapshotQuality(source))) return undefined
      return source.value ?? null
    }, literalValue)
    // 空颜色会让图形消失；沿用上一个颜色又会显示成错误的状态。
    return rule.valueType === 'color' && isBlank(output) ? designValue : output
  }

  private evaluateVisibility({ compiled, rule, designVisible }: BindingTarget) {
    const connectionState = this.tags.getConnectionState()
    const hasMissing = compiled.deps.some((tagId) => !this.tags.getSnapshot(tagId))
    if (hasMissing && NO_SOURCE_STATES.has(connectionState)) return designVisible
    // 等待首批数据时先隐藏，否则每次打开画面故障图标都会闪一下。
    if (hasMissing && this.waitingForFirstData) return false

    // 整个连接断开时页面会提示，图元保持最后的状态；只有该 Tag 离线时不能沿用旧值。
    const isDisconnected = resolveSnapshotVisualState({ transportState: connectionState }).isOffline
    const output = compiled.evaluate((tagId) => {
      const snapshot = this.tags.getSnapshot(tagId)
      if (!snapshot || isBadSnapshotQuality(snapshot)) return undefined
      if (!isDisconnected && resolveSnapshotVisualState({ snapshot }).isOffline) return undefined
      return snapshot.value ?? null
    })
    return resolveVisibility(output, rule.fallbackValue)
  }

  /** Tag 从未上报过数据（例如 ID 写错）时，用空快照让组件显示无数据或离线。 */
  private createMissingSnapshot(tagId: string): TagSnapshot | null {
    const connectionState = this.tags.getConnectionState()
    // 没有接入数据源（例如只预览设计）时，收不到数据是正常的。
    if (NO_SOURCE_STATES.has(connectionState)) return null
    if (this.waitingForFirstData) return null
    return createTagSnapshot({ tagId, value: null, connectionState }) as TagSnapshot
  }

  private getTargetSnapshot({ compiled, rule }: BindingTarget): TagSnapshot | null {
    return selectBindingSnapshot(
      compiled.deps.map((tagId) => {
        const snapshot = this.tags.getSnapshot(tagId) ?? this.createMissingSnapshot(tagId)
        if (snapshot && isInvalidBoolean(rule, snapshot.value)) {
          return { ...snapshot, valueIssue: '无效值' as const }
        }
        if (snapshot && isUnmatched(rule, snapshot.value)) {
          return { ...snapshot, valueIssue: '无匹配' as const }
        }
        // 空字符串是否有效取决于绑定类型，统一成 null 后才能标为“无数据”。
        return snapshot && isEmptyTagValue(rule, snapshot.value)
          ? { ...snapshot, value: null }
          : snapshot
      }),
    )
  }
}
