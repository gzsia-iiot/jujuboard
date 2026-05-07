import { ref, computed, reactive } from 'vue'
import { defineStore } from 'pinia'
import { getUUID } from '@/utils'
import {
  createDefaultDocumentMeta,
  normalizeBoardDocument,
  normalizeCanvasState,
  normalizeDocumentMeta,
  normalizeThemeSettings,
  normalizeVariableCenter,
} from '@/utils/boardDocuments'

const createDefaultVariableDefinition = () => ({
  id: getUUID(),
  key: 'demo.variable',
  name: '示例变量',
  sourceType: 'mqtt',
  fallbackValue: '--',
  mqttBrokerUrl: '',
  mqttTopic: '',
  mqttUsername: '',
  mqttPassword: '',
  httpUrl: '',
  httpMethod: 'GET',
  httpHeaders: '',
  httpBody: '',
  httpValuePath: 'value',
  httpInterval: 5000,
})

export const useEditorSettingsStore = defineStore(
  'editor-settings',
  () => {
    // 画布配置常量
    const CANVAS_WIDTH = 1920
    const CANVAS_HEIGHT = 1080
    const GRID_SIZE = 20
    const MIN_SCALE = 0.1
    const MAX_SCALE = 5
    const SCALE_STEP = 0.1

    // 缩放状态
    const scale = ref(1)

    const documentMeta = reactive(createDefaultDocumentMeta())

    // 画布状态
    const canvasState = reactive({
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      containerWidth: 1200, // 设置默认值避免 NaN
      containerHeight: 800, // 设置默认值避免 NaN
      isPanning: false,
      panStart: { x: 0, y: 0 },
      stageStartPos: { x: 0, y: 0 },
      showGrid: true,
      showRulers: false,
      snapToGrid: false,
      showCanvasInfo: false,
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
      variableCenterVisible: false,
    })

    const variableCenter = reactive({
      variables: [createDefaultVariableDefinition()],
    })

    // 编辑器主题设置
    const themeSettings = reactive({
      theme: 'light', // 'light', 'dark', 'auto'
      backgroundColor: '#f5f5f5',
      gridColor: '#cbd5e1',
      canvasBackground: '#ffffff',
      defaultFill: '#ffffff',
      defaultStroke: '#1f2937',
      defaultStrokeWidth: 1,
      selectionColor: '#3b82f6',
    })

    // 快捷键设置
    const keyboardSettings = reactive({
      enabled: true,
      customShortcuts: {
        zoomIn: ['ctrl+=', 'ctrl+plus'],
        zoomOut: ['ctrl+-', 'ctrl+minus'],
        zoomToFit: ['ctrl+0'],
        zoomToActualSize: ['ctrl+1'],
        toggleGrid: ['ctrl+g'],
        toggleSnapToGrid: ['ctrl+shift+g'],
        copy: ['ctrl+c'],
        paste: ['ctrl+v'],
        undo: ['ctrl+z'],
        redo: ['ctrl+y', 'ctrl+shift+z'],
        selectAll: ['ctrl+a'],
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
      canvasState.containerWidth = width
      canvasState.containerHeight = height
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

    const toggleVariableCenter = () => {
      sidebarSettings.variableCenterVisible = !sidebarSettings.variableCenterVisible
    }

    const addVariableDefinition = () => {
      const variable = createDefaultVariableDefinition()
      variableCenter.variables.push(variable)
      return variable
    }

    const replaceVariableDefinitions = (variables) => {
      const normalizedVariableCenter = normalizeVariableCenter({ variables })
      variableCenter.variables.splice(
        0,
        variableCenter.variables.length,
        ...normalizedVariableCenter.variables,
      )
      return variableCenter.variables
    }

    const removeVariableDefinition = (id) => {
      const index = variableCenter.variables.findIndex((item) => item.id === id)
      if (index < 0) return null
      return variableCenter.variables.splice(index, 1)[0] ?? null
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

      replaceVariableDefinitions(document.variableCenter.variables)

      return document
    }

    const setTheme = (theme) => {
      themeSettings.theme = theme
    }

    const resetSettings = () => {
      scale.value = 1
      canvasState.width = CANVAS_WIDTH
      canvasState.height = CANVAS_HEIGHT
      canvasState.showGrid = true
      canvasState.showRulers = false
      canvasState.snapToGrid = false
      canvasState.showCanvasInfo = false
      canvasState.isPanning = false

      themeSettings.defaultFill = '#ffffff'
      themeSettings.defaultStroke = '#1f2937'
      themeSettings.defaultStrokeWidth = 1

      sidebarSettings.leftVisible = true
      sidebarSettings.rightVisible = true
      sidebarSettings.canvasSettingVisible = false
      sidebarSettings.variableCenterVisible = false

      Object.assign(documentMeta, createDefaultDocumentMeta())

      variableCenter.variables.splice(
        0,
        variableCenter.variables.length,
        createDefaultVariableDefinition(),
      )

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
      toolbarSettings,
      sidebarSettings,
      variableCenter,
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
      toggleVariableCenter,
      addVariableDefinition,
      replaceVariableDefinitions,
      removeVariableDefinition,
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
