import type { VariableDataType } from '../../variables/variableCatalog.ts'
import {
  BOARD_DOCUMENT_VERSION,
  BoardDocumentError,
  normalizeBoardDocument,
} from '../../utils/boardDocuments.ts'
import { toParamName } from '../actions/screenParams.ts'
import { flattenBoardNodes } from '../nodeTree.ts'
import type { BoardNode } from '../types.ts'
import { TEMPLATE_COMPONENT } from './templateComponent.ts'

/** device 是变量的前半部分，例如 pump_01；tag 是完整的变量；text 是标题等文字。 */
export type TemplateParamType = 'device' | 'tag' | 'text'

export interface TemplateParam {
  /** 例如 $dev，模板中写作 ${$dev}。 */
  name: string
  label: string
  type: TemplateParamType
  /** 没有默认值时，每台设备都必须填写。 */
  defaultValue?: string
}

export interface TemplateSignal {
  /** 变量的最后一段，例如 temp。 */
  name: string
  label: string
  dataType: VariableDataType
  unit: string
  /** 必须有，缺少时不能使用这个模板。 */
  required: boolean
}

/** 一类设备的图形和配置。画面中只保存引用，模板修改后全部更新。 */
export interface DeviceTemplate {
  /** 图元的格式版本，与画面文档相同。 */
  version: number
  id: string
  name: string
  width: number
  height: number
  params: TemplateParam[]
  signals: TemplateSignal[]
  /** 点击设备时打开的操作面板，空字符串表示没有。 */
  panelScreenId: string
  /** 坐标以模板的左上角为原点。 */
  nodes: BoardNode[]
}

type RawRecord = Record<string, unknown>

const PARAM_TYPES: TemplateParamType[] = ['device', 'tag', 'text']
const DATA_TYPES: VariableDataType[] = ['text', 'number', 'boolean']

const isRecord = (value: unknown): value is RawRecord =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const toText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const parseSize = (value: unknown, label: string) => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  throw new BoardDocumentError(`设备模板的${label}无效`)
}

const parseList = <T extends { name: string }>(
  value: unknown,
  label: string,
  parse: (item: RawRecord) => T,
): T[] => {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new BoardDocumentError(`设备模板的${label}不是数组`)
  const names = new Set<string>()
  return value.map((item) => {
    if (!isRecord(item)) throw new BoardDocumentError(`设备模板的${label}格式不正确`)
    const parsed = parse(item)
    if (names.has(parsed.name)) throw new BoardDocumentError(`${label} ${parsed.name} 重复`)
    names.add(parsed.name)
    return parsed
  })
}

const parseParam = (raw: RawRecord): TemplateParam => {
  const name = toParamName(toText(raw.name))
  if (!name) throw new BoardDocumentError(`参数名 ${String(raw.name)} 无效`)
  const type = raw.type as TemplateParamType
  if (!PARAM_TYPES.includes(type)) throw new BoardDocumentError(`参数 ${name} 的类型无效`)
  return {
    name,
    label: toText(raw.label) || name.slice(1),
    type,
    ...(typeof raw.defaultValue === 'string' ? { defaultValue: raw.defaultValue.trim() } : {}),
  }
}

const parseSignal = (raw: RawRecord): TemplateSignal => {
  const name = toText(raw.name)
  // 变量最后一个点之后才是信号。
  if (!name || /[\s.,+#/${}]/.test(name)) {
    throw new BoardDocumentError(`信号名 ${String(raw.name)} 无效`)
  }
  const dataType = raw.dataType as VariableDataType
  if (!DATA_TYPES.includes(dataType)) throw new BoardDocumentError(`信号 ${name} 的类型无效`)
  return {
    name,
    label: toText(raw.label) || name,
    dataType,
    unit: toText(raw.unit),
    required: raw.required !== false,
  }
}

/** 检查并整理模板，无法识别时抛出 BoardDocumentError。 */
export const parseDeviceTemplate = (value: unknown): DeviceTemplate => {
  if (!isRecord(value) || !Array.isArray(value.nodes)) {
    throw new BoardDocumentError('内容不是有效的设备模板')
  }
  const id = toText(value.id)
  if (!id) throw new BoardDocumentError('设备模板缺少标识')
  const { nodes } = normalizeBoardDocument({ version: value.version, nodes: value.nodes })
  if (nodes.flatMap(flattenBoardNodes).some(({ component }) => component === TEMPLATE_COMPONENT)) {
    throw new BoardDocumentError('设备模板中不能再放设备模板')
  }
  return {
    version: BOARD_DOCUMENT_VERSION,
    id,
    name: toText(value.name) || id,
    width: parseSize(value.width, '宽度'),
    height: parseSize(value.height, '高度'),
    params: parseList(value.params, '参数', parseParam),
    signals: parseList(value.signals, '信号', parseSignal),
    panelScreenId: toText(value.panelScreenId),
    nodes,
  }
}
