import type {
  BoardDocument,
  BoardNode,
  CanvasState,
  DocumentMeta,
  ThemeSettings,
} from '../core/types.ts'
import { normalizeNodeEvents } from '../core/actions/nodeEvents.ts'

export const BOARD_DOCUMENT_VERSION = 1
const DEFAULT_SCREEN_ID = 'screen-main'
const DEFAULT_DOCUMENT_TITLE = '未命名画面'

export const DEFAULT_CANVAS_STATE: CanvasState = {
  width: 1920,
  height: 1080,
  showGrid: true,
  showRulers: false,
  snapToGrid: false,
  showCanvasInfo: false,
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  canvasBackground: '#ffffff',
  canvasBackgroundImage: '',
  canvasBackgroundImageFit: 'cover',
  defaultFill: '#ffffff',
  defaultStroke: '#1f2937',
  defaultStrokeWidth: 1,
}

/** 文档无法安全读写时抛出，message 可直接展示给用户。 */
export class BoardDocumentError extends Error {
  override name = 'BoardDocumentError'
}

/**
 * - missing：画面不存在
 * - unreadable：画面存在，但内容无法识别
 * - corrupted：全部画面数据都无法识别
 * - exists：标识已被使用
 * - conflict：读取之后画面又被他人保存过
 * - in-use：其他画面还在使用，不能直接删除
 * - rejected：后端拒绝了请求，重试也不会成功
 * - storage：浏览器不能读写
 * - unavailable：断网、超时或后端出错，稍后可能恢复
 */
export type ScreenErrorReason =
  | 'missing'
  | 'unreadable'
  | 'corrupted'
  | 'exists'
  | 'conflict'
  | 'in-use'
  | 'rejected'
  | 'storage'
  | 'unavailable'

export class ScreenError extends BoardDocumentError {
  override name = 'ScreenError'
  readonly reason: ScreenErrorReason

  constructor(reason: ScreenErrorReason, message: string, options?: ErrorOptions) {
    super(message, options)
    this.reason = reason
  }
}

const isPlainObject = (value: unknown): value is Record<string, any> => {
  return Object.prototype.toString.call(value) === '[object Object]'
}

const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value))

