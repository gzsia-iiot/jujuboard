<template>
  <konva-arrow :config="mergedConfig"></konva-arrow>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const mergedConfig = computed(() => {
  const width = Number.isFinite(props.config.width) ? props.config.width : 220

  return {
    pointerLength: 14,
    pointerWidth: 14,
    ...props.config,
    points: [0, 0, width, 0],
    bezier: false,
  }
})
</script>
