<template>
  <konva-group
    ref="group"
    :config="groupConfig"
    @transform="syncHandleVisualScale"
    @transformend="resetHandleVisualScale"
  >
    <konva-rect v-if="showHandles" :config="selectionOutlineConfig"></konva-rect>

    <!-- 管线底色 -->
    <konva-line :config="lineConfig"></konva-line>

    <!-- 流动动画层 -->
    <konva-line ref="flowLine" :config="flowLineConfig"></konva-line>

    <konva-circle
      v-for="(point, index) in editablePoints"
      v-if="showHandles"
      :key="`point-${index}`"
      :config="createPointHandleConfig(point)"
      @mousedown="startPointDrag(index, $event)"
      @touchstart="startPointDrag(index, $event)"
    ></konva-circle>

    <konva-circle
      v-for="(handle, index) in segmentHandles"
      v-if="showHandles"
      :key="`segment-${index}`"
      :config="createSegmentHandleConfig(handle)"
      @mousedown="startSegmentDrag(handle.segmentIndex, $event)"
      @touchstart="startSegmentDrag(handle.segmentIndex, $event)"
    ></konva-circle>
  </konva-group>
</template>

<script setup>
import { computed, ref, watch, onMounted, onUnmounted, nextTick, useTemplateRef } from 'vue'
import Konva from 'konva'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'

const MIN_LINE_WIDTH = 20
const HANDLE_RADIUS = 5
const MIDPOINT_RADIUS = 3
const OUTLINE_PADDING_X = 12
const OUTLINE_PADDING_Y = 16

const createDefaultPoints = (config) => {
  const width = Number.isFinite(config.width) ? config.width : 220
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
  ]
}

const normalizePointList = (config) => {
  if (Array.isArray(config.points) && config.points.length >= 4) {
    const points = []

    for (let index = 0; index < config.points.length; index += 2) {
      const x = config.points[index]
      const y = config.points[index + 1]

      if (Number.isFinite(x) && Number.isFinite(y)) {
        points.push({ x, y })
      }
    }

    if (points.length >= 2) {
      return points
    }
  }

  return createDefaultPoints(config)
}

const flattenPoints = (points) => points.flatMap((point) => [point.x, point.y])

