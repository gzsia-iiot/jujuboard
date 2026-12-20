import Konva from 'konva'
import { getComponentDefinition } from './components/registry.ts'
import { templateRenderer } from './renderers/template.ts'
import { unknownRenderer } from './renderers/unknown.ts'
import { TEMPLATE_COMPONENT } from './templates/templateComponent.ts'
import type { BoardNode } from './types.ts'

export type CanvasNode = Konva.Node

export type PortSide = 'top' | 'right' | 'bottom' | 'left'

/** 管道和电线可以连接的位置，使用图元自身的坐标。 */
export interface NodePort {
  id: string
  /** 接口朝向哪一边，自动走线时从这个方向离开设备。 */
  side: PortSide
  x: number
  y: number
}

export interface NodeRenderer {
  create: (schema: BoardNode) => CanvasNode
  mount?: (node: CanvasNode, schema: BoardNode) => void
  update?: (node: CanvasNode, props: Partial<BoardNode>, schema: BoardNode, previous?: BoardNode) => void
  destroy?: (node: CanvasNode) => void
  normalizeTransform?: (node: CanvasNode, schema: BoardNode) => Partial<BoardNode>
  /** 单独选中时可用的缩放控制点，返回 undefined 表示全部可用。 */
  getResizeAnchors?: (node: CanvasNode) => string[] | undefined
  /** 只能等比例缩放，也不能旋转。 */
  keepsRatio?: boolean
  /** 线条的端点和拐点，单独选中时可以拖动、添加和删除。 */
  getEditablePoints?: (node: CanvasNode) => number[] | undefined
  /** 同类线条的端点可以连到它的任意位置，例如三通。 */
  acceptsBranches?: boolean
  /** 管道和电线的端点可以吸附的接口。 */
  getPorts?: (node: CanvasNode) => NodePort[]
}

const getRenderer = (component: string): NodeRenderer | undefined => {
  const definition = getComponentDefinition(component)
  if (definition?.domWidget) return undefined
  // 它要绘制其他图元，放进组件定义会形成加载顺序上的循环。
  if (component === TEMPLATE_COMPONENT) return templateRenderer
  return definition?.renderer ?? unknownRenderer
}

function applyCommonNodeProps(node: CanvasNode, props: Partial<BoardNode>) {
  const { properties, ...attrs } = props
  node.setAttrs(attrs)

  if (properties && 'visible' in properties) {
    node.visible(properties.visible)
  }
}

/** DOM 组件由 CanvasDomHost 显示，画布中放一个透明矩形用于选中和定位。 */
function createDomProxy(schema: BoardNode): CanvasNode {
  return new Konva.Rect({
    id: schema.id,
    name: schema.name,
    component: schema.component,
    x: schema.x,
    y: schema.y,
    width: schema.width ?? 400,
    height: schema.height ?? 300,
    scaleX: schema.scaleX ?? 1,
    scaleY: schema.scaleY ?? 1,
    rotation: schema.rotation ?? 0,
    visible: schema.properties.visible,
    fill: 'rgba(255, 255, 255, 0.01)',
  })
}

export function createKonvaNode(schema: BoardNode): CanvasNode {
  return getRenderer(schema.component)?.create(schema) ?? createDomProxy(schema)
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
  getRenderer(node.getAttr('component'))?.update?.(node, props, nextSchema, schema)
}

export function mountKonvaNode(node: CanvasNode, schema: BoardNode) {
  getRenderer(schema.component)?.mount?.(node, schema)
}

const getScaledSize = (node: CanvasNode, round = (value: number) => value) => ({
  width: Math.max(1, round(node.width() * node.scaleX())),
  height: Math.max(1, round(node.height() * node.scaleY())),
  scaleX: 1,
  scaleY: 1,
})

export function normalizeKonvaNodeTransform(
  node: CanvasNode,
  schema: BoardNode,
): Partial<BoardNode> {
  const renderer = getRenderer(schema.component)
  if (renderer?.normalizeTransform) {
    return renderer.normalizeTransform(node, schema)
  }

  return {
    x: Math.round(node.x()),
    y: Math.round(node.y()),
    rotation: Math.round(node.rotation()),
    ...getScaledSize(node, Math.round),
  }
}

/** 拖动控制点时直接改变宽高，文字、圆角和描边才不会被拉伸。 */
export function resizeKonvaNode(node: CanvasNode, schema: BoardNode) {
  if (getRenderer(schema.component)?.normalizeTransform) return
  updateKonvaNode(node, getScaledSize(node), schema)
}

export function getResizeAnchors(node: CanvasNode) {
  return getRenderer(node.getAttr('component'))?.getResizeAnchors?.(node)
}

export function keepsRatio(node: CanvasNode) {
  return getRenderer(node.getAttr('component'))?.keepsRatio === true
}

export function getEditablePoints(node: CanvasNode) {
  return getRenderer(node.getAttr('component'))?.getEditablePoints?.(node)
}

export function getNodePorts(node: CanvasNode) {
  return getRenderer(node.getAttr('component'))?.getPorts?.(node)
}

export function acceptsBranches(component: string) {
  return getRenderer(component)?.acceptsBranches === true
}

export function destroyKonvaNode(node: CanvasNode) {
  getRenderer(node.getAttr('component'))?.destroy?.(node)
  node.destroy()
}
