<template>
  <konva-image :config="mergedConfig"></konva-image>
</template>

<script setup>
import { computed } from 'vue'
import { useImage } from 'vue-konva'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const [image] = useImage(props.config.svgUrl || props.config.url)

const mergedConfig = computed(() => {
  return {
    ...props.config,
    image: image.value ?? undefined,
  }
})
</script>
