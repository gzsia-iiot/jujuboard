import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import { createTagSnapshot } from '../../runtime/tagSnapshot.ts'
import type { TagSnapshot } from '../types.ts'

const DEFAULT_CONNECTION_STATE = 'idle'
/** 没有接入数据源，不算断线。 */
export const NO_SOURCE_STATES = new Set(['idle', 'disabled'])

const COMPARED_FIELDS = [
  'value',
  'quality',
  'timestamp',
  'sourceTimestamp',
  'connectionState',
  'error',
  'sequence',
] as const

const isSnapshotChanged = (before: TagSnapshot | undefined, next: TagSnapshot) =>
  !before || COMPARED_FIELDS.some((field) => !Object.is(before[field], next[field]))

/** 实时值的唯一来源：只由数据源快照更新，命令下发不得写入。 */
export class TagStore {
  private snapshots = new Map<string, TagSnapshot>()
  /** 数据源单独标为离线的 Tag 及其状态，例如某个 PLC 断开。 */
  private offlineTags = new Map<string, string>()
  private connectionState = DEFAULT_CONNECTION_STATE

  getSnapshot(tagId: string): TagSnapshot | null {
    return this.snapshots.get(tagId) ?? null
  }

  getConnectionState() {
    return this.connectionState
  }

  /** 写入一批快照，返回内容有变化的 Tag。 */
  apply(snapshots: Array<Partial<TagSnapshot>>): string[] {
    const changed = new Set<string>()
    for (const raw of snapshots) {
      const next = createTagSnapshot(raw) as TagSnapshot | null
      if (!next) continue
      if (isSnapshotChanged(this.snapshots.get(next.tagId), next)) changed.add(next.tagId)
      this.snapshots.set(next.tagId, next)
      if (resolveSnapshotVisualState({ snapshot: next }).isOffline) {
        this.offlineTags.set(next.tagId, next.connectionState)
      } else {
        this.offlineTags.delete(next.tagId)
      }
    }
    return [...changed]
  }

  /** 连接状态变化时同步到全部已有快照，断线后的旧值不能继续显示为正常。 */
  setConnectionState(state: string) {
    this.connectionState = state.trim() || DEFAULT_CONNECTION_STATE
    const { isOffline } = resolveSnapshotVisualState({ transportState: this.connectionState })
    for (const [tagId, snapshot] of this.snapshots) {
      // 连接恢复不代表设备恢复：数据源标为离线的 Tag 要等它上报新数据。
      const connectionState =
        (isOffline ? undefined : this.offlineTags.get(tagId)) ?? this.connectionState
      this.snapshots.set(tagId, { ...snapshot, connectionState })
    }
  }

  /** 在线且质量正常，才能作为判断设备状态的依据。 */
  isReliable(tagId: string) {
    const snapshot = this.getSnapshot(tagId)
    if (!snapshot) return false
    const state = resolveSnapshotVisualState({ snapshot })
    return !(
      state.isOffline ||
      state.isBadQuality ||
      state.isNoData ||
      state.isUncertainQuality
    )
  }

  /** 数据连接已断开，或该 Tag 被数据源标为离线。 */
  isOffline(tagId: string) {
    if (NO_SOURCE_STATES.has(this.connectionState)) {
      return resolveSnapshotVisualState({ snapshot: this.getSnapshot(tagId) }).isOffline
    }
    return [this.getSnapshot(tagId), null].some(
      (snapshot) =>
        resolveSnapshotVisualState({ snapshot, transportState: this.connectionState }).isOffline,
    )
  }

  clear() {
    this.snapshots.clear()
    this.offlineTags.clear()
    this.connectionState = DEFAULT_CONNECTION_STATE
  }
}
