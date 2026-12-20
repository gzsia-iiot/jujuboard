import { replaceDevice } from '../../utils/deviceReplace.ts'
import type { DeviceTarget } from '../../utils/deviceReplace.ts'
import { BOARD_DOCUMENT_VERSION } from '../../utils/boardDocuments.ts'
import { getComponentDefinition } from '../components/registry.ts'
import { moveBoardNode } from '../nodeTree.ts'
import type { BoardNode, CanvasRect } from '../types.ts'
import { parseDeviceTemplate } from './deviceTemplate.ts'
import type { DeviceTemplate, TemplateSignal } from './deviceTemplate.ts'
import { DEVICE_PARAM, TEMPLATE_COMPONENT, TITLE_PARAM } from './templateComponent.ts'

const DEVICE = `\${${DEVICE_PARAM}}`
const TITLE = `\${${TITLE_PARAM}}`

/** 公式中的变量替换后会变成 ${${$dev}.temp}，需要合并成 ${$dev.temp}。 */
const fixFormula = (formula: string) =>
  formula.replaceAll(`\${${DEVICE}.`, `\${${DEVICE_PARAM}.`)

const cleanNode = (node: BoardNode): BoardNode => ({
  ...node,
  // 设备名称会加在图元名称前面，这里不用重复。
  name: node.name.replaceAll(TITLE, '').replaceAll(DEVICE, '').trim() ||
    (getComponentDefinition(node.component)?.elements?.[0]?.name ?? node.component),
  locked: false,
  ...(Array.isArray(node.dataBinding)
    ? {
        dataBinding: node.dataBinding.map((rule) =>
          rule.expression ? { ...rule, expression: fixFormula(rule.expression) } : rule,
        ),
      }
    : {}),
  ...(node.children ? { children: node.children.map(cleanNode) } : {}),
})

export interface TemplateSource {
  id: string
  name: string
  nodes: BoardNode[]
  bounds: CanvasRect
  /** label 为空时不产生标题参数。 */
  device: DeviceTarget
  signals: TemplateSignal[]
}

/** 把配好的一台设备变成模板：设备名和标题换成参数，坐标以左上角为原点。 */
export const createTemplate = ({
  id,
  name,
  nodes,
  bounds,
  device,
  signals,
}: TemplateSource): DeviceTemplate =>
  parseDeviceTemplate({
    version: BOARD_DOCUMENT_VERSION,
    id,
    name,
    width: Math.max(1, Math.ceil(bounds.width)),
    height: Math.max(1, Math.ceil(bounds.height)),
    params: [
      { name: DEVICE_PARAM, label: '设备名', type: 'device' },
      ...(device.label.trim()
        ? [{ name: TITLE_PARAM, label: '标题', type: 'text', defaultValue: name }]
        : []),
    ],
    signals,
    nodes: nodes.map((node) =>
      cleanNode(
        moveBoardNode(replaceDevice(node, device, { device: DEVICE, label: TITLE }), {
          x: -bounds.x,
          y: -bounds.y,
        }),
      ),
    ),
  })

/** 设备显示的名称：优先用标题，其次是设备名。 */
export const getDeviceTitle = (contextVars: Record<string, string> = {}) =>
  contextVars[TITLE_PARAM]?.trim() || contextVars[DEVICE_PARAM]?.trim() || ''

export const createTemplateNode = (
  template: DeviceTemplate,
  contextVars: Record<string, string>,
  id: string,
): BoardNode => ({
  id,
  name: getDeviceTitle(contextVars) || template.name,
  component: TEMPLATE_COMPONENT,
  templateId: template.id,
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
  locked: false,
  contextVars: { ...contextVars },
  properties: { visible: true },
})
