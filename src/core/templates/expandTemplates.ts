import {
  isUnresolvedVariable,
  resolveBindingVariables,
  resolveExpressionVariables,
} from '../bindings/BindingCompiler.ts'
import { isLinked, mapConnectorLinks } from '../connectorLinks.ts'
import { flattenBoardNodes } from '../nodeTree.ts'
import { toNumber } from '../renderers/utils.ts'
import type { BoardDocument, BoardNode, NodeAction } from '../types.ts'
import type { DeviceTemplate, TemplateParam } from './deviceTemplate.ts'
import { TEMPLATE_COMPONENT, TITLE_PARAM } from './templateComponent.ts'

/**
 * 没有填写的参数。变量名不能含有点，所以它永远不会被替换，使用它的数据和命令都不可用；
 * 不能直接省略，否则会用到画面的同名参数，把命令发给另一台设备。
 */
const MISSING_VALUE = '${$.}'

export interface TemplateProblem {
  nodeId: string
  nodeName: string
  message: string
}

export const getTemplateId = (node: BoardNode) =>
  typeof node.templateId === 'string' ? node.templateId : ''

/** 画面用到的模板，不重复。 */
export const getUsedTemplateIds = ({ nodes }: Pick<BoardDocument, 'nodes'>) => [
  ...new Set(
    nodes
      .flatMap(flattenBoardNodes)
      .filter(({ component }) => component === TEMPLATE_COMPONENT)
      .map(getTemplateId)
      .filter(Boolean),
  ),
]

/** 这台设备的全部参数，missing 是必须填写但没有填写的参数的显示名称。 */
const resolveParams = (
  { params }: DeviceTemplate,
  contextVars: Record<string, string> = {},
  getMissingValue: (param: TemplateParam) => string = () => MISSING_VALUE,
) => {
  const values: Record<string, string> = { ...contextVars }
  const missing: string[] = []
  for (const param of params) {
    const { name, label, type, defaultValue } = param
    const value = String(values[name] ?? '').trim() || defaultValue
    // 标题等文字的默认值可以为空，设备和变量不行。
    if (value || (value === '' && type === 'text')) {
      values[name] = value
    } else {
      values[name] = getMissingValue(param)
      missing.push(label)
    }
  }
  return { values, missing }
}

/** Iframe 和弹窗的画面标识和地址不支持变量，展开时换成实际值。图片的地址与设备无关。 */
const resolveSource = (node: BoardNode, params: Record<string, string>) =>
  node.sourceKind === undefined
    ? {}
    : Object.fromEntries(
        ['screenId', 'url']
          .filter((key) => typeof node[key] === 'string')
          .map((key) => [key, resolveBindingVariables(node[key] as string, params)]),
      )

/** 图元名称前面显示的设备名称。标题改了但图元名称没改时，也不能显示成另一台设备。 */
const getDeviceLabel = ({ name, contextVars }: BoardNode) =>
  contextVars?.[TITLE_PARAM]?.trim() || name

/** 把一台设备展开成普通图元。标识由设备和模板中的标识组成，每次展开都相同。 */
const expandDevice = (device: BoardNode, template: DeviceTemplate, params: Record<string, string>) => {
  // 只支持等比例缩放，否则倾斜的图元会变形。
  const scale = toNumber(device.scaleX, 1) > 0 ? toNumber(device.scaleX, 1) : 1
  const ids = new Set(template.nodes.flatMap(flattenBoardNodes).map(({ id }) => id))
  const toId = (id: string) => `${device.id}/${id}`
  const retarget = (action: NodeAction): NodeAction =>
    action.type === 'open-modal' && ids.has(action.targetNodeId)
      ? { ...action, targetNodeId: toId(action.targetNodeId) }
      : action

  const expandNode = (node: BoardNode, isRoot: boolean): BoardNode => {
    const ownVars = Object.entries(node.contextVars ?? {}).map(([name, value]) => [
      name,
      resolveBindingVariables(value, params),
    ])
    return {
      ...structuredClone(node),
      id: toId(node.id),
      // 确认下发命令时，要能看出是哪一台设备。
      name: `${getDeviceLabel(device)} / ${node.name}`,
      x: device.x + node.x * scale,
      y: device.y + node.y * scale,
      scaleX: toNumber(node.scaleX, 1) * scale,
      scaleY: toNumber(node.scaleY, 1) * scale,
      opacity: toNumber(node.opacity, 1) * toNumber(device.opacity, 1),
      ...resolveSource(node, params),
      ...(node.groupId ? { groupId: toId(node.groupId) } : {}),
      ...(isLinked(node)
        ? mapConnectorLinks(node, (link) =>
            ids.has(link.nodeId) ? { ...link, nodeId: toId(link.nodeId) } : undefined,
          )
        : {}),
      ...(node.events
        ? { events: node.events.map((event) => ({ ...event, steps: event.steps.map(retarget) })) }
        : {}),
      contextVars: { ...(isRoot ? params : {}), ...Object.fromEntries(ownVars) },
      ...(node.children
        ? { children: node.children.map((child) => expandNode(child, false)) }
        : {}),
    }
  }
  return template.nodes.map((node) => expandNode(node, true))
}

