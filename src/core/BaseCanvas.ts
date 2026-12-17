import Konva from 'konva'
import { createBoardDocument, normalizeBoardDocument } from '../utils/boardDocuments.ts'
import { createKonvaNode, destroyKonvaNode, isDomComponent, mountKonvaNode } from './Node.ts'
import type { CanvasNode } from './Node.ts'
import { registerBuiltInNodeRenderers } from './renderers/index.ts'

registerBuiltInNodeRenderers()
import type {
  BaseCallbacks,
  BaseCanvasOptions,
  BoardDocument,
  BoardNode,
  CanvasRect,
  DomWidgetSnapshot,
  ViewportState,
} from './types.ts'

interface CanvasPoint {
  x: number
  y: number
}

const isFiniteNumber = (value: number) => Number.isFinite(value)

export abstract class BaseCanvas {
  protected stage: Konva.Stage
  protected bgLayer: Konva.Layer
  protected mainLayer: Konva.Layer
  protected baseCallbacks: BaseCallbacks

  // 非响应式核心内存索引（O(1) 查找）
  protected konvaNodeMap = new Map<string, CanvasNode>()
  protected schemaMap = new Map<string, BoardNode>()
  protected zOrder: string[] = []
  protected rootOrder: string[] = []
  protected bindingContextMap = new Map<string, Record<string, string>>()
  protected documentShell = createBoardDocument()
  protected rendererMode: 'editor' | 'runtime' = 'runtime'

  private readonly minScale: number
  private readonly maxScale: number
  private resizeObserver: ResizeObserver | null = null
  private drawRequest: number | ReturnType<typeof setTimeout> | null = null
  private drawRequestKind: 'animationFrame' | 'timeout' | null = null
  private destroyed = false
  private backgroundImage: HTMLImageElement | null = null
  private backgroundImageUrl = ''

