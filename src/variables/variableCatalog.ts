import {
  createDefaultSimulation,
  createPumpSimulation,
  energy,
  fixed,
  production,
  toggle,
  wave,
} from './simulationRules.ts'
import type { SimulationRule } from './simulationRules.ts'

export type VariableDataType = 'text' | 'number' | 'boolean'

export interface VariableDefinition {
  id: string
  name: string
  path: string
  category: string
  dataType: VariableDataType
  unit: string
  /** 建议显示的小数位数。 */
  decimals?: number
  access: 'read' | 'write' | 'readwrite'
  description: string
  sourceId: string
  address: string
  /** 仿真预览使用的数据。新增内置变量时必须填写。 */
  simulation: SimulationRule
}

const variable = (
  id: string,
  name: string,
  category: string,
  dataType: VariableDataType,
  unit: string,
  description: string,
  simulation: SimulationRule,
  access: VariableDefinition['access'] = 'read',
): VariableDefinition => ({
  id,
  name,
  path: id,
  category,
  dataType,
  unit,
  access,
  description,
  sourceId: 'mock-plc',
  address: id,
  simulation,
})

/** 5 台同类设备，按“设备编号.信号”命名，用于试用“复制到其他设备”。 */
const pumpVariables = [1, 2, 3, 4, 5].flatMap((number) => {
  const id = `pump_0${number}`
  const name = `${number} 号泵`
  const simulation = createPumpSimulation(number * 25)
  return [
    variable(`${id}.run`, `${name}运行`, '水泵', 'boolean', '', `${name}是否正在运行`, simulation.running, 'readwrite'),
    variable(`${id}.fault`, `${name}故障`, '水泵', 'boolean', '', `${name}是否处于故障状态`, simulation.fault),
    variable(`${id}.speed`, `${name}转速`, '水泵', 'number', 'rpm', `${name}电机实时转速`, simulation.speed),
    variable(`${id}.temp`, `${name}温度`, '水泵', 'number', '°C', `${name}电机实时温度`, simulation.temperature),
    variable(`${id}.pressure`, `${name}压力`, '水泵', 'number', 'MPa', `${name}出口实时压力`, simulation.pressure),
  ]
})

export const mockVariables: VariableDefinition[] = [
  variable('device.running', '设备运行状态', '设备状态', 'boolean', '', '设备是否正在运行', toggle(15), 'readwrite'),
  variable('device.fault', '设备故障状态', '设备状态', 'boolean', '', '设备当前是否处于故障状态', toggle(5, 15)),
  variable('device.mode', '设备运行模式', '设备状态', 'text', '', '手动、自动或维护模式', fixed('自动'), 'readwrite'),
  variable('device.speed', '设备转速', '设备状态', 'number', 'rpm', '主轴或电机实时转速', wave(1200, 1500)),
  variable('device.load', '设备负载', '设备状态', 'number', '%', '设备当前负载百分比', wave(40, 85, 45)),
  variable('production.count', '生产数量', '生产数据', 'number', '件', '当前累计生产数量', production.count),
  variable('production.qualified', '合格数量', '生产数据', 'number', '件', '当前累计合格品数量', production.qualified),
  variable('production.defective', '不良数量', '生产数据', 'number', '件', '当前累计不良品数量', production.defective),
  variable('production.rate', '产品合格率', '生产数据', 'number', '%', '合格品占生产总数的比例', production.rate),
  variable('production.target', '生产目标', '生产数据', 'number', '件', '当前工单目标产量', fixed(4000), 'readwrite'),
  variable('process.temperature', '工艺温度', '工艺参数', 'number', '°C', '关键工艺区域实时温度', wave(20, 80), 'readwrite'),
  variable('process.pressure', '工艺压力', '工艺参数', 'number', 'MPa', '关键管路实时压力', wave(0.2, 0.8, 50), 'readwrite'),
  variable('process.flow', '工艺流量', '工艺参数', 'number', 'L/min', '关键管路瞬时流量', wave(50, 150, 40), 'readwrite'),
  variable('process.level', '液位', '工艺参数', 'number', '%', '储罐或槽体液位百分比', wave(10, 90, 120)),
  variable('process.vibration', '振动速度', '工艺参数', 'number', 'mm/s', '关键旋转设备振动速度', wave(0.5, 6, 35)),
  variable('environment.temperature', '环境温度', '环境与能耗', 'number', '°C', '生产区域环境温度', wave(18, 28, 300)),
  variable('environment.humidity', '环境湿度', '环境与能耗', 'number', '%RH', '生产区域相对湿度', wave(40, 65, 240)),
  variable('energy.voltage', '实时电压', '环境与能耗', 'number', 'V', '供电回路实时电压', energy.voltage),
  variable('energy.current', '实时电流', '环境与能耗', 'number', 'A', '供电回路实时电流', energy.current),
  variable('energy.power', '实时功率', '环境与能耗', 'number', 'kW', '设备或回路当前有功功率', energy.power),
  ...pumpVariables,
]

