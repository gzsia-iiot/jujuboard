<template>
  <konva-image :config="mergedConfig"></konva-image>
</template>

<script setup>
import { computed } from 'vue'
import { useImage } from 'vue-konva'

const PLACEHOLDER_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <rect width="100" height="100" fill="#f1f5f9"/>
    <path d="M30 35 H70 V65 H30 Z" fill="none" stroke="#94a3b8" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="42" cy="46" r="5" fill="#94a3b8"/>
    <path d="M35 60 L50 45 L60 55 L70 45 V65 H30 V60 Z" fill="#94a3b8"/>
  </svg>`,
)}`

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const imageUrlRef = computed(() => props.config.imageUrl || PLACEHOLDER_URL)
const [image] = useImage(imageUrlRef)

const mergedConfig = computed(() => {
  const naturalWidth = image.value?.naturalWidth || 100
  const naturalHeight = image.value?.naturalHeight || 100

  return {
    ...props.config,
    image: image.value ?? undefined,
    width: Number.isFinite(props.config.width) ? props.config.width : naturalWidth,
    height: Number.isFinite(props.config.height) ? props.config.height : naturalHeight,
  }
})
</script>
