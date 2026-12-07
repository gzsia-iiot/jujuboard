import Konva from 'konva'
import type { BoardNode } from './types.ts'

export type CanvasNode = Konva.Node

export interface NodeRenderer {
  create: (schema: BoardNode) => CanvasNode
  mount?: (node: CanvasNode, schema: BoardNode) => void
  update?: (node: CanvasNode, props: Partial<BoardNode>, schema: BoardNode) => void
  destroy?: (node: CanvasNode) => void
  normalizeTransform?: (node: CanvasNode, schema: BoardNode) => Partial<BoardNode>
}

const DOM_COMPONENTS = new Set([
  'arc-iframe',
  'arc-modal-iframe',
  'arc-numeric-input',
  'dom-echarts',
  'dom-vue',
])
const nodeRenderers = new Map<string, NodeRenderer>()

export function isDomComponent(component: string): boolean {
  return component.startsWith('dom-') || DOM_COMPONENTS.has(component)
}

export function registerNodeRenderer(component: string, renderer: NodeRenderer) {
  const previous = nodeRenderers.get(component)
  nodeRenderers.set(component, renderer)

  return () => {
    if (previous) {
      nodeRenderers.set(component, previous)
    } else {
      nodeRenderers.delete(component)
    }
  }
}

function applyCommonNodeProps(node: CanvasNode, props: Partial<BoardNode>) {
  const { properties, ...attrs } = props
  node.setAttrs(attrs)

  if (properties && 'visible' in properties) {
    node.visible(properties.visible)
  }
}

function createDefaultKonvaNode(schema: BoardNode): CanvasNode {
  const common = {
    id: schema.id,
    name: schema.name,
    component: schema.component,
    x: schema.x,
    y: schema.y,
    scaleX: schema.scaleX ?? 1,
    scaleY: schema.scaleY ?? 1,
    rotation: schema.rotation ?? 0,
    visible: schema.properties.visible,
  }

  // DOM 类组件（iframe / echarts / vue）：在 Konva 中生成一个透明代理矩形
  if (isDomComponent(schema.component)) {
    return new Konva.Rect({
      ...common,
      width: schema.width ?? 400,
      height: schema.height ?? 300,
      fill: 'rgba(255, 255, 255, 0.01)',
    })
  }

  switch (schema.component) {
    case 'konva-circle':
      return new Konva.Circle({
        ...common,
        radius: schema.radius ?? 30,
        fill: schema.fill ?? '#1890ff',
      })
    case 'arc-text':
      return new Konva.Text({
        ...common,
        text: schema.text ?? '文本',
        fontSize: schema.fontSize ?? 18,
        fill: schema.fill ?? '#ffffff',
      })
    case 'konva-rect':
    default:
      return new Konva.Rect({
        ...common,
        width: schema.width ?? 100,
        height: schema.height ?? 60,
        fill: schema.fill ?? '#1890ff',
      })
  }
}

export function createKonvaNode(schema: BoardNode): CanvasNode {
  return nodeRenderers.get(schema.component)?.create(schema) ?? createDefaultKonvaNode(schema)
}

export function mergeBoardNodeView(schema: BoardNode, props: Partial<BoardNode>): BoardNode {
  const merged = { ...schema, ...props }
  for (const key of ['properties', 'bindingValues', 'bindingSnapshots'] as const) {
    const baseValue = schema[key]
    const nextValue = props[key]
    if (typeof baseValue === 'object' && baseValue && typeof nextValue === 'object' && nextValue) {
      merged[key] = { ...baseValue, ...nextValue } as never
    }
  }
  return merged
}

export function updateKonvaNode(
  node: CanvasNode,
  props: Partial<BoardNode>,
  schema?: BoardNode,
) {
  applyCommonNodeProps(node, props)
  const nextSchema = schema ? mergeBoardNodeView(schema, props) : (props as BoardNode)
  nodeRenderers.get(node.getAttr('component'))?.update?.(node, props, nextSchema)
}

export function mountKonvaNode(node: CanvasNode, schema: BoardNode) {
  nodeRenderers.get(schema.component)?.mount?.(node, schema)
}

export function normalizeKonvaNodeTransform(
  node: CanvasNode,
  schema: BoardNode,
): Partial<BoardNode> {
  const renderer = nodeRenderers.get(schema.component)
  if (renderer?.normalizeTransform) {
    return renderer.normalizeTransform(node, schema)
  }

  const isDom = isDomComponent(schema.component)
  return {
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
}

export function destroyKonvaNode(node: CanvasNode) {
  nodeRenderers.get(node.getAttr('component'))?.destroy?.(node)
  node.destroy()
}
