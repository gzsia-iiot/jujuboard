<template>
  <konva-transformer
    v-if="hasSelectedNode"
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

// 获取选中的节点实例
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

  transformer.nodes(getSelectedNodes())
}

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

// transformer配置
const transformerConfig = computed(() => ({
  anchorStroke: '#81C784',
  anchorSize: 8,
  padding: 0,
  anchorCornerRadius: 2,
  borderStroke: '#81C784',
  ignoreStroke: true, //不会缩放线的宽度
  shouldOverdrawWholeArea: true, // 覆盖在图形上，以响应事件
  enabledAnchors: [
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
  boundBoxFunc: (oldBox, newBox) => {
    // 限制变换后的边界框大小
    if (newBox.width < 20 || newBox.height < 20) {
      return oldBox // 如果新框太小，返回旧框
    }
    return newBox // 否则返回新框
  },
}))

const getTransformedNodeAttrs = (node) => {
  const attrs = node.getAttrs()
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
