<template>
  <konva-image :config="mergedConfig"></konva-image>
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
    image: image.value ?? undefined,
  }
})
</script>
