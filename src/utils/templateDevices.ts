import type { DeviceTemplate } from '../core/templates/deviceTemplate.ts'
import { TEMPLATE_COMPONENT } from '../core/templates/templateComponent.ts'
import { flattenBoardNodes } from '../core/nodeTree.ts'
import type { BoardNode } from '../core/types.ts'
import type { VariableDefinition } from '../variables/variableCatalog.ts'
import { findDevices, getCommonPrefix, getDeviceNameProblem, splitTagId } from './deviceReplace.ts'

type NamedVariable = Pick<VariableDefinition, 'id' | 'name'>

/** 设备的中文名称，取它全部变量名称共同的开头，例如“1 号泵”。看不出来时返回空字符串。 */
export const getCatalogDeviceName = (device: string, variables: NamedVariable[]) => {
  const names = variables
    .filter(({ id }) => splitTagId(id)?.device === device)
    .map(({ name }) => name)
  return names.length > 1 ? names.reduce(getCommonPrefix).trim() : ''
}

export interface DeviceCandidate {
  device: string
  /** 缺少的信号的显示名称，都不是必须的。 */
  missing: string[]
}

/** 变量列表中可以使用这个模板的设备：必须的信号都有。 */
export const findTemplateDevices = (
  { signals }: Pick<DeviceTemplate, 'signals'>,
  tagIds: string[],
): DeviceCandidate[] => {
  const listed = new Set(tagIds)
  const devices = new Set(
    tagIds
      .map(splitTagId)
      .filter((tag) => tag && signals.some(({ name }) => name === tag.signal))
      .map((tag) => tag!.device),
  )
  return [...devices]
    .map((device) => ({
      device,
      absent: signals.filter(({ name }) => !listed.has(`${device}.${name}`)),
    }))
    .filter(({ absent }) => absent.every(({ required }) => !required))
    .map(({ device, absent }) => ({ device, missing: absent.map(({ label }) => label) }))
    .sort((left, right) =>
      left.device.localeCompare(right.device, undefined, { numeric: true }),
    )
}

/** 画面中已有的设备，包括引用模板的。 */
export const getScreenDevices = (nodes: BoardNode[], deviceParams: string[]) =>
  new Set([
    ...findDevices(nodes).map(({ device }) => device),
    ...nodes
      .flatMap(flattenBoardNodes)
      .filter(({ component }) => component === TEMPLATE_COMPONENT)
      .flatMap(({ contextVars = {} }) => deviceParams.map((name) => contextVars[name] ?? ''))
      .filter(Boolean),
  ])

/** 参数还不能使用的原因，没有问题时返回空字符串。 */
export const getParamsProblem = (
  { params }: Pick<DeviceTemplate, 'params'>,
  contextVars: Record<string, string>,
) => {
  for (const { name, label, type, defaultValue } of params) {
    const value = contextVars[name]?.trim() || defaultValue
    if (!value && !(value === '' && type === 'text')) return `请填写${label}`
    // 可以使用画面参数，例如 ${$line}_pump。
    const problem =
      type === 'device' ? getDeviceNameProblem(value!.replace(/\$\{\$[^}]+\}/g, 'x')) : ''
    if (problem) return problem
  }
  return ''
}
