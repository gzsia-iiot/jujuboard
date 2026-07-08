<template>
  <konva-transformer
    v-if="shouldShowTransformer"
    ref="transformer"
    :config="transformerConfig"
    @transformend="handleTransformEnd"
  />
</template>

<script setup>
import { ref, computed, watch, nextTick, useTemplateRef } from 'vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'

// 使用节点管理 store
const nodeManager = useEditorNodesStore()
const { updateNodeWithHistory } = nodeManager
const { nodeList } = nodeManager

const { selectedNodeIds, getStage, getMainLayer } = defineProps({
  selectedNodeIds: {
    type: Array,
    default: () => [],
  },
  getStage: {
    type: Function,
    required: true,
  },
  getMainLayer: {
    type: Function,
    required: true,
  },
})

const transformerRef = useTemplateRef('transformer')

const getTransformer = () => {
  return transformerRef.value?.getNode()
}

const hasSelectedNode = computed(() => {
  return selectedNodeIds.length > 0
})

const arrowComponents = new Set(['arc-arrow'])
const pointLineComponents = new Set(['arc-line', 'arc-pipeline'])

const selectedNodes = computed(() => getSelectedNodes())

const selectedNodeComponents = computed(() => {
  return selectedNodes.value.map((node) => node.getAttrs()?.component).filter(Boolean)
})

const isSingleArrowSelected = computed(() => {
  return (
    selectedNodeComponents.value.length === 1 &&
    arrowComponents.has(selectedNodeComponents.value[0])
  )
})

const isSinglePointLineSelected = computed(() => {
  return (
    selectedNodeComponents.value.length === 1 &&
    pointLineComponents.has(selectedNodeComponents.value[0])
  )
})

const isMultiSelection = computed(() => selectedNodeIds.length > 1)

const shouldShowTransformer = computed(() => hasSelectedNode.value)

const getLinearConnectorBounds = (node) => {
  const mainLayer = getMainLayer()
  if (!mainLayer) return null

  return node.getClientRect({ relativeTo: mainLayer, skipShadow: true })
}

const getMinimumBoxSize = (box) => {
  return {
    width: Math.abs(box.width) < 20 ? 1 : 20,
    height: Math.abs(box.height) < 20 ? 1 : 20,
  }
}

const toPointPairs = (pointList) => {
  if (!Array.isArray(pointList)) return []

  const points = []
  for (let index = 0; index < pointList.length; index += 2) {
    const x = pointList[index]
    const y = pointList[index + 1]
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y })
    }
  }
  return points
}

const flattenPoints = (points) => points.flatMap((point) => [point.x, point.y])

