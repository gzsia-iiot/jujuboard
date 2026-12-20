import { flattenBoardNodes } from '../core/nodeTree.ts'
import { getCachedTemplate } from '../core/templates/templateCache.ts'
import { TEMPLATE_COMPONENT, TITLE_PARAM } from '../core/templates/templateComponent.ts'
import type { BoardNode, NodeAction } from '../core/types.ts'

export interface DeviceUsage {
  device: string
  /** 用到的信号，例如 temp、run。 */
  signals: string[]
  count: number
}

/** 复制出的一台设备，label 是画面上显示的名称，例如“2 号泵”。 */
export interface DeviceTarget {
  device: string
  label: string
}

const TEXT_KEYS = ['name', 'text', 'label', 'title', 'modalTitle'] as const

/** 变量按“设备编号.信号”命名，最后一个点之前是设备。不符合规则或含有参数时返回 null。 */
export const splitTagId = (tagId: string) => {
  const index = tagId.lastIndexOf('.')
  if (index <= 0 || index === tagId.length - 1 || tagId.includes('${')) return null
  return { device: tagId.slice(0, index), signal: tagId.slice(index + 1) }
}

type Mapper = (value: string) => string

const mapStrings = (value: unknown, map: Mapper): unknown => {
  if (typeof value === 'string') return map(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, map))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, map)]))
  }
  return value
}

const mapFormula = (formula: string, mapTag: Mapper) =>
  formula.replace(/\$\{([^}]+)\}/g, (_, tagId: string) => `\${${mapTag(tagId.trim())}}`)

interface NodeMappers {
  tag: Mapper
  /** 参数等可能是设备名，也可能是完整的变量。 */
  value: Mapper
  text: Mapper
}

const mapAction = (action: NodeAction, { tag, value, text }: NodeMappers): NodeAction => {
  if (action.type === 'send-command') {
    return {
      ...action,
      tagId: tag(action.tagId),
      ...(typeof action.value === 'string' ? { value: value(action.value) } : {}),
      ...(action.extraPayload
        ? { extraPayload: mapStrings(action.extraPayload, value) as Record<string, unknown> }
        : {}),
    }
  }
  const params = action.params
    ? { params: mapStrings(action.params, value) as Record<string, string> }
    : {}
  // 每台设备各有一个画面时，不能仍然打开原来那台的。
  return action.type === 'navigate-screen'
    ? { ...action, ...params, targetScreenId: text(action.targetScreenId) }
    : { ...action, ...params }
}

const mapNode = (node: BoardNode, mappers: NodeMappers): BoardNode => {
  const { tag, value, text } = mappers
  const next: BoardNode = { ...node }
  for (const key of TEXT_KEYS) {
    if (typeof node[key] === 'string') next[key] = text(node[key])
  }
  // 只有 Iframe 和弹窗的地址与设备有关，图片的地址不能改。
  if (node.sourceKind !== undefined) {
    for (const key of ['screenId', 'url']) {
      if (typeof node[key] === 'string') next[key] = text(node[key])
    }
  }
  if (Array.isArray(node.dataBinding)) {
    // 切换方式后，原来的变量或公式还留在规则中。也要替换，但不算用到的变量。
    next.dataBinding = node.dataBinding.map((rule) => {
      const isFormula = rule.mode === 'expression'
      return {
        ...rule,
        ...(rule.tagId ? { tagId: (isFormula ? value : tag)(rule.tagId) } : {}),
        ...(rule.expression
          ? { expression: mapFormula(rule.expression, isFormula ? tag : value) }
          : {}),
      }
    })
  }
  if (node.events) {
    next.events = node.events.map((event) => ({
      ...event,
      steps: event.steps.map((step) => mapAction(step, mappers)),
    }))
  }
  if (node.contextVars) {
    // 引用模板的设备，标题也在参数中。
    const map = node.component === TEMPLATE_COMPONENT ? text : value
    next.contextVars = mapStrings(node.contextVars, map) as Record<string, string>
  }
  if (node.children) next.children = node.children.map((child) => mapNode(child, mappers))
  return next
}

/** 引用模板的设备必须有的变量。没有模板时返回空数组。 */
const getTemplateTagIds = ({ component, templateId, contextVars = {} }: BoardNode) => {
  if (component !== TEMPLATE_COMPONENT) return []
  const { params = [], signals = [] } = getCachedTemplate(String(templateId)) ?? {}
  return params
    .filter(({ name, type }) => type === 'device' && contextVars[name]?.trim())
    .flatMap(({ name }) =>
      signals
        .filter(({ required }) => required)
        .map((signal) => `${contextVars[name]!.trim()}.${signal.name}`),
    )
}

/** 图元用到的全部变量，按出现的次数返回，包含重复的。 */
const collectTagIds = (nodes: BoardNode[]) => {
  const tagIds: string[] = []
  const keep: Mapper = (value) => value
  const tag: Mapper = (tagId) => {
    const text = tagId.trim()
    if (text) tagIds.push(text)
    return tagId
  }
  nodes.forEach((node) => mapNode(node, { tag, value: keep, text: keep }))
  return [...tagIds, ...nodes.flatMap(flattenBoardNodes).flatMap(getTemplateTagIds)]
}