const getPointsBounds = (points) => {
  const xValues = points.map((point) => point.x)
  const yValues = points.map((point) => point.y)
  const minX = Math.min(...xValues)
  const minY = Math.min(...yValues)
  const maxX = Math.max(...xValues)
  const maxY = Math.max(...yValues)

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const nodeStore = useEditorNodesStore()
const selectionStore = useEditorSelectionStore()
const groupRef = useTemplateRef('group')
const flowLineRef = useTemplateRef('flowLine')

const localPoints = ref(normalizePointList(props.config))
const activeDrag = ref(null)
const handleVisualScale = ref({ x: 1, y: 1 })
const transformerSyncFrame = ref(0)
let flowAnimation = null

watch(
  () => [props.config.points, props.config.width],
  () => {
    if (activeDrag.value) return

    localPoints.value = normalizePointList(props.config)
  },
  { immediate: true },
)

const showHandles = computed(() => {
  return selectionStore.count === 1 && selectionStore.isSelected(props.config.id)
})

const editablePoints = computed(() => localPoints.value)

const segmentHandles = computed(() => {
  return editablePoints.value.slice(0, -1).map((point, index) => {
    const nextPoint = editablePoints.value[index + 1]
    return {
      segmentIndex: index,
      x: (point.x + nextPoint.x) / 2,
      y: (point.y + nextPoint.y) / 2,
    }
  })
})

const pointBounds = computed(() => getPointsBounds(editablePoints.value))

const isPreviewMode = computed(() => props.config.runtimeContext?.mode === 'preview')

const groupConfig = computed(() => {
  return {
    ...props.config,
    draggable: props.config.draggable && !activeDrag.value,
  }
})

const lineConfig = computed(() => {
  return {
    points: flattenPoints(editablePoints.value),
    hitStrokeWidth: props.config.hitStrokeWidth || 24,
    bezier: false,
    strokeScaleEnabled: false,
    stroke: props.config.stroke,
    strokeWidth: props.config.strokeWidth,
    opacity: props.config.opacity,
    lineCap: props.config.lineCap || 'round',
    lineJoin: props.config.lineJoin || 'round',
    visible: props.config.properties?.visible ?? true,
  }
})

const flowDash = computed(() => {
  const segment = Number.isFinite(props.config.flowDashLength)
    ? Math.max(1, props.config.flowDashLength)
    : 12
  const gap = Number.isFinite(props.config.flowDashGap) ? Math.max(1, props.config.flowDashGap) : 8
  return [segment, gap]
})

const flowLineConfig = computed(() => {
  return {
    points: flattenPoints(editablePoints.value),
    strokeScaleEnabled: false,
    stroke: props.config.flowColor || '#38bdf8',
    strokeWidth: Number.isFinite(props.config.flowWidth)
      ? Math.max(1, props.config.flowWidth)
      : Math.max(1, props.config.strokeWidth - 2),
    opacity: props.config.opacity,
    lineCap: props.config.lineCap || 'round',
    lineJoin: props.config.lineJoin || 'round',
    dash: flowDash.value,
    dashOffset: 0,
    listening: false,
    visible: props.config.properties?.visible ?? true,
  }
})

const selectionOutlineConfig = computed(() => {
  return {
    x: pointBounds.value.minX - OUTLINE_PADDING_X,
    y: pointBounds.value.minY - OUTLINE_PADDING_Y,
    width: pointBounds.value.width + OUTLINE_PADDING_X * 2,
    height: pointBounds.value.height + OUTLINE_PADDING_Y * 2,
    stroke: '#81C784',
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    cornerRadius: 6,
    listening: false,
  }
})

const createPointHandleConfig = (point) => ({
  x: point.x,
  y: point.y,
  radius: HANDLE_RADIUS,
  fill: '#ffffff',
  stroke: '#81C784',
  strokeWidth: 2,
  strokeScaleEnabled: false,
  scaleX: handleVisualScale.value.x,
  scaleY: handleVisualScale.value.y,
})

const createSegmentHandleConfig = (handle) => ({
  x: handle.x,
  y: handle.y,
  radius: MIDPOINT_RADIUS,
  fill: '#81C784',
  stroke: '#ffffff',
  strokeWidth: 1.5,
  strokeScaleEnabled: false,
  scaleX: handleVisualScale.value.x,
  scaleY: handleVisualScale.value.y,
})

const clonePoints = () => editablePoints.value.map((point) => ({ ...point }))

const getGroupNode = () => groupRef.value?.getNode()
const getFlowLineNode = () => flowLineRef.value?.getNode()

const getAttachedTransformer = () => {
  const group = getGroupNode()
  const stage = group?.getStage?.()
  if (!group || !stage) return null

  const transformer = stage.findOne('Transformer')
  if (!transformer) return null

  const attachedNodes = transformer.nodes?.() ?? []
  return attachedNodes.some((node) => node === group || node.id?.() === props.config.id)
    ? transformer
    : null
}

const syncTransformerToLivePoints = () => {
  if (!showHandles.value) return
  if (transformerSyncFrame.value) return

  transformerSyncFrame.value = requestAnimationFrame(async () => {
    transformerSyncFrame.value = 0
    await nextTick()

    const transformer = getAttachedTransformer()
    if (!transformer) return

    transformer.forceUpdate()
    transformer.getLayer()?.batchDraw()
  })
}

const getInverseScale = (value) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.0001) {
    return 1
  }

  return 1 / value
}

const syncHandleVisualScale = () => {
  const group = getGroupNode()
  if (!group) return

  handleVisualScale.value = {
    x: getInverseScale(group.scaleX()),
    y: getInverseScale(group.scaleY()),
  }
}

const resetHandleVisualScale = () => {
  handleVisualScale.value = { x: 1, y: 1 }
}

const getLocalPointerPosition = (nativeEvent) => {
  const group = getGroupNode()
  const stage = group?.getStage?.()
  if (!group || !stage) return null

  stage.setPointersPositions(nativeEvent)
  const pointer = stage.getPointerPosition()
  if (!pointer) return null

  const transform = group.getAbsoluteTransform().copy()
  transform.invert()
  return transform.point(pointer)
}

const updatePointAtIndex = (pointIndex, nextPoint) => {
  const nextPoints = clonePoints()
  nextPoints[pointIndex] = nextPoint
  localPoints.value = nextPoints
  syncTransformerToLivePoints()
}

const insertPointAtIndex = (pointIndex, nextPoint) => {
  const nextPoints = clonePoints()
  nextPoints.splice(pointIndex, 0, nextPoint)
  localPoints.value = nextPoints
  syncTransformerToLivePoints()
}

const getSegmentLength = (startPoint, endPoint) => {
  return Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y)
}

const startPointDrag = (pointIndex, event) => {
  event.cancelBubble = true
  activeDrag.value = {
    type: 'point',
    pointIndex,
  }
  bindPointerEvents()
}

const startSegmentDrag = (segmentIndex, event) => {
  event.cancelBubble = true
  activeDrag.value = {
    type: 'segment',
    segmentIndex,
  }
  bindPointerEvents()
}