/**
 * 打开画面时把引用的设备展开成普通图元，运行引擎不需要知道模板。
 * 没有读取到模板的设备原样保留，显示为占位框，不影响其他图元。
 */
export const expandTemplates = (
  document: BoardDocument,
  templates: ReadonlyMap<string, DeviceTemplate>,
) => {
  const problems: TemplateProblem[] = []

  const expandNode = (node: BoardNode): BoardNode[] => {
    if (node.component !== TEMPLATE_COMPONENT) {
      return [node.children ? { ...node, children: node.children.flatMap(expandNode) } : node]
    }
    // 模板中的图元没有共同的父图元，隐藏的设备直接不展开。
    if (node.properties.visible === false) return []
    const addProblem = (message: string) =>
      problems.push({ nodeId: node.id, nodeName: getDeviceLabel(node), message })
    const template = templates.get(getTemplateId(node))
    if (!template) {
      // 读取失败的原因由调用者提示，同一个模板只提示一次。
      if (!getTemplateId(node)) addProblem('没有选择设备模板')
      // 编辑器可能缓存了这个模板，去掉标识才不会画成看似正常的设备。
      return [{ ...node, templateId: '' }]
    }
    const { values, missing } = resolveParams(template, node.contextVars)
    if (missing.length) addProblem(`没有填写${missing.join('、')}`)
    return expandDevice(node, template, values)
  }

  return { document: { ...document, nodes: document.nodes.flatMap(expandNode) }, problems }
}

const TEXT_KEYS = ['text', 'label', 'title', 'modalTitle']

const mapStrings = (value: unknown, map: (text: string) => string): unknown => {
  if (typeof value === 'string') return map(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, map))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, map)]))
  }
  return value
}

/** 把图元中的参数换成实际值。值中还有画面参数的不能替换，仍作为变量保留。 */
const fillParams = (node: BoardNode, params: Record<string, string>): BoardNode => {
  const all = { ...params, ...node.contextVars }
  const entries = Object.entries(all)
  const values = Object.fromEntries(entries.filter(([, value]) => !isUnresolvedVariable(value)))
  const rest = Object.fromEntries(entries.filter(([, value]) => isUnresolvedVariable(value)))
  const fill = (text: string) => resolveBindingVariables(text, values)
  const { contextVars: _contextVars, ...next } = node
  return {
    ...next,
    ...Object.fromEntries(
      TEXT_KEYS.filter((key) => typeof node[key] === 'string').map((key) => [
        key,
        fill(node[key] as string),
      ]),
    ),
    ...(Array.isArray(node.dataBinding)
      ? {
          dataBinding: node.dataBinding.map((rule) => ({
            ...rule,
            ...(rule.tagId ? { tagId: fill(rule.tagId) } : {}),
            ...(rule.expression
              ? { expression: resolveExpressionVariables(rule.expression, values) }
              : {}),
          })),
        }
      : {}),
    ...(node.events ? { events: mapStrings(node.events, fill) as BoardNode['events'] } : {}),
    ...(Object.keys(rest).length ? { contextVars: rest } : {}),
    ...(node.children ? { children: node.children.map((child) => fillParams(child, all)) } : {}),
  }
}

/**
 * 解除关联：变成普通图元，参数换成实际值，外观和位置不变。
 * 有必填的参数没有填写时抛出原因，否则图元会用到画面的同名参数。
 */
export const detachDevice = (device: BoardNode, template: DeviceTemplate): BoardNode[] => {
  const { values, missing } = resolveParams(template, device.contextVars)
  if (missing.length) {
    throw new Error(`${getDeviceLabel(device)}没有填写${missing.join('、')}，请先填写`)
  }
  return expandDevice(device, template, values).map((node) => ({
    ...fillParams(node, {}),
    // 仍然可以一起选中和移动。
    groupId: device.id,
    properties: {
      ...node.properties,
      visible: node.properties.visible && device.properties.visible,
    },
  }))
}

const PREVIEW_TEXT_KEYS = ['text', 'label', 'title']

/** 编辑器和缩略图中显示的图元，坐标以模板的左上角为原点。没有填写的参数显示为参数的名称。 */
export const getPreviewNodes = (template: DeviceTemplate, contextVars: Record<string, string>) => {
  const { values } = resolveParams(template, contextVars, ({ label }) => label)
  const device: BoardNode = {
    id: 'preview',
    name: template.name,
    component: TEMPLATE_COMPONENT,
    x: 0,
    y: 0,
    properties: { visible: true },
  }
  return expandDevice(device, template, values)
    .flatMap(flattenBoardNodes)
    .map((node): BoardNode => {
      const vars = { ...values, ...node.contextVars }
      const texts = PREVIEW_TEXT_KEYS.filter((key) => typeof node[key] === 'string').map((key) => [
        key,
        resolveBindingVariables(node[key] as string, vars),
      ])
      return {
        ...node,
        ...Object.fromEntries(texts),
        // 变量图元在编辑器中显示变量编号。
        ...(Array.isArray(node.dataBinding)
          ? {
              dataBinding: node.dataBinding.map((rule) =>
                rule.tagId ? { ...rule, tagId: resolveBindingVariables(rule.tagId, vars) } : rule,
              ),
            }
          : {}),
      }
    })
}
