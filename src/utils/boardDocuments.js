const BOARD_DOCUMENT_VERSION = 1
const BOARD_REGISTRY_STORAGE_KEY = 'jujuboard:board-registry:v1'
const DEFAULT_SCREEN_ID = 'screen-main'
const DEFAULT_DOCUMENT_TITLE = '未命名画面'

// Current canonical document format used by editor export, local registry persistence,
// and preview loading.

export const DEFAULT_CANVAS_STATE = {
  width: 1920,
  height: 1080,
  showGrid: true,
  showRulers: false,
  snapToGrid: false,
  showCanvasInfo: false,
}

export const DEFAULT_THEME_SETTINGS = {
  canvasBackground: '#ffffff',
  canvasBackgroundImage: '',
  canvasBackgroundImageFit: 'cover',
  defaultFill: '#ffffff',
  defaultStroke: '#1f2937',
  defaultStrokeWidth: 1,
}

const isPlainObject = (value) => {
  return Object.prototype.toString.call(value) === '[object Object]'
}

const cloneJson = (value, fallbackValue) => {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return JSON.parse(JSON.stringify(fallbackValue))
  }
}

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeNumber = (value, fallbackValue) => {
  return Number.isFinite(value) ? value : fallbackValue
}

export const createDefaultDocumentMeta = () => ({
  screenId: DEFAULT_SCREEN_ID,
  title: DEFAULT_DOCUMENT_TITLE,
})

export const normalizeDocumentMeta = (meta) => {
  const nextMeta = isPlainObject(meta) ? meta : {}

  return {
    screenId: normalizeString(nextMeta.screenId, DEFAULT_SCREEN_ID),
    title: normalizeString(nextMeta.title, DEFAULT_DOCUMENT_TITLE),
  }
}

export const normalizeCanvasState = (canvasState) => {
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

export const normalizeThemeSettings = (themeSettings) => {
  const nextThemeSettings = isPlainObject(themeSettings) ? themeSettings : {}

  const validFitValues = ['cover', 'contain', 'repeat', 'none']

  return {
    canvasBackground: normalizeString(
      nextThemeSettings.canvasBackground,
      DEFAULT_THEME_SETTINGS.canvasBackground,
    ),
    canvasBackgroundImage: normalizeString(
      nextThemeSettings.canvasBackgroundImage,
      DEFAULT_THEME_SETTINGS.canvasBackgroundImage,
    ),
    canvasBackgroundImageFit: validFitValues.includes(nextThemeSettings.canvasBackgroundImageFit)
      ? nextThemeSettings.canvasBackgroundImageFit
      : DEFAULT_THEME_SETTINGS.canvasBackgroundImageFit,
    defaultFill: normalizeString(nextThemeSettings.defaultFill, DEFAULT_THEME_SETTINGS.defaultFill),
    defaultStroke: normalizeString(
      nextThemeSettings.defaultStroke,
      DEFAULT_THEME_SETTINGS.defaultStroke,
    ),
    defaultStrokeWidth: Math.max(
      0,
      normalizeNumber(
        nextThemeSettings.defaultStrokeWidth,
        DEFAULT_THEME_SETTINGS.defaultStrokeWidth,
      ),
    ),
  }
}

export const createBoardDocument = ({ meta, nodes, canvasState, themeSettings } = {}) => {
  return {
    version: BOARD_DOCUMENT_VERSION,
    meta: normalizeDocumentMeta(meta),
    nodes: cloneJson(Array.isArray(nodes) ? nodes : [], []),
    settings: {
      canvasState: normalizeCanvasState(canvasState),
      themeSettings: normalizeThemeSettings(themeSettings),
    },
  }
}

export const normalizeBoardDocument = (rawValue) => {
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

const readRegistryStorage = () => {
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

const writeRegistryStorage = (registry) => {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(BOARD_REGISTRY_STORAGE_KEY, JSON.stringify(registry))
}

export const readBoardRegistry = () => {
  const registry = readRegistryStorage()

  return Object.fromEntries(
    Object.entries(registry)
      .map(([screenId, document]) => [screenId, normalizeBoardDocument(document)])
      .filter(([screenId]) => Boolean(screenId)),
  )
}

export const saveBoardDocumentToRegistry = (rawValue) => {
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

export const getBoardDocumentFromRegistry = (screenId) => {
  const nextScreenId = normalizeString(screenId)
  if (!nextScreenId) {
    return null
  }

  const registry = readBoardRegistry()
  return registry[nextScreenId] ?? null
}

export const removeBoardDocumentFromRegistry = (screenId) => {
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
