import type {
  BoardDocument,
  BoardNode,
  CanvasState,
  DocumentMeta,
  ThemeSettings,
} from '../core/types.ts'

export const BOARD_DOCUMENT_VERSION = 1
const BOARD_REGISTRY_STORAGE_KEY = 'jujuboard:board-registry:v1'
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

const isPlainObject = (value: unknown): value is Record<string, any> => {
  return Object.prototype.toString.call(value) === '[object Object]'
}

const cloneJson = <T>(value: T, fallbackValue: T): T => {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return JSON.parse(JSON.stringify(fallbackValue))
  }
}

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
    nodes: cloneJson<BoardNode[]>(Array.isArray(nodes) ? nodes : [], []),
    settings: {
      canvasState: normalizeCanvasState(canvasState),
      themeSettings: normalizeThemeSettings(themeSettings),
    },
  }
}

export const normalizeBoardDocument = (rawValue?: unknown): BoardDocument => {
  if (!isPlainObject(rawValue)) {
    return createBoardDocument()
  }

  const settings = isPlainObject(rawValue.settings) ? rawValue.settings : {}

  return createBoardDocument({
    meta: rawValue.meta,
    nodes: Array.isArray(rawValue.nodes) ? rawValue.nodes : [],
    canvasState: rawValue.canvasState ?? settings.canvasState,
    themeSettings: rawValue.themeSettings ?? settings.themeSettings,
  })
}

export const getBoardDocumentSchema = () => ({
  version: BOARD_DOCUMENT_VERSION,
  shape: 'BoardDocument',
  fields: ['version', 'meta', 'nodes', 'settings'],
})

const readRegistryStorage = (): Record<string, unknown> => {
  if (typeof window === 'undefined') {
    return {}
  }

  try {
    const rawValue = window.localStorage.getItem(BOARD_REGISTRY_STORAGE_KEY)
    if (!rawValue) {
      return {}
    }

    const parsedValue = JSON.parse(rawValue)
    return isPlainObject(parsedValue) ? parsedValue : {}
  } catch {
    return {}
  }
}

const writeRegistryStorage = (registry: Record<string, unknown>) => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.setItem(BOARD_REGISTRY_STORAGE_KEY, JSON.stringify(registry))
  } catch {
    // localStorage may be unavailable or full; callers keep the in-memory document.
  }
}

export const readBoardRegistry = (): Record<string, BoardDocument> => {
  const registry = readRegistryStorage()

  return Object.fromEntries(
    Object.entries(registry)
      .map(([screenId, document]) => [screenId, normalizeBoardDocument(document)])
      .filter(([screenId]) => Boolean(screenId)),
  )
}

export const saveBoardDocumentToRegistry = (rawValue: unknown) => {
  const document = normalizeBoardDocument(rawValue)
  const screenId = document.meta.screenId
  if (!screenId) {
    return document
  }

  const registry = readRegistryStorage()
  registry[screenId] = document
  writeRegistryStorage(registry)
  return document
}

export const getBoardDocumentFromRegistry = (screenId: unknown) => {
  const nextScreenId = normalizeString(screenId)
  if (!nextScreenId) {
    return null
  }

  const registry = readBoardRegistry()
  return registry[nextScreenId] ?? null
}

export const removeBoardDocumentFromRegistry = (screenId: unknown) => {
  const nextScreenId = normalizeString(screenId)
  if (!nextScreenId) {
    return false
  }

  const registry = readRegistryStorage()
  if (!Object.prototype.hasOwnProperty.call(registry, nextScreenId)) {
    return false
  }

  delete registry[nextScreenId]
  writeRegistryStorage(registry)
  return true
}

export const getBoardRegistryStorageKey = () => BOARD_REGISTRY_STORAGE_KEY
