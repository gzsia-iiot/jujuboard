import Konva from 'konva'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { createUuid } from '../utils/createUuid.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import { getComponentDefinition, isDomComponent } from './components/registry.ts'
import { collectBoardNodeIds, flattenBoardNodes, moveBoardNode } from './nodeTree.ts'
import {
  createAlignUpdates,
  createBoundsSnapStops,
  createDistributeUpdates,
  findNearestSnapGuide,
  getCopyOffset,
  getFitOffset,
  getNextLayerOrder,
  getSelectionBounds,
} from './editorGeometry.ts'
import type {
  AlignAction,
  EditorAxis,
  LayerDirection,
  SelectionLayoutItem,
  SnapMatch,
} from './editorGeometry.ts'
import {
  createKonvaNode,
  destroyKonvaNode,
  getEditablePoints,
  getResizeAnchors,
  keepsRatio,
  normalizeKonvaNodeTransform,
  resizeKonvaNode,
  updateKonvaNode,
} from './Node.ts'
import type { CanvasNode } from './Node.ts'
import {
  ConnectorLinks,
  findNearestPort,
  getConnectorLink,
  isGeometryUpdate,
  isLinked,
  mapConnectorLinks,
  moveEndPoint,
} from './connectorLinks.ts'
import type { PortPosition } from './connectorLinks.ts'
import {
  PointHandles,
  PointsEditor,
  PortMarkers,
  alignToNeighbors,
  insertPointNear,
} from './pointHandles.ts'
import type {
  BaseCallbacks,
  BaseCanvasOptions,
  BoardDocument,
  CanvasRect,
  LayerItem,
  BoardNode,
  NodeAction,
} from './types.ts'

class EditorTransformer extends Konva.Transformer {
  // 多选拖拽由 EditorEngine 统一计算，避免 Transformer 默认代理再次移动节点。
  override _proxyDrag(_node: Konva.Node) {}
}

/**
 * 选框默认在每个选中节点变化时重新测量全部选中节点，批量修改时改为最后测量一次。
 * _updateBatch 是 Konva 的内部方法，升级后如被移除，类型检查会报错。
 */
const batchTransformerUpdate = (operation: () => void) => Konva.Node._updateBatch(operation)

interface Command {
  execute: () => void
  undo: () => void
}

interface NodeUpdate {
  id: string
  props: Partial<BoardNode>
}

const isSameValue = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => isSameValue(value, right[index]))
    )
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftRecord = left as Record<string, unknown>
    const rightRecord = right as Record<string, unknown>
    const keys = new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])
    return [...keys].every((key) => isSameValue(leftRecord[key], rightRecord[key]))
  }
  return false
}

const isSameProps = (previous: Partial<BoardNode>, next: Partial<BoardNode>) => {
  return (Object.keys(next) as Array<keyof BoardNode>).every((key) =>
    isSameValue(previous[key], next[key]),
  )
}

interface MultiDragState {
  leadId: string
  leadStart: { x: number; y: number }
  initialPositions: Map<string, { x: number; y: number }>
  initialBounds: CanvasRect | null
  before: NodeUpdate[]
}

/** 正在拖动的端点或拐点。 */
interface PointDragState {
  id: string
  editor: PointsEditor
  ports: PortPosition[]
  isAutoRouted: boolean
  before: Partial<BoardNode>
  props: Partial<BoardNode>
}

export interface EditorCanvasOptions extends BaseCanvasOptions {
  gridSize?: number
  createId?: () => string
  bindKeyboard?: boolean
}

const ARROW_DIRECTIONS: Record<string, Konva.Vector2d | undefined> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
}
const CORNER_ANCHORS = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
const ZOOM_STEP = 0.1
/** 查找空位的次数上限，找不到时允许重叠。 */
const MAX_COPY_ATTEMPTS = 50
/** 拖动时自动对齐的距离，单位为屏幕像素。 */
const SNAP_DISTANCE = 8
/** 端点吸附到接口的距离，以及显示附近接口的范围，单位为屏幕像素。 */
const PORT_SNAP_DISTANCE = 14
const PORT_VISIBLE_DISTANCE = 160
/** 间隔不超过这个时间的连续微调合并成一步撤销。 */
const NUDGE_MERGE_MS = 1000

/** 隐藏的图元被选中时的不透明度。 */
const GHOST_OPACITY = 0.4

/** Konva 对中键和右键也会触发单击，它们分别用于平移和打开菜单。触摸没有 button。 */
const isSecondaryClick = (event: MouseEvent | TouchEvent) =>
  'button' in event && event.button > 0

/** 限制移动距离，before 和 after 是到画布两侧的空余。已经在画布外的图元可以移回来。 */
const limitMove = (delta: number, before: number, after: number) => {
  const room = Math.max(0, Math.floor(delta < 0 ? before : after))
  return Math.sign(delta) * Math.min(Math.abs(delta), room)
}

export type RemoveAction = 'delete' | 'cut'

export interface EditorCallbacks extends BaseCallbacks {
  onSelectionChange?: (selectedIds: Set<string>, activeNode: BoardNode | null) => void
  onLayerChange?: (layers: LayerItem[]) => void
  onNodesChange?: (nodes: BoardNode[]) => void
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void
  onActiveNodeChange?: (schema: BoardNode) => void
  onMarqueeChange?: (rect: CanvasRect | null) => void
  onSnapGuidesChange?: (guides: SnapMatch[]) => void
  onPanningChange?: (isPanning: boolean) => void
  onContextMenu?: (position: { x: number; y: number; nodeId: string }) => void
  onSave?: () => void
  /** 返回 true 时画布不响应快捷键，例如有弹窗打开。 */
  isShortcutBlocked?: () => boolean
  /** 删除了仍被动作引用的弹窗，参数为引用它的图元名称；撤销删除时为空数组。 */
  onActionTargetsRemoved?: (nodeNames: string[]) => void
  /** 删除或剪切时跳过了锁定的图元。 */
  onLockedNodesKept?: (keptCount: number, removedCount: number, action: RemoveAction) => void
  onClipboardChange?: (hasContent: boolean) => void
}

export class EditorEngine extends BaseCanvas {
  protected override rendererMode = 'editor' as const

  private overlayLayer: Konva.Layer
  private transformer: Konva.Transformer
  private readonly allAnchors: string[]
  private marqueeRect: Konva.Rect
  private pointHandles: PointHandles
  private portMarkers = new PortMarkers()
  private links: ConnectorLinks
  private callbacks: EditorCallbacks
  private selectedIds = new Set<string>()
  private selectionMode: 'expanded' | 'direct' = 'expanded'
  private history: Command[] = []
  private historyIndex = -1
  private previewSnapshots = new Map<string, Partial<BoardNode>>()
  private batchDepth = 0
  private pending = {
    order: false,
    nodes: false,
    layers: false,
    domWidgets: false,
    transformer: false,
  }
  /** 隐藏但被选中，正以半透明显示的图元。 */
  private ghostIds = new Set<string>()
  private readonly MAX_HISTORY = 100
  private lastNudge: { command: Command; next: NodeUpdate[]; time: number } | null = null
  private clipboard: BoardNode[] = []
  /** 剪切后还没有粘贴过。 */
  private isCutPending = false
  private pasteCount = 0
  private multiDrag: MultiDragState | null = null
  private pointDrag: PointDragState | null = null
  /** 正在缩放或旋转的节点在操作前的属性。 */
  private transformBefore = new Map<string, Partial<BoardNode>>()
  private marquee: { start: Konva.Vector2d; current: Konva.Vector2d; moved: boolean } | null = null
  private panState: {
    pointer: Konva.Vector2d
    viewport: { x: number; y: number; scale: number }
  } | null = null
  private spacePressed = false
  private suppressClick = false
  private readonly gridSize: number
  private readonly createId: () => string
  private readonly keyboardHandler: (event: KeyboardEvent) => void
  private readonly keyboardUpHandler: (event: KeyboardEvent) => void
  private readonly unbindWindowEvents: () => void

  constructor(
    container: HTMLDivElement,
    callbacks: EditorCallbacks = {},
    options: EditorCanvasOptions = {},
  ) {
    super(container, callbacks, { minScale: 0.2, maxScale: 4, ...options })
    this.callbacks = callbacks
    this.gridSize = Math.max(1, options.gridSize ?? 20)
    this.createId = options.createId ?? createUuid
    this.keyboardHandler = (event) => this.handleKeydown(event)
    this.keyboardUpHandler = (event) => this.handleKeyup(event)

    this.overlayLayer = new Konva.Layer()
    this.transformer = new EditorTransformer({
      rotateEnabled: true,
      keepRatio: false,
      flipEnabled: false,
      ignoreStroke: true,
    })
    this.allAnchors = this.transformer.enabledAnchors()
    this.marqueeRect = new Konva.Rect({
      name: 'editor-marquee',
      stroke: '#3b82f6',
      strokeWidth: 1,
      dash: [4, 4],
      fill: 'rgba(59, 130, 246, 0.1)',
      visible: false,
      listening: false,
    })
    this.pointHandles = new PointHandles({
      onStart: (index) => this.startPointDrag(index),
      onMove: (index, position, keepStraight) => this.movePoint(index, position, keepStraight),
      onEnd: () => this.finishPointDrag(),
      onRemove: (index) => this.removeConnectorPoint(index),
    })
    this.links = new ConnectorLinks({
      schemas: this.schemaMap,
      nodes: this.konvaNodeMap,
      layer: this.mainLayer,
      getView: (schema) => this.getEditorView(schema),
    })
    this.overlayLayer.add(
      this.transformer,
      this.portMarkers.group,
      this.pointHandles.group,
      this.marqueeRect,
    )
    this.stage.add(this.overlayLayer)
    this.bindEditorStageEvents()
    this.unbindWindowEvents = this.bindWindowEvents()
    this.callbacks.onClipboardChange?.(false)

    if (
      (options.bindKeyboard ?? true) &&
      typeof document !== 'undefined' &&
      typeof document.addEventListener === 'function'
    ) {
      document.addEventListener('keydown', this.keyboardHandler)
      document.addEventListener('keyup', this.keyboardUpHandler)
    }
  }

