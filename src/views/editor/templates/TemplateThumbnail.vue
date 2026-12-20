<template>
  <div ref="container" class="template-thumbnail" aria-hidden="true"></div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import Konva from 'konva'
import type { DeviceTemplate } from '@/core/templates/deviceTemplate'
import { destroyKonvaNode } from '@/core/Node'
import { drawTemplate } from '@/core/renderers/template'

const WIDTH = 76
const HEIGHT = 64

const props = defineProps<{ template: DeviceTemplate }>()
const container = ref<HTMLDivElement | null>(null)
let stage: Konva.Stage | null = null
let content: Konva.Group | null = null

// 直接按图元绘制，不保存图片，模板修改后不会显示旧的样子。
onMounted(() => {
  const { width, height } = props.template
  const scale = Math.min(WIDTH / width, HEIGHT / height)
  stage = new Konva.Stage({ container: container.value!, width: WIDTH, height: HEIGHT })
  content = new Konva.Group({
    x: (WIDTH - width * scale) / 2,
    y: (HEIGHT - height * scale) / 2,
    scaleX: scale,
    scaleY: scale,
  })
  const layer = new Konva.Layer({ listening: false })
  layer.add(content)
  stage.add(layer)
  drawTemplate(content, props.template)
})

onUnmounted(() => {
  // 图片可能还在读取，先逐个清理。
  content?.getChildren().slice().forEach(destroyKonvaNode)
  stage?.destroy()
})
</script>

<style scoped>
.template-thumbnail {
  width: 76px;
  height: 64px;
  /* 拖动由外层的条目处理。 */
  pointer-events: none;
}
</style>