const getPointBounds = (points) => {
  const xValues = points.map((point) => point.x)
  const yValues = points.map((point) => point.y)
  const minX = Math.min(...xValues)
  const minY = Math.min(...yValues)
  const maxX = Math.max(...xValues)
  const maxY = Math.max(...yValues)

  return {
    minX,
    minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

const getSelectedNodes = () => {
  const mainLayer = getMainLayer()

  return selectedNodeIds
    .map((id) => {
      return mainLayer.findOne(`#${id}`)
    })
    .filter(Boolean)
}

const setTransformerNodes = () => {
  const transformer = getTransformer()
  if (!transformer) return

  transformer.nodes(selectedNodes.value)
  transformer.forceUpdate()
  transformer.getLayer()?.batchDraw()
}

const selectedNodeGeometrySignature = computed(() => {
  return selectedNodeIds
    .map((id) => {
      const node = nodeList.find((item) => item.id === id)
      if (!node) return `${id}:missing`

      return JSON.stringify({
        id,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        radius: node.radius,
        innerRadius: node.innerRadius,
        outerRadius: node.outerRadius,
        rotation: node.rotation,
        scaleX: node.scaleX,
        scaleY: node.scaleY,
        points: node.points,
      })
    })
    .join('|')
})

watch(
  () => selectedNodeIds,
  async () => {
    await nextTick()
    if (transformerRef.value) {
      setTransformerNodes()
    }
  },
  { deep: true },
)

watch(selectedNodeGeometrySignature, async () => {
  await nextTick()
  if (transformerRef.value) {
    setTransformerNodes()
  }
})

// transformer配置
const transformerConfig = computed(() => ({
  anchorStroke: '#81C784',
  anchorSize: 8,
  padding: isSingleArrowSelected.value ? 12 : 0,
  anchorCornerRadius: 2,
  borderStroke: '#81C784',
  ignoreStroke: true, //不会缩放线的宽度
  shouldOverdrawWholeArea: !isSinglePointLineSelected.value && !isMultiSelection.value,
  enabledAnchors: isSingleArrowSelected.value
    ? ['middle-left', 'middle-right']
    : [
        'top-left',
        'top-right',
        'bottom-left',
        'bottom-right',
        'middle-left',
        'middle-right',
        'top-center',
        'bottom-center',
      ],
  rotateEnabled: true,
  flipEnabled: false,
  boundBoxFunc: (oldBox, newBox) => {
    if (isSingleArrowSelected.value) {
      const minWidth = getMinimumBoxSize(oldBox).width

      if (Math.abs(newBox.width) < minWidth) {
        return oldBox
      }

      return {
        ...newBox,
        y: oldBox.y,
        height: oldBox.height,
      }
    }

    const minSize = getMinimumBoxSize(oldBox)

    // 对细线类节点保留更小的最小高度/宽度，避免无法缩放。
    if (Math.abs(newBox.width) < minSize.width || Math.abs(newBox.height) < minSize.height) {
      return oldBox
    }

    return newBox
  },
}))

const getTransformedNodeAttrs = (node) => {
  const attrs = node.getAttrs()
  const component = attrs.component
  const scaleX = Number.isFinite(node.scaleX()) ? node.scaleX() : 1
  const scaleY = Number.isFinite(node.scaleY()) ? node.scaleY() : 1
  const nextAttrs = {
    ...attrs,
    x: node.x(),
    y: node.y(),
    rotation: node.rotation(),
    scaleX: 1,
    scaleY: 1,
  }

  if (pointLineComponents.has(component)) {
    const rawPoints = toPointPairs(attrs.points)

    if (rawPoints.length >= 2) {
      const scaledPoints = rawPoints.map((point) => ({
        x: point.x * scaleX,
        y: point.y * scaleY,
      }))
      const bounds = getPointBounds(scaledPoints)
      const normalizedPoints = scaledPoints.map((point) => ({
        x: point.x - bounds.minX,
        y: point.y - bounds.minY,
      }))

      nextAttrs.x = node.x() + bounds.minX
      nextAttrs.y = node.y() + bounds.minY
      nextAttrs.width = bounds.width
      nextAttrs.height = bounds.height
      nextAttrs.points = flattenPoints(normalizedPoints)
    }

    node.scale({ x: 1, y: 1 })
    return nextAttrs
  }

  if (arrowComponents.has(component)) {
    const bounds = getLinearConnectorBounds(node)

    if (bounds) {
      nextAttrs.x = bounds.x
      nextAttrs.width = Math.max(1, bounds.width)
    } else if (Number.isFinite(attrs.width)) {
      nextAttrs.width = Math.max(1, attrs.width * scaleX)
    }

    node.scale({ x: 1, y: 1 })
    if (Number.isFinite(nextAttrs.width)) {
      node.width(nextAttrs.width)
    }

    return nextAttrs
  }

  if (Number.isFinite(attrs.width)) {
    nextAttrs.width = Math.max(1, attrs.width * scaleX)
  }

  if (Number.isFinite(attrs.height)) {
    nextAttrs.height = Math.max(1, attrs.height * scaleY)
  }

  if (Number.isFinite(attrs.radius)) {
    nextAttrs.radius = Math.max(1, attrs.radius * Math.max(scaleX, scaleY))
  }

  if (Number.isFinite(attrs.innerRadius)) {
    nextAttrs.innerRadius = Math.max(1, attrs.innerRadius * Math.max(scaleX, scaleY))
  }

  if (Number.isFinite(attrs.outerRadius)) {
    nextAttrs.outerRadius = Math.max(1, attrs.outerRadius * Math.max(scaleX, scaleY))
  }

  node.scale({ x: 1, y: 1 })
  if (Number.isFinite(nextAttrs.width)) {
    node.width(nextAttrs.width)
  }
  if (Number.isFinite(nextAttrs.height)) {
    node.height(nextAttrs.height)
  }
  if (Number.isFinite(nextAttrs.radius)) {
    node.radius(nextAttrs.radius)
  }
  if (Number.isFinite(nextAttrs.innerRadius)) {
    node.innerRadius(nextAttrs.innerRadius)
  }
  if (Number.isFinite(nextAttrs.outerRadius)) {
    node.outerRadius(nextAttrs.outerRadius)
  }

  return nextAttrs
}

// 处理变换结束事件
const handleTransformEnd = (e) => {
  const tr = getTransformer()
  tr?.nodes().forEach((node) => {
    const newNodeAttrs = getTransformedNodeAttrs(node)
    updateNodeWithHistory(node.id(), newNodeAttrs)
  })
}
</script>
