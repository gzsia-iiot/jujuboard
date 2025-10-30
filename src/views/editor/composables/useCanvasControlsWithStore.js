import { computed, nextTick } from 'vue'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

/**
 * Canvas控制相关的组合式函数 - 使用 Pinia Store 版本
 * 提供画布的缩放、平移、适配等功能
 */
export function useCanvasControls(getStage, getMainLayer) {
  const settingsStore = useEditorSettingsStore()

  // 从 store 中获取状态和常量
  const {
    scale,
    canvasState,
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    GRID_SIZE,
    MIN_SCALE,
    MAX_SCALE,
    SCALE_STEP,
    showCanvasBounds,
    setScale: storeSetScale,
    syncScaleFromStage,
    updateContainerSize,
  } = settingsStore

  // 计算属性
  const canvasBoundsStyle = computed(() => {
    if (!showCanvasBounds.value) return {}

    const stage = getStage?.()
    if (!stage) return {}

    const stagePos = stage.position()
    const stageScale = stage.scale()

    // 确保所有值都是有效数字
    const posX = isFinite(stagePos.x) ? stagePos.x : 0
    const posY = isFinite(stagePos.y) ? stagePos.y : 0
    const scaleX = isFinite(stageScale.x) && stageScale.x > 0 ? stageScale.x : 1
    const scaleY = isFinite(stageScale.y) && stageScale.y > 0 ? stageScale.y : 1

    return {
      left: `${posX}px`,
      top: `${posY}px`,
      width: `${CANVAS_WIDTH * scaleX}px`,
      height: `${CANVAS_HEIGHT * scaleY}px`,
      transform: 'translate(0, 0)',
    }
  })

  const canvasBackgroundStyle = computed(() => {
    if (!canvasState.showGrid) return {}

    const stage = getStage?.()
    if (!stage) return {}

    const stagePos = stage.position()
    const stageScale = stage.scale()

    // 确保所有值都是有效数字
    const posX = isFinite(stagePos.x) ? stagePos.x : 0
    const posY = isFinite(stagePos.y) ? stagePos.y : 0
    const scaleX = isFinite(stageScale.x) && stageScale.x > 0 ? stageScale.x : 1

    const gridSize = GRID_SIZE * scaleX

    const offsetX = posX % gridSize
    const offsetY = posY % gridSize

    return {
      backgroundImage: `
        linear-gradient(to right, #e5e7eb 1px, transparent 1px),
        linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)
      `,
      backgroundSize: `${gridSize}px ${gridSize}px`,
      backgroundPosition: `${offsetX}px ${offsetY}px`,
    }
  })

  const canvasInfoText = computed(() => {
    const stage = getStage?.()
    if (!stage) return ''

    const pos = stage.position()
    const currentScale = stage.scale()

    // 确保所有值都是有效数字
    const posX = isFinite(pos.x) ? Math.round(pos.x) : 0
    const posY = isFinite(pos.y) ? Math.round(pos.y) : 0
    const scalePercent = isFinite(currentScale.x) ? Math.round(currentScale.x * 100) : 100

    return `Position: (${posX}, ${posY}) | Scale: ${scalePercent}%`
  })

  // 缩放相关方法
  const setScale = (newScale, centerPoint = null) => {
    const stage = getStage?.()
    if (!stage) return

    // 确保 newScale 是有效数字
    if (!isFinite(newScale) || newScale <= 0) {
      console.warn('Invalid scale value:', newScale)
      return
    }

    const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale))
    const oldScale = stage.scaleX()

    if (Math.abs(clampedScale - oldScale) < 0.001) return // 避免无意义的更新

    // 如果提供了中心点，以该点为中心缩放
    if (centerPoint) {
      // 验证中心点坐标
      const centerX = isFinite(centerPoint.x) ? centerPoint.x : canvasState.containerWidth / 2
      const centerY = isFinite(centerPoint.y) ? centerPoint.y : canvasState.containerHeight / 2

      const mousePointTo = {
        x: (centerX - stage.x()) / oldScale,
        y: (centerY - stage.y()) / oldScale,
      }

      stage.scale({ x: clampedScale, y: clampedScale })

      const newPos = {
        x: centerX - mousePointTo.x * clampedScale,
        y: centerY - mousePointTo.y * clampedScale,
      }

      // 验证新位置
      if (isFinite(newPos.x) && isFinite(newPos.y)) {
        stage.position(newPos)
      }
    } else {
      // 默认以画布中心为缩放点
      const containerWidth = canvasState.containerWidth || 1200
      const containerHeight = canvasState.containerHeight || 800
      const centerPointDefault = {
        x: containerWidth / 2,
        y: containerHeight / 2,
      }

      const mousePointTo = {
        x: (centerPointDefault.x - stage.x()) / oldScale,
        y: (centerPointDefault.y - stage.y()) / oldScale,
      }

      stage.scale({ x: clampedScale, y: clampedScale })

      const newPos = {
        x: centerPointDefault.x - mousePointTo.x * clampedScale,
        y: centerPointDefault.y - mousePointTo.y * clampedScale,
      }

      // 验证新位置
      if (isFinite(newPos.x) && isFinite(newPos.y)) {
        stage.position(newPos)
      }
    }

    storeSetScale(clampedScale)
  }

  const zoomIn = (centerPoint = null) => {
    setScale(scale.value + SCALE_STEP, centerPoint)
  }

  const zoomOut = (centerPoint = null) => {
    setScale(scale.value - SCALE_STEP, centerPoint)
  }

  const zoomToFit = () => {
    const stage = getStage?.()
    const mainLayer = getMainLayer?.()
    if (!stage || !mainLayer) return

    try {
      const nodes = mainLayer.children
      if (nodes.length === 0) {
        setScale(1)
        nextTick(() => {
          centerCanvas()
        })
        return
      }

      // 获取所有节点的边界
      const box = mainLayer.getClientRect()
      const padding = 100

      const contentWidth = box.width
      const contentHeight = box.height

      const stageContainer = stage.container()
      const availableWidth = stageContainer.clientWidth - padding * 2
      const availableHeight = stageContainer.clientHeight - padding * 2

      const scaleX = availableWidth / contentWidth
      const scaleY = availableHeight / contentHeight

      const optimalScale = Math.min(scaleX, scaleY)
      const finalScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, optimalScale))

      setScale(finalScale)

      // 居中显示内容
      nextTick(() => {
        const newBox = mainLayer.getClientRect()
        const centerX = (canvasState.containerWidth - newBox.width) / 2 - newBox.x
        const centerY = (canvasState.containerHeight - newBox.height) / 2 - newBox.y

        stage.position({ x: centerX, y: centerY })
      })
    } catch (error) {
      console.error('缩放到适合时出错:', error)
      setScale(1)
      nextTick(() => {
        centerCanvas()
      })
    }
  }

  const zoomToActualSize = () => {
    setScale(1)
    nextTick(() => {
      centerCanvas()
    })
  }

  // 以视口中心为基准缩放
  const zoomToCenter = (newScale) => {
    const stage = getStage?.()
    if (!stage) return

    const containerWidth = canvasState.containerWidth
    const containerHeight = canvasState.containerHeight
    const centerPoint = {
      x: containerWidth / 2,
      y: containerHeight / 2,
    }

    setScale(newScale, centerPoint)
  }

  // 画布位置相关方法
  const centerCanvas = () => {
    const stage = getStage?.()
    if (!stage) return

    const containerWidth = canvasState.containerWidth || 1200
    const containerHeight = canvasState.containerHeight || 800
    const currentScale = isFinite(scale.value) && scale.value > 0 ? scale.value : 1
    const canvasWidth = CANVAS_WIDTH * currentScale
    const canvasHeight = CANVAS_HEIGHT * currentScale

    const x = (containerWidth - canvasWidth) / 2
    const y = (containerHeight - canvasHeight) / 2

    // 验证位置值
    if (isFinite(x) && isFinite(y)) {
      stage.position({ x, y })
    }
  }

  const panToPosition = (x, y) => {
    const stage = getStage?.()
    if (!stage) return

    stage.position({ x, y })
  }

  const panBy = (deltaX, deltaY) => {
    const stage = getStage?.()
    if (!stage) return

    const currentPos = stage.position()
    stage.position({
      x: currentPos.x + deltaX,
      y: currentPos.y + deltaY,
    })
  }

  // 坐标转换方法
  const stageToCanvas = (stageX, stageY) => {
    const stage = getStage?.()
    if (!stage) return { x: stageX, y: stageY }

    const stagePos = stage.position()
    const stageScale = stage.scale()

    return {
      x: (stageX - stagePos.x) / stageScale.x,
      y: (stageY - stagePos.y) / stageScale.y,
    }
  }

  const canvasToStage = (canvasX, canvasY) => {
    const stage = getStage?.()
    if (!stage) return { x: canvasX, y: canvasY }

    const stagePos = stage.position()
    const stageScale = stage.scale()

    return {
      x: canvasX * stageScale.x + stagePos.x,
      y: canvasY * stageScale.y + stagePos.y,
    }
  }

  // 网格对齐
  const snapToGrid = (x, y) => {
    if (!canvasState.snapToGrid) return { x, y }

    return {
      x: Math.round(x / GRID_SIZE) * GRID_SIZE,
      y: Math.round(y / GRID_SIZE) * GRID_SIZE,
    }
  }

  // 边界检查
  const clampToCanvas = (x, y, width = 0, height = 0) => {
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH - width, x)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT - height, y)),
    }
  }

  // 获取可见区域
  const getVisibleArea = () => {
    const stage = getStage?.()
    if (!stage) return null

    const topLeft = stageToCanvas(0, 0)
    const bottomRight = stageToCanvas(canvasState.containerWidth, canvasState.containerHeight)

    return {
      x: topLeft.x,
      y: topLeft.y,
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y,
    }
  }

  // 检查点是否在可见区域内
  const isPointVisible = (x, y) => {
    const visibleArea = getVisibleArea()
    if (!visibleArea) return false

    return (
      x >= visibleArea.x &&
      x <= visibleArea.x + visibleArea.width &&
      y >= visibleArea.y &&
      y <= visibleArea.y + visibleArea.height
    )
  }

  // 重置画布
  const resetCanvas = () => {
    setScale(1)
    centerCanvas()
    canvasState.isPanning = false
  }

  return {
    // 状态
    scale,
    canvasState,

    // 计算属性
    showCanvasBounds,
    canvasBoundsStyle,
    canvasBackgroundStyle,
    canvasInfoText,

    // 缩放方法
    setScale,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToActualSize,
    zoomToCenter,

    // 位置方法
    centerCanvas,
    panToPosition,
    panBy,

    // 坐标转换
    stageToCanvas,
    canvasToStage,

    // 实用工具
    snapToGrid,
    clampToCanvas,
    getVisibleArea,
    isPointVisible,
    updateContainerSize,
    resetCanvas,

    // 常量
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    GRID_SIZE,
    MIN_SCALE,
    MAX_SCALE,
  }
}