const normalizeString = (value: unknown, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeNumber = (value: unknown, fallbackValue: number) => {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallbackValue
}

export const createDefaultDocumentMeta = (): DocumentMeta => ({
  screenId: DEFAULT_SCREEN_ID,
  title: DEFAULT_DOCUMENT_TITLE,
})

export const normalizeDocumentMeta = (meta?: unknown): DocumentMeta => {
  const nextMeta = isPlainObject(meta) ? meta : {}

  return {
    screenId: normalizeString(nextMeta.screenId, DEFAULT_SCREEN_ID),
    title: normalizeString(nextMeta.title, DEFAULT_DOCUMENT_TITLE),
  }
}

export const normalizeCanvasState = (canvasState?: unknown): CanvasState => {
  const nextCanvasState = isPlainObject(canvasState) ? canvasState : {}

  return {
    width: Math.max(100, normalizeNumber(nextCanvasState.width, DEFAULT_CANVAS_STATE.width)),
    height: Math.max(100, normalizeNumber(nextCanvasState.height, DEFAULT_CANVAS_STATE.height)),
    showGrid:
      typeof nextCanvasState.showGrid === 'boolean'
        ? nextCanvasState.showGrid
        : DEFAULT_CANVAS_STATE.showGrid,
    showRulers:
      typeof nextCanvasState.showRulers === 'boolean'
        ? nextCanvasState.showRulers
        : DEFAULT_CANVAS_STATE.showRulers,
    snapToGrid:
      typeof nextCanvasState.snapToGrid === 'boolean'
        ? nextCanvasState.snapToGrid
        : DEFAULT_CANVAS_STATE.snapToGrid,
    showCanvasInfo:
      typeof nextCanvasState.showCanvasInfo === 'boolean'
        ? nextCanvasState.showCanvasInfo
        : DEFAULT_CANVAS_STATE.showCanvasInfo,
  }
}

export const normalizeThemeSettings = (themeSettings?: unknown): ThemeSettings => {
  const nextThemeSettings = isPlainObject(themeSettings) ? themeSettings : {}

  const validFitValues = ['cover', 'contain', 'repeat', 'none']
  const backgroundImageFit = validFitValues.includes(nextThemeSettings.canvasBackgroundImageFit)
    ? nextThemeSettings.canvasBackgroundImageFit
    : DEFAULT_THEME_SETTINGS.canvasBackgroundImageFit

  return {
    canvasBackground: normalizeString(
      nextThemeSettings.canvasBackground,
      DEFAULT_THEME_SETTINGS.canvasBackground,
    ),
    canvasBackgroundImage: normalizeString(
      nextThemeSettings.canvasBackgroundImage,
      DEFAULT_THEME_SETTINGS.canvasBackgroundImage,
    ),
    canvasBackgroundImageFit: backgroundImageFit,
    defaultFill: normalizeString(nextThemeSettings.defaultFill, DEFAULT_THEME_SETTINGS.defaultFill),
    defaultStroke: normalizeString(
      nextThemeSettings.defaultStroke,
      DEFAULT_THEME_SETTINGS.defaultStroke,
    ),
    defaultStrokeWidth: Math.max(
      0,
      normalizeNumber(nextThemeSettings.defaultStrokeWidth, DEFAULT_THEME_SETTINGS.defaultStrokeWidth),
    ),
  }
}

interface BoardDocumentInput {
  meta?: unknown
  nodes?: unknown
  canvasState?: unknown
  themeSettings?: unknown
}

export const createBoardDocument = ({
  meta,
  nodes,
  canvasState,
  themeSettings,
}: BoardDocumentInput = {}): BoardDocument => {
  return {
    version: BOARD_DOCUMENT_VERSION,
    meta: normalizeDocumentMeta(meta),
    nodes: cloneJson<BoardNode[]>(Array.isArray(nodes) ? nodes : []),
    settings: {
      canvasState: normalizeCanvasState(canvasState),
      themeSettings: normalizeThemeSettings(themeSettings),
    },
  }
}

type RawDocument = Record<string, any>

// 键为源版本，值负责把文档升级到下一个版本。提升 BOARD_DOCUMENT_VERSION 时必须在这里补上迁移。
const DOCUMENT_MIGRATIONS: Record<number, (document: RawDocument) => RawDocument> = {}

const migrateDocument = (rawDocument: RawDocument): RawDocument => {
  // 早期文档没有 version 字段，按版本 1 处理。
  let version = rawDocument.version == null ? 1 : Number(rawDocument.version)
  if (!Number.isInteger(version) || version < 1) {
    throw new BoardDocumentError(`画面文档版本无效：${rawDocument.version}`)
  }
  if (version > BOARD_DOCUMENT_VERSION) {
    throw new BoardDocumentError(
      `画面文档版本为 ${version}，当前程序最高支持 ${BOARD_DOCUMENT_VERSION}，请升级后再打开`,
    )
  }

  let document = rawDocument
  for (; version < BOARD_DOCUMENT_VERSION; version += 1) {
    const migrate = DOCUMENT_MIGRATIONS[version]
    if (!migrate) throw new BoardDocumentError(`缺少画面文档版本 ${version} 的迁移规则`)
    document = migrate(document)
  }
  return document
}

const normalizeCoordinate = (value: unknown) => {
  const coordinate = typeof value === 'string' && value.trim() ? Number(value) : value
  return normalizeNumber(coordinate, 0)
}

const parseEvents = (rawEvents: unknown, path: string) => {
  try {
    return normalizeNodeEvents(rawEvents, path)
  } catch (error) {
    throw new BoardDocumentError((error as Error).message)
  }
}

// 能安全补全的字段直接补全；缺少 id、component 这类无法推断的字段时拒绝整个文档。
const normalizeNodes = (rawNodes: unknown[], path: string, ids: Set<string>): BoardNode[] =>
  rawNodes.map((rawNode, index) => {
    const nodePath = `${path}[${index}]`
    if (!isPlainObject(rawNode)) throw new BoardDocumentError(`${nodePath} 不是有效的节点`)
    const { id, component, children, events: rawEvents, ...rest } = rawNode
    if (typeof id !== 'string' || !id) throw new BoardDocumentError(`${nodePath} 缺少 id`)
    if (typeof component !== 'string' || !component) {
      throw new BoardDocumentError(`${nodePath}（${id}）缺少 component`)
    }
    if (children != null && !Array.isArray(children)) {
      throw new BoardDocumentError(`${nodePath}（${id}）的 children 不是数组`)
    }
    if (ids.has(id)) throw new BoardDocumentError(`节点 ID 重复（Duplicate node id: ${id}）`)
    ids.add(id)

    const events = parseEvents(rawEvents, `${nodePath}（${id}）`)
    const properties = isPlainObject(rest.properties) ? rest.properties : {}
    return {
      ...rest,
      id,
      component,
      name: typeof rest.name === 'string' ? rest.name : component,
      x: normalizeCoordinate(rest.x),
      y: normalizeCoordinate(rest.y),
      properties: { ...properties, visible: properties.visible !== false },
      ...(events.length ? { events } : {}),
      ...(children ? { children: normalizeNodes(children, `${nodePath}.children`, ids) } : {}),
    }
  })

export const normalizeBoardDocument = (value?: unknown): BoardDocument => {
  if (!isPlainObject(value)) {
    return createBoardDocument()
  }

  const rawValue = migrateDocument(value)

  const settings = isPlainObject(rawValue.settings) ? rawValue.settings : {}

  return createBoardDocument({
    meta: rawValue.meta,
    nodes: normalizeNodes(Array.isArray(rawValue.nodes) ? rawValue.nodes : [], 'nodes', new Set()),
    canvasState: rawValue.canvasState ?? settings.canvasState,
    themeSettings: rawValue.themeSettings ?? settings.themeSettings,
  })
}

/** 读取外部数据（导入、远程、本地存储）时使用：内容不是画面文档就报错，不会变成空白画面。 */
export const parseBoardDocument = (value: unknown): BoardDocument => {
  if (!isPlainObject(value) || !Array.isArray(value.nodes)) {
    throw new BoardDocumentError('文件内容不是有效的画面文档')
  }
  return normalizeBoardDocument(value)
}

export const getBoardDocumentSchema = () => ({
  version: BOARD_DOCUMENT_VERSION,
  shape: 'BoardDocument',
  fields: ['version', 'meta', 'nodes', 'settings'],
})

/** 没有图元，画布和主题也都是默认值，被替换时不会丢失内容。 */
export const isBlankBoardDocument = ({ nodes, settings }: BoardDocument) =>
  nodes.length === 0 &&
  Object.entries(DEFAULT_CANVAS_STATE).every(
    ([key, value]) => settings.canvasState[key as keyof CanvasState] === value,
  ) &&
  Object.entries(DEFAULT_THEME_SETTINGS).every(
    ([key, value]) => settings.themeSettings[key as keyof ThemeSettings] === value,
  )