  constructor(
    container: HTMLDivElement,
    callbacks: BaseCallbacks = {},
    options: BaseCanvasOptions = {},
  ) {
    this.baseCallbacks = callbacks
    this.minScale = options.minScale ?? 0.1
    this.maxScale = Math.max(this.minScale, options.maxScale ?? 5)

    this.stage = new Konva.Stage({
      container,
      width: container.clientWidth || 1920,
      height: container.clientHeight || 1080,
    })

    this.bgLayer = new Konva.Layer({ listening: false })
    this.mainLayer = new Konva.Layer()
    this.stage.add(this.bgLayer, this.mainLayer)

    if ((options.autoResize ?? true) && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onContainerResize())
      this.resizeObserver.observe(container)
    }
  }

  // 子类实现：为节点挂载编辑态或运行态专属事件
  protected abstract onNodeCreated(node: CanvasNode, schema: BoardNode): void

  protected isDomInteractive() {
    return true
  }

  protected getNodeView(schema: BoardNode): BoardNode {
    return schema
  }

  protected onContainerResize() {
    const container = this.stage.container()
    const width = container.clientWidth
    const height = container.clientHeight
    if (width <= 0 || height <= 0) return

    this.stage.size({ width, height })
    this.emitDomWidgetFrames()
    this.requestDraw()
  }

  public loadDocument(rawDocument: BoardDocument) {
    const document = normalizeBoardDocument(rawDocument)
    const ids = new Set<string>()
    const validateNodes = (nodes: BoardNode[]) => {
      for (const node of nodes) {
        if (ids.has(node.id)) throw new Error(`Duplicate node id: ${node.id}`)
        ids.add(node.id)
        validateNodes(node.children ?? [])
      }
    }
    validateNodes(document.nodes)
    this.clearScene()
    this.documentShell = structuredClone(document)

    const { width, height } = document.settings.canvasState
    const bgRect = new Konva.Rect({
      name: 'canvas-background',
      x: 0,
      y: 0,
      width,
      height,
      fill: document.settings.themeSettings.canvasBackground,
    })
    const backgroundImage = new Konva.Rect({
      name: 'canvas-background-image',
      x: 0,
      y: 0,
      width,
      height,
      visible: false,
      listening: false,
    })
    const grid = new Konva.Shape({
      name: 'canvas-grid',
      stroke: '#e5e7eb',
      strokeWidth: 1,
      strokeScaleEnabled: false,
      listening: false,
      sceneFunc: (context, shape) => {
        const width = shape.width()
        const height = shape.height()
        const gridSize = 20
        context.beginPath()
        context.setAttr('strokeStyle', '#e5e7eb')
        for (let x = gridSize; x < width; x += gridSize) {
          context.moveTo(x, 0)
          context.lineTo(x, height)
        }
        for (let y = gridSize; y < height; y += gridSize) {
          context.moveTo(0, y)
          context.lineTo(width, y)
        }
        context.stroke()
      },
    })
    this.bgLayer.add(bgRect, backgroundImage, grid)
    this.syncBackground()

    for (const rawNode of document.nodes) {
      this.mountDocumentNode(rawNode, {}, true)
    }

    this.emitDomWidgets()
    this.emitViewport()
    this.requestDraw()
  }

  protected mountDocumentNode(
    rawNode: BoardNode,
    inheritedContext: Record<string, string>,
    isRoot: boolean,
    index?: number,
  ) {
    const nodeSchema = structuredClone(rawNode)
    this.schemaMap.set(nodeSchema.id, nodeSchema)
    this.bindingContextMap.set(nodeSchema.id, {
      ...inheritedContext,
      ...(nodeSchema.contextVars ?? {}),
    })
    if (isRoot) {
      if (index !== undefined && index >= 0 && index <= this.rootOrder.length) {
        this.rootOrder.splice(index, 0, nodeSchema.id)
      } else {
        this.rootOrder.push(nodeSchema.id)
      }
    }
    this.zOrder.push(nodeSchema.id)

    const konvaNode = createKonvaNode(nodeSchema)
    konvaNode.setAttr('rendererMode', this.rendererMode)
    this.konvaNodeMap.set(nodeSchema.id, konvaNode)
    this.mainLayer.add(konvaNode as Konva.Group | Konva.Shape)
    mountKonvaNode(konvaNode, nodeSchema)
    this.onNodeCreated(konvaNode, nodeSchema)

    const context = this.bindingContextMap.get(nodeSchema.id) ?? {}
    for (const child of nodeSchema.children ?? []) {
      this.mountDocumentNode(child, context, false)
    }
  }

  public updateDocumentSettings(
    settings: Partial<Pick<BoardDocument, 'meta'>> & {
      canvasState?: Partial<BoardDocument['settings']['canvasState']>
      themeSettings?: Partial<BoardDocument['settings']['themeSettings']>
    },
  ) {
    this.documentShell = normalizeBoardDocument({
      ...this.documentShell,
      meta: { ...this.documentShell.meta, ...settings.meta },
      settings: {
        canvasState: { ...this.documentShell.settings.canvasState, ...settings.canvasState },
        themeSettings: { ...this.documentShell.settings.themeSettings, ...settings.themeSettings },
      },
    })
    this.syncBackground()
    this.requestDraw()
  }

  private syncBackground() {
    const { canvasState, themeSettings } = this.documentShell.settings
    this.bgLayer.findOne<Konva.Rect>('.canvas-background')?.setAttrs({
      width: canvasState.width,
      height: canvasState.height,
      fill: themeSettings.canvasBackground,
    })
    this.bgLayer.findOne<Konva.Shape>('.canvas-grid')?.setAttrs({
      width: canvasState.width,
      height: canvasState.height,
      visible: canvasState.showGrid && this.rendererMode === 'editor',
    })
    this.loadBackgroundImage(themeSettings.canvasBackgroundImage)
    this.applyBackgroundImage()
  }

  private loadBackgroundImage(url: string) {
    if (url === this.backgroundImageUrl) return
    this.backgroundImageUrl = url
    this.backgroundImage = null

    if (!url || typeof Image === 'undefined') return
    const image = new Image()
    image.onload = () => {
      if (this.destroyed || url !== this.backgroundImageUrl) return
      this.backgroundImage = image
      this.applyBackgroundImage()
      this.requestDraw()
    }
    image.onerror = () => {
      if (this.destroyed || url !== this.backgroundImageUrl) return
      this.backgroundImage = null
      this.applyBackgroundImage()
      this.requestDraw()
    }
    image.src = url
  }

  private applyBackgroundImage() {
    const shape = this.bgLayer.findOne<Konva.Rect>('.canvas-background-image')
    if (!shape) return
    const image = this.backgroundImage
    const { width, height } = this.documentShell.settings.canvasState
    const fit = this.documentShell.settings.themeSettings.canvasBackgroundImageFit
    shape.size({ width, height })

    if (!image) {
      shape.visible(false)
      shape.fillPatternImage(undefined)
      return
    }

    const imageWidth = image.naturalWidth || image.width || 1
    const imageHeight = image.naturalHeight || image.height || 1
    const scale = fit === 'cover'
      ? Math.max(width / imageWidth, height / imageHeight)
      : fit === 'contain'
        ? Math.min(width / imageWidth, height / imageHeight)
        : 1
    shape.setAttrs({
      visible: true,
      fillPatternImage: image,
      fillPatternRepeat: fit === 'repeat' ? 'repeat' : 'no-repeat',
      fillPatternScale: { x: scale, y: scale },
      fillPatternX: (width - imageWidth * scale) / 2,
      fillPatternY: (height - imageHeight * scale) / 2,
    })
  }

  public getViewport(): ViewportState {
    return {
      x: this.stage.x(),
      y: this.stage.y(),
      scale: this.stage.scaleX(),
    }
  }

  public setViewport(x: number, y: number, scale: number) {
    const current = this.getViewport()
    const nextScale = this.clampScale(scale)
    const next = {
      x: isFiniteNumber(x) ? x : current.x,
      y: isFiniteNumber(y) ? y : current.y,
      scale: nextScale,
    }

    this.stage.position({ x: next.x, y: next.y })
    this.stage.scale({ x: next.scale, y: next.scale })
    this.emitViewport()
    this.emitDomWidgetFrames()
    this.requestDraw()
  }

  public zoomAtPoint(scale: number, pointer: CanvasPoint) {
    const current = this.getViewport()
    const nextScale = this.clampScale(scale)
    const canvasPoint = this.stageToCanvas(pointer)

    this.setViewport(
      pointer.x - canvasPoint.x * nextScale,
      pointer.y - canvasPoint.y * nextScale,
      nextScale,
    )
  }

  public stageToCanvas(point: CanvasPoint): CanvasPoint {
    const viewport = this.getViewport()
    return {
      x: (point.x - viewport.x) / viewport.scale,
      y: (point.y - viewport.y) / viewport.scale,
    }
  }

  public canvasToStage(point: CanvasPoint): CanvasPoint {
    const viewport = this.getViewport()
    return {
      x: point.x * viewport.scale + viewport.x,
      y: point.y * viewport.scale + viewport.y,
    }
  }

  public fitToContainer(designWidth: number, designHeight: number) {
    if (designWidth <= 0 || designHeight <= 0) return

    const container = this.stage.container()
    const width = container.clientWidth || designWidth
    const height = container.clientHeight || designHeight
    const scale = this.clampScale(Math.min(width / designWidth, height / designHeight))

    this.stage.size({ width, height })
    this.setViewport((width - designWidth * scale) / 2, (height - designHeight * scale) / 2, scale)
  }

  public panBy(deltaX: number, deltaY: number) {
    const viewport = this.getViewport()
    this.setViewport(viewport.x + deltaX, viewport.y + deltaY, viewport.scale)
  }

  public zoomToRect(rect: CanvasRect, padding = 16, maxScale = this.maxScale) {
    if (rect.width <= 0 || rect.height <= 0) return false

    const width = this.stage.width()
    const height = this.stage.height()
    const availableWidth = Math.max(1, width - padding * 2)
    const availableHeight = Math.max(1, height - padding * 2)
    const scale = this.clampScale(
      Math.min(maxScale, availableWidth / rect.width, availableHeight / rect.height),
    )
    this.setViewport(
      (width - rect.width * scale) / 2 - rect.x * scale,
      (height - rect.height * scale) / 2 - rect.y * scale,
      scale,
    )
    return true
  }

  public panToRect(rect: CanvasRect) {
    if (rect.width <= 0 || rect.height <= 0) return false

    const viewport = this.getViewport()
    this.setViewport(
      this.stage.width() / 2 - (rect.x + rect.width / 2) * viewport.scale,
      this.stage.height() / 2 - (rect.y + rect.height / 2) * viewport.scale,
      viewport.scale,
    )
    return true
  }

  public requestDraw() {
    if (this.destroyed || this.drawRequest !== null) return

    const draw = () => {
      this.drawRequest = null
      this.drawRequestKind = null
      if (this.destroyed) return

      this.stage.batchDraw()
      this.emitDomWidgetFrames()
    }

    if (typeof globalThis.requestAnimationFrame === 'function') {
      this.drawRequestKind = 'animationFrame'
      this.drawRequest = globalThis.requestAnimationFrame(draw)
    } else {
      this.drawRequestKind = 'timeout'
      this.drawRequest = setTimeout(draw, 16)
    }
  }

  protected emitViewport() {
    this.baseCallbacks.onViewportChange?.(this.getViewport())
  }

  protected emitDomWidget(id: string) {
    const schema = this.schemaMap.get(id)
    const node = this.konvaNodeMap.get(id)
    if (!schema || !node || !isDomComponent(schema.component)) return

    const transform = node.getAbsoluteTransform().decompose()
    const widget: DomWidgetSnapshot = {
      schema: structuredClone(this.getNodeView(schema)),
      transform: {
        x: transform.x,
        y: transform.y,
        scaleX: transform.scaleX,
        scaleY: transform.scaleY,
        rotation: transform.rotation || 0,
      },
      visible: node.isVisible(),
      opacity: node.getAbsoluteOpacity(),
      interactive: this.isDomInteractive() && node.isListening(),
      zIndex: node.zIndex(),
    }
    this.baseCallbacks.onDomWidgetChange?.(widget)
  }

  protected emitDomWidgetRemove(id: string) {
    this.baseCallbacks.onDomWidgetRemove?.(id)
  }

  protected emitDomWidgets() {
    const widgets: BoardNode[] = []
    for (const id of this.zOrder) {
      const schema = this.schemaMap.get(id)
      if (schema && isDomComponent(schema.component)) {
        widgets.push(structuredClone(schema))
        this.emitDomWidget(id)
      }
    }
    this.baseCallbacks.onDomWidgetsChange?.(widgets)
  }

  private emitDomWidgetFrames() {
    for (const id of this.zOrder) {
      if (isDomComponent(this.schemaMap.get(id)?.component ?? '')) {
        this.emitDomWidget(id)
      }
    }
  }

  protected clearScene() {
    for (const id of this.zOrder) {
      const schema = this.schemaMap.get(id)
      const node = this.konvaNodeMap.get(id)
      if (node) destroyKonvaNode(node)
      if (schema && isDomComponent(schema.component)) {
        this.emitDomWidgetRemove(id)
      }
    }

    this.bgLayer.destroyChildren()
    this.konvaNodeMap.clear()
    this.schemaMap.clear()
    this.bindingContextMap.clear()
    this.zOrder = []
    this.rootOrder = []
  }

  private clampScale(scale: number) {
    if (!isFiniteNumber(scale) || scale <= 0) return this.getViewport().scale
    return Math.min(this.maxScale, Math.max(this.minScale, scale))
  }

  private cancelScheduledDraw() {
    if (this.drawRequest === null) return

    if (this.drawRequestKind === 'animationFrame') {
      globalThis.cancelAnimationFrame?.(this.drawRequest as number)
    } else {
      clearTimeout(this.drawRequest)
    }
    this.drawRequest = null
    this.drawRequestKind = null
  }

  public destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.backgroundImage = null
    this.backgroundImageUrl = ''
    this.cancelScheduledDraw()
    this.clearScene()
    this.baseCallbacks.onDomWidgetsChange?.([])
    this.stage.destroy()
  }
}