  protected override applyDocument(document: BoardDocument) {
    this.clearSelection()
    this.history = []
    this.historyIndex = -1
    this.lastNudge = null
    this.previewSnapshots.clear()
    this.multiDrag = null
    this.cancelPointDrag()
    this.transformBefore.clear()
    this.marquee = null
    this.panState = null
    this.marqueeRect.visible(false)
    super.applyDocument(document)
    this.emitLayerChange()
    this.emitHistoryChange()
  }

  public exportDocument(): BoardDocument {
    return createBoardDocument({
      meta: this.documentShell.meta,
      nodes: this.rootOrder.map((id) => this.schemaMap.get(id)!),
      canvasState: this.documentShell.settings.canvasState,
      themeSettings: this.documentShell.settings.themeSettings,
    })
  }

  public addNode(schema: BoardNode) {
    const next = structuredClone(schema)
    const theme = this.documentShell.settings.themeSettings
    const { useThemeFill, useThemeStroke } = getComponentDefinition(next.component) ?? {}
    // 只补上没有指定的外观，素材自己的颜色和线宽不能被覆盖。
    if (useThemeFill) {
      next.fill ??= useThemeFill === 'stroke' ? theme.defaultStroke : theme.defaultFill
    }
    if (useThemeStroke) {
      next.stroke ??= theme.defaultStroke
      next.strokeWidth ??= theme.defaultStrokeWidth
    }
    return this.insertNodesWithHistory([next])
  }

  public dropNode(schema: BoardNode, stagePoint: Konva.Vector2d) {
    const position = this.stageToCanvas(stagePoint)
    const snapToGrid = this.documentShell.settings.canvasState.snapToGrid
    const node = {
      ...structuredClone(schema),
      x: snapToGrid ? Math.round(position.x / this.gridSize) * this.gridSize : position.x,
      y: snapToGrid ? Math.round(position.y / this.gridSize) * this.gridSize : position.y,
    }
    const offset = getFitOffset(this.measureNodes([node]), this.getCanvasSize())
    this.addNode({ ...node, x: node.x + offset.x, y: node.y + offset.y })
    this.selectNodes([node.id])
  }

  private getCanvasSize() {
    const { width, height } = this.documentShell.settings.canvasState
    return { width, height }
  }

  /** 尚未加入画布的图元占据的范围，不含描边。 */
  private measureNodes(schemas: BoardNode[]): CanvasRect {
    const items = schemas.flatMap(flattenBoardNodes).map((schema) => {
      const node = createKonvaNode({
        ...schema,
        // 隐藏的子图形不计入范围，测量时按显示处理。
        properties: { ...schema.properties, visible: true },
      })
      const bounds = node.getClientRect({ skipStroke: true, skipShadow: true })
      destroyKonvaNode(node)
      return { bounds }
    })
    return getSelectionBounds(items) ?? { x: 0, y: 0, width: 0, height: 0 }
  }

  public removeSelectedNodes(action: RemoveAction = 'delete') {
    const selectedIds = this.getTopLevelSelectedIds()
    const removableIds = this.getRemovableIds(selectedIds)
    const keptCount = selectedIds.length - removableIds.length
    if (keptCount) this.callbacks.onLockedNodesKept?.(keptCount, removableIds.length, action)
    if (!removableIds.length) return false
    this.executeCommand(this.createRemoveCommand(removableIds))
    return true
  }

  /** 把选中的图元换成一个图元，只产生一条历史记录。有锁定的图元时不替换。 */
  public replaceSelectedNodes(schema: BoardNode) {
    const ids = this.getTopLevelSelectedIds()
    if (!ids.length || this.getRemovableIds(ids).length < ids.length) return false
    const next = structuredClone(schema)
    const getRootId = (id: string): string => {
      const parentId = this.parentIds.get(id)
      return parentId === undefined ? id : getRootId(parentId)
    }
    // 放在原来最上面一个图元的位置，遮挡关系不变。
    const top = Math.max(...ids.map((id) => this.rootOrder.indexOf(getRootId(id))))
    const index = this.rootOrder.slice(0, top + 1).filter((id) => !ids.includes(id)).length
    const remove = this.createRemoveCommand(ids)
    this.executeCommand({
      execute: () => {
        remove.execute()
        this.internalInsertNode(next, null, index)
      },
      undo: () => {
        this.internalRemoveNode(next.id)
        remove.undo()
      },
    })
    this.selectNodes([next.id])
    return true
  }

  /** 把每个图元换成一组新图元，放在原来的位置和层级，只产生一条历史记录。有锁定的图元时不替换。 */
  public expandNodes(replacements: ReadonlyMap<string, BoardNode[]>) {
    const ids = [...replacements.keys()]
    if (!ids.length || this.getRemovableIds(ids).length < ids.length) return false
    const items = this.zOrder
      .filter((id) => replacements.has(id))
      .map((id) => ({
        schema: structuredClone(this.schemaMap.get(id)!),
        parentId: this.parentIds.get(id) ?? null,
        nodes: this.createCopies(replacements.get(id)!, { x: 0, y: 0 }),
        index: 0,
      }))
    this.executeCommand({
      execute: () => {
        this.clearSelection()
        for (const item of items) {
          item.index = this.getSiblingIds(item.parentId).indexOf(item.schema.id)
          this.internalRemoveNode(item.schema.id)
          item.nodes.forEach((node, offset) =>
            this.internalInsertNode(node, item.parentId, item.index + offset),
          )
        }
      },
      undo: () => {
        for (const item of [...items].reverse()) {
          item.nodes.forEach(({ id }) => this.internalRemoveNode(id))
          this.internalInsertNode(item.schema, item.parentId, item.index)
        }
      },
    })
    this.selectNodes(items.flatMap(({ nodes }) => nodes.map(({ id }) => id)))
    return true
  }

  private createRemoveCommand(ids: string[]): Command {
    // 按层级顺序记录父节点和同级位置，撤销时依次插回原处。
    const snapshots = ids.map((id) => {
      const parentId = this.parentIds.get(id) ?? null
      return {
        schema: structuredClone(this.schemaMap.get(id)!),
        parentId,
        index: this.getSiblingIds(parentId).indexOf(id),
      }
    })
    const referrers = this.getActionReferrers(
      collectBoardNodeIds(snapshots.map(({ schema }) => schema)),
    )
    const notify = (names: string[]) => {
      if (referrers.length) this.callbacks.onActionTargetsRemoved?.(names)
    }
    const unlinks = this.createUnlinkUpdates(snapshots.map(({ schema }) => schema))
    return {
      execute: () => {
        this.clearSelection()
        unlinks.forEach(({ id, next }) => this.internalApplyProps(id, next))
        snapshots.forEach((item) => this.internalRemoveNode(item.schema.id))
        notify(referrers)
      },
      undo: () => {
        snapshots.forEach((item) =>
          this.internalInsertNode(item.schema, item.parentId, item.index),
        )
        unlinks.forEach(({ id, previous }) => this.internalApplyProps(id, previous))
        notify([])
      },
    }
  }

  public updateNodeProps(id: string, nextProps: Partial<BoardNode>) {
    this.updateNodesWithHistory([{ id, props: nextProps }])
  }

  public previewNodeProps(id: string, nextProps: Partial<BoardNode>) {
    const schema = this.schemaMap.get(id)
    if (!schema) return false
    // 属性面板切换图元时会重复上报当前值，不能当作正在修改。
    if (isSameProps(schema, nextProps)) return true
    const previous = this.previewSnapshots.get(id) ?? {}
    for (const key of Object.keys(nextProps) as Array<keyof BoardNode>) {
      if (!(key in previous)) {
        ;(previous as any)[key] = structuredClone(schema[key])
      }
    }
    this.previewSnapshots.set(id, previous)
    this.internalApplyProps(id, nextProps)
    if (isGeometryUpdate(nextProps)) this.links.preview(new Set([id]))
    return true
  }

  public commitNodeProps(id: string, nextProps: Partial<BoardNode>) {
    return this.commitNodesWithHistory([{ id, props: nextProps }])
  }

  public commitNodesWithHistory(updates: NodeUpdate[]) {
    const previous = updates.map(({ id, props }) => {
      const schema = this.schemaMap.get(id)
      if (!schema) return { id, props: {} }
      // 预览过的属性恢复到预览前的值，其余属性恢复到当前值。
      const preview = Object.entries(this.previewSnapshots.get(id) ?? {}).filter(([key]) => key in props)
      return { id, props: { ...this.captureProps(schema, props), ...Object.fromEntries(preview) } }
    })
    return this.updateNodesWithHistory(updates, previous)
  }

  public updateNodesWithHistory(updates: NodeUpdate[], previousUpdates?: NodeUpdate[]) {
    const validUpdates = updates.filter(({ id }) => this.schemaMap.has(id))
    if (!validUpdates.length) return false

    const previous = validUpdates.map(({ id, props }, index) => ({
      id,
      props:
        previousUpdates?.[index]?.props ??
        this.captureProps(this.schemaMap.get(id)!, props),
    }))
    const effective = validUpdates
      .map((update, index) => ({ next: update, previous: previous[index] }))
      .filter(({ next, previous }) => !isSameProps(previous.props, next.props))
    if (!effective.length) return false

    this.executeCommand(
      this.createLinkedCommand(
        () => effective.map(({ next }) => next),
        effective.map(({ previous }) => previous),
      ),
    )
    effective.forEach(({ next }) => this.previewSnapshots.delete(next.id))
    return true
  }

