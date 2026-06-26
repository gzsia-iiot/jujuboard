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
  const width = Number.isFinite(props.config.width) ? props.config.width : 220
  const height = Number.isFinite(props.config.height) ? props.config.height : 120
  const firstBendX = Number.isFinite(props.config.firstBendX)
    ? props.config.firstBendX
    : Math.round(width * 0.34)
  const secondBendX = Number.isFinite(props.config.secondBendX)
    ? props.config.secondBendX
    : Math.round(width * 0.68)
  const bendY = Number.isFinite(props.config.bendY) ? props.config.bendY : height

  return {
    ...props.config,
    points: [0, 0, firstBendX, 0, secondBendX, bendY, width, bendY],
    lineCap: props.config.lineCap || 'round',
    lineJoin: props.config.lineJoin || 'round',
  }
})
</script>