const updateActiveDragPoint = (localPoint) => {
  if (!activeDrag.value) return

  if (activeDrag.value.type === 'segment') {
    const insertIndex = activeDrag.value.segmentIndex + 1
    insertPointAtIndex(insertIndex, localPoint)
    activeDrag.value = {
      type: 'point',
      pointIndex: insertIndex,
    }
    return
  }

  const pointIndex = activeDrag.value.pointIndex
  const previousPoint = editablePoints.value[pointIndex - 1]
  const nextPoint = editablePoints.value[pointIndex + 1]
  let nextValue = { ...localPoint }

  if (previousPoint && getSegmentLength(previousPoint, nextValue) < MIN_LINE_WIDTH) {
    const ratio = MIN_LINE_WIDTH / Math.max(getSegmentLength(previousPoint, nextValue), 0.0001)
    nextValue = {
      x: previousPoint.x + (nextValue.x - previousPoint.x) * ratio,
      y: previousPoint.y + (nextValue.y - previousPoint.y) * ratio,
    }
  }

  if (nextPoint && getSegmentLength(nextValue, nextPoint) < MIN_LINE_WIDTH) {
    const ratio = MIN_LINE_WIDTH / Math.max(getSegmentLength(nextValue, nextPoint), 0.0001)
    nextValue = {
      x: nextPoint.x + (nextValue.x - nextPoint.x) * ratio,
      y: nextPoint.y + (nextValue.y - nextPoint.y) * ratio,
    }
  }

  updatePointAtIndex(pointIndex, nextValue)
}

const handlePointerMove = (nativeEvent) => {
  const localPoint = getLocalPointerPosition(nativeEvent)
  if (!localPoint) return

  if ('touches' in nativeEvent) {
    nativeEvent.preventDefault?.()
  }

  updateActiveDragPoint(localPoint)
}

const normalizeCommittedLine = () => {
  const bounds = getPointsBounds(editablePoints.value)
  const normalizedPoints = editablePoints.value.map((point) => ({
    x: point.x - bounds.minX,
    y: point.y - bounds.minY,
  }))

  localPoints.value = normalizedPoints

  nodeStore.updateNodeWithHistory(props.config.id, {
    x: (Number.isFinite(props.config.x) ? props.config.x : 0) + bounds.minX,
    y: (Number.isFinite(props.config.y) ? props.config.y : 0) + bounds.minY,
    width: bounds.width,
    height: bounds.height,
    points: flattenPoints(normalizedPoints),
  })
}

const handlePointerUp = () => {
  if (!activeDrag.value) return

  activeDrag.value = null
  unbindPointerEvents()
  normalizeCommittedLine()
}

const bindPointerEvents = () => {
  window.addEventListener('mousemove', handlePointerMove)
  window.addEventListener('mouseup', handlePointerUp)
  window.addEventListener('touchmove', handlePointerMove, { passive: false })
  window.addEventListener('touchend', handlePointerUp)
  window.addEventListener('touchcancel', handlePointerUp)
}

const unbindPointerEvents = () => {
  window.removeEventListener('mousemove', handlePointerMove)
  window.removeEventListener('mouseup', handlePointerUp)
  window.removeEventListener('touchmove', handlePointerMove)
  window.removeEventListener('touchend', handlePointerUp)
  window.removeEventListener('touchcancel', handlePointerUp)
}

const shouldAnimateFlow = computed(() => {
  return isPreviewMode.value && props.config.flowEnabled !== false
})

const startFlowAnimation = async () => {
  if (flowAnimation) return

  await nextTick()
  const node = getFlowLineNode()
  const layer = node?.getLayer()
  if (!node || !layer) return

  flowAnimation = new Konva.Animation((frame) => {
    if (!props.config.flowEnabled || !frame) return

    const speed = Number.isFinite(props.config.flowSpeed) ? props.config.flowSpeed : 60
    const dt = frame.timeDiff / 1000
    const direction = props.config.flowReverse ? -1 : 1
    const nextOffset = node.dashOffset() - speed * dt * direction
    node.dashOffset(nextOffset)
  }, layer)

  flowAnimation.start()
}

const stopFlowAnimation = () => {
  if (!flowAnimation) return

  flowAnimation.stop()
  flowAnimation = null
}

watch(shouldAnimateFlow, (animate) => {
  if (animate) {
    startFlowAnimation()
  } else {
    stopFlowAnimation()
  }
})

onMounted(() => {
  if (shouldAnimateFlow.value) {
    startFlowAnimation()
  }
})

onUnmounted(() => {
  if (transformerSyncFrame.value) {
    cancelAnimationFrame(transformerSyncFrame.value)
  }
  unbindPointerEvents()
  resetHandleVisualScale()
  stopFlowAnimation()
})
</script>