  /** 修改图元，并让相连的管道和电线跟随。两者属于同一步撤销。 */
  private createLinkedCommand(getNext: () => NodeUpdate[], previous: NodeUpdate[]): Command {
    const linkedBefore = new Map<string, Partial<BoardNode>>()
    return {
      execute: () => {
        const next = getNext()
        next.forEach(({ id, props }) => this.internalApplyProps(id, props))
        const moved = next.filter(({ props }) => isGeometryUpdate(props))
        const rerouted = next.filter(({ props }) => props.autoRoute === true && !props.points)
        const movedIds = new Set(moved.map(({ id }) => id))
        this.links.resetPreview(movedIds)
        this.links.follow(
          movedIds,
          (id, props) => {
            // 连续微调会多次执行，撤销时要回到第一次之前。
            const before = this.captureProps(this.schemaMap.get(id)!, props)
            linkedBefore.set(id, { ...before, ...linkedBefore.get(id) })
            this.internalApplyProps(id, props)
          },
          new Set(rerouted.map(({ id }) => id)),
        )
      },
      undo: () => {
        linkedBefore.forEach((props, id) => this.internalApplyProps(id, props))
        previous.forEach(({ id, props }) => this.internalApplyProps(id, props))
      },
    }
  }

  /** 删除设备后，留下的线条断开连接。 */
  private createUnlinkUpdates(removed: BoardNode[]) {
    const removedIds = new Set(collectBoardNodeIds(removed))
    return this.links
      .getFollowerIds(removedIds)
      .filter((id) => !removedIds.has(id))
      .map((id) => {
        const schema = this.schemaMap.get(id)!
        const next = mapConnectorLinks(schema, (link) =>
          removedIds.has(link.nodeId) ? undefined : link,
        )
        return { id, next, previous: this.captureProps(schema, next) }
      })
  }

  public undo() {
    if (this.historyIndex < 0) return
    this.runBatch(this.history[this.historyIndex].undo)
    this.historyIndex--
    this.emitHistoryChange()
  }

  public redo() {
    if (this.historyIndex >= this.history.length - 1) return
    this.historyIndex++
    this.runBatch(this.history[this.historyIndex].execute)
    this.emitHistoryChange()
  }

  public selectNodes(
    ids: string[],
    options: { direct?: boolean; allowLocked?: boolean } = {},
  ) {
    const direct = options.direct ?? false
    const existing = [...new Set(ids)].filter((id) => this.schemaMap.has(id))
    let nextIds = options.allowLocked
      ? existing
      : existing.filter((id) => !this.schemaMap.get(id)?.locked)

    if (!direct) {
      const groupIds = new Set(
        existing
          .map((id) => this.schemaMap.get(id)?.groupId)
          .filter((groupId): groupId is string => Boolean(groupId)),
      )
      if (groupIds.size) {
        nextIds = this.zOrder.filter((id) => {
          const schema = this.schemaMap.get(id)!
          return (
            (!schema.locked || options.allowLocked) &&
            (existing.includes(id) || (schema.groupId && groupIds.has(schema.groupId)))
          )
        })
      }
    }

    this.selectionMode = direct ? 'direct' : 'expanded'
    this.selectedIds = new Set(nextIds)
    this.syncTransformer()
    this.emitSelectionChange()
  }

  public selectAllNodes() {
    this.selectNodes(this.zOrder.filter((id) => !this.schemaMap.get(id)?.locked))
  }

  public clearSelection() {
    this.selectedIds.clear()
    this.selectionMode = 'expanded'
    this.syncTransformer()
    this.emitSelectionChange()
  }

  public getSelectedNodeIds() {
    return this.zOrder.filter((id) => this.selectedIds.has(id))
  }

  // 父节点已选中时，子节点随父节点一起处理，避免重复复制或删除。
  private getTopLevelSelectedIds() {
    return this.getSelectedNodeIds().filter((id) => {
      let parentId = this.parentIds.get(id)
      while (parentId !== undefined) {
        if (this.selectedIds.has(parentId)) return false
        parentId = this.parentIds.get(parentId)
      }
      return true
    })
  }

  public toggleLockSelection() {
    const ids = this.getSelectedNodeIds()
    if (!ids.length) return false
    const locked = ids.some((id) => !this.schemaMap.get(id)?.locked)
    return this.setNodesLocked(ids, locked)
  }

  public setNodesLocked(ids: string[], locked: boolean) {
    return this.updateNodesWithHistory(ids.map((id) => ({ id, props: { locked } })))
  }

  /** 名称为空或图元已锁定时保持原来的名称。 */
  public renameNode(id: string, name: string) {
    const nextName = name.trim()
    if (!nextName || this.schemaMap.get(id)?.locked) return false
    return this.updateNodesWithHistory([{ id, props: { name: nextName } }])
  }

  /** 锁定的图元不能修改，保持原来的可见性。 */
  public setNodesVisible(ids: string[], visible: boolean) {
    const updates = ids
      .map((id) => this.schemaMap.get(id))
      .filter((schema): schema is BoardNode => Boolean(schema && !schema.locked))
      .map((schema) => ({
        id: schema.id,
        props: { properties: { ...schema.properties, visible } },
      }))
    return this.updateNodesWithHistory(updates)
  }

  public groupSelection() {
    const ids = this.getSelectedNodeIds()
    if (ids.length < 2) return false
    const groupId = this.createId()
    return this.updateNodesWithHistory(ids.map((id) => ({ id, props: { groupId } })))
  }

  public ungroupSelection() {
    const groupIds = new Set(
      this.getSelectedNodeIds()
        .map((id) => this.schemaMap.get(id)?.groupId)
        .filter((groupId): groupId is string => Boolean(groupId)),
    )
    if (!groupIds.size) return false
    const ids = this.zOrder.filter((id) => groupIds.has(this.schemaMap.get(id)?.groupId ?? ''))
    return this.updateNodesWithHistory(ids.map((id) => ({ id, props: { groupId: undefined } })))
  }

  public changeSelectionLayer(direction: LayerDirection) {
    const selected = new Set(this.getSelectedNodeIds())
    if (!selected.size) return false
    // 层级只在同一父节点内调整，这样画布顺序始终能用文档树表达。
    const parentIds = new Set([...selected].map((id) => this.parentIds.get(id) ?? null))
    const changes = [...parentIds]
      .map((parentId) => {
        const previous = this.getSiblingIds(parentId)
        return { parentId, previous, next: getNextLayerOrder(previous, selected, direction) }
      })
      .filter(({ previous, next }) => next.some((id, index) => id !== previous[index]))
    return this.commitSiblingOrders(changes)
  }

  /** 把图元移到 anchorIds 中最上层的上面，或最下层的下面。只能在同一父节点内移动。 */
  public moveNodesInLayers(ids: string[], anchorIds: string[], placement: 'above' | 'below') {
    const all = [...ids, ...anchorIds]
    if (!ids.length || !anchorIds.length || all.some((id) => !this.schemaMap.has(id))) return false
    const parentId = this.parentIds.get(ids[0]!) ?? null
    if (all.some((id) => (this.parentIds.get(id) ?? null) !== parentId)) return false

    const moving = new Set(ids)
    const previous = this.getSiblingIds(parentId)
    const rest = previous.filter((id) => !moving.has(id))
    const anchors = anchorIds.map((id) => rest.indexOf(id)).filter((index) => index >= 0)
    if (!anchors.length) return false
    // 数组按绘制顺序排列，越靠后越在上层。
    const index = placement === 'above' ? Math.max(...anchors) + 1 : Math.min(...anchors)
    const next = [...rest]
    next.splice(index, 0, ...previous.filter((id) => moving.has(id)))
    if (next.every((id, position) => id === previous[position])) return false
    return this.commitSiblingOrders([{ parentId, previous, next }])
  }

  private commitSiblingOrders(
    changes: Array<{ parentId: string | null; previous: string[]; next: string[] }>,
  ) {
    if (!changes.length) return false
    this.executeCommand({
      execute: () =>
        this.applySiblingOrders(changes.map(({ parentId, next }) => ({ parentId, ids: next }))),
      undo: () =>
        this.applySiblingOrders(
          changes.map(({ parentId, previous }) => ({ parentId, ids: previous })),
        ),
    })
    return true
  }

  public copySelection() {
    const nodes = this.cloneNodes(this.getTopLevelSelectedIds())
    if (!nodes.length) return false
    this.setClipboard(nodes, false)
    return true
  }

  public cutSelection() {
    const nodes = this.cloneNodes(this.getRemovableIds(this.getTopLevelSelectedIds()))
    // 全部锁定时保留剪贴板原来的内容，只给出提示。
    if (nodes.length) this.setClipboard(nodes, true)
    return this.removeSelectedNodes('cut')
  }

  public duplicateSelection() {
    // 不经过剪贴板，否则会丢掉刚刚剪切的内容。
    return this.pasteNodes(this.cloneNodes(this.getTopLevelSelectedIds()), 20)
  }

  public pasteSelection() {
    if (!this.clipboard.length) return false
    if (this.isCutPending) {
      this.isCutPending = false
      // 撤销剪切后原图元还在，这时按普通复制处理。
      if (collectBoardNodeIds(this.clipboard).every((id) => !this.schemaMap.has(id))) {
        return this.pasteCutNodes()
      }
    }
    this.pasteCount += 1
    return this.pasteNodes(this.clipboard, this.pasteCount * 24, 24)
  }