export const getUsedTagIds = (nodes: BoardNode[]) => [...new Set(collectTagIds(nodes))]

/** 图元用到的设备，用得最多的排在前面。 */
export const findDevices = (nodes: BoardNode[]): DeviceUsage[] => {
  const devices = new Map<string, DeviceUsage>()
  for (const tagId of collectTagIds(nodes)) {
    const tag = splitTagId(tagId)
    if (!tag) continue
    const usage = devices.get(tag.device) ?? { device: tag.device, signals: [], count: 0 }
    usage.count += 1
    if (!usage.signals.includes(tag.signal)) usage.signals.push(tag.signal)
    devices.set(tag.device, usage)
  }
  return [...devices.values()].sort((left, right) => right.count - left.count)
}

/** 变量列表中具有全部所需信号的其他设备。 */
export const findSimilarDevices = (tagIds: string[], { device, signals }: DeviceUsage) => {
  const signalsByDevice = new Map<string, Set<string>>()
  for (const tagId of tagIds) {
    const tag = splitTagId(tagId)
    if (!tag) continue
    const found = signalsByDevice.get(tag.device) ?? new Set()
    signalsByDevice.set(tag.device, found.add(tag.signal))
  }
  return [...signalsByDevice]
    .filter(([name, found]) => name !== device && signals.every((signal) => found.has(signal)))
    .map(([name]) => name)
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
}

export const replaceTagDevice = (tagId: string, from: string, to: string) => {
  const tag = splitTagId(tagId.trim())
  return tag?.device === from ? `${to}.${tag.signal}` : tagId
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 把图元中的一台设备换成另一台。共用变量和编号相近的设备（pump_1 与 pump_10）不变。 */
export const replaceDevice = (
  node: BoardNode,
  source: DeviceTarget,
  target: DeviceTarget,
): BoardNode => {
  const tag: Mapper = (tagId) => replaceTagDevice(tagId, source.device, target.device)
  const sourceLabel = source.label.trim()
  // 一次替换完，避免刚换好的设备名又被当作显示名称替换。
  const words = new Map([
    [source.device, target.device],
    ...(sourceLabel ? [[sourceLabel, target.label.trim() || target.device] as const] : []),
  ])
  const pattern = new RegExp(
    `(?<![A-Za-z0-9_.])(?:${[...words.keys()]
      .sort((left, right) => right.length - left.length)
      .map(escapeRegExp)
      .join('|')})(?![A-Za-z0-9_])`,
    'g',
  )
  return mapNode(structuredClone(node), {
    tag,
    value: (value) => (value === source.device ? target.device : tag(value)),
    text: (text) => text.replace(pattern, (word) => words.get(word)!),
  })
}

const getLastNumber = (text: string) => text.match(/\d+(?=\D*$)/)?.[0]

/** 按编号推算名称：pump_01 叫“1 号泵”时，pump_02 叫“2 号泵”。推算不出时返回空字符串。 */
export const deriveDeviceLabel = (label: string, from: string, to: string) => {
  const fromNumber = getLastNumber(from)
  const toNumber = getLastNumber(to)
  if (!fromNumber || !toNumber) return ''
  let found = false
  const next = label.replace(/\d+/g, (digits) => {
    if (found || Number(digits) !== Number(fromNumber)) return digits
    found = true
    return digits.startsWith('0')
      ? String(Number(toNumber)).padStart(digits.length, '0')
      : String(Number(toNumber))
  })
  return found ? next : ''
}

export const getCommonPrefix = (left: string, right: string) => {
  let length = 0
  while (length < left.length && left[length] === right[length]) length += 1
  return left.slice(0, length).trim()
}

/**
 * 画面上显示的设备名称，取编号与设备相同的文字，找不到时返回空字符串。
 * 有“1 号泵温度”和“1 号泵压力”时取共同的开头“1 号泵”，否则只能替换其中一个。
 */
export const findDeviceLabel = (nodes: BoardNode[], device: string) => {
  const texts = nodes
    .flatMap(flattenBoardNodes)
    .flatMap((node) => [node.text, node.label, node.title, node.contextVars?.[TITLE_PARAM]])
    .filter((text): text is string => typeof text === 'string' && !text.includes('{'))
  const isLabel = (text: string) => deriveDeviceLabel(text, device, device) !== ''
  const [first = '', ...others] = texts.map((text) => text.trim()).filter(isLabel)
  return others.reduce((label, text) => {
    const prefix = getCommonPrefix(label, text)
    // 只剩编号时会误改其他数字。
    return isLabel(prefix) && /\D/.test(prefix) ? prefix : label
  }, first)
}

/** 手动填写的设备名有问题时返回原因。 */
export const getDeviceNameProblem = (device: string) =>
  /[\s,+#/${}]/.test(device) || device.startsWith('.') || device.endsWith('.')
    ? `设备名“${device}”不能包含空格、逗号和 + # / $ { }，也不能以点开头或结尾`
    : ''
