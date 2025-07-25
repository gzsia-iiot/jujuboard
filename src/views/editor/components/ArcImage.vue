<template>
  <konva-image v-if="!!image" :config="mergedConfig"></konva-image>
  <konva-rect v-else :config="{ width: 100, height: 100, fill: 'gray' }"></konva-rect>
</template>

<script setup>
import { useImage } from 'vue-konva'
import { computed } from 'vue'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const [image] = useImage(props.config.url)

const mergedConfig = computed(() => {
  return {
    ...props.config,
    image: image.value,
  }
})
</script>
