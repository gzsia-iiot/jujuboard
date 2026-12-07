import Konva from 'konva'
import { BaseCanvas, isDomNodeType } from './BaseCanvas.ts'
import type { BaseCallbacks, BindingRule, CanvasSchema, NodeAction, NodeSchema } from './types.ts'

type BindingTarget =
  | { kind: 'konva'; konvaNode: Konva.Node; prop: string; evaluator: (val: any) => any }
  | { kind: 'dom'; nodeId: string; prop: string; evaluator: (val: any) => any }

export interface RuntimeCallbacks extends BaseCallbacks {
  onActionTrigger?: (action: NodeAction, schema: NodeSchema) => void
  // 仅用于把实时数据分发给极少数的 DOM 组件（如 ECharts 曲线/Vue 表格）
  onDomTelemetry?: (updates: Map<string, Record<string, any>>) => void
}

export class RuntimeEngine extends BaseCanvas {
  private callbacks: RuntimeCallbacks

  // 倒排索引：pointId -> 绑定该测点的所有 Konva/DOM 目标
  private bindingIndex = new Map<string, BindingTarget[]>()
  private telemetryCache = new Map<string, any>()
  private dirtyPointIds = new Set<string>()
  private rafId: number | null = null

  constructor(container: HTMLDivElement, callbacks: RuntimeCallbacks = {}) {
    super(container, callbacks)
    this.callbacks = callbacks
  }

  public override loadSchema(schema: CanvasSchema) {
    this.cancelFlush()
    this.bindingIndex.clear()
    super.loadSchema(schema)
    this.compileBindings()
    this.fitToContainer(schema.width, schema.height)
  }

  protected onNodeCreated(node: Konva.Node, schema: NodeSchema) {
    node.draggable(false)
    // 绑定运行态点击业务事件（非 DOM 节点）
    if (!isDomNodeType(schema.type) && schema.events?.onClick) {
      node.on('mouseenter', () => (this.stage.container().style.cursor = 'pointer'))
      node.on('mouseleave', () => (this.stage.container().style.cursor = 'default'))
      node.on('click tap', () => {
        this.callbacks.onActionTrigger?.(schema.events!.onClick!, schema)
      })
    }
  }

  /**
   * 屏幕等比自适应（同时自动同步 DOM 叠加层比例）
   */
  public fitToContainer(designW: number, designH: number) {
    const container = this.stage.container()
    const cw = container.clientWidth || designW
    const ch = container.clientHeight || designH

    const scale = Math.min(cw / designW, ch / designH)
    const offsetX = (cw - designW * scale) / 2
    const offsetY = (ch - designH * scale) / 2

    this.stage.size({ width: cw, height: ch })
    this.setViewport(offsetX, offsetY, scale)
  }

  /**
   * 高频测点推数入口（WebSocket / MQTT 直接调用）
   */
  public pushTelemetry(updates: Record<string, any>) {
    for (const [pointId, value] of Object.entries(updates)) {
      this.telemetryCache.set(pointId, value)
      if (this.bindingIndex.has(pointId)) {
        this.dirtyPointIds.add(pointId)
      }
    }
    if (this.dirtyPointIds.size > 0 && this.rafId === null) {
      this.rafId = requestAnimationFrame(() => this.flushTelemetry())
    }
  }

  private flushTelemetry() {
    this.rafId = null
    const konvaUpdates = new Map<Konva.Node, Record<string, any>>()
    const domUpdates = new Map<string, Record<string, any>>()

    for (const pointId of this.dirtyPointIds) {
      const val = this.telemetryCache.get(pointId)
      const targets = this.bindingIndex.get(pointId)
      if (!targets) continue

      for (const target of targets) {
        const nextVal = target.evaluator(val)
        if (target.kind === 'konva') {
          let attrs = konvaUpdates.get(target.konvaNode)
          if (!attrs) {
            attrs = {}
            konvaUpdates.set(target.konvaNode, attrs)
          }
          attrs[target.prop] = nextVal
        } else {
          let props = domUpdates.get(target.nodeId)
          if (!props) {
            props = {}
            domUpdates.set(target.nodeId, props)
          }
          props[target.prop] = nextVal
        }
      }
    }
    this.dirtyPointIds.clear()

    // 1. 直接更新 Konva 属性（零 Vue 开销）
    for (const [konvaNode, attrs] of konvaUpdates) {
      konvaNode.setAttrs(attrs)
    }

    // 2. 通知极少数的 DOM 组件（如 ECharts）更新数据
    if (domUpdates.size > 0) {
      this.callbacks.onDomTelemetry?.(domUpdates)
    }
  }

  private compileBindings() {
    for (const [id, schema] of this.schemaMap) {
      if (!schema.bindings?.length) continue
      const isDom = isDomNodeType(schema.type)
      const konvaNode = this.konvaNodeMap.get(id)
      if (!isDom && !konvaNode) continue

      for (const rule of schema.bindings) {
        const evaluator = this.createEvaluator(rule)
        const list = this.bindingIndex.get(rule.pointId) ?? []
        if (isDom) {
          list.push({ kind: 'dom', nodeId: id, prop: rule.prop, evaluator })
        } else {
          list.push({ kind: 'konva', konvaNode: konvaNode!, prop: rule.prop, evaluator })
        }
        this.bindingIndex.set(rule.pointId, list)
      }
    }
  }

  private createEvaluator(rule: BindingRule): (val: any) => any {
    if (rule.ruleType === 'template') {
      const tpl = rule.template ?? '{val}'
      return (val) => tpl.replace('{val}', String(val ?? '--'))
    }
    if (rule.ruleType === 'threshold' && rule.thresholds?.length) {
      const sorted = [...rule.thresholds].sort((a, b) => b.min - a.min)
      return (val) => {
        const num = Number(val)
        return sorted.find((t) => num >= t.min)?.value ?? sorted[sorted.length - 1].value
      }
    }
    return (val) => val
  }

  private cancelFlush() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    this.dirtyPointIds.clear()
  }

  public override destroy() {
    this.cancelFlush()
    this.bindingIndex.clear()
    this.telemetryCache.clear()
    super.destroy()
  }
}
