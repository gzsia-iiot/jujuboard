<template>
  <konva-line :config="mergedConfig"></konva-line>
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
  const width = Number.isFinite(props.config.width) ? props.config.width : 180

  return {
    ...props.config,
    points: [0, 0, width, 0],
    bezier: false,
  }
})
</script>