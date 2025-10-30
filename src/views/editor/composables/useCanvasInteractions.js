import { ref, onMounted, onUnmounted } from 'vue'

/**
 * 画布交互相关的组合式函数
 * 处理鼠标、键盘、触摸等交互事件
 */
export function useCanvasInteractions(getStage, canvasControls) {
  const {
    scale,
    canvasState,
    setScale,
    stageToCanvas,
    snapToGrid,
    panBy,
    zoomIn,
    zoomOut,
    zoomToActualSize,
    MIN_SCALE,
    MAX_SCALE,
  } = canvasControls

  // 交互状态
  const interactionState = ref({
    isPanning: false,
    isSpacePressed: false,
    panStart: { x: 0, y: 0 },
    stageStartPos: { x: 0, y: 0 },
    lastPointerPos: { x: 0, y: 0 },
  })

  // 鼠标事件处理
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

  // 平移操作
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

  // 滚轮缩放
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

    // 使用统一的缩放方法，以鼠标位置为中心
    setScale(newScale, pointer)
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

  // 键盘事件处理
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

  // 触摸事件处理 (移动设备支持)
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

  // 工具方法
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

  // 拖拽处理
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

  // 生命周期管理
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
    // 状态
    interactionState,

    // 鼠标事件
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleContextMenu,

    // 滚轮事件
    handleWheel,

    // 键盘事件
    handleKeyDown,
    handleKeyUp,

    // 触摸事件
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,

    // 拖拽事件
    handleDragOver,
    handleDragEnter,
    handleDragLeave,
    handleDrop,

    // 工具方法
    getCanvasPointerPosition,
    getCanvasMousePosition,
    startPanning,
    stopPanning,
  }
}
