import { ref, computed, reactive } from 'vue'
import { defineStore } from 'pinia'
import {
  createDefaultDocumentMeta,
  DEFAULT_CANVAS_STATE,
  DEFAULT_THEME_SETTINGS,
  normalizeBoardDocument,
  normalizeCanvasState,
  normalizeDocumentMeta,
  normalizeThemeSettings,
} from '@/utils/boardDocuments'

/**
 * 编辑器设置 store。
 * 负责画布尺寸、缩放、主题、侧边栏和文档元信息这类持久化设置状态。
 * 不负责节点内容、命令历史，也不直接驱动画布交互流程。
 */
export const useEditorSettingsStore = defineStore(
  'editor-settings',
  () => {
    // 画布配置常量
    const CANVAS_WIDTH = DEFAULT_CANVAS_STATE.width
    const CANVAS_HEIGHT = DEFAULT_CANVAS_STATE.height
    const GRID_SIZE = 20
    const MIN_SCALE = 0.1
    const MAX_SCALE = 5
    const SCALE_STEP = 0.1

    // 缩放状态
    const scale = ref(1)

    const documentMeta = reactive(createDefaultDocumentMeta())

    // 文档画布状态
    const canvasState = reactive({ ...DEFAULT_CANVAS_STATE })

    // 运行时视口状态
    const viewportState = reactive({
      width: 1200, // 设置默认值避免 NaN
      height: 800, // 设置默认值避免 NaN
      isPanning: false,
      panStart: { x: 0, y: 0 },
      stageStartPos: { x: 0, y: 0 },
    })

    // 工具栏设置
    const toolbarSettings = reactive({
      visible: true,
      position: 'top', // 'top', 'bottom', 'left', 'right'
      floating: false,
    })

    // 侧边栏设置
    const sidebarSettings = reactive({
      leftVisible: true,
      rightVisible: true,
      leftWidth: 280,
      rightWidth: 280,
      canvasSettingVisible: false,
    })

    // 编辑器主题设置
    const themeSettings = reactive({
      theme: 'light', // 'light', 'dark', 'auto'
      backgroundColor: '#f5f5f5',
      gridColor: '#cbd5e1',
      ...DEFAULT_THEME_SETTINGS,
      selectionColor: '#3b82f6',
    })

    // 快捷键设置
    const keyboardSettings = reactive({
      enabled: true,
      customShortcuts: {
        zoomIn: ['ctrl+=', 'ctrl+plus'],
        zoomOut: ['ctrl+-', 'ctrl+minus'],
        zoomToFit: ['shift+1'],
        zoomToSelection: ['shift+2'],
        zoomToActualSize: ['ctrl+1'],
        toggleGrid: ["ctrl+'"],
        toggleSnapToGrid: ["ctrl+shift+'"],
        copy: ['ctrl+c'],
        paste: ['ctrl+v'],
        duplicate: ['ctrl+d'],
        undo: ['ctrl+z'],
        redo: ['ctrl+y', 'ctrl+shift+z'],
        selectAll: ['ctrl+a'],
        lock: ['ctrl+l'],
        group: ['ctrl+g'],
        ungroup: ['ctrl+shift+g'],
        layerUp: ['ctrl+]'],
        layerDown: ['ctrl+['],
        layerTop: ['ctrl+shift+]'],
        layerBottom: ['ctrl+shift+['],
        delete: ['delete', 'backspace'],
      },
    })

    // 性能设置
    const performanceSettings = reactive({
      enableOptimization: true,
      pixelRatio: window.devicePixelRatio || 1,
      imageSmoothingEnabled: true,
      hitGraphEnabled: true,
      listening: true,
    })

    // 辅助功能设置
    const assistSettings = reactive({
      showRulers: false,
      showGuidelines: true,
      showSnapLines: true,
      showBoundingBox: true,
      highlightOnHover: true,
      showTooltips: true,
    })

    // 计算属性
    const showCanvasBounds = computed(() => scale.value < 1)

    const currentScalePercent = computed(() => Math.round(scale.value * 100))

    // 设置方法
    const setScale = (newScale) => {
      if (!isFinite(newScale) || newScale <= 0) {
        return
      }
      scale.value = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale))
    }

    const syncScaleFromStage = (stage) => {
      if (stage) {
        const stageScale = stage.scaleX()
        // 确保从 stage 获取的缩放值是有效数字
        if (isFinite(stageScale) && stageScale > 0) {
          scale.value = stageScale
        }
      }
    }

    const setCanvasSize = (width, height) => {
      canvasState.width = width
      canvasState.height = height
    }

    const updateContainerSize = (width, height) => {
      viewportState.width = width
      viewportState.height = height
    }

    const toggleGrid = () => {
      canvasState.showGrid = !canvasState.showGrid
    }

    const toggleRulers = () => {
      canvasState.showRulers = !canvasState.showRulers
    }

    const toggleSnapToGrid = () => {
      canvasState.snapToGrid = !canvasState.snapToGrid
    }

    const toggleCanvasInfo = () => {
      canvasState.showCanvasInfo = !canvasState.showCanvasInfo
    }

    const toggleCanvasSettings = () => {
      sidebarSettings.canvasSettingVisible = !sidebarSettings.canvasSettingVisible
    }

    const setDocumentMeta = (meta) => {
      Object.assign(documentMeta, normalizeDocumentMeta({ ...documentMeta, ...meta }))
      return documentMeta
    }

    const applyBoardDocumentSettings = (rawDocument) => {
      const document = normalizeBoardDocument(rawDocument)
      const nextCanvasState = normalizeCanvasState(document.settings.canvasState)
      const nextThemeSettings = normalizeThemeSettings(document.settings.themeSettings)

      Object.assign(documentMeta, normalizeDocumentMeta(document.meta))

      canvasState.width = nextCanvasState.width
      canvasState.height = nextCanvasState.height
      canvasState.showGrid = nextCanvasState.showGrid
      canvasState.showRulers = nextCanvasState.showRulers
      canvasState.snapToGrid = nextCanvasState.snapToGrid
      canvasState.showCanvasInfo = nextCanvasState.showCanvasInfo

      themeSettings.canvasBackground = nextThemeSettings.canvasBackground
      themeSettings.defaultFill = nextThemeSettings.defaultFill
      themeSettings.defaultStroke = nextThemeSettings.defaultStroke
      themeSettings.defaultStrokeWidth = nextThemeSettings.defaultStrokeWidth

      return document
    }

    const setTheme = (theme) => {
      themeSettings.theme = theme
    }

    const resetSettings = () => {
      scale.value = 1
      Object.assign(canvasState, DEFAULT_CANVAS_STATE)
      viewportState.isPanning = false

      Object.assign(themeSettings, DEFAULT_THEME_SETTINGS)

      sidebarSettings.leftVisible = true
      sidebarSettings.rightVisible = true
      sidebarSettings.canvasSettingVisible = false

      Object.assign(documentMeta, createDefaultDocumentMeta())

      setTheme('light')
    }

    return {
      // 常量
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
      GRID_SIZE,
      MIN_SCALE,
      MAX_SCALE,
      SCALE_STEP,

      // 状态
      scale,
      documentMeta,
      canvasState,
      viewportState,
      toolbarSettings,
      sidebarSettings,
      themeSettings,
      keyboardSettings,
      performanceSettings,
      assistSettings,

      // 计算属性
      showCanvasBounds,
      currentScalePercent,

      // 方法
      setScale,
      syncScaleFromStage,
      setCanvasSize,
      updateContainerSize,
      toggleGrid,
      toggleRulers,
      toggleSnapToGrid,
      toggleCanvasInfo,
      toggleCanvasSettings,
      setDocumentMeta,
      applyBoardDocumentSettings,
      setTheme,
      resetSettings,
    }
  },
  {
    persist: true,
  },
)
