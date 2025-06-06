<template>
  <v-group ref="groupRef" v-bind="groupProps" @transform="updateTransform">
    <teleport :to="parentNode">
      <div ref="htmlRef" :style="computedStyle" v-bind="divProps">
        <slot />
      </div>
    </teleport>
  </v-group>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import Konva from 'konva'
// ai 生成，待优化

// Props
const props = defineProps({
  groupProps: {
    type: Object,
    default: () => ({}),
  },
  divProps: {
    type: Object,
    default: () => ({}),
  },
  transform: {
    type: Boolean,
    default: true,
  },
  transformFunc: {
    type: Function,
    default: null,
  },
  parentNode: {
    type: String,
    default: 'body', // 默认渲染到 body
  },
})

// Refs
const groupRef = ref(null)
const htmlRef = ref(null)

// 计算 DOM 元素的样式
const computedStyle = computed(() => {
  if (!groupRef.value || !props.transform) {
    return {
      position: 'absolute',
      ...props.divProps.style,
    }
  }

  const node = groupRef.value.getNode()
  const stage = node.getStage()
  if (!stage) return { position: 'absolute' }

  // 获取 Konva 节点的绝对变换
  const transform = node.getAbsoluteTransform()
  const { x, y } = transform.getTranslation()
  const scaleX = node.getAbsoluteScale().x
  const scaleY = node.getAbsoluteScale().y
  const rotation = node.getAbsoluteRotation()

  // 应用自定义变换函数
  let transformAttrs = { x, y, scaleX, scaleY, rotation }
  if (props.transformFunc) {
    transformAttrs = props.transformFunc(transformAttrs)
  }

  // 计算 CSS transform
  const transformStyle = `translate(${transformAttrs.x}px, ${transformAttrs.y}px) scale(${transformAttrs.scaleX}, ${transformAttrs.scaleY}) rotate(${transformAttrs.rotation}deg)`

  return {
    position: 'absolute',
    transform: transformStyle,
    transformOrigin: 'top left',
    ...props.divProps.style,
  }
})

// 更新变换
const updateTransform = () => {
  // 触发 computedStyle 重新计算
}

// 确保 Stage 容器有相对定位
onMounted(() => {
  if (groupRef.value) {
    const stage = groupRef.value.getNode()?.getStage()
    if (stage && stage.container()) {
      stage.container().style.position = 'relative'
    }
  }
})

// 清理
onUnmounted(() => {
  if (groupRef.value) {
    const stage = groupRef.value.getNode()?.getStage()
    if (stage) {
      stage.off('transform')
    }
  }
})
</script>
