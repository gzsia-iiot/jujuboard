import Konva from 'konva'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import { collectBoardNodeIds } from './nodeTree.ts'
import {
  createAlignUpdates,
  createBoundsSnapStops,
  createDistributeUpdates,
  findNearestSnapGuide,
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
  destroyKonvaNode,
  isDomComponent,
  normalizeKonvaNodeTransform,
  updateKonvaNode,
} from './Node.ts'
import type { CanvasNode } from './Node.ts'
import type {
  BaseCallbacks,
  BaseCanvasOptions,
  BoardDocument,
  CanvasRect,
  LayerItem,
  BoardNode,
} from './types.ts'

class EditorTransformer extends Konva.Transformer {
  // 多选拖拽由 EditorEngine 统一计算，避免 Transformer 默认代理再次移动节点。
  override _proxyDrag(_node: Konva.Node) {}
}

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

export interface EditorCanvasOptions extends BaseCanvasOptions {
  gridSize?: number
  createId?: () => string
  bindKeyboard?: boolean
}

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
}

export class EditorEngine extends BaseCanvas {
  protected override rendererMode = 'editor' as const

  private overlayLayer: Konva.Layer
  private transformer: Konva.Transformer
  private marqueeRect: Konva.Rect
  private callbacks: EditorCallbacks
  private selectedIds = new Set<string>()
  private selectionMode: 'expanded' | 'direct' = 'expanded'
  private history: Command[] = []
  private historyIndex = -1
  private previewSnapshots = new Map<string, Partial<BoardNode>>()
  private readonly MAX_HISTORY = 100
  private clipboard: BoardNode[] = []
  private pasteCount = 0
  private multiDrag: MultiDragState | null = null
  private marquee: { start: Konva.Vector2d; current: Konva.Vector2d; moved: boolean } | null = null
  private panState: {
    pointer: Konva.Vector2d
    viewport: { x: number; y: number; scale: number }
  } | null = null
  private spacePressed = false
  private suppressStageClick = false
  private readonly gridSize: number
  private readonly createId: () => string
  private readonly keyboardHandler: (event: KeyboardEvent) => void
  private readonly keyboardUpHandler: (event: KeyboardEvent) => void

  constructor(
    container: HTMLDivElement,
    callbacks: EditorCallbacks = {},
    options: EditorCanvasOptions = {},
  ) {
    super(container, callbacks, { minScale: 0.2, maxScale: 4, ...options })
    this.callbacks = callbacks
    this.gridSize = Math.max(1, options.gridSize ?? 20)
    this.createId = options.createId ?? (() => crypto.randomUUID())
    this.keyboardHandler = (event) => this.handleKeydown(event)
    this.keyboardUpHandler = (event) => this.handleKeyup(event)

    this.overlayLayer = new Konva.Layer()
    this.transformer = new EditorTransformer({
      rotateEnabled: true,
      keepRatio: false,
      flipEnabled: false,
      ignoreStroke: true,
    })
    this.marqueeRect = new Konva.Rect({
      name: 'editor-marquee',
      stroke: '#3b82f6',
      strokeWidth: 1,
      dash: [4, 4],
      fill: 'rgba(59, 130, 246, 0.1)',
      visible: false,
      listening: false,
    })
    this.overlayLayer.add(this.transformer, this.marqueeRect)
    this.stage.add(this.overlayLayer)
    this.bindEditorStageEvents()

    if (
      (options.bindKeyboard ?? true) &&
      typeof document !== 'undefined' &&
      typeof document.addEventListener === 'function'
    ) {
      document.addEventListener('keydown', this.keyboardHandler)
      document.addEventListener('keyup', this.keyboardUpHandler)
    }
  }

  public override loadDocument(document: BoardDocument) {
    this.clearSelection()
    this.history = []
    this.historyIndex = -1
    this.previewSnapshots.clear()
    this.multiDrag = null
    this.marquee = null
    this.panState = null
    this.marqueeRect.visible(false)
    super.loadDocument(document)
    this.emitLayerChange()
    this.emitHistoryChange()
  }

  public exportDocument(): BoardDocument {
    const sourceRoots = [...this.documentShell.nodes].sort(
      (left, right) => this.rootOrder.indexOf(left.id) - this.rootOrder.indexOf(right.id),
    )
    const sourceRootIds = new Set(sourceRoots.map((node) => node.id))
    const nodes = this.materializeDocumentNodes(sourceRoots)
    const additions = this.rootOrder
      .filter((id) => !sourceRootIds.has(id))
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => structuredClone(node))

