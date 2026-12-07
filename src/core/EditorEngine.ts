import Konva from 'konva'
import { BaseCanvas, isDomNodeType } from './BaseCanvas.ts'
import type { BaseCallbacks, CanvasSchema, LayerItem, NodeSchema } from './types.ts'

interface Command {
  execute: () => void
  undo: () => void
}

export interface EditorCallbacks extends BaseCallbacks {
  onSelectionChange?: (selectedIds: Set<string>, activeSchema: NodeSchema | null) => void
  onLayerChange?: (layers: LayerItem[]) => void
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void
  onActiveNodeChange?: (schema: NodeSchema) => void
}

export class EditorEngine extends BaseCanvas {
  private overlayLayer: Konva.Layer
  private transformer: Konva.Transformer
  private callbacks: EditorCallbacks

  private selectedIds = new Set<string>()
  private history: Command[] = []
  private historyIndex = -1
  private readonly MAX_HISTORY = 100

  constructor(container: HTMLDivElement, callbacks: EditorCallbacks = {}) {
    super(container, callbacks)
    this.callbacks = callbacks

    this.overlayLayer = new Konva.Layer()
    this.transformer = new Konva.Transformer({
      rotateEnabled: true,
      keepRatio: false,
    })
    this.overlayLayer.add(this.transformer)
    this.stage.add(this.overlayLayer)

    this.bindEditorStageEvents()
  }

  public override loadSchema(schema: CanvasSchema) {
    this.clearSelection()
    this.history = []
    this.historyIndex = -1
    super.loadSchema(schema)
    this.emitLayerChange()
    this.emitHistoryChange()
  }

  public exportSchema(): CanvasSchema {
    const nodes = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((n): n is NodeSchema => Boolean(n))
      .map((n) => structuredClone(n))

    return {
      width: this.canvasWidth,
      height: this.canvasHeight,
      backgroundColor: this.canvasBackgroundColor,
      nodes,
    }
  }

  // === 编辑命令：增删改 ===

  public addNode(schema: NodeSchema) {
    const cloned = structuredClone(schema)
    this.executeCommand({
      execute: () => this.internalInsertNode(cloned),
      undo: () => this.internalRemoveNode(cloned.id),
    })
  }

  public removeSelectedNodes() {
    if (this.selectedIds.size === 0) return

    const snapshots: Array<{ schema: NodeSchema; index: number }> = []
    for (const id of this.selectedIds) {
      const schema = this.schemaMap.get(id)
      const index = this.zOrder.indexOf(id)
      if (schema && index > -1) {
        snapshots.push({ schema: structuredClone(schema), index })
      }
    }
    snapshots.sort((a, b) => a.index - b.index)

    this.executeCommand({
      execute: () => {
        this.clearSelection()
        for (const item of snapshots) this.internalRemoveNode(item.schema.id)
      },
      undo: () => {
        for (const item of snapshots) this.internalInsertNode(item.schema, item.index)
      },
    })
  }

