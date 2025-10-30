<template>
  <konva-transformer
    v-if="hasSelectedNode"
    ref="transformer"
    :config="transformerConfig"
    @transformend="handleTransformEnd"
    @dragend="handleDragEnd"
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
const transformerConfig = {
  anchorStroke: '#81C784',
  anchorSize: 8,
  padding: 6,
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
}

// 处理变换结束事件
const handleTransformEnd = (e) => {
  const tr = getTransformer()
  tr?.nodes().forEach((node) => {
    const newNodeAttrs = node.getAttrs()
    updateNodeWithHistory(node.id(), newNodeAttrs)
  })
}

// // 处理节点拖拽结束事件
const handleDragEnd = (e) => {
  console.log(e)
  const tr = getTransformer()
  tr?.nodes().forEach((node) => {
    const positions = { x: node.x(), y: node.y() }
    updateNodeWithHistory(node.id(), positions)
  })
}
</script>
