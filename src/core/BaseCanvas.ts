import Konva from 'konva'
import type { BaseCallbacks, CanvasSchema, NodeSchema, NodeType } from './types.ts'

export function isDomNodeType(type: NodeType): boolean {
  return type.startsWith('dom-')
}

export abstract class BaseCanvas {
  protected stage: Konva.Stage
  protected bgLayer: Konva.Layer
  protected mainLayer: Konva.Layer
  protected baseCallbacks: BaseCallbacks

  // 非响应式核心内存索引（O(1) 查找）
  protected konvaNodeMap = new Map<string, Konva.Shape>()
  protected schemaMap = new Map<string, NodeSchema>()
  protected zOrder: string[] = []
  protected canvasWidth = 0
  protected canvasHeight = 0
  protected canvasBackgroundColor: string | undefined

  constructor(container: HTMLDivElement, callbacks: BaseCallbacks = {}) {
    this.baseCallbacks = callbacks

    this.stage = new Konva.Stage({
      container,
      width: container.clientWidth || 1920,
      height: container.clientHeight || 1080,
    })

    this.bgLayer = new Konva.Layer({ listening: false })
    this.mainLayer = new Konva.Layer()
    this.stage.add(this.bgLayer, this.mainLayer)
  }

  // 子类实现：为节点挂载编辑态或运行态专属事件
  protected abstract onNodeCreated(node: Konva.Shape, schema: NodeSchema): void

  public loadSchema(schema: CanvasSchema) {
    this.clearScene()
    this.canvasWidth = schema.width
    this.canvasHeight = schema.height
    this.canvasBackgroundColor = schema.backgroundColor

    const bgRect = new Konva.Rect({
      x: 0,
      y: 0,
      width: this.canvasWidth,
      height: this.canvasHeight,
      fill: this.canvasBackgroundColor || '#141414',
    })
    this.bgLayer.add(bgRect)

    for (const rawNode of schema.nodes) {
      const nodeSchema = structuredClone(rawNode)
      this.schemaMap.set(nodeSchema.id, nodeSchema)
      this.zOrder.push(nodeSchema.id)

      const konvaNode = this.createKonvaNode(nodeSchema)
      this.konvaNodeMap.set(nodeSchema.id, konvaNode)
      this.mainLayer.add(konvaNode)

      this.onNodeCreated(konvaNode, nodeSchema)
    }

    this.emitDomWidgets()
    this.emitViewport()
  }

  protected createKonvaNode(schema: NodeSchema): Konva.Shape {
    const common = {
      id: schema.id,
      name: schema.name,
      x: schema.x,
      y: schema.y,
      scaleX: schema.scaleX ?? 1,
      scaleY: schema.scaleY ?? 1,
      rotation: schema.rotation ?? 0,
      visible: schema.visible ?? true,
    }

    // DOM 类组件（iframe / echarts / vue）：在 Konva 中生成一个透明代理矩形
    if (isDomNodeType(schema.type)) {
      return new Konva.Rect({
        ...common,
        width: schema.width ?? 400,
        height: schema.height ?? 300,
        fill: 'rgba(255, 255, 255, 0.01)', // 极微弱填充确保能命中点击事件
      })
    }

    switch (schema.type) {
      case 'circle':
        return new Konva.Circle({
          ...common,
          radius: schema.radius ?? 30,
          fill: schema.fill ?? '#1890ff',
        })
      case 'text':
        return new Konva.Text({
          ...common,
          text: schema.text ?? '文本',
          fontSize: schema.fontSize ?? 18,
          fill: schema.fill ?? '#ffffff',
        })
      case 'rect':
      default:
        return new Konva.Rect({
          ...common,
          width: schema.width ?? 100,
          height: schema.height ?? 60,
          fill: schema.fill ?? '#1890ff',
        })
    }
  }

  public setViewport(x: number, y: number, scale: number) {
    this.stage.position({ x, y })
    this.stage.scale({ x: scale, y: scale })
    this.emitViewport()
  }

  protected emitViewport() {
    this.baseCallbacks.onViewportChange?.({
      x: this.stage.x(),
      y: this.stage.y(),
      scale: this.stage.scaleX(),
    })
  }

  protected emitDomWidgets() {
    const widgets: NodeSchema[] = []
    for (const id of this.zOrder) {
      const schema = this.schemaMap.get(id)
      if (schema && isDomNodeType(schema.type)) {
        widgets.push(structuredClone(schema))
      }
    }
    this.baseCallbacks.onDomWidgetsChange?.(widgets)
  }

  protected clearScene() {
    this.bgLayer.destroyChildren()
    this.mainLayer.destroyChildren()
    this.konvaNodeMap.clear()
    this.schemaMap.clear()
    this.zOrder = []
  }

  public destroy() {
    this.clearScene()
    this.stage.destroy()
  }
}
