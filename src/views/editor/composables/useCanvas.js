import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

/**
 * 画布控制和交互相关的组合式函数
 * 提供画布的缩放、平移、适配、鼠标键盘交互等功能
 */
export function useCanvas(getStage, getMainLayer) {
  const settingsStore = useEditorSettingsStore()

  // 从 store 中获取状态和常量
  const {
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

  // ========== 交互状态 ==========
  const interactionState = ref({
    isPanning: false,
    isSpacePressed: false,
    panStart: { x: 0, y: 0 },
    stageStartPos: { x: 0, y: 0 },
    lastPointerPos: { x: 0, y: 0 },
  })

  // ========== 计算属性 ==========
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

    // 获取背景色
    const bgColor = settingsStore.themeSettings.canvasBackground || '#ffffff'

    return {
      backgroundColor: bgColor,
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

  // ========== 缩放相关方法 ==========
  // 简化的缩放方法，直接调用store
  const setScale = (newScale, centerPoint = null) => {
    storeSetScale(newScale)
  }

  const zoomIn = (centerPoint = null) => {
    const currentScale = settingsStore.scale.value
    storeSetScale(currentScale + SCALE_STEP)
  }

  const zoomOut = (centerPoint = null) => {
    const currentScale = settingsStore.scale.value
    storeSetScale(currentScale - SCALE_STEP)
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

      storeSetScale(finalScale)

      // 居中显示内容
      nextTick(() => {
        const newBox = mainLayer.getClientRect()
        const centerX = (canvasState.containerWidth - newBox.width) / 2 - newBox.x
        const centerY = (canvasState.containerHeight - newBox.height) / 2 - newBox.y

        stage.position({ x: centerX, y: centerY })
      })
    } catch (error) {
      console.error('缩放到适合时出错:', error)
      storeSetScale(1)
      nextTick(() => {
        centerCanvas()
      })
    }
  }

  const zoomToActualSize = () => {
    storeSetScale(1)
    nextTick(() => {
      centerCanvas()
    })
  }

  // 以视口中心为基准缩放
  const zoomToCenter = (newScale) => {
    storeSetScale(newScale)
  }

  // ========== 画布位置相关方法 ==========
  const centerCanvas = () => {
    const stage = getStage?.()
    if (!stage) return

    const containerWidth = canvasState.containerWidth || 1200
    const containerHeight = canvasState.containerHeight || 800
    const currentScale = settingsStore.scale.value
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

  // ========== 坐标转换方法 ==========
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

  // ========== 实用工具方法 ==========
  const snapToGrid = (x, y) => {
    if (!canvasState.snapToGrid) return { x, y }

    return {
      x: Math.round(x / GRID_SIZE) * GRID_SIZE,
      y: Math.round(y / GRID_SIZE) * GRID_SIZE,
    }
  }

  const clampToCanvas = (x, y, width = 0, height = 0) => {
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH - width, x)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT - height, y)),
    }
  }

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

  const resetCanvas = () => {
    storeSetScale(1)
    centerCanvas()
    canvasState.isPanning = false
  }

  // ========== 鼠标事件处理 ==========
  const handleMouseDown = (event) => {
    const stage = getStage?.()
    if (!stage) return

    // 中键或 Ctrl+左键 或 空格+左键 开始平移
    if (
      event.button === 1 ||
      (event.button === 0 && event.ctrlKey) ||
      (event.button === 0 && interactionState.value.isSpacePressed)
    ) {
      event.preventDefault()
      startPanning(event)
    }
  }

  const handleMouseMove = (event) => {
    updateLastPointerPos(event)

    if (interactionState.value.isPanning) {
      event.preventDefault()
      doPanning(event)
    }
  }

  const handleMouseUp = (event) => {
    if (interactionState.value.isPanning) {
      stopPanning()
    }
  }

  const handleContextMenu = (event) => {
    event.preventDefault() // 阻止默认右键菜单
  }

  // ========== 平移操作 ==========
  const startPanning = (event) => {
    const stage = getStage?.()
    if (!stage) return

    interactionState.value.isPanning = true
    interactionState.value.panStart = { x: event.clientX, y: event.clientY }
    interactionState.value.stageStartPos = { ...stage.position() }

    // 添加全局事件监听
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    // 更改光标样式
    document.body.style.cursor = 'grabbing'
  }

  const doPanning = (event) => {
    const stage = getStage?.()
    if (!stage) return

    const deltaX = event.clientX - interactionState.value.panStart.x
    const deltaY = event.clientY - interactionState.value.panStart.y

    stage.position({
      x: interactionState.value.stageStartPos.x + deltaX,
      y: interactionState.value.stageStartPos.y + deltaY,
    })
  }

  const stopPanning = () => {
    interactionState.value.isPanning = false

    // 移除全局事件监听
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)

    // 恢复光标样式
    document.body.style.cursor = 'default'
  }

  // ========== 滚轮缩放 ==========
  const handleWheel = (event) => {
    event.evt.preventDefault()

    // 只有按住 Ctrl/Cmd 键时才缩放，否则进行平移
    if (event.evt.ctrlKey || event.evt.metaKey) {
      handleZoomWheel(event)
    } else {
      handlePanWheel(event)
    }
  }

  const handleZoomWheel = (event) => {
    const stage = getStage?.()
    if (!stage) return

    const pointer = stage.getPointerPosition()
    if (!pointer) return

    const direction = event.evt.deltaY < 0 ? 1 : -1
    const scaleBy = 1.05
    const oldScale = stage.scaleX()
    let newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy

    // 限制缩放范围
    newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale))

    // 避免无意义的微小变化
    if (Math.abs(newScale - oldScale) < 0.001) return

    // 直接设置store中的缩放值，watch会处理stage的更新
    // 但是需要手动处理以鼠标位置为中心的缩放逻辑
    const centerX = isFinite(pointer.x) ? pointer.x : canvasState.containerWidth / 2
    const centerY = isFinite(pointer.y) ? pointer.y : canvasState.containerHeight / 2

    const mousePointTo = {
      x: (centerX - stage.x()) / oldScale,
      y: (centerY - stage.y()) / oldScale,
    }

    stage.scale({ x: newScale, y: newScale })

    const newPos = {
      x: centerX - mousePointTo.x * newScale,
      y: centerY - mousePointTo.y * newScale,
    }

    // 验证新位置
    if (isFinite(newPos.x) && isFinite(newPos.y)) {
      stage.position(newPos)
    }

    // 同步到store
    storeSetScale(newScale)
  }

  const handlePanWheel = (event) => {
    const stage = getStage?.()
    if (!stage) return

    const currentPos = stage.position()
    const panSpeed = 1

    stage.position({
      x: currentPos.x - event.evt.deltaX * panSpeed,
      y: currentPos.y - event.evt.deltaY * panSpeed,
    })
  }

  // ========== 键盘事件处理 ==========
  const handleKeyDown = (event) => {
    // 检查是否在输入框中
    if (
      event.target.tagName === 'INPUT' ||
      event.target.tagName === 'TEXTAREA' ||
      event.target.isContentEditable
    ) {
      return
    }

    switch (event.code) {
      case 'Space':
        if (!event.repeat) {
          event.preventDefault()
          interactionState.value.isSpacePressed = true
          document.body.style.cursor = 'grab'
        }
        break

      case 'Equal':
      case 'NumpadAdd':
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault()
          zoomIn()
        }
        break

      case 'Minus':
      case 'NumpadSubtract':
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault()
          zoomOut()
        }
        break

      case 'Digit0':
      case 'Numpad0':
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault()
          zoomToActualSize()
        }
        break

      case 'ArrowUp':
        event.preventDefault()
        panBy(0, 20)
        break

      case 'ArrowDown':
        event.preventDefault()
        panBy(0, -20)
        break

      case 'ArrowLeft':
        event.preventDefault()
        panBy(20, 0)
        break

      case 'ArrowRight':
        event.preventDefault()
        panBy(-20, 0)
        break
    }
  }

  const handleKeyUp = (event) => {
    switch (event.code) {
      case 'Space':
        event.preventDefault()
        interactionState.value.isSpacePressed = false
        if (!interactionState.value.isPanning) {
          document.body.style.cursor = 'default'
        }
        break
    }
  }

  // ========== 触摸事件处理 ==========
  const handleTouchStart = (event) => {
    if (event.touches.length === 1) {
      // 单指平移
      const touch = event.touches[0]
      startPanning({
        clientX: touch.clientX,
        clientY: touch.clientY,
        preventDefault: () => event.preventDefault(),
      })
    } else if (event.touches.length === 2) {
      // 双指缩放
      event.preventDefault()
      // TODO: 实现双指缩放逻辑
    }
  }

  const handleTouchMove = (event) => {
    if (event.touches.length === 1 && interactionState.value.isPanning) {
      const touch = event.touches[0]
      doPanning({
        clientX: touch.clientX,
        clientY: touch.clientY,
        preventDefault: () => event.preventDefault(),
      })
    }
  }

  const handleTouchEnd = (event) => {
    if (interactionState.value.isPanning) {
      stopPanning()
    }
  }

  // ========== 拖拽处理 ==========
  const handleDragOver = (event) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragEnter = (event) => {
    event.preventDefault()
  }

  const handleDragLeave = (event) => {
    // 只有当鼠标真正离开容器时才取消高亮
    if (!event.currentTarget.contains(event.relatedTarget)) {
      // 可以在这里添加拖拽离开的处理逻辑
    }
  }

  const handleDrop = (event, onDropCallback) => {
    event.preventDefault()

    try {
      const elementData = JSON.parse(event.dataTransfer.getData('application/json'))
      const stage = getStage?.()

      if (!stage) return

      // 获取舞台容器的位置信息
      const stageContainer = stage.container()
      const rect = stageContainer.getBoundingClientRect()

      // 计算相对于舞台的坐标
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top

      const canvasPos = stageToCanvas(x, y)

      // 网格对齐
      const finalPos = snapToGrid(canvasPos.x, canvasPos.y)

      // 调用回调函数
      onDropCallback?.(elementData, finalPos)
    } catch (error) {
      console.error('拖放处理失败:', error)
    }
  }

  // ========== 工具方法 ==========
  const updateLastPointerPos = (event) => {
    interactionState.value.lastPointerPos = {
      x: event.clientX,
      y: event.clientY,
    }
  }

  const getCanvasPointerPosition = () => {
    const stage = getStage?.()
    if (!stage) return null

    return stage.getPointerPosition()
  }

  const getCanvasMousePosition = () => {
    const stage = getStage?.()
    if (!stage) return null

    const stagePos = stage.getPointerPosition()
    if (!stagePos) return null

    return stageToCanvas(stagePos.x, stagePos.y)
  }

  // ========== 生命周期管理 ==========
  onMounted(() => {
    // 添加全局键盘事件监听
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('keyup', handleKeyUp)
  })

  onUnmounted(() => {
    // 清理事件监听
    document.removeEventListener('keydown', handleKeyDown)
    document.removeEventListener('keyup', handleKeyUp)
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)

    // 恢复光标样式
    document.body.style.cursor = 'default'
  })

  return {
    // ========== 状态 ==========
    canvasState,
    interactionState,

    // ========== 计算属性 ==========
    showCanvasBounds,
    canvasBoundsStyle,
    canvasBackgroundStyle,
    canvasInfoText,

    // ========== 缩放方法 ==========
    setScale,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToActualSize,
    zoomToCenter,

    // ========== 位置方法 ==========
    centerCanvas,
    panToPosition,
    panBy,

    // ========== 坐标转换 ==========
    stageToCanvas,
    canvasToStage,

    // ========== 实用工具 ==========
    snapToGrid,
    clampToCanvas,
    getVisibleArea,
    isPointVisible,
    updateContainerSize,
    resetCanvas,

    // ========== 鼠标事件 ==========
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleContextMenu,

    // ========== 滚轮事件 ==========
    handleWheel,

    // ========== 键盘事件 ==========
    handleKeyDown,
    handleKeyUp,

    // ========== 触摸事件 ==========
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,

    // ========== 拖拽事件 ==========
    handleDragOver,
    handleDragEnter,
    handleDragLeave,
    handleDrop,

    // ========== 工具方法 ==========
    getCanvasPointerPosition,
    getCanvasMousePosition,
    startPanning,
    stopPanning,

    // ========== 常量 ==========
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    GRID_SIZE,
    MIN_SCALE,
    MAX_SCALE,
  }
}
