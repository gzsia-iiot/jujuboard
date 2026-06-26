<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-rect :config="backgroundConfig"></konva-rect>
    <konva-text :config="textConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/en'
import 'dayjs/locale/zh-hk'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const now = ref(new Date())
let timer = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onUnmounted(() => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
})

const displayText = computed(() => {
  const lang = props.config.lang || 'zh-cn'
  const format =
    typeof props.config.format === 'string' && props.config.format.length
      ? props.config.format
      : 'HH:mm:ss'
  return dayjs(now.value).locale(lang).format(format)
})

const groupConfig = computed(() => {
  return {
    ...props.config,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
  }
})

const hitAreaConfig = computed(() => {
  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    fill: 'rgba(0, 0, 0, 0.001)',
    strokeWidth: 0,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: true,
  }
})

const backgroundConfig = computed(() => {
  const cornerRadius = Number(props.config.cornerRadius)

  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    fill: props.config.backgroundFill || 'transparent',
    stroke: props.config.stroke || 'transparent',
    strokeWidth: Number(props.config.strokeWidth) || 0,
    cornerRadius: Number.isFinite(cornerRadius) ? Math.max(0, cornerRadius) : 0,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

const textConfig = computed(() => {
  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    padding: Number(props.config.padding) || 12,
    align: props.config.align || 'center',
    verticalAlign: 'middle',
    text: displayText.value,
    fontSize: Number(props.config.fontSize) || 22,
    fontStyle: props.config.fontStyle || 'normal',
    fontFamily: props.config.fontFamily || 'Arial',
    fill: props.config.fill || '#0f172a',
    lineHeight: Number(props.config.lineHeight) || 1.2,
    opacity: props.config.opacity,
    wrap: 'none',
    ellipsis: true,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})
</script>
