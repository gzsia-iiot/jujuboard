export type VariableDataType = 'text' | 'number' | 'boolean'

export interface VariableDefinition {
  id: string
  name: string
  path: string
  category: string
  dataType: VariableDataType
  unit: string
  access: 'read' | 'write' | 'readwrite'
  description: string
  sourceId: string
  address: string
}

const variable = (
  id: string,
  name: string,
  category: string,
  dataType: VariableDataType,
  unit: string,
  description: string,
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
})

export const mockVariables: VariableDefinition[] = [
  variable('device.running', '设备运行状态', '设备状态', 'boolean', '', '设备是否正在运行', 'readwrite'),
  variable('device.fault', '设备故障状态', '设备状态', 'boolean', '', '设备当前是否处于故障状态'),
  variable('device.mode', '设备运行模式', '设备状态', 'text', '', '手动、自动或维护模式', 'readwrite'),
  variable('device.speed', '设备转速', '设备状态', 'number', 'rpm', '主轴或电机实时转速'),
  variable('device.load', '设备负载', '设备状态', 'number', '%', '设备当前负载百分比'),
  variable('production.count', '生产数量', '生产数据', 'number', '件', '当前累计生产数量'),
  variable('production.qualified', '合格数量', '生产数据', 'number', '件', '当前累计合格品数量'),
  variable('production.defective', '不良数量', '生产数据', 'number', '件', '当前累计不良品数量'),
  variable('production.rate', '产品合格率', '生产数据', 'number', '%', '合格品占生产总数的比例'),
  variable('production.target', '生产目标', '生产数据', 'number', '件', '当前工单目标产量', 'readwrite'),
  variable('process.temperature', '工艺温度', '工艺参数', 'number', '°C', '关键工艺区域实时温度', 'readwrite'),
  variable('process.pressure', '工艺压力', '工艺参数', 'number', 'MPa', '关键管路实时压力', 'readwrite'),
  variable('process.flow', '工艺流量', '工艺参数', 'number', 'L/min', '关键管路瞬时流量', 'readwrite'),
  variable('process.level', '液位', '工艺参数', 'number', '%', '储罐或槽体液位百分比'),
  variable('process.vibration', '振动速度', '工艺参数', 'number', 'mm/s', '关键旋转设备振动速度'),
  variable('environment.temperature', '环境温度', '环境与能耗', 'number', '°C', '生产区域环境温度'),
  variable('environment.humidity', '环境湿度', '环境与能耗', 'number', '%RH', '生产区域相对湿度'),
  variable('energy.voltage', '实时电压', '环境与能耗', 'number', 'V', '供电回路实时电压'),
  variable('energy.current', '实时电流', '环境与能耗', 'number', 'A', '供电回路实时电流'),
  variable('energy.power', '实时功率', '环境与能耗', 'number', 'kW', '设备或回路当前有功功率'),
]

export interface RemoteVariableDefinition {
  id: string
  name?: string
  path?: string
  dataType?: string
  unit?: string
  access?: string
  description?: string
  sourceId?: string
  address?: string
}

export const resolveVariableCatalog = (
  remoteVariables: RemoteVariableDefinition[],
): VariableDefinition[] => {
  if (!remoteVariables.length) return mockVariables

  return remoteVariables.map((item) => ({
    id: item.id,
    name: item.name || item.id,
    path: item.path || item.id,
    category: item.path?.split('.')[0] || '远程变量',
    dataType: item.dataType === 'number' || item.dataType === 'boolean' ? item.dataType : 'text',
    unit: item.unit ?? '',
    access: item.access === 'write' || item.access === 'readwrite' ? item.access : 'read',
    description: item.description || item.name || item.id,
    sourceId: item.sourceId ?? '',
    address: item.address || item.id,
  }))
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