export interface RemoteVariableDefinition {
  id: string
  name?: string
  path?: string
  dataType?: string
  unit?: string
  decimals?: number
  access?: string
  description?: string
  sourceId?: string
  address?: string
}

export const resolveVariableCatalog = (
  remoteVariables: RemoteVariableDefinition[],
): VariableDefinition[] => {
  if (!remoteVariables.length) return mockVariables

  return remoteVariables.map((item) => {
    const dataType =
      item.dataType === 'number' || item.dataType === 'boolean' ? item.dataType : 'text'
    const unit = item.unit ?? ''
    return {
      id: item.id,
      name: item.name || item.id,
      path: item.path || item.id,
      category: item.path?.split('.')[0] || '远程变量',
      dataType,
      unit,
      decimals: item.decimals,
      access: item.access === 'write' || item.access === 'readwrite' ? item.access : 'read',
      description: item.description || item.name || item.id,
      sourceId: item.sourceId ?? '',
      address: item.address || item.id,
      simulation: createDefaultSimulation({ id: item.id, dataType, unit }),
    }
  })
}

export const filterVariables = (variables: VariableDefinition[], query: string) => {
  const keyword = query.trim().toLocaleLowerCase()
  if (!keyword) return variables

  return variables.filter((item) =>
    [item.id, item.name, item.path, item.category, item.description, item.unit]
      .join(' ')
      .toLocaleLowerCase()
      .includes(keyword),
  )
}

export const groupVariables = (variables: VariableDefinition[]) => {
  const groups = new Map<string, VariableDefinition[]>()
  for (const item of variables) {
    const list = groups.get(item.category) ?? []
    list.push(item)
    groups.set(item.category, list)
  }
  return [...groups].map(([category, items]) => ({ category, items }))
}

export interface CatalogStatus {
  /** 列表不可用的原因和说明，正常时为空。 */
  notice: string
  /** 示例变量只在没有配置列表地址时可选，否则容易误绑到正式画面。 */
  showExamples: boolean
  canRetry: boolean
}

export const getCatalogStatus = ({
  isConfigured,
  hasRemoteTags,
  isLoading,
  loadError,
}: {
  isConfigured: boolean
  hasRemoteTags: boolean
  isLoading: boolean
  loadError: string
}): CatalogStatus => {
  if (hasRemoteTags) return { notice: '', showExamples: false, canRetry: false }
  if (!isConfigured) {
    return {
      notice: '未配置 Tag 列表接口。以下是示例变量，不是现场变量，只能用于仿真预览',
      showExamples: true,
      canRetry: false,
    }
  }
  if (isLoading) return { notice: 'Tag 列表正在加载', showExamples: false, canRetry: false }
  return { notice: loadError || 'Tag 列表为空', showExamples: false, canRetry: true }
}

/** 含 ${$dev} 等画面参数的变量，打开画面时才能确定。公式中解析为 $dev.temp 的形式。 */
const hasParameter = (tagId: string) => tagId.includes('${') || tagId.startsWith('$')

/** 现场列表中没有的变量。没有读取到列表时无法判断，返回空数组。 */
export const findUnlistedTagIds = (tagIds: string[], listedTags: Array<{ id: string }>) => {
  if (!listedTags.length) return []
  const listedIds = new Set(listedTags.map(({ id }) => id))
  return [...new Set(tagIds)].filter((id) => id && !hasParameter(id) && !listedIds.has(id))
}
