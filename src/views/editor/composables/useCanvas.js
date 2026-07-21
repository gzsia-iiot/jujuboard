import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { EDITOR_VISUAL_DEFAULTS } from './feedbackVisuals.js'

/**
 * 编辑器画布的唯一控制入口。
 * 负责统一处理视口、网格、缩放、平移和鼠标/触摸交互。
 * 不负责节点业务命令、选区语义和工具栏 UI 组织。
 */
export function useCanvas(getStage) {
  const settingsStore = useEditorSettingsStore()
  const { scale, showCanvasBounds } = storeToRefs(settingsStore)

  // 从 store 中获取状态和常量
  const {
    canvasState,
    viewportState: editorViewportState,
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    GRID_SIZE,
    MIN_SCALE,
    MAX_SCALE,
    SCALE_STEP,
    setScale: storeSetScale,
    updateContainerSize,
  } = settingsStore

  const VIEWPORT_PADDING = 240
  let drawFrameId = 0
  const viewportState = ref({
    x: 0,
    y: 0,
    scaleX: scale.value || 1,
    scaleY: scale.value || 1,
  })

  const getCanvasSize = () => ({
    width: Math.max(1, canvasState.width || CANVAS_WIDTH),
    height: Math.max(1, canvasState.height || CANVAS_HEIGHT),
  })

  const withAlpha = (color, alpha) => {
    if (typeof color !== 'string') {
      return `rgba(203, 213, 225, ${alpha})`
    }

    if (color.startsWith('#')) {
      let hex = color.slice(1)

      if (hex.length === 3) {
        hex = hex
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      }

      if (hex.length === 6) {
        const red = parseInt(hex.slice(0, 2), 16)
        const green = parseInt(hex.slice(2, 4), 16)
        const blue = parseInt(hex.slice(4, 6), 16)

        if ([red, green, blue].every(Number.isFinite)) {
          return `rgba(${red}, ${green}, ${blue}, ${alpha})`
        }
      }
    }

    return color
  }

  const getGridPatternStyle = (scaleValue) => {
    const minorGridSize = GRID_SIZE * scaleValue
    const majorGridSize = minorGridSize * 8
    const baseGridColor =
      settingsStore.themeSettings.gridColor || EDITOR_VISUAL_DEFAULTS.gridBaseColor

    if (majorGridSize < 10) {
      return null
    }

    const showMinorGrid = minorGridSize >= 14
    const majorGridColor = withAlpha(baseGridColor, minorGridSize >= 20 ? 0.66 : 0.52)
    const minorGridColor = withAlpha(baseGridColor, minorGridSize >= 20 ? 0.22 : 0.14)

    if (!showMinorGrid) {
      return {
        backgroundImage: [
          `linear-gradient(to right, ${majorGridColor} 1px, transparent 1px)`,
          `linear-gradient(to bottom, ${majorGridColor} 1px, transparent 1px)`,
        ].join(', '),
        backgroundSize: [
          `${majorGridSize}px ${majorGridSize}px`,
          `${majorGridSize}px ${majorGridSize}px`,
        ].join(', '),
        backgroundPosition: '0 0, 0 0',
      }
    }

    return {
      backgroundImage: [
        `linear-gradient(to right, ${majorGridColor} 1px, transparent 1px)`,
        `linear-gradient(to bottom, ${majorGridColor} 1px, transparent 1px)`,
        `linear-gradient(to right, ${minorGridColor} 1px, transparent 1px)`,
        `linear-gradient(to bottom, ${minorGridColor} 1px, transparent 1px)`,
      ].join(', '),
      backgroundSize: [
        `${majorGridSize}px ${majorGridSize}px`,
        `${majorGridSize}px ${majorGridSize}px`,
        `${minorGridSize}px ${minorGridSize}px`,
        `${minorGridSize}px ${minorGridSize}px`,
      ].join(', '),
      backgroundPosition: '0 0, 0 0, 0 0, 0 0',
    }
  }

  // ========== 交互状态 ==========
  const interactionState = ref({
    isPanning: false,
    isSpacePressed: false,
    allowPanInertia: false,
    panStart: { x: 0, y: 0 },
    stageStartPos: { x: 0, y: 0 },
    panVelocity: { x: 0, y: 0 },
    lastPanPoint: { x: 0, y: 0 },
    lastPanTimestamp: 0,
    lastPointerPos: { x: 0, y: 0 },
  })

  const touchState = ref({
    isPinching: false,
    pinchDistance: 0,
    pinchScale: 1,
    pinchCenter: { x: 0, y: 0 },
    pinchAnchor: { x: 0, y: 0 },
  })

  const inertiaState = {
    frameId: 0,
    velocityX: 0,
    velocityY: 0,
    lastTime: 0,
  }

  const syncViewportState = (stage = getStage?.()) => {
    if (!stage) return

    const stagePos = stage.position()
    const stageScale = stage.scale()

    viewportState.value = {
      x: Number.isFinite(stagePos.x) ? stagePos.x : 0,
      y: Number.isFinite(stagePos.y) ? stagePos.y : 0,
      scaleX: Number.isFinite(stageScale.x) && stageScale.x > 0 ? stageScale.x : 1,
      scaleY: Number.isFinite(stageScale.y) && stageScale.y > 0 ? stageScale.y : 1,
    }
  }

  // ========== 计算属性 ==========
  const canvasBoundsStyle = computed(() => {
    if (!showCanvasBounds.value) return {}

    const { width: canvasWidth, height: canvasHeight } = getCanvasSize()

    // 确保所有值都是有效数字
    const posX = viewportState.value.x
    const posY = viewportState.value.y
    const scaleX = viewportState.value.scaleX
    const scaleY = viewportState.value.scaleY

    return {
      left: `${posX}px`,
      top: `${posY}px`,
      width: `${canvasWidth * scaleX}px`,
      height: `${canvasHeight * scaleY}px`,
      transform: 'translate(0, 0)',
    }
  })

  const canvasAreaStyle = computed(() => {
    const { width: canvasWidth, height: canvasHeight } = getCanvasSize()
    const posX = viewportState.value.x
    const posY = viewportState.value.y
    const scaleX = viewportState.value.scaleX
    const scaleY = viewportState.value.scaleY

    return {
      position: 'absolute',
      left: `${posX}px`,
      top: `${posY}px`,
      width: `${canvasWidth * scaleX}px`,
      height: `${canvasHeight * scaleY}px`,
      pointerEvents: 'none',
      overflow: 'hidden',
    }
  })

  const canvasBackgroundStyle = computed(() => {
    const bgColor = settingsStore.themeSettings.canvasBackground || '#ffffff'
    const bgImage = settingsStore.themeSettings.canvasBackgroundImage
    const fit = settingsStore.themeSettings.canvasBackgroundImageFit || 'cover'

    const style = {
      backgroundColor: bgColor,
    }

    if (bgImage) {
      style.backgroundImage = `url(${bgImage})`
      style.backgroundPosition = 'center'

      if (fit === 'cover') {
        style.backgroundSize = 'cover'
        style.backgroundRepeat = 'no-repeat'
      } else if (fit === 'contain') {
        style.backgroundSize = 'contain'
        style.backgroundRepeat = 'no-repeat'
      } else if (fit === 'repeat') {
        style.backgroundSize = 'auto'
        style.backgroundRepeat = 'repeat'
      } else {
        style.backgroundSize = 'auto'
        style.backgroundRepeat = 'no-repeat'
      }
    }

    return style
  })

  const canvasGridStyle = computed(() => {
    if (!canvasState.showGrid) {
      return {}
    }

    const gridPatternStyle = getGridPatternStyle(viewportState.value.scaleX)
    if (!gridPatternStyle) {
      return {}
    }

    return {
      ...gridPatternStyle,
      backgroundRepeat: 'repeat',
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

  const requestStageDraw = () => {
    if (drawFrameId) return

    drawFrameId = window.requestAnimationFrame(() => {
      drawFrameId = 0
      const stage = getStage?.()
      stage?.batchDraw()
    })
  }

  const getContainerSize = () => ({
    width: Math.max(1, editorViewportState.width || 1),
    height: Math.max(1, editorViewportState.height || 1),
  })

  const getViewportPadding = (scaleValue) => {
    const safeScale = Number.isFinite(scaleValue) && scaleValue > 0 ? scaleValue : scale.value || 1
    return Math.max(80, VIEWPORT_PADDING * Math.min(1, safeScale))
  }

  const clampStagePosition = (position, scaleValue = scale.value || 1) => {
    const { width: containerWidth, height: containerHeight } = getContainerSize()
    const { width: canvasWidth, height: canvasHeight } = getCanvasSize()
    const scaledCanvasWidth = canvasWidth * scaleValue
    const scaledCanvasHeight = canvasHeight * scaleValue
    const padding = getViewportPadding(scaleValue)

    let minX = containerWidth - scaledCanvasWidth - padding
    let maxX = padding
    let minY = containerHeight - scaledCanvasHeight - padding
    let maxY = padding

    if (scaledCanvasWidth <= containerWidth) {
      const centeredX = (containerWidth - scaledCanvasWidth) / 2
      minX = centeredX - padding
      maxX = centeredX + padding
    }

    if (scaledCanvasHeight <= containerHeight) {
      const centeredY = (containerHeight - scaledCanvasHeight) / 2
      minY = centeredY - padding
      maxY = centeredY + padding
    }

    return {
      x: Math.min(maxX, Math.max(minX, position.x)),
      y: Math.min(maxY, Math.max(minY, position.y)),
    }
  }

  const applyViewport = ({ nextScale = null, nextPosition = null, centerPoint = null } = {}) => {
    const stage = getStage?.()
    if (!stage) return

    const currentScale = stage.scaleX() || scale.value || 1
    const targetScale = Math.max(
      MIN_SCALE,
      Math.min(MAX_SCALE, Number.isFinite(nextScale) && nextScale > 0 ? nextScale : currentScale),
    )

    let targetPosition =
      nextPosition && Number.isFinite(nextPosition.x) && Number.isFinite(nextPosition.y)
        ? { ...nextPosition }
        : { ...stage.position() }

    if (centerPoint && Number.isFinite(centerPoint.x) && Number.isFinite(centerPoint.y)) {
      const anchorPoint = {
        x: (centerPoint.x - stage.x()) / currentScale,
        y: (centerPoint.y - stage.y()) / currentScale,
      }

      targetPosition = {
        x: centerPoint.x - anchorPoint.x * targetScale,
        y: centerPoint.y - anchorPoint.y * targetScale,
      }
    }

    const clampedPosition = clampStagePosition(targetPosition, targetScale)

    if (Math.abs(targetScale - currentScale) > 0.0001) {
      stage.scale({ x: targetScale, y: targetScale })
      storeSetScale(targetScale)
    }

    stage.position(clampedPosition)
    syncViewportState(stage)
    requestStageDraw()
  }

  const zoomAroundPoint = (targetScale, centerPoint) => {
    applyViewport({ nextScale: targetScale, centerPoint })
  }

  const normalizeWheelDelta = (event) => {
    const { height: containerHeight } = getContainerSize()
    const modeFactor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? containerHeight : 1

    return {
      x: event.deltaX * modeFactor,
      y: event.deltaY * modeFactor,
    }
  }

  const getTouchDistance = (touches) => {
    if (touches.length < 2) return 0

    const [firstTouch, secondTouch] = touches
    return Math.hypot(
      secondTouch.clientX - firstTouch.clientX,
      secondTouch.clientY - firstTouch.clientY,
    )
  }

  const getTouchCenter = (touches) => {
    if (touches.length === 0) {
      return { x: 0, y: 0 }
    }

    if (touches.length === 1) {
      return { x: touches[0].clientX, y: touches[0].clientY }
    }

    const [firstTouch, secondTouch] = touches
    return {
      x: (firstTouch.clientX + secondTouch.clientX) / 2,
      y: (firstTouch.clientY + secondTouch.clientY) / 2,
    }
  }

  const resetPanVelocity = (point) => {
    interactionState.value.panVelocity = { x: 0, y: 0 }
    interactionState.value.lastPanPoint = { ...point }
    interactionState.value.lastPanTimestamp = performance.now()
  }

  const trackPanVelocity = (point) => {
    const now = performance.now()
    const elapsed = now - interactionState.value.lastPanTimestamp

    if (!elapsed || elapsed <= 0) {
      interactionState.value.lastPanPoint = { ...point }
      interactionState.value.lastPanTimestamp = now
      return
    }

    const sampleVelocity = {
      x: (point.x - interactionState.value.lastPanPoint.x) / elapsed,
      y: (point.y - interactionState.value.lastPanPoint.y) / elapsed,
    }

    interactionState.value.panVelocity = {
      x: interactionState.value.panVelocity.x * 0.65 + sampleVelocity.x * 0.35,
      y: interactionState.value.panVelocity.y * 0.65 + sampleVelocity.y * 0.35,
    }
    interactionState.value.lastPanPoint = { ...point }
    interactionState.value.lastPanTimestamp = now
  }

  const stopInertiaPan = () => {
    if (inertiaState.frameId) {
      window.cancelAnimationFrame(inertiaState.frameId)
      inertiaState.frameId = 0
    }

    inertiaState.velocityX = 0
    inertiaState.velocityY = 0
    inertiaState.lastTime = 0
  }

  const startInertiaPan = () => {
    const stage = getStage?.()
    if (!stage) return

    const speed = Math.hypot(
      interactionState.value.panVelocity.x,
      interactionState.value.panVelocity.y,
    )

    if (speed < 0.02) return

    stopInertiaPan()
    inertiaState.velocityX = interactionState.value.panVelocity.x * 16
    inertiaState.velocityY = interactionState.value.panVelocity.y * 16
    inertiaState.lastTime = performance.now()

    const tick = () => {
      const activeStage = getStage?.()
      if (!activeStage) {
        stopInertiaPan()
        return
      }

      const now = performance.now()
      const elapsed = Math.min(32, now - inertiaState.lastTime || 16)
      inertiaState.lastTime = now

      const beforePosition = activeStage.position()
      applyViewport({
        nextPosition: {
          x: beforePosition.x + inertiaState.velocityX * (elapsed / 16),
          y: beforePosition.y + inertiaState.velocityY * (elapsed / 16),
        },
      })

      const afterPosition = activeStage.position()
      const movedDistance = Math.hypot(
        afterPosition.x - beforePosition.x,
        afterPosition.y - beforePosition.y,
      )

      const decay = Math.pow(0.9, elapsed / 16)
      inertiaState.velocityX *= decay
      inertiaState.velocityY *= decay

      if (Math.hypot(inertiaState.velocityX, inertiaState.velocityY) < 0.2 || movedDistance < 0.1) {
        stopInertiaPan()
        return
      }

      inertiaState.frameId = window.requestAnimationFrame(tick)
    }

    inertiaState.frameId = window.requestAnimationFrame(tick)
  }

  const zoomToRect = (rect, options = {}) => {
    const { padding = 16, maxScale = MAX_SCALE } = options

    if (
      !rect ||
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return false
    }

    const { width: containerWidth, height: containerHeight } = getContainerSize()
    const availableWidth = Math.max(1, containerWidth - padding * 2)
    const availableHeight = Math.max(1, containerHeight - padding * 2)
    const targetScale = Math.max(
      MIN_SCALE,
      Math.min(maxScale, Math.min(availableWidth / rect.width, availableHeight / rect.height)),
    )

    const targetPosition = {
      x: (containerWidth - rect.width * targetScale) / 2 - rect.x * targetScale,
      y: (containerHeight - rect.height * targetScale) / 2 - rect.y * targetScale,
    }

    applyViewport({ nextScale: targetScale, nextPosition: targetPosition })
    return true
  }

  const panToRect = (rect) => {
    if (
      !rect ||
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return false
    }

    const { width: containerWidth, height: containerHeight } = getContainerSize()
    const currentScale = scale.value || 1
    const targetPosition = {
      x: containerWidth / 2 - (rect.x + rect.width / 2) * currentScale,
      y: containerHeight / 2 - (rect.y + rect.height / 2) * currentScale,
    }

    applyViewport({ nextPosition: targetPosition })
    return true
  }

  const isTouchOnInteractiveNode = (event) => {
    const stage = getStage?.()
    if (!stage) return false

    stage.setPointersPositions(event)
    const pointer = stage.getPointerPosition()
    if (!pointer) return false

    const hitNode = stage.getIntersection(pointer)
    return Boolean(hitNode && hitNode !== stage && hitNode.getParent?.() !== stage)
  }

  // ========== 缩放相关方法 ==========
  const setScale = (newScale, centerPoint = null) => {
    applyViewport({ nextScale: newScale, centerPoint })
  }

  const zoomIn = (centerPoint = null) => {
    setScale(scale.value + SCALE_STEP, centerPoint)
  }

  const zoomOut = (centerPoint = null) => {
    setScale(scale.value - SCALE_STEP, centerPoint)
  }

  const zoomToFit = () => {
    const stage = getStage?.()
    if (!stage) return

    try {
      const { width: canvasWidth, height: canvasHeight } = getCanvasSize()

      if (canvasWidth <= 0 || canvasHeight <= 0) {
        setScale(1)
        nextTick(() => {
          centerCanvas()
        })
        return
      }

      zoomToRect(
        {
          x: 0,
          y: 0,
          width: canvasWidth,
          height: canvasHeight,
        },
        { padding: 16 },
      )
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
    centerCanvas()
  }

  // 以视口中心为基准缩放
  const zoomToCenter = (newScale) => {
    const { width, height } = getContainerSize()
    setScale(newScale, {
      x: width / 2,
      y: height / 2,
    })
  }

  // ========== 画布位置相关方法 ==========
  const centerCanvas = () => {
    const containerWidth = editorViewportState.width || 1200
    const containerHeight = editorViewportState.height || 800
    const currentScale = scale.value || 1
    const { width: canvasWidthValue, height: canvasHeightValue } = getCanvasSize()
    const canvasWidth = canvasWidthValue * currentScale
    const canvasHeight = canvasHeightValue * currentScale

    applyViewport({
      nextPosition: {
        x: (containerWidth - canvasWidth) / 2,
        y: (containerHeight - canvasHeight) / 2,
      },
    })
  }

  const panToPosition = (x, y) => {
    applyViewport({ nextPosition: { x, y } })
  }

  const panBy = (deltaX, deltaY) => {
    const stage = getStage?.()
    if (!stage) return

    const currentPos = stage.position()
    applyViewport({
      nextPosition: {
        x: currentPos.x + deltaX,
        y: currentPos.y + deltaY,
      },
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
    const { width: canvasWidth, height: canvasHeight } = getCanvasSize()

    return {
      x: Math.max(0, Math.min(canvasWidth - width, x)),
      y: Math.max(0, Math.min(canvasHeight - height, y)),
    }
  }

  const getVisibleArea = () => {
    const stage = getStage?.()
    if (!stage) return null

    const topLeft = stageToCanvas(0, 0)
    const bottomRight = stageToCanvas(editorViewportState.width, editorViewportState.height)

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
    stopInertiaPan()
    storeSetScale(1)
    centerCanvas()
    editorViewportState.isPanning = false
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

  // ========== 平移操作 ==========
  const startPanning = (event, options = {}) => {
    const stage = getStage?.()
    if (!stage) return

    stopInertiaPan()

    interactionState.value.isPanning = true
    editorViewportState.isPanning = true
    interactionState.value.allowPanInertia = Boolean(options.allowInertia)
    interactionState.value.panStart = { x: event.clientX, y: event.clientY }
    interactionState.value.stageStartPos = { ...stage.position() }
    resetPanVelocity({ x: event.clientX, y: event.clientY })

    // 添加全局事件监听
    if (options.bindDocumentListeners !== false) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
    }

    requestStageDraw()
  }

  const doPanning = (event) => {
    const stage = getStage?.()
    if (!stage) return

    const deltaX = event.clientX - interactionState.value.panStart.x
    const deltaY = event.clientY - interactionState.value.panStart.y

    applyViewport({
      nextPosition: {
        x: interactionState.value.stageStartPos.x + deltaX,
        y: interactionState.value.stageStartPos.y + deltaY,
      },
    })

    trackPanVelocity({ x: event.clientX, y: event.clientY })
  }

  const stopPanning = (options = {}) => {
    interactionState.value.isPanning = false
    editorViewportState.isPanning = false

    const allowInertia =
      options.allowInertia !== undefined
        ? options.allowInertia
        : interactionState.value.allowPanInertia

    interactionState.value.allowPanInertia = false

    // 移除全局事件监听
    if (options.unbindDocumentListeners !== false) {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    if (allowInertia) {
      startInertiaPan()
    }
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

    const oldScale = stage.scaleX()
    const delta = normalizeWheelDelta(event.evt)
    let newScale = oldScale * Math.exp(-delta.y * 0.0015)

    // 限制缩放范围
    newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale))

    // 避免无意义的微小变化
    if (Math.abs(newScale - oldScale) < 0.001) return

    zoomAroundPoint(newScale, pointer)
  }

  const handlePanWheel = (event) => {
    const delta = normalizeWheelDelta(event.evt)
    const horizontalDelta = event.evt.shiftKey && Math.abs(delta.x) < 1 ? delta.y : delta.x

    panBy(-horizontalDelta, -delta.y)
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
        break
    }
  }

  // ========== 触摸事件处理 ==========
  const handleTouchStart = (event) => {
    stopInertiaPan()

    if (event.touches.length === 2) {
      if (interactionState.value.isPanning) {
        stopPanning({ allowInertia: false, unbindDocumentListeners: false })
      }

      const stage = getStage?.()
      if (!stage) return

      const center = getTouchCenter(event.touches)
      const distance = getTouchDistance(event.touches)
      const currentScale = stage.scaleX() || scale.value || 1

      event.preventDefault()
      touchState.value = {
        isPinching: true,
        pinchDistance: Math.max(distance, 1),
        pinchScale: currentScale,
        pinchCenter: center,
        pinchAnchor: {
          x: (center.x - stage.x()) / currentScale,
          y: (center.y - stage.y()) / currentScale,
        },
      }
      return
    }

    if (event.touches.length === 1) {
      if (isTouchOnInteractiveNode(event)) {
        return
      }

      const touch = event.touches[0]
      event.preventDefault()
      startPanning(
        {
          clientX: touch.clientX,
          clientY: touch.clientY,
        },
        {
          allowInertia: true,
          bindDocumentListeners: false,
        },
      )
    }
  }

  const handleTouchMove = (event) => {
    if (touchState.value.isPinching && event.touches.length >= 2) {
      event.preventDefault()

      const center = getTouchCenter(event.touches)
      const distance = getTouchDistance(event.touches)
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(
          MAX_SCALE,
          touchState.value.pinchScale * (distance / touchState.value.pinchDistance),
        ),
      )

      const nextPosition = {
        x: center.x - touchState.value.pinchAnchor.x * nextScale,
        y: center.y - touchState.value.pinchAnchor.y * nextScale,
      }

      applyViewport({ nextScale, nextPosition })
      touchState.value.pinchCenter = center
      return
    }

    if (event.touches.length === 1 && interactionState.value.isPanning) {
      const touch = event.touches[0]
      event.preventDefault()
      doPanning({
        clientX: touch.clientX,
        clientY: touch.clientY,
      })
    }
  }

  const handleTouchEnd = (event) => {
    if (touchState.value.isPinching && event.touches.length < 2) {
      touchState.value.isPinching = false
    }

    if (touchState.value.isPinching) {
      return
    }

    if (event.touches.length === 1 && !interactionState.value.isPanning) {
      const touch = event.touches[0]
      startPanning(
        {
          clientX: touch.clientX,
          clientY: touch.clientY,
        },
        {
          allowInertia: true,
          bindDocumentListeners: false,
        },
      )
      return
    }

    if (interactionState.value.isPanning) {
      stopPanning({ allowInertia: true, unbindDocumentListeners: false })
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
    syncViewportState()
  })

  onUnmounted(() => {
    // 清理事件监听
    document.removeEventListener('keydown', handleKeyDown)
    document.removeEventListener('keyup', handleKeyUp)
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    stopInertiaPan()

    if (drawFrameId) {
      window.cancelAnimationFrame(drawFrameId)
      drawFrameId = 0
    }
  })

  return {
    // ========== 状态 ==========
    canvasState,
    interactionState,

    // ========== 计算属性 ==========
    showCanvasBounds,
    canvasBoundsStyle,
    canvasAreaStyle,
    canvasBackgroundStyle,
    canvasGridStyle,
    canvasInfoText,

    // ========== 缩放方法 ==========
    setScale,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToActualSize,
    zoomToCenter,
    zoomToRect,
    panToRect,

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
    syncViewportState,

    // ========== 常量 ==========
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    GRID_SIZE,
    MIN_SCALE,
    MAX_SCALE,
  }
}