  /** 微调选中的图元，不吸附，也不能移出画布。锁定的图元不动。 */
  public nudgeSelection(deltaX: number, deltaY: number, now = Date.now()) {
    const items = this.getSelectionLayoutItems().filter(
      ({ id }) => !this.schemaMap.get(id)?.locked,
    )
    const bounds = getSelectionBounds(items)
    if (!bounds) return false
    const { width, height } = this.documentShell.settings.canvasState
    const x = limitMove(deltaX, bounds.x, width - bounds.x - bounds.width)
    const y = limitMove(deltaY, bounds.y, height - bounds.y - bounds.height)
    if (!x && !y) return false

    const next = items.map((item) => ({ id: item.id, props: { x: item.x + x, y: item.y + y } }))
    const last = this.lastNudge
    const canMerge =
      last !== null &&
      now - last.time <= NUDGE_MERGE_MS &&
      // 中间没有做过其他操作，也没有撤销过。
      last.command === this.history[this.historyIndex] &&
      this.historyIndex === this.history.length - 1 &&
      last.next.length === next.length &&
      last.next.every(({ id }, index) => id === next[index]!.id)
    if (canMerge) {
      last.next = next
      last.time = now
      this.runBatch(last.command.execute)
      return true
    }

    const previous = items.map((item) => ({ id: item.id, props: { x: item.x, y: item.y } }))
    const nudge: NonNullable<typeof this.lastNudge> = {
      next,
      time: now,
      command: this.createLinkedCommand(() => nudge.next, previous),
    }
    this.executeCommand(nudge.command)
    this.lastNudge = nudge
    return true
  }

  public alignSelection(action: AlignAction) {
    if (this.hasLockedSelection()) return false
    return this.updateNodesWithHistory(createAlignUpdates(this.getSelectionLayoutItems(), action))
  }

  public distributeSelection(axis: EditorAxis) {
    if (this.hasLockedSelection()) return false
    return this.updateNodesWithHistory(
      createDistributeUpdates(this.getSelectionLayoutItems(), axis),
    )
  }

  public zoomToSelection() {
    const bounds = getSelectionBounds(this.getSelectionLayoutItems())
    return bounds ? this.zoomToRect(bounds, 120, 2.5) : false
  }

  public panToSelection() {
    const bounds = getSelectionBounds(this.getSelectionLayoutItems())
    return bounds ? this.panToRect(bounds) : false
  }

  /** 以可见区域的中心缩放，正在看的内容留在原处。 */
  public zoomTo(scale: number) {
    this.zoomAtPoint(scale, { x: this.stage.width() / 2, y: this.stage.height() / 2 })
  }

  public zoomIn() {
    this.zoomTo(this.getViewport().scale + ZOOM_STEP)
  }

  public zoomOut() {
    this.zoomTo(this.getViewport().scale - ZOOM_STEP)
  }

  public zoomToFit() {
    const { width, height } = this.documentShell.settings.canvasState
    this.fitToContainer(width, height)
  }

  public zoomToActualSize() {
    const { width, height } = this.documentShell.settings.canvasState
    this.setViewport(
      (this.stage.width() - width) / 2,
      (this.stage.height() - height) / 2,
      1,
    )
  }

  public startMarquee(point: Konva.Vector2d) {
    const canvasPoint = this.stageToCanvas(point)
    this.marquee = { start: canvasPoint, current: { ...canvasPoint }, moved: false }
    this.updateMarqueeRect()
  }

  public updateMarquee(point: Konva.Vector2d) {
    if (!this.marquee) return
    const canvasPoint = this.stageToCanvas(point)
    this.marquee.current = canvasPoint
    this.marquee.moved ||= Math.hypot(
      canvasPoint.x - this.marquee.start.x,
      canvasPoint.y - this.marquee.start.y,
    ) >= 4
    this.suppressClick ||= this.marquee.moved
    this.updateMarqueeRect()
  }

  public finishMarquee(additive = false) {
    if (!this.marquee) return []
    const rect = this.getMarqueeRect()
    const moved = this.marquee.moved
    const hitIds = moved
      ? this.zOrder.filter((id) => {
          const schema = this.schemaMap.get(id)
          const node = this.konvaNodeMap.get(id)
          if (!schema || !node || schema.locked || !schema.properties.visible) return false
          return this.containsRect(rect, node.getClientRect({ relativeTo: this.mainLayer }))
        })
      : []

    this.cancelMarquee()
    if (moved) {
      this.selectNodes(additive ? [...this.selectedIds, ...hitIds] : hitIds)
    }
    this.requestDraw()
    return hitIds
  }

  public handleKeydown(event: KeyboardEvent) {
    const key = this.normalizeKey(event)
    const primary = event.ctrlKey || event.metaKey
    const blocked = this.callbacks.isShortcutBlocked?.() ?? false

    if (primary && key === 's') {
      // 任何时候都不应弹出浏览器的“保存网页”窗口。
      event.preventDefault()
      if (blocked) return false
      this.saveWithPendingInput(event.target)
      return true
    }
    if (blocked || this.isEditableTarget(event.target)) return false

    if (event.code === 'Space') {
      this.spacePressed = true
      this.updateCursor()
      event.preventDefault()
      return true
    }

    if (primary) {
      const handled = this.handlePrimaryShortcut(event, key)
      if (handled) return true
    }

    if (event.shiftKey && !primary && !event.altKey && key === '1') {
      this.zoomToFit()
    } else if (event.shiftKey && !primary && !event.altKey && key === '2') {
      this.zoomToSelection()
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!this.removeSelectedNodes()) return false
    } else if (event.key === 'Escape') {
      this.clearSelection()
    } else if (key === 'f') {
      this.panToSelection()
    } else if (ARROW_DIRECTIONS[event.key]) {
      const { x, y } = ARROW_DIRECTIONS[event.key]!
      const step = event.shiftKey ? 10 : 1
      if (this.selectedIds.size) this.nudgeSelection(x * step, y * step)
      else this.panBy(-x * 20, -y * 20)
    } else {
      return false
    }