  public updateNodeProps(id: string, nextProps: Partial<NodeSchema>) {
    const current = this.schemaMap.get(id)
    if (!current) return

    const prevProps: Partial<NodeSchema> = {}
    for (const key of Object.keys(nextProps) as Array<keyof NodeSchema>) {
      ;(prevProps as any)[key] = structuredClone(current[key])
    }

    this.executeCommand({
      execute: () => this.internalApplyProps(id, nextProps),
      undo: () => this.internalApplyProps(id, prevProps),
    })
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

  // === 选区控制 ===

  public selectNodes(ids: string[]) {
    this.selectedIds.clear()
    const nodes: Konva.Node[] = []
    for (const id of ids) {
      const node = this.konvaNodeMap.get(id)
      if (node) {
        this.selectedIds.add(id)
        nodes.push(node)
      }
    }
    this.transformer.nodes(nodes)

    let activeSchema: NodeSchema | null = null
    if (this.selectedIds.size === 1) {
      const [onlyId] = this.selectedIds
      const s = this.schemaMap.get(onlyId)
      activeSchema = s ? structuredClone(s) : null
    }
    this.callbacks.onSelectionChange?.(new Set(this.selectedIds), activeSchema)
  }

  public clearSelection() {
    if (this.selectedIds.size === 0) return
    this.selectedIds.clear()
    this.transformer.nodes([])
    this.callbacks.onSelectionChange?.(new Set(), null)
  }

  // === 节点创建钩子：绑定编辑态交互 ===

  protected onNodeCreated(node: Konva.Node, schema: NodeSchema) {
    node.draggable(true)

    // 1. 点击选中
    node.on('click tap', (e) => {
      e.cancelBubble = true
      const isMulti = e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey
      if (isMulti) {
        const next = new Set(this.selectedIds)
        next.has(schema.id) ? next.delete(schema.id) : next.add(schema.id)
        this.selectNodes([...next])
      } else {
        this.selectNodes([schema.id])
      }
    })

    // 2. 如果是 DOM 代理节点，拖拽/缩放过程中实时同步给 DOM 叠加层
    if (isDomNodeType(schema.type)) {
      node.on('dragmove transform', () => {
        // 将 Transformer 的 scaleX/Y 折算回真实 width/height，避免 DOM 被 CSS 拉伸模糊
        const newW = Math.max(20, Math.round(node.width() * node.scaleX()))
        const newH = Math.max(20, Math.round(node.height() * node.scaleY()))
        node.setAttrs({ width: newW, height: newH, scaleX: 1, scaleY: 1 })

        const s = this.schemaMap.get(schema.id)
        if (s) {
          s.x = Math.round(node.x())
          s.y = Math.round(node.y())
          s.width = newW
          s.height = newH
          s.rotation = Math.round(node.rotation())
          this.emitDomWidgets()
        }
      })
    }

    // 3. 记录拖拽/缩放前后 Diff，提交 Undo/Redo 命令
    let before: Partial<NodeSchema> | null = null
    node.on('dragstart transformstart', () => {
      const s = this.schemaMap.get(schema.id)
      if (s) {
        before = {
          x: s.x,
          y: s.y,
          width: s.width,
          height: s.height,
          scaleX: s.scaleX,
          scaleY: s.scaleY,
          rotation: s.rotation,
        }
      }
    })

    node.on('dragend transformend', () => {
      if (!before) return
      const prev = before
      before = null

      const isDom = isDomNodeType(schema.type)
      const next: Partial<NodeSchema> = {
        x: Math.round(node.x()),
        y: Math.round(node.y()),
        rotation: Math.round(node.rotation()),
        ...(isDom
          ? {
              width: Math.round(node.width() * node.scaleX()),
              height: Math.round(node.height() * node.scaleY()),
              scaleX: 1,
              scaleY: 1,
            }
          : {
              scaleX: Number(node.scaleX().toFixed(2)),
              scaleY: Number(node.scaleY().toFixed(2)),
            }),
      }

      this.executeCommand({
        execute: () => this.internalApplyProps(schema.id, next, true),
        undo: () => this.internalApplyProps(schema.id, prev, true),
      })
    })
  }

  private bindEditorStageEvents() {
    // 点空白取消选中
    this.stage.on('click tap', (e) => {
      if (e.target === this.stage) this.clearSelection()
    })

    // 滚轮以鼠标为中心缩放画布
    this.stage.on('wheel', (e) => {
      e.evt.preventDefault()
      const oldScale = this.stage.scaleX()
      const pointer = this.stage.getPointerPosition()
      if (!pointer) return

      const scaleBy = 1.08
      const direction = e.evt.deltaY > 0 ? -1 : 1
      const newScale = Math.min(
        4,
        Math.max(0.2, direction > 0 ? oldScale * scaleBy : oldScale / scaleBy),
      )

      const mousePointTo = {
        x: (pointer.x - this.stage.x()) / oldScale,
        y: (pointer.y - this.stage.y()) / oldScale,
      }
      const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      }
      this.setViewport(newPos.x, newPos.y, newScale)
    })
  }

  private internalInsertNode(schema: NodeSchema, index?: number) {
    const cloned = structuredClone(schema)
    this.schemaMap.set(cloned.id, cloned)
    if (index !== undefined && index >= 0 && index <= this.zOrder.length) {
      this.zOrder.splice(index, 0, cloned.id)
    } else {
      this.zOrder.push(cloned.id)
    }

    const node = this.createKonvaNode(cloned)
    this.konvaNodeMap.set(cloned.id, node)
    this.mainLayer.add(node)
    if (index !== undefined) node.zIndex(index)
    this.onNodeCreated(node, cloned)

    if (isDomNodeType(cloned.type)) this.emitDomWidgets()
    this.emitLayerChange()
  }

  private internalRemoveNode(id: string) {
    const schema = this.schemaMap.get(id)
    this.konvaNodeMap.get(id)?.destroy()
    this.konvaNodeMap.delete(id)
    this.schemaMap.delete(id)

    const idx = this.zOrder.indexOf(id)
    if (idx > -1) this.zOrder.splice(idx, 1)

    if (schema && isDomNodeType(schema.type)) this.emitDomWidgets()
    this.emitLayerChange()
  }

  private internalApplyProps(id: string, props: Partial<NodeSchema>, notifyForm = false) {
    const schema = this.schemaMap.get(id)
    const node = this.konvaNodeMap.get(id)
    if (!schema || !node) return

    Object.assign(schema, props)
    node.setAttrs(props)

    if (isDomNodeType(schema.type)) {
      this.emitDomWidgets()
    }
    if (notifyForm || (this.selectedIds.size === 1 && this.selectedIds.has(id))) {
      this.callbacks.onActiveNodeChange?.(structuredClone(schema))
    }
    if ('name' in props || 'visible' in props) {
      this.emitLayerChange()
    }
  }

  private executeCommand(cmd: Command) {
    cmd.execute()
    this.history = this.history.slice(0, this.historyIndex + 1)
    this.history.push(cmd)
    if (this.history.length > this.MAX_HISTORY) this.history.shift()
    else this.historyIndex++
    this.emitHistoryChange()
  }

  private emitLayerChange() {
    const layers: LayerItem[] = this.zOrder
      .map((id) => this.schemaMap.get(id))
      .filter((n): n is NodeSchema => Boolean(n))
      .map((n) => ({ id: n.id, name: n.name, type: n.type, visible: n.visible ?? true }))
    this.callbacks.onLayerChange?.(layers)
  }

  private emitHistoryChange() {
    this.callbacks.onHistoryChange?.(
      this.historyIndex >= 0,
      this.historyIndex < this.history.length - 1,
    )
  }
}
