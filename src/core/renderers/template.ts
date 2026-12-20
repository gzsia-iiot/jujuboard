import Konva from 'konva'
import { createKonvaNode, destroyKonvaNode, mountKonvaNode } from '../Node.ts'
import type { CanvasNode, NodeRenderer } from '../Node.ts'
import { isDomComponent } from '../components/registry.ts'
import type { DeviceTemplate } from '../templates/deviceTemplate.ts'
import { getPreviewNodes, getTemplateId } from '../templates/expandTemplates.ts'
import { getCachedTemplate } from '../templates/templateCache.ts'
import type { BoardNode } from '../types.ts'
import { unknownRenderer } from './unknown.ts'
import { createHitArea, getRootConfig } from './utils.ts'

const MIN_SCALE = 0.05
const getContent = (node: CanvasNode) => (node as Konva.Group).findOne<Konva.Group>('.template-content')

/** Iframe、弹窗和数值输入是网页元素，不能画在画布中，用方框表示位置。 */
const createDomPlaceholder = (schema: BoardNode) => {
  const node = createKonvaNode(schema) as Konva.Rect
  node.setAttrs({ fill: '#f8fafc', stroke: '#94a3b8', strokeWidth: 1, dash: [4, 3] })
  return node
}

const clearContent = (content: Konva.Group) => [...content.getChildren()].forEach(destroyKonvaNode)

/** 把模板的图形画到容器中，不播放动画，也不连接数据。 */
export const drawTemplate = (
  content: Konva.Group,
  template: DeviceTemplate,
  contextVars: Record<string, string> = {},
) => {
  clearContent(content)
  for (const schema of getPreviewNodes(template, contextVars)) {
    if (isDomComponent(schema.component)) {
      content.add(createDomPlaceholder(schema))
      continue
    }
    const node = createKonvaNode(schema)
    node.setAttr('rendererMode', 'editor')
    content.add(node as Konva.Shape)
    mountKonvaNode(node, schema)
  }
}

/** 编辑器中的一台设备。它是一个整体，不能选中里面的图元；运行画面时会先展开，不使用这里。 */
export const templateRenderer: NodeRenderer = {
  create: (schema) => {
    const template = getCachedTemplate(getTemplateId(schema))
    if (!template) return unknownRenderer.create(schema)
    const { width, height } = template
    const group = new Konva.Group(getRootConfig(schema, width, height))
    group.add(
      createHitArea(width, height),
      new Konva.Group({ name: 'template-content', listening: false }),
    )
    return group
  },
  mount: (node, schema) => {
    const content = getContent(node)
    const template = getCachedTemplate(getTemplateId(schema))
    if (content && template) drawTemplate(content, template, schema.contextVars)
  },
  update: (node, props, schema) => {
    if ('contextVars' in props) templateRenderer.mount!(node, schema)
  },
  destroy: (node) => {
    const content = getContent(node)
    if (content) clearContent(content)
  },
  keepsRatio: true,
  normalizeTransform: (node) => {
    const scale = Math.max(MIN_SCALE, Math.round(Math.abs(node.scaleX()) * 1000) / 1000)
    return {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      rotation: 0,
      scaleX: scale,
      scaleY: scale,
    }
  },
}