    return createBoardDocument({
      meta: this.documentShell.meta,
      nodes: [...nodes, ...additions],
      canvasState: this.documentShell.settings.canvasState,
      themeSettings: this.documentShell.settings.themeSettings,
    })
  }

  private materializeDocumentNodes(sourceNodes: BoardNode[]): BoardNode[] {
    return sourceNodes
      .map((source) => {
        const current = this.schemaMap.get(source.id)
        if (!current) return null
        const clone = structuredClone(current)
        if (source.children) {
          clone.children = this.materializeDocumentNodes(source.children)
        }
        return clone
      })
      .filter((node): node is BoardNode => Boolean(node))
  }

  public addNode(schema: BoardNode) {
    const next = structuredClone(schema)
    const theme = this.documentShell.settings.themeSettings
    const useShapeDefaults = next.category === '基础图形'
    const useStrokeDefault = useShapeDefaults || new Set([
      'arc-line',
      'arc-tags',
      'arc-iframe',
      'arc-modal-iframe',
    ]).has(next.component)

    if (useShapeDefaults && Object.prototype.hasOwnProperty.call(next, 'fill')) {
      next.fill = theme.defaultFill
    }
    if (useStrokeDefault && Object.prototype.hasOwnProperty.call(next, 'stroke')) {
      next.stroke = theme.defaultStroke
    }
    if (useStrokeDefault && Object.prototype.hasOwnProperty.call(next, 'strokeWidth')) {
      next.strokeWidth = theme.defaultStrokeWidth
    }
    return this.insertNodesWithHistory([next])
  }

  public dropNode(schema: BoardNode, stagePoint: Konva.Vector2d) {
    const position = this.stageToCanvas(stagePoint)
    const snapToGrid = this.documentShell.settings.canvasState.snapToGrid
    this.addNode({
      ...structuredClone(schema),
      x: snapToGrid ? Math.round(position.x / this.gridSize) * this.gridSize : position.x,
      y: snapToGrid ? Math.round(position.y / this.gridSize) * this.gridSize : position.y,
    })
  }

  public removeSelectedNodes() {
    const snapshots = this.getSelectedNodeIds()
      .map((id) => {
        const schema = this.schemaMap.get(id)
        return schema ? { schema: structuredClone(schema), index: this.zOrder.indexOf(id) } : null
      })
      .filter((item): item is { schema: BoardNode; index: number } => Boolean(item))
      .sort((left, right) => left.index - right.index)
    if (!snapshots.length) return false

    this.executeCommand({
      execute: () => {
        this.clearSelection()
        snapshots.forEach((item) => this.internalRemoveNode(item.schema.id))
      },
      undo: () => snapshots.forEach((item) => this.internalInsertNode(item.schema, item.index)),
    })
    return true
  }

  public updateNodeProps(id: string, nextProps: Partial<BoardNode>) {
    this.updateNodesWithHistory([{ id, props: nextProps }])
  }

  public previewNodeProps(id: string, nextProps: Partial<BoardNode>) {
    const schema = this.schemaMap.get(id)
    if (!schema) return false
    const previous = this.previewSnapshots.get(id) ?? {}
    for (const key of Object.keys(nextProps) as Array<keyof BoardNode>) {
      if (!(key in previous)) {
        ;(previous as any)[key] = structuredClone(schema[key])
      }
    }
    this.previewSnapshots.set(id, previous)
    this.internalApplyProps(id, nextProps)
    return true
  }

  public commitNodeProps(id: string, nextProps: Partial<BoardNode>) {
    return this.commitNodesWithHistory([{ id, props: nextProps }])
  }

  public commitNodesWithHistory(updates: NodeUpdate[]) {
    const previous = updates.map(({ id, props }) => {
      const schema = this.schemaMap.get(id)
      if (!schema) return { id, props: {} }
      const preview = this.previewSnapshots.get(id)
      return {
        id,
        props: preview
          ? Object.fromEntries(
              (Object.keys(props) as Array<keyof BoardNode>).map((key) => [key, preview[key]]),
            )
          : this.captureProps(schema, props),
      }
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

    this.executeCommand({
      execute: () => effective.forEach(({ next }) => this.internalApplyProps(next.id, next.props)),
      undo: () =>
        effective.forEach(({ previous }) => this.internalApplyProps(previous.id, previous.props)),
    })
    effective.forEach(({ next }) => this.previewSnapshots.delete(next.id))
    return true
  }

  public undo() {
    if (this.historyIndex < 0) return
    this.history[this.historyIndex].undo()
    this.historyIndex--
    this.emitHistoryChange()
  }

  public redo() {
    if (this.historyIndex >= this.history.length - 1) return
    this.historyIndex++
    this.history[this.historyIndex].execute()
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

  public toggleLockSelection() {
    const ids = this.getSelectedNodeIds()
    if (!ids.length) return false
    const locked = ids.some((id) => !this.schemaMap.get(id)?.locked)
    const updated = this.updateNodesWithHistory(ids.map((id) => ({ id, props: { locked } })))
    this.syncTransformer()
    return updated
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
    const previous = [...this.zOrder]
    const next = getNextLayerOrder(previous, selected, direction)
    if (next.every((id, index) => id === previous[index])) return false

    this.executeCommand({
      execute: () => this.applyLayerOrder(next),
      undo: () => this.applyLayerOrder(previous),
    })
    return true
  }

  public copySelection() {
    this.clipboard = this.getSelectedNodeIds()
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => structuredClone(node))
    this.pasteCount = 0
    return this.clipboard.length > 0
  }

  public duplicateSelection() {
    const copied = this.copySelection()
    if (!copied) return false
    return this.pasteNodes(20)
  }

  public pasteSelection() {
    if (!this.clipboard.length) return false
    this.pasteCount += 1
    return this.pasteNodes(this.pasteCount * 24)
  }

  public alignSelection(action: AlignAction) {
    return this.updateNodesWithHistory(createAlignUpdates(this.getSelectionLayoutItems(), action))
  }

  public distributeSelection(axis: EditorAxis) {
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
    this.suppressStageClick ||= this.marquee.moved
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

    this.marquee = null
    this.marqueeRect.visible(false)
    this.callbacks.onMarqueeChange?.(null)
    if (moved) {
      this.selectNodes(additive ? [...this.selectedIds, ...hitIds] : hitIds)
    }
    this.requestDraw()
    return hitIds
  }

  public handleKeydown(event: KeyboardEvent) {
    if (this.isEditableTarget(event.target)) return false
    const key = this.normalizeKey(event)
    const primary = event.ctrlKey || event.metaKey

    if (event.code === 'Space') {
      this.spacePressed = true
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
    } else if (event.key === 'ArrowUp') {
      this.panBy(0, 20)
    } else if (event.key === 'ArrowDown') {
      this.panBy(0, -20)
    } else if (event.key === 'ArrowLeft') {
      this.panBy(20, 0)
    } else if (event.key === 'ArrowRight') {
      this.panBy(-20, 0)
    } else {
      return false
    }

    event.preventDefault()
    return true
  }

  public handleKeyup(event: KeyboardEvent) {
    if (event.code !== 'Space') return
    this.spacePressed = false
    event.preventDefault()
  }

  protected override isDomInteractive() {
    return false
  }

  protected onNodeCreated(node: CanvasNode, schema: BoardNode) {
    node.draggable(!schema.locked)
    node.on('click tap', (event) => {
      event.cancelBubble = true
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
      if (!schema.locked) this.selectNodes([schema.id], { direct: true })
    })

    let before: Partial<BoardNode> | null = null
    node.on('dragstart', () => {
      if (schema.locked) {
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
    })
    node.on('dragend', () => {
      if (this.multiDrag?.leadId === schema.id) this.finishMultiDrag()
      else if (before) this.commitNodeInteraction(node, schema, before)
      before = null
      this.callbacks.onSnapGuidesChange?.([])
    })
    node.on('transformstart', () => {
      if (!schema.locked) before = this.captureProps(schema, schema)
    })
    node.on('transform', () => this.syncDomInteraction(node, schema.id))
    node.on('transformend', () => {
      if (before) this.commitNodeInteraction(node, schema, before)
      before = null
    })
  }

  private startPanning(pointer: Konva.Vector2d) {
    this.panState = { pointer: { ...pointer }, viewport: this.getViewport() }
    this.callbacks.onPanningChange?.(true)
  }

  private bindEditorStageEvents() {
    this.stage.on('click tap', (event) => {
      if (this.suppressStageClick) {
        this.suppressStageClick = false
        return
      }
      if (event.target === this.stage) this.clearSelection()
    })
    this.stage.on('mousedown touchstart', (event) => {
      const pointer = this.stage.getPointerPosition()
      if (!pointer) return
      const mouseEvent = event.evt as MouseEvent
      const button = typeof mouseEvent.button === 'number' ? mouseEvent.button : 0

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
        this.startPanning(pointer)
        return
      }
      if (event.target === this.stage && button === 0) {
        this.startMarquee(pointer)
      }
    })
    this.stage.on('mousemove touchmove', () => {
      const pointer = this.stage.getPointerPosition()
      if (!pointer) return
      if (this.panState) {
        this.setViewport(
          this.panState.viewport.x + pointer.x - this.panState.pointer.x,
          this.panState.viewport.y + pointer.y - this.panState.pointer.y,
          this.panState.viewport.scale,
        )
      } else if (this.marquee) {
        this.updateMarquee(pointer)
      }
    })
    this.stage.on('mouseup touchend', (event) => {
      if (this.panState) {
        this.panState = null
        this.callbacks.onPanningChange?.(false)
      }
      if (this.marquee) {
        const mouseEvent = event.evt as MouseEvent
        this.finishMarquee(Boolean(mouseEvent.shiftKey || mouseEvent.ctrlKey || mouseEvent.metaKey))
      }
    })
    this.stage.on('contextmenu', (event) => {
      event.evt.preventDefault()
      let target: Konva.Node | null = event.target
      let nodeId = ''
      while (target && target !== this.stage) {
        if (target.id() && this.schemaMap.has(target.id())) {
          nodeId = target.id()
          break
        }
        target = target.getParent()
      }
      if (nodeId && !this.selectedIds.has(nodeId)) this.selectNodes([nodeId])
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
      s: () => this.callbacks.onSave?.(),
      d: () => this.duplicateSelection(),
      c: () => this.copySelection(),
      v: () => this.pasteSelection(),
      a: () => this.selectAllNodes(),
      g: () => (event.shiftKey ? this.ungroupSelection() : this.groupSelection()),
      l: () => this.toggleLockSelection(),
      '[': () => this.changeSelectionLayer(event.shiftKey ? 'bottom' : 'down'),
      ']': () => this.changeSelectionLayer(event.shiftKey ? 'top' : 'up'),
      '=': () => this.zoomAtPoint(this.stage.scaleX() + 0.1, {
        x: this.stage.width() / 2,
        y: this.stage.height() / 2,
      }),
      '-': () => this.zoomAtPoint(this.stage.scaleX() - 0.1, {
        x: this.stage.width() / 2,
        y: this.stage.height() / 2,
      }),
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

  private pasteNodes(offset: number) {
    const groupIds = new Map<string, string>()
    const cloneWithNewIds = (node: BoardNode): BoardNode => {
      const sourceGroupId = node.groupId
      if (sourceGroupId && !groupIds.has(sourceGroupId)) groupIds.set(sourceGroupId, this.createId())
      return {
        ...structuredClone(node),
        id: this.createId(),
        name: node.name ? `${node.name} Copy` : node.name,
        x: node.x + offset,
        y: node.y + offset,
        groupId: sourceGroupId ? groupIds.get(sourceGroupId) : undefined,
        children: node.children?.map((child) => cloneWithNewIds(child)),
      }
    }
    const schemas = this.clipboard.map((node) => cloneWithNewIds(node))
    const inserted = this.insertNodesWithHistory(schemas)
    if (inserted) this.selectNodes(schemas.map((schema) => schema.id))
    return inserted
  }

  private internalInsertNode(schema: BoardNode, index?: number) {
    const cloned = structuredClone(schema)
    this.mountDocumentNode(cloned, {}, true, index)

    if (isDomComponent(cloned.component)) this.emitDomWidgets()
    this.emitLayerChange()
    this.requestDraw()
  }

  private internalRemoveNode(id: string) {
    const schema = this.schemaMap.get(id)
    if (!schema) return
    const ids = new Set(collectBoardNodeIds([schema]))

    for (const nodeId of ids) {
      const node = this.konvaNodeMap.get(nodeId)
      if (node) destroyKonvaNode(node)
      const component = this.schemaMap.get(nodeId)?.component
      this.konvaNodeMap.delete(nodeId)
      this.schemaMap.delete(nodeId)
      this.bindingContextMap.delete(nodeId)
      this.selectedIds.delete(nodeId)
      if (isDomComponent(component ?? '')) {
        this.emitDomWidgetRemove(nodeId)
      }
    }

    this.zOrder = this.zOrder.filter((nodeId) => !ids.has(nodeId))
    this.rootOrder = this.rootOrder.filter((nodeId) => !ids.has(nodeId))
    this.emitDomWidgets()
    this.emitLayerChange()
    this.requestDraw()
  }

  private internalApplyProps(id: string, props: Partial<BoardNode>) {
    const schema = this.schemaMap.get(id)
    const node = this.konvaNodeMap.get(id)
    if (!schema || !node) return

    Object.assign(schema, props)
    updateKonvaNode(node, props, schema)
    node.draggable(!schema.locked)
    if (isDomComponent(schema.component)) this.emitDomWidget(id)
    if (this.selectedIds.size === 1 && this.selectedIds.has(id)) {
      this.callbacks.onActiveNodeChange?.(structuredClone(schema))
    }
    this.emitNodesChange()
    if ('name' in props || 'locked' in props || (props.properties && 'visible' in props.properties)) {
      this.emitLayerChange()
    }
    this.requestDraw()
  }

  private captureProps(schema: BoardNode, props: Partial<BoardNode>) {
    const previous: Partial<BoardNode> = {}
    for (const key of Object.keys(props) as Array<keyof BoardNode>) {
      ;(previous as any)[key] = structuredClone(schema[key])
    }
    return previous
  }

  private syncTransformer() {
    const nodes = this.getSelectedNodeIds()
      .map((id) => this.konvaNodeMap.get(id))
      .filter((node): node is CanvasNode => Boolean(node && !this.schemaMap.get(node.id())?.locked))
    this.transformer.nodes(nodes)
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

  private applyLayerOrder(order: string[]) {
    this.zOrder = [...order]
    this.rootOrder = order.filter((id) => this.rootOrder.includes(id))
    this.zOrder.forEach((id, index) => this.konvaNodeMap.get(id)?.zIndex(index))
    this.emitLayerChange()
    this.requestDraw()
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
    const before = this.getSelectedNodeIds().map((id) => ({ id, props: { x: this.schemaMap.get(id)!.x, y: this.schemaMap.get(id)!.y } }))
    this.multiDrag = {
      leadId: leadNode.id(),
      leadStart: { x: leadNode.x(), y: leadNode.y() },
      initialPositions: new Map(
        this.getSelectedNodeIds().map((id) => {
          const node = this.konvaNodeMap.get(id)!
          return [id, { x: node.x(), y: node.y() }]
        }),
      ),
      initialBounds: getSelectionBounds(this.getSelectionLayoutItems()),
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

    for (const [id, initial] of drag.initialPositions) {
      const node = this.konvaNodeMap.get(id)
      node?.position({ x: initial.x + deltaX, y: initial.y + deltaY })
      if (isDomComponent(this.schemaMap.get(id)?.component ?? '')) this.emitDomWidget(id)
    }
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

  private commitNodeInteraction(
    node: CanvasNode,
    schema: BoardNode,
    before: Partial<BoardNode>,
  ) {
    const next = normalizeKonvaNodeTransform(node, schema)
    this.updateNodesWithHistory(
      [{ id: schema.id, props: next }],
      [{ id: schema.id, props: before }],
    )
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
    const resolved = this.resolveDragBounds(bounds, new Set([node.id()]))
    node.position({ x: node.x() + resolved.x - bounds.x, y: node.y() + resolved.y - bounds.y })
    this.requestDraw()
  }

  private resolveDragBounds(bounds: CanvasRect, excludedIds: Set<string>) {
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
    const threshold = 8 / this.stage.scaleX()
    const matchX = findNearestSnapGuide(next, 'x', candidates.x, threshold)
    const matchY = findNearestSnapGuide(next, 'y', candidates.y, threshold)
    next = this.clampBounds(
      {
        ...next,
        x: matchX?.snappedStart ?? next.x,
        y: matchY?.snappedStart ?? next.y,
      },
      canvas,
    )
    this.callbacks.onSnapGuidesChange?.([matchX, matchY].filter((match): match is SnapMatch => Boolean(match)))
    return next
  }

  private getSnapCandidates(excludedIds: Set<string>) {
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
    command.execute()
    this.history = this.history.slice(0, this.historyIndex + 1)
    this.history.push(command)
    if (this.history.length > this.MAX_HISTORY) this.history.shift()
    else this.historyIndex++
    this.emitHistoryChange()
  }

  private emitNodesChange() {
    const nodes = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => structuredClone(node))
    this.callbacks.onNodesChange?.(nodes)
  }

  private emitLayerChange() {
    this.emitNodesChange()
    const layers: LayerItem[] = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((node): node is BoardNode => Boolean(node))
      .map((node) => ({
        id: node.id,
        name: node.name,
        component: node.component,
        visible: node.properties.visible,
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