    event.preventDefault()
    return true
  }

  public handleKeyup(event: KeyboardEvent) {
    if (event.code !== 'Space') return
    this.spacePressed = false
    this.updateCursor()
    event.preventDefault()
  }

  protected override isDomInteractive() {
    return false
  }

  protected onNodeCreated(node: CanvasNode, schema: BoardNode) {
    node.draggable(!schema.locked)
    node.on('click tap', (event) => {
      event.cancelBubble = true
      if (isSecondaryClick(event.evt) || this.consumeSuppressedClick()) return
      if (schema.locked) {
        this.selectNodes([schema.id], { direct: true, allowLocked: true })
        return
      }

      const multi = event.evt.shiftKey || event.evt.ctrlKey || event.evt.metaKey
      if (multi) {
        const next = new Set(this.selectedIds)
        if (next.has(schema.id)) next.delete(schema.id)
        else next.add(schema.id)
        this.selectNodes([...next])
      } else {
        this.selectNodes([schema.id])
      }
    })
    node.on('dblclick dbltap', (event) => {
      event.cancelBubble = true
      if (isSecondaryClick(event.evt)) return
      if (schema.locked) return
      // 双击组合中的线条时先单独选中，再次双击才添加拐点。
      const isSelectedAlone = this.selectedIds.size === 1 && this.selectedIds.has(schema.id)
      this.selectNodes([schema.id], { direct: true })
      const pointer = this.stage.getPointerPosition()
      if (isSelectedAlone && pointer) this.addConnectorPoint(this.stageToCanvas(pointer))
    })

    let before: Partial<BoardNode> | null = null
    node.on('dragstart', () => {
      // 按下鼠标时 Konva 已经准备拖动图元，平移画布时在这里取消。
      if (schema.locked || this.panState) {
        node.stopDrag()
        return
      }
      if (!this.selectedIds.has(schema.id)) this.selectNodes([schema.id])
      if (this.selectedIds.size > 1) this.startMultiDrag(node)
      else before = this.captureProps(schema, schema)
    })
    node.on('dragmove', () => {
      if (this.multiDrag?.leadId === schema.id) this.updateMultiDrag(node)
      else if (before) this.applySingleNodeSnap(node)
      this.syncDomInteraction(node, schema.id)
      if (!this.multiDrag) this.links.preview(new Set([schema.id]))
      this.syncPointHandles()
    })
    node.on('dragend', () => {
      if (this.multiDrag?.leadId === schema.id) this.finishMultiDrag()
      else if (before) {
        // 只移动位置，不能因此改动宽高等其他属性。
        this.updateNodesWithHistory(
          [{ id: schema.id, props: { x: Math.round(node.x()), y: Math.round(node.y()) } }],
          [{ id: schema.id, props: { x: before.x, y: before.y } }],
        )
      }
      before = null
      this.callbacks.onSnapGuidesChange?.([])
    })
    node.on('transformstart', () => {
      if (!schema.locked) this.transformBefore.set(schema.id, this.captureProps(schema, schema))
    })
    node.on('transform', () => {
      if (isDomComponent(schema.component)) this.syncDomInteraction(node, schema.id)
      else resizeKonvaNode(node, this.getEditorView(this.schemaMap.get(schema.id) ?? schema))
      this.links.preview(new Set(this.transformBefore.keys()))
      this.syncPointHandles()
    })
    node.on('transformend', () => {
      // 多选时每个节点都会触发，首次触发时全部节点已是最终状态，合并成一条历史。
      const interactions = this.transformBefore
      this.transformBefore = new Map()
      this.commitNodeInteractions(interactions)
    })
  }

  /** 单独选中且没有锁定的线条。 */
  private getPointsTarget() {
    if (this.selectedIds.size !== 1) return null
    const [id] = this.selectedIds
    const node = this.konvaNodeMap.get(id!)
    if (!node || this.schemaMap.get(id!)?.locked) return null
    const points = getEditablePoints(node)
    return points ? { id: id!, node, points } : null
  }

  private createPointsEditor() {
    const target = this.getPointsTarget()
    if (!target) return null
    return { ...target, editor: new PointsEditor(target.node, target.points, this.mainLayer) }
  }

  private syncPointHandles() {
    const target = this.createPointsEditor()
    if (this.pointDrag && this.pointDrag.id !== target?.id) this.cancelPointDrag()
    const points = target?.editor.points ?? []
    const schema = target && this.schemaMap.get(target.id)!
    const linked: number[] = []
    if (schema && getConnectorLink(schema, 'startLink')) linked.push(0)
    if (schema && getConnectorLink(schema, 'endLink')) linked.push(points.length - 1)
    this.pointHandles.update(points, this.stage.scaleX(), linked)
  }

  /** 在线条上离 position 最近的位置添加拐点，线条的形状不变。 */
  public addConnectorPoint(position: Konva.Vector2d) {
    const target = this.createPointsEditor()
    if (!target) return false
    const points = insertPointNear(
      target.editor.points,
      position,
      SNAP_DISTANCE / this.stage.scaleX(),
    )
    if (!points) return false
    return this.commitManualPoints(target, points)
  }

  /** 只能删除拐点，两端的点要保留。 */
  public removeConnectorPoint(index: number) {
    const target = this.createPointsEditor()
    if (!target || index <= 0 || index >= target.editor.points.length - 1) return false
    const points = target.editor.points.filter((_, position) => position !== index)
    return this.commitManualPoints(target, points)
  }

  /** 手动调整过拐点后不再自动走线，否则移动设备时会覆盖调整的结果。 */
  private commitManualPoints(
    { id, editor }: { id: string; editor: PointsEditor },
    points: Konva.Vector2d[],
  ) {
    const props = { ...editor.toProps(points), ...this.getManualRouteProps(id) }
    return this.updateNodesWithHistory([{ id, props }])
  }

  private getManualRouteProps(id: string): Partial<BoardNode> {
    return this.schemaMap.get(id)?.autoRoute ? { autoRoute: false } : {}
  }

  private startPointDrag(index: number) {
    const target = this.createPointsEditor()
    if (!target || this.panState) return false
    const schema = this.schemaMap.get(target.id)!
    const isEnd = index === 0 || index === target.editor.points.length - 1
    const isAutoRouted = isEnd && Boolean(schema.autoRoute)
    if (isAutoRouted) this.pointHandles.hideBends()
    const props: Partial<BoardNode> = {
      ...target.editor.toProps(target.editor.points),
      startLink: getConnectorLink(schema, 'startLink'),
      endLink: getConnectorLink(schema, 'endLink'),
      ...(isEnd ? {} : this.getManualRouteProps(target.id)),
    }
    this.pointDrag = {
      id: target.id,
      editor: target.editor,
      ports: this.links.getAllPorts(),
      isAutoRouted,
      before: this.captureProps(schema, props),
      props,
    }
    return true
  }

  private movePoint(index: number, position: Konva.Vector2d, keepStraight: boolean) {
    const drag = this.pointDrag
    const node = drag && this.konvaNodeMap.get(drag.id)
    if (!drag || !node) return position

    const { width, height, snapToGrid } = this.documentShell.settings.canvasState
    const step = snapToGrid ? this.gridSize : 1
    const { points } = drag.editor
    const isEnd = index === 0 || index === points.length - 1
    const otherEnd = points[index === 0 ? points.length - 1 : 0]
    const neighbors = drag.isAutoRouted ? [otherEnd] : [points[index - 1], points[index + 1]]
    const aligned = alignToNeighbors(
      { x: Math.round(position.x / step) * step, y: Math.round(position.y / step) * step },
      neighbors.filter((point) => point !== undefined),
      SNAP_DISTANCE / this.stage.scaleX(),
      keepStraight,
    )
    // 接口优先，附近没有接口时再接到其他管道上。
    const toward = (drag.isAutoRouted ? neighbors[0] : neighbors.find(Boolean)) ?? aligned
    const port = isEnd ? this.findPort(drag, position, aligned, toward) : null
    const next = port
      ? { x: port.x, y: port.y }
      : {
          x: Math.max(0, Math.min(width, aligned.x)),
          y: Math.max(0, Math.min(height, aligned.y)),
        }
    const link = port
      ? {
          nodeId: port.nodeId,
          portId: port.portId,
          ...(port.position === undefined ? {} : { position: port.position }),
        }
      : undefined
    if (isEnd) drag.props = { ...drag.props, [index === 0 ? 'startLink' : 'endLink']: link }
    const moved = points.map((point, position) => (position === index ? next : point))
    const getPoints = () => {
      if (drag.isAutoRouted) {
        const { startLink, endLink } = drag.props
        return this.links.getRoute(moved[0]!, moved[moved.length - 1]!, startLink, endLink)
      }
      return port ? moveEndPoint(points, index === 0, next) : moved
    }
    drag.props = { ...drag.props, ...drag.editor.toProps(getPoints()) }
    // 拖动时只更新画布，松开后才写入画面数据。
    batchTransformerUpdate(() =>
      updateKonvaNode(node, drag.props, this.getEditorView(this.schemaMap.get(drag.id)!)),
    )
    this.links.preview(new Set([drag.id]))
    this.requestDraw()
    return next
  }

  /** 查找可以连接的接口，并标出附近的接口。 */
  private findPort(
    drag: PointDragState,
    position: Konva.Vector2d,
    aligned: Konva.Vector2d,
    toward: Konva.Vector2d,
  ) {
    const scale = this.stage.scaleX()
    const distance = PORT_SNAP_DISTANCE / scale
    const port =
      findNearestPort(drag.ports, position, distance) ??
      this.links.findBranchPort(drag.id, aligned, toward, distance)
    const nearby = drag.ports.filter(
      ({ x, y }) => Math.hypot(x - position.x, y - position.y) <= PORT_VISIBLE_DISTANCE / scale,
    )
    const isBranch = port?.position !== undefined
    this.portMarkers.show(isBranch ? [...nearby, port] : nearby, port, scale)
    return port
  }

  private cancelPointDrag() {
    this.pointDrag = null
    this.portMarkers.clear()
  }

  private finishPointDrag() {
    const drag = this.pointDrag
    this.cancelPointDrag()
    if (!drag || !this.schemaMap.has(drag.id)) return
    this.updateNodesWithHistory(
      [{ id: drag.id, props: drag.props }],
      [{ id: drag.id, props: drag.before }],
    )
    this.syncPointHandles()
  }

  public override setViewport(x: number, y: number, scale: number) {
    super.setViewport(x, y, scale)
    this.syncPointHandles()
  }

  /** 鼠标停留时说明怎样修改线条。 */
  private updatePointHint(target: Konva.Node) {
    const line = this.getPointsTarget()
    let hint = ''
    if (target.name() === 'point-handle') {
      hint = '拖动调整位置，按住 Shift 保持水平或垂直；双击删除拐点；两端可以连接到设备接口或其他管道'
    } else if (line && (target === line.node || target.getParent() === line.node)) {
      hint = '双击添加拐点'
    }
    const container = this.stage.container()
    if (container.title !== hint) container.title = hint
  }

  private movePointerGesture() {
    const pointer = this.stage.getPointerPosition()
    if (!pointer) return
    if (this.panState) {
      this.suppressClick ||= Math.hypot(
        pointer.x - this.panState.pointer.x,
        pointer.y - this.panState.pointer.y,
      ) >= 4
      this.setViewport(
        this.panState.viewport.x + pointer.x - this.panState.pointer.x,
        this.panState.viewport.y + pointer.y - this.panState.pointer.y,
        this.panState.viewport.scale,
      )
    } else if (this.marquee) {
      this.updateMarquee(pointer)
    }
  }

  private endPointerGesture(event: MouseEvent) {
    this.endPanning()
    if (this.marquee) this.finishMarquee(event.shiftKey || event.ctrlKey || event.metaKey)
  }

  private endPanning() {
    if (!this.panState) return
    this.panState = null
    this.updateCursor()
    this.callbacks.onPanningChange?.(false)
  }

  /** 画布只能收到自身范围内的鼠标事件，拖到外面时由窗口事件接着处理。 */
  private bindWindowEvents() {
    const target = typeof window === 'undefined' ? undefined : window
    if (typeof target?.addEventListener !== 'function') return () => {}

    const isOutsideGesture = (event: MouseEvent) =>
      Boolean(this.panState || this.marquee) &&
      !this.stage.container().contains(event.target as Node | null)
    const handleMove = (event: MouseEvent) => {
      if (!isOutsideGesture(event)) return
      this.stage.setPointersPositions(event)
      this.movePointerGesture()
    }
    const handleUp = (event: MouseEvent) => {
      if (isOutsideGesture(event)) this.endPointerGesture(event)
    }
    // 切换到其他窗口后收不到松开鼠标和按键的事件。
    const handleBlur = () => {
      this.spacePressed = false
      this.endPanning()
      this.cancelMarquee()
      this.updateCursor()
    }
    target.addEventListener('mousemove', handleMove)
    target.addEventListener('mouseup', handleUp)
    target.addEventListener('blur', handleBlur)
    return () => {
      target.removeEventListener('mousemove', handleMove)
      target.removeEventListener('mouseup', handleUp)
      target.removeEventListener('blur', handleBlur)
    }
  }

  private cancelMarquee() {
    if (!this.marquee) return
    this.marquee = null
    this.marqueeRect.visible(false)
    this.callbacks.onMarqueeChange?.(null)
    this.requestDraw()
  }

  private startPanning(pointer: Konva.Vector2d) {
    this.panState = { pointer: { ...pointer }, viewport: this.getViewport() }
    this.updateCursor()
    this.callbacks.onPanningChange?.(true)
  }

  private updateCursor() {
    const cursor = this.panState ? 'grabbing' : this.spacePressed ? 'grab' : ''
    this.stage.container().style.cursor = cursor
  }

  private consumeSuppressedClick() {
    const suppressed = this.suppressClick
    this.suppressClick = false
    return suppressed
  }

  /** 从控制点上开始平移时，放弃刚刚开始的缩放，且不产生历史记录。 */
  private cancelTransform() {
    this.transformBefore.clear()
    this.transformer.stopTransform()
  }

  private bindEditorStageEvents() {
    this.stage.on('click tap', (event) => {
      if (isSecondaryClick(event.evt) || this.consumeSuppressedClick()) return
      if (event.target === this.stage) this.clearSelection()
    })
    this.stage.on('mousedown touchstart', (event) => {
      const pointer = this.stage.getPointerPosition()
      if (!pointer) return
      const mouseEvent = event.evt as MouseEvent
      const button = typeof mouseEvent.button === 'number' ? mouseEvent.button : 0
      this.suppressClick = false

      if (event.evt.type.startsWith('touch')) {
        const touches = (event.evt as TouchEvent).touches
        if (event.target === this.stage && touches.length === 1) {
          this.startPanning(pointer)
        }
        return
      }

      if (button === 1 || this.spacePressed || (button === 0 && mouseEvent.ctrlKey)) {
        event.cancelBubble = true
        event.evt.preventDefault()
        this.cancelTransform()
        // 按住 Ctrl 单击图元用于多选，只有真正平移过才忽略单击。
        this.suppressClick = this.spacePressed
        this.startPanning(pointer)
        return
      }
      if (event.target === this.stage && button === 0) {
        this.startMarquee(pointer)
      }
    })
    this.stage.on('mousemove touchmove', (event) => {
      this.movePointerGesture()
      this.updatePointHint(event.target)
    })
    this.stage.on('mouseup touchend', (event) => this.endPointerGesture(event.evt as MouseEvent))
    this.stage.on('contextmenu', (event) => {
      event.evt.preventDefault()
      let target: Konva.Node | null = event.target
      let nodeId = target.name() === 'point-handle' ? (this.getPointsTarget()?.id ?? '') : ''
      while (!nodeId && target && target !== this.stage) {
        if (target.id() && this.schemaMap.has(target.id())) {
          nodeId = target.id()
          break
        }
        target = target.getParent()
      }
      if (!nodeId) {
        this.clearSelection()
      } else if (!this.selectedIds.has(nodeId)) {
        const locked = this.schemaMap.get(nodeId)?.locked
        this.selectNodes([nodeId], { direct: locked, allowLocked: locked })
      }
      this.callbacks.onContextMenu?.({
        x: event.evt.clientX,
        y: event.evt.clientY,
        nodeId,
      })
    })
    this.stage.on('wheel', (event) => {
      event.evt.preventDefault()
      const pointer = this.stage.getPointerPosition()
      if (!pointer) return

      if (event.evt.ctrlKey || event.evt.metaKey) {
        const oldScale = this.stage.scaleX()
        const scaleBy = 1.08
        this.zoomAtPoint(event.evt.deltaY > 0 ? oldScale / scaleBy : oldScale * scaleBy, pointer)
        return
      }

      const modeFactor = event.evt.deltaMode === 1 ? 16 : event.evt.deltaMode === 2 ? this.stage.height() : 1
      const deltaX = event.evt.deltaX * modeFactor
      const deltaY = event.evt.deltaY * modeFactor
      const shiftHorizontal = event.evt.shiftKey && Math.abs(deltaX) < 1
      const horizontalDelta = shiftHorizontal ? deltaY : deltaX
      this.panBy(-horizontalDelta, shiftHorizontal ? 0 : -deltaY)
    })
  }

  private handlePrimaryShortcut(event: KeyboardEvent, key: string) {
    const actions: Record<string, () => unknown> = {
      z: () => (event.shiftKey ? this.redo() : this.undo()),
      y: () => this.redo(),
      d: () => this.duplicateSelection(),
      c: () => this.copySelection(),
      x: () => this.cutSelection(),
      v: () => this.pasteSelection(),
      a: () => this.selectAllNodes(),
      g: () => (event.shiftKey ? this.ungroupSelection() : this.groupSelection()),
      l: () => this.toggleLockSelection(),
      '[': () => this.changeSelectionLayer(event.shiftKey ? 'bottom' : 'down'),
      ']': () => this.changeSelectionLayer(event.shiftKey ? 'top' : 'up'),
      '=': () => this.zoomIn(),
      '-': () => this.zoomOut(),
      '0': () => this.zoomToActualSize(),
    }
    const action = actions[key]
    if (!action) return false
    action()
    event.preventDefault()
    return true
  }

  private insertNodesWithHistory(schemas: BoardNode[]) {
    if (!schemas.length) return false
    const cloned = schemas.map((schema) => structuredClone(schema))
    const ids = new Set<string>()
    for (const schema of cloned) {
      for (const id of collectBoardNodeIds([schema])) {
        if (this.schemaMap.has(id) || ids.has(id)) {
          throw new Error(`Duplicate node id: ${id}`)
        }
        ids.add(id)
      }
    }
    this.executeCommand({
      execute: () => cloned.forEach((schema) => this.internalInsertNode(schema)),
      undo: () => [...cloned].reverse().forEach((schema) => this.internalRemoveNode(schema.id)),
    })
    return true
  }

  /** 动作仍指向这些图元的其他图元名称。 */
  private getActionReferrers(targetIds: string[]) {
    const targets = new Set(targetIds)
    return [...this.schemaMap.values()]
      .filter(({ id, events = [] }) => {
        if (targets.has(id)) return false
        return events.some(({ steps }) =>
          steps.some((action) => action.type === 'open-modal' && targets.has(action.targetNodeId)),
        )
      })
      .map(({ id, name }) => name || id)
  }

  /** 放回原来的位置并保留标识，指向这些图元的动作继续有效。 */
  private pasteCutNodes() {
    const bounds = this.measureNodes(this.clipboard)
    const canvas = this.getCanvasSize()
    // 粘贴到较小的画面时，原来的位置可能完全在画布外。
    const isLost =
      bounds.x >= canvas.width ||
      bounds.y >= canvas.height ||
      bounds.x + bounds.width <= 0 ||
      bounds.y + bounds.height <= 0
    const offset = isLost ? getFitOffset(bounds, canvas) : { x: 0, y: 0 }
    const pastedIds = new Set(collectBoardNodeIds(this.clipboard))
    const schemas = this.clipboard.map((node) =>
      this.relinkNodes(moveBoardNode(node, offset), (link) => {
        // 没有一起剪切的设备还在原处，线条放回原位时仍然相连。
        const isConnected = pastedIds.has(link.nodeId) || (!isLost && this.schemaMap.has(link.nodeId))
        return isConnected ? link : undefined
      }),
    )
    const inserted = this.insertNodesWithHistory(schemas)
    if (inserted) {
      this.selectNodes(schemas.map(({ id }) => id))
      this.callbacks.onActionTargetsRemoved?.([])
    }
    return inserted
  }

  /** 找一个不盖住已有图元的位置，step 是第一次尝试的距离，之后每次增加 spacing。 */
  private findCopyOffset(source: BoardNode[], step: number, spacing: number) {
    const bounds = this.measureNodes(source)
    const canvas = this.getCanvasSize()
    const occupied = new Set([...this.schemaMap.values()].map(({ x, y }) => `${x},${y}`))
    const first = source[0]!
    const start = getCopyOffset(bounds, canvas, step)
    let offset = start
    for (let attempt = 1; attempt <= MAX_COPY_ATTEMPTS; attempt++) {
      if (!occupied.has(`${first.x + offset.x},${first.y + offset.y}`)) return offset
      offset = getCopyOffset(bounds, canvas, step + attempt * spacing)
    }
    return start
  }

  private relinkNodes(
    node: BoardNode,
    map: Parameters<typeof mapConnectorLinks>[1],
  ): BoardNode {
    const children = node.children?.map((child) => this.relinkNodes(child, map))
    return {
      ...node,
      ...(isLinked(node) ? mapConnectorLinks(node, map) : {}),
      ...(children ? { children } : {}),
    }
  }

  private pasteNodes(source: BoardNode[], step: number, spacing = step) {
    if (!source.length) return false
    const offset = this.findCopyOffset(source, step, spacing)
    const schemas = this.createCopies(source, offset, (name) => name && `${name} Copy`)
    const inserted = this.insertNodesWithHistory(schemas)
    if (inserted) this.selectNodes(schemas.map((schema) => schema.id))
    return inserted
  }

  /** 选中的图元和它们占据的范围，用于批量复制前计算排列。 */
  public getCopySource() {
    const nodes = this.cloneNodes(this.getTopLevelSelectedIds())
    if (!nodes.length) return null
    return { nodes, bounds: this.measureNodes(nodes), canvas: this.getCanvasSize() }
  }

  /** 把选中的图元一次复制多份，每份可以另外修改内容。只产生一条历史记录。 */
  public copySelectionWith(
    copies: Array<{ offset: Konva.Vector2d; transform: (node: BoardNode) => BoardNode }>,
  ) {
    const source = this.cloneNodes(this.getTopLevelSelectedIds())
    const schemas = copies.flatMap(({ offset, transform }) =>
      this.createCopies(source.map(transform), offset),
    )
    if (!schemas.length) return false
    const inserted = this.insertNodesWithHistory(schemas)
    if (inserted) this.selectNodes(schemas.map(({ id }) => id))
    return inserted
  }

  /** 生成使用新标识的副本，副本之间的编组、连接和弹窗目标保持对应。 */
  private createCopies(
    source: BoardNode[],
    offset: Konva.Vector2d,
    rename = (name: string) => name,
  ) {
    const newIds = new Map(collectBoardNodeIds(source).map((id) => [id, this.createId()]))
    // 一起复制的弹窗改为指向副本，其余目标保持不变。
    const retarget = (action: NodeAction): NodeAction => {
      if (action.type !== 'open-modal') return action
      return { ...action, targetNodeId: newIds.get(action.targetNodeId) ?? action.targetNodeId }
    }
    const groupIds = new Map<string, string>()
    const cloneWithNewIds = (node: BoardNode): BoardNode => {
      const sourceGroupId = node.groupId
      if (sourceGroupId && !groupIds.has(sourceGroupId)) groupIds.set(sourceGroupId, this.createId())
      return {
        ...structuredClone(node),
        ...(node.events
          ? { events: node.events.map((event) => ({ ...event, steps: event.steps.map(retarget) })) }
          : {}),
        id: newIds.get(node.id)!,
        name: rename(node.name),
        x: node.x + offset.x,
        y: node.y + offset.y,
        groupId: sourceGroupId ? groupIds.get(sourceGroupId) : undefined,
        children: node.children?.map((child) => cloneWithNewIds(child)),
      }
    }
    // 和设备一起复制的线条连到新设备，单独复制的线条不再相连。
    return source.map((node) =>
      this.relinkNodes(cloneWithNewIds(node), (link) => {
        const nodeId = newIds.get(link.nodeId)
        return nodeId ? { ...link, nodeId } : undefined
      }),
    )
  }

  private internalInsertNode(
    schema: BoardNode,
    parentId: string | null = null,
    index?: number,
  ) {
    this.insertSubtree(schema, parentId, index)
    this.emitDomWidgets()
    this.emitLayerChange()
    this.requestDraw()
  }

  private internalRemoveNode(id: string) {
    const removedIds = this.removeSubtree(id)
    if (!removedIds.length) return
    removedIds.forEach((nodeId) => this.selectedIds.delete(nodeId))
    this.syncPointHandles()

    this.emitDomWidgets()
    this.emitLayerChange()
    this.requestDraw()
  }

  private internalApplyProps(id: string, props: Partial<BoardNode>) {
    const schema = this.schemaMap.get(id)
    const node = this.konvaNodeMap.get(id)
    if (!schema || !node) return

    // 结构由 insertSubtree/removeSubtree/setSiblingIds 维护，属性更新不能替换 id 或 children。
    const { id: _id, children: _children, ...nextProps } = props
    Object.assign(schema, nextProps)
    updateKonvaNode(node, nextProps, schema)
    this.syncGhost(id)
    node.draggable(!schema.locked)
    if (this.selectedIds.has(id)) this.syncPointHandles()
    if ('locked' in props && this.selectedIds.has(id)) {
      // 锁定后不再显示控制点，解锁后恢复。
      if (this.batchDepth > 0) this.pending.transformer = true
      else this.syncTransformer()
    }
    if (isDomComponent(schema.component)) this.emitDomWidget(id)
    if (this.selectedIds.size === 1 && this.selectedIds.has(id)) {
      this.callbacks.onActiveNodeChange?.(structuredClone(schema))
    }
    this.emitNodesChange()
    if (
      'name' in props ||
      'locked' in props ||
      'groupId' in props ||
      (props.properties && 'visible' in props.properties)
    ) {
      this.emitLayerChange()
    }
    this.requestDraw()
  }

  private captureProps(schema: BoardNode, props: Partial<BoardNode>) {
    const previous: Partial<BoardNode> = {}
    for (const key of Object.keys(props) as Array<keyof BoardNode>) {
      if (key === 'id' || key === 'children') continue
      ;(previous as any)[key] = structuredClone(schema[key])
    }
    return previous
  }

  /** 隐藏的图元选中后以半透明显示，方便查看位置和修改。只影响编辑器中的显示，不写入画面数据。 */
  private getEditorView(schema: BoardNode): BoardNode {
    if (!this.ghostIds.has(schema.id)) return schema
    return {
      ...schema,
      opacity: GHOST_OPACITY,
      properties: { ...schema.properties, visible: true },
    }
  }

  private syncGhost(id: string) {
    const schema = this.schemaMap.get(id)
    const node = this.konvaNodeMap.get(id)
    const wasGhost = this.ghostIds.delete(id)
    if (!schema || !node) return
    const isGhost = this.selectedIds.has(id) && !schema.properties.visible
    if (!wasGhost && !isGhost) return
    if (isGhost) this.ghostIds.add(id)
    const view = this.getEditorView(schema)
    updateKonvaNode(node, { opacity: view.opacity ?? 1, properties: view.properties }, view)
    if (isDomComponent(schema.component)) this.emitDomWidget(id)
  }

  private syncTransformer() {
    for (const id of new Set([...this.ghostIds, ...this.selectedIds])) this.syncGhost(id)
    const nodes = this.getSelectedNodeIds()
      .map((id) => this.konvaNodeMap.get(id))
      .filter((node): node is CanvasNode => Boolean(node && !this.schemaMap.get(node.id())?.locked))
    const anchors = nodes.length === 1 ? getResizeAnchors(nodes[0]!) : undefined
    const isRatioKept = nodes.some(keepsRatio)
    this.transformer.setAttrs({
      enabledAnchors: isRatioKept ? CORNER_ANCHORS : (anchors ?? this.allAnchors),
      keepRatio: isRatioKept,
      rotateEnabled: !isRatioKept,
    })
    this.transformer.nodes(nodes)
    this.syncPointHandles()
    this.requestDraw()
  }

  private emitSelectionChange() {
    let activeNode: BoardNode | null = null
    if (this.selectedIds.size === 1) {
      const id = [...this.selectedIds][0]
      const schema = this.schemaMap.get(id)
      activeNode = schema ? structuredClone(schema) : null
    }
    this.callbacks.onSelectionChange?.(new Set(this.selectedIds), activeNode)
  }

  private applySiblingOrders(orders: Array<{ parentId: string | null; ids: string[] }>) {
    orders.forEach(({ parentId, ids }) => this.setSiblingIds(parentId, ids))
    this.syncNodeOrder()
    this.emitLayerChange()
    this.requestDraw()
  }

  private getRemovableIds(ids: string[]) {
    return ids.filter((id) => !this.containsLockedNode(id))
  }

  private cloneNodes(ids: string[]) {
    return ids
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => structuredClone(node))
  }

  private setClipboard(nodes: BoardNode[], isCut: boolean) {
    this.clipboard = nodes
    this.isCutPending = isCut
    this.pasteCount = 0
    this.callbacks.onClipboardChange?.(nodes.length > 0)
  }

  private hasLockedSelection() {
    return this.getSelectedNodeIds().some((id) => this.schemaMap.get(id)?.locked)
  }

  /** 删除父节点会连同子节点一起删除，所以子节点锁定时父节点也要保留。 */
  private containsLockedNode(id: string) {
    const schema = this.schemaMap.get(id)
    if (!schema) return false
    return collectBoardNodeIds([schema]).some((nodeId) => this.schemaMap.get(nodeId)?.locked)
  }

  private getSelectionLayoutItems(): SelectionLayoutItem[] {
    return this.getSelectedNodeIds()
      .map((id) => {
        const node = this.konvaNodeMap.get(id)
        if (!node) return null
        const bounds = node.getClientRect({ relativeTo: this.mainLayer })
        return {
          id,
          x: node.x(),
          y: node.y(),
          bounds,
          offsetX: bounds.x - node.x(),
          offsetY: bounds.y - node.y(),
        }
      })
      .filter((item): item is SelectionLayoutItem => Boolean(item))
  }

  private startMultiDrag(leadNode: CanvasNode) {
    // 图层列表可以同时选中锁定的图元，它们不跟着移动。
    const ids = this.getSelectedNodeIds().filter((id) => !this.schemaMap.get(id)?.locked)
    const before = ids.map((id) => ({ id, props: { x: this.schemaMap.get(id)!.x, y: this.schemaMap.get(id)!.y } }))
    this.multiDrag = {
      leadId: leadNode.id(),
      leadStart: { x: leadNode.x(), y: leadNode.y() },
      initialPositions: new Map(
        ids.map((id) => {
          const node = this.konvaNodeMap.get(id)!
          return [id, { x: node.x(), y: node.y() }]
        }),
      ),
      initialBounds: getSelectionBounds(
        this.getSelectionLayoutItems().filter(({ id }) => !this.schemaMap.get(id)?.locked),
      ),
      before,
    }
  }

  private updateMultiDrag(leadNode: CanvasNode) {
    const drag = this.multiDrag
    if (!drag) return
    let deltaX = leadNode.x() - drag.leadStart.x
    let deltaY = leadNode.y() - drag.leadStart.y

    if (drag.initialBounds) {
      const resolved = this.resolveDragBounds(
        { ...drag.initialBounds, x: drag.initialBounds.x + deltaX, y: drag.initialBounds.y + deltaY },
        new Set(drag.initialPositions.keys()),
      )
      deltaX = resolved.x - drag.initialBounds.x
      deltaY = resolved.y - drag.initialBounds.y
    }

    batchTransformerUpdate(() => {
      for (const [id, initial] of drag.initialPositions) {
        const node = this.konvaNodeMap.get(id)
        node?.position({ x: initial.x + deltaX, y: initial.y + deltaY })
        if (isDomComponent(this.schemaMap.get(id)?.component ?? '')) this.emitDomWidget(id)
      }
      this.links.preview(new Set(drag.initialPositions.keys()))
    })
    this.requestDraw()
  }

  private finishMultiDrag() {
    const drag = this.multiDrag
    if (!drag) return
    this.multiDrag = null
    const updates = [...drag.initialPositions.keys()].map((id) => {
      const node = this.konvaNodeMap.get(id)!
      return { id, props: { x: node.x(), y: node.y() } }
    })
    this.updateNodesWithHistory(updates, drag.before)
  }

  private commitNodeInteractions(interactions: Map<string, Partial<BoardNode>>) {
    const updates: NodeUpdate[] = []
    const previous: NodeUpdate[] = []
    for (const [id, before] of interactions) {
      const node = this.konvaNodeMap.get(id)
      const schema = this.schemaMap.get(id)
      if (!node || !schema) continue
      const props = normalizeKonvaNodeTransform(node, schema)
      updates.push({ id, props })
      // 操作前没有的字段（例如从未缩放过的 scaleX）也要记录，撤销时才能恢复默认值。
      previous.push({
        id,
        props: Object.fromEntries(
          (Object.keys(props) as Array<keyof BoardNode>).map((key) => [key, before[key]]),
        ),
      })
    }
    this.updateNodesWithHistory(updates, previous)
  }

  private syncDomInteraction(node: CanvasNode, id: string) {
    if (!isDomComponent(this.schemaMap.get(id)?.component ?? '')) return
    const schema = this.schemaMap.get(id)!
    const width = Math.max(20, Math.round(node.width() * node.scaleX()))
    const height = Math.max(20, Math.round(node.height() * node.scaleY()))
    node.setAttrs({ width, height, scaleX: 1, scaleY: 1 })
    Object.assign(schema, {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      width,
      height,
      rotation: Math.round(node.rotation()),
    })
    this.emitDomWidget(id)
    this.requestDraw()
  }

  private applySingleNodeSnap(node: CanvasNode) {
    const bounds = node.getClientRect({ relativeTo: this.mainLayer })
    const shift = this.links.getLevelShift(node.id(), SNAP_DISTANCE / this.stage.scaleX())
    const resolved = this.resolveDragBounds(bounds, new Set([node.id()]), {
      x: shift.x === undefined ? undefined : bounds.x + shift.x,
      y: shift.y === undefined ? undefined : bounds.y + shift.y,
    })
    node.position({ x: node.x() + resolved.x - bounds.x, y: node.y() + resolved.y - bounds.y })
    this.requestDraw()
  }

  /** preferred 是优先对齐到的位置，例如让相连的接口处在同一高度。 */
  private resolveDragBounds(
    bounds: CanvasRect,
    excludedIds: Set<string>,
    preferred: { x?: number; y?: number } = {},
  ) {
    const canvas = this.documentShell.settings.canvasState
    let next = this.clampBounds(bounds, canvas)
    if (canvas.snapToGrid) {
      next = this.clampBounds(
        {
          ...next,
          x: Math.round(next.x / this.gridSize) * this.gridSize,
          y: Math.round(next.y / this.gridSize) * this.gridSize,
        },
        canvas,
      )
    }

    const candidates = this.getSnapCandidates(excludedIds)
    const threshold = SNAP_DISTANCE / this.stage.scaleX()
    const matchX =
      preferred.x === undefined ? findNearestSnapGuide(next, 'x', candidates.x, threshold) : null
    const matchY =
      preferred.y === undefined ? findNearestSnapGuide(next, 'y', candidates.y, threshold) : null
    next = this.clampBounds(
      {
        ...next,
        x: preferred.x ?? matchX?.snappedStart ?? next.x,
        y: preferred.y ?? matchY?.snappedStart ?? next.y,
      },
      canvas,
    )
    this.callbacks.onSnapGuidesChange?.([matchX, matchY].filter((match): match is SnapMatch => Boolean(match)))
    return next
  }

  private getSnapCandidates(movingIds: Set<string>) {
    // 相连的线条跟着移动，不能作为对齐的参照。
    const excludedIds = new Set([...movingIds, ...this.links.getAllFollowerIds(movingIds)])
    const canvas = this.documentShell.settings.canvasState
    const canvasBounds = { x: 0, y: 0, width: canvas.width, height: canvas.height }
    const x = createBoundsSnapStops(canvasBounds, 'x', { kind: 'canvas' })
    const y = createBoundsSnapStops(canvasBounds, 'y', { kind: 'canvas' })

    for (const id of this.zOrder) {
      const schema = this.schemaMap.get(id)
      const node = this.konvaNodeMap.get(id)
      if (!schema || !node || excludedIds.has(id) || !schema.properties.visible) continue
      const bounds = node.getClientRect({ relativeTo: this.mainLayer })
      x.push(...createBoundsSnapStops(bounds, 'x', { sourceId: id }))
      y.push(...createBoundsSnapStops(bounds, 'y', { sourceId: id }))
    }
    return { x, y }
  }

  private clampBounds(bounds: CanvasRect, canvas: { width: number; height: number }): CanvasRect {
    return {
      ...bounds,
      x: Math.max(0, Math.min(Math.max(0, canvas.width - bounds.width), bounds.x)),
      y: Math.max(0, Math.min(Math.max(0, canvas.height - bounds.height), bounds.y)),
    }
  }

  private updateMarqueeRect() {
    if (!this.marquee) return
    const rect = this.getMarqueeRect()
    this.marqueeRect.setAttrs({ ...rect, visible: true })
    this.callbacks.onMarqueeChange?.(rect)
    this.requestDraw()
  }

  private getMarqueeRect(): CanvasRect {
    const start = this.marquee!.start
    const current = this.marquee!.current
    return {
      x: Math.min(start.x, current.x),
      y: Math.min(start.y, current.y),
      width: Math.abs(current.x - start.x),
      height: Math.abs(current.y - start.y),
    }
  }

  private containsRect(container: CanvasRect, target: CanvasRect) {
    return (
      target.x >= container.x &&
      target.y >= container.y &&
      target.x + target.width <= container.x + container.width &&
      target.y + target.height <= container.y + container.height
    )
  }

  /** 输入框失去焦点时才提交内容，保存前先让它提交，再把焦点还给它。 */
  private saveWithPendingInput(target: EventTarget | null) {
    const input = this.isEditableTarget(target) ? (target as HTMLElement) : null
    input?.blur()
    this.callbacks.onSave?.()
    input?.focus()
  }

  private isEditableTarget(target: EventTarget | null) {
    const element = target as HTMLElement | null
    const tagName = element?.tagName?.toUpperCase()
    return tagName === 'INPUT' || tagName === 'TEXTAREA' || element?.isContentEditable === true
  }

  private normalizeKey(event: KeyboardEvent) {
    if (event.code === 'BracketLeft') return '['
    if (event.code === 'BracketRight') return ']'
    if (event.code === 'Equal') return '='
    if (event.code === 'Minus') return '-'
    if (event.code === 'Digit0') return '0'
    return event.key?.toLowerCase() ?? ''
  }

  private executeCommand(command: Command) {
    this.runBatch(command.execute)
    this.history = this.history.slice(0, this.historyIndex + 1)
    this.history.push(command)
    if (this.history.length > this.MAX_HISTORY) this.history.shift()
    else this.historyIndex++
    this.emitHistoryChange()
  }

  /**
   * 一次操作可能修改很多节点，期间的排序和通知合并到最后执行一次：
   * 它们都要处理全部节点，逐个执行会让耗时随修改数量成倍增长。
   */
  private runBatch(operation: () => void) {
    this.batchDepth += 1
    try {
      batchTransformerUpdate(operation)
    } finally {
      this.batchDepth -= 1
      if (this.batchDepth === 0) this.flushPending()
    }
  }

  private flushPending() {
    const { order, nodes, layers, domWidgets, transformer } = this.pending
    this.pending = {
      order: false,
      nodes: false,
      layers: false,
      domWidgets: false,
      transformer: false,
    }
    // 通知按图层顺序列出节点，必须先排序。
    if (order) this.syncNodeOrder()
    if (domWidgets) this.emitDomWidgets()
    if (transformer) this.syncTransformer()
    if (layers) this.emitLayerChange()
    else if (nodes) this.emitNodesChange()
  }

  protected override syncNodeOrder() {
    if (this.batchDepth > 0) this.pending.order = true
    else super.syncNodeOrder()
  }

  protected override emitDomWidgets() {
    if (this.batchDepth > 0) this.pending.domWidgets = true
    else super.emitDomWidgets()
  }

  private emitNodesChange() {
    if (this.batchDepth > 0) {
      this.pending.nodes = true
      return
    }
    const nodes = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => structuredClone(node))
    this.callbacks.onNodesChange?.(nodes)
  }

  private emitLayerChange() {
    if (this.batchDepth > 0) {
      this.pending.layers = true
      return
    }
    this.emitNodesChange()
    const layers: LayerItem[] = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => ({
        id: node.id,
        name: node.name,
        component: node.component,
        visible: node.properties.visible,
        locked: Boolean(node.locked),
        parentId: this.parentIds.get(node.id) ?? null,
        ...(node.groupId ? { groupId: node.groupId } : {}),
      }))
    this.callbacks.onLayerChange?.(layers)
  }

  private emitHistoryChange() {
    this.callbacks.onHistoryChange?.(
      this.historyIndex >= 0,
      this.historyIndex < this.history.length - 1,
    )
  }

  public override destroy() {
    this.unbindWindowEvents()
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', this.keyboardHandler)
      document.removeEventListener('keyup', this.keyboardUpHandler)
    }
    this.multiDrag = null
    this.marquee = null
    this.panState = null
    this.previewSnapshots.clear()
    super.destroy()
  }
}
