<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <KonvaDomOverlay :group-props="overlayGroupConfig" :div-props="overlayDivProps">
      <div :style="containerStyle">
        <div :style="headerStyle">
          <span :style="titleStyle">{{ headerText }}</span>
          <span :style="tagStyle">MODAL</span>
        </div>

        <div :style="bodyStyle">
          <iframe
            v-if="resolvedTarget.src"
            :key="resolvedTarget.src"
            :src="resolvedTarget.src"
            :title="iframeTitle"
            :style="previewIframeStyle"
            frameborder="0"
            loading="lazy"
            allow="fullscreen"
            @load="handlePreviewLoad"
          ></iframe>

          <div v-else :style="placeholderStyle">
            {{ placeholderText }}
          </div>

          <div :style="overlayHintStyle">
            {{ overlayHintText }}
          </div>
        </div>

        <ar-modal
          v-model:visible="modalVisible"
          :title="modalTitle"
          :width="modalWidth"
          :footer="false"
          :closable="modalClosable"
          :mask-closable="maskClosable"
          :body-style="modalBodyStyle"
          unmount-on-close
        >
          <div v-if="resolvedTarget.src" :style="modalFrameShellStyle">
            <iframe
              :src="resolvedTarget.src"
              :title="iframeTitle"
              :style="modalIframeStyle"
              frameborder="0"
              allow="fullscreen"
            ></iframe>
          </div>

          <div v-else :style="modalPlaceholderStyle">
            {{ placeholderText }}
          </div>
        </ar-modal>
      </div>
    </KonvaDomOverlay>
  </konva-group>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { KonvaDomOverlay } from '@/components/KonvaDomOverlay.js'
import { resolveScreenTarget } from '@/utils/screenResolver'

const DEFAULT_WIDTH = 420
const DEFAULT_HEIGHT = 240
const DEFAULT_MODAL_WIDTH = 960
const DEFAULT_MODAL_HEIGHT = 640

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const modalVisible = ref(false)
const previewLoadState = ref('idle')
const lastAutoOpenKey = ref('')

const runtimeContext = computed(() => props.config.runtimeContext ?? {})
const isPreviewMode = computed(() => runtimeContext.value.mode === 'preview')
const isVisible = computed(() => props.config.properties?.visible ?? true)
const width = computed(() => Math.max(1, Number(props.config.width) || DEFAULT_WIDTH))
const height = computed(() => Math.max(1, Number(props.config.height) || DEFAULT_HEIGHT))
const borderRadius = computed(() => Math.max(0, Number(props.config.borderRadius) || 12))
const opacity = computed(() => {
  return Number.isFinite(props.config.opacity) ? props.config.opacity : 1
})

const modalWidth = computed(() =>
  Math.max(320, Number(props.config.modalWidth) || DEFAULT_MODAL_WIDTH),
)
const modalHeight = computed(() =>
  Math.max(200, Number(props.config.modalHeight) || DEFAULT_MODAL_HEIGHT),
)
const modalClosable = computed(() => props.config.modalClosable !== false)
const maskClosable = computed(() => props.config.maskClosable !== false)

const resolvedTarget = computed(() => {
  return resolveScreenTarget({
    sourceKind: props.config.sourceKind,
    screenId: props.config.screenId,
    url: props.config.url,
    runtimeContext: runtimeContext.value,
  })
})

watch(
  () => resolvedTarget.value.src,
  (nextSrc) => {
    previewLoadState.value = nextSrc ? 'loading' : 'idle'
  },
  { immediate: true },
)

watch(
  () =>
    [
      isPreviewMode.value,
      Boolean(props.config.defaultOpen),
      resolvedTarget.value.src,
      resolvedTarget.value.error,
    ].join('::'),
  (nextKey) => {
    if (!isPreviewMode.value) {
      modalVisible.value = false
      return
    }

    if (!props.config.defaultOpen || !resolvedTarget.value.src || resolvedTarget.value.error) {
      return
    }

    if (lastAutoOpenKey.value === nextKey) {
      return
    }

    lastAutoOpenKey.value = nextKey
    modalVisible.value = true
  },
  { immediate: true },
)

const groupConfig = computed(() => ({
  id: props.config.id,
  name: props.config.name,
  component: props.config.component,
  x: Number(props.config.x) || 0,
  y: Number(props.config.y) || 0,
  width: width.value,
  height: height.value,
  rotation: Number(props.config.rotation) || 0,
  draggable: props.config.draggable,
  scaleX: Number.isFinite(props.config.scaleX) ? props.config.scaleX : 1,
  scaleY: Number.isFinite(props.config.scaleY) ? props.config.scaleY : 1,
  visible: isVisible.value,
}))

const hitAreaConfig = computed(() => ({
  x: 0,
  y: 0,
  width: width.value,
  height: height.value,
  fill: 'rgba(0, 0, 0, 0.001)',
  strokeWidth: 0,
  visible: isVisible.value,
  listening: true,
}))

const overlayGroupConfig = computed(() => ({
  x: 0,
  y: 0,
  width: width.value,
  height: height.value,
  listening: false,
}))

const overlayDivProps = computed(() => ({
  style: {
    pointerEvents: 'none',
  },
}))

const iframeTitle = computed(() => props.config.title || props.config.name || 'Modal Iframe')
const headerText = computed(() => props.config.title || 'Modal Iframe')
const modalTitle = computed(() => props.config.modalTitle || props.config.title || '弹窗画面')

const placeholderText = computed(() => {
  if (resolvedTarget.value.error) {
    return resolvedTarget.value.error
  }

  return props.config.sourceKind === 'url' ? '请填写目标地址' : '请填写画面标识'
})

const overlayHintText = computed(() => {
  if (resolvedTarget.value.error) {
    return resolvedTarget.value.error
  }

  if (previewLoadState.value !== 'loaded') {
    return '弹窗内容预加载中...'
  }

  return props.config.defaultOpen ? '预览态默认打开弹窗' : '等待后续动作系统触发'
})

const containerStyle = computed(() => ({
  width: `${width.value}px`,
  height: `${height.value}px`,
  display: isVisible.value ? 'flex' : 'none',
  flexDirection: 'column',
  boxSizing: 'border-box',
  overflow: 'hidden',
  borderRadius: `${borderRadius.value}px`,
  background: props.config.backgroundFill || '#ffffff',
  border: `${Math.max(0, Number(props.config.strokeWidth) || 0)}px solid ${props.config.stroke || '#d1d5db'}`,
  opacity: opacity.value,
  boxShadow: '0 14px 34px rgba(15, 23, 42, 0.14)',
}))

const headerStyle = computed(() => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  minHeight: '36px',
  padding: '0 12px',
  background: 'rgba(30, 41, 59, 0.94)',
  color: '#f8fafc',
  fontSize: '12px',
  letterSpacing: '0.04em',
}))

const titleStyle = computed(() => ({
  flex: '1 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontWeight: '600',
}))

const tagStyle = computed(() => ({
  flex: '0 0 auto',
  padding: '2px 6px',
  borderRadius: '999px',
  background: 'rgba(248, 113, 113, 0.18)',
  fontSize: '10px',
  fontWeight: '700',
}))

const bodyStyle = computed(() => ({
  position: 'relative',
  flex: '1 1 auto',
  minHeight: '0',
  background: props.config.backgroundFill || '#ffffff',
}))

const previewIframeStyle = computed(() => ({
  width: '100%',
  height: '100%',
  border: '0',
  background: props.config.backgroundFill || '#ffffff',
  pointerEvents: 'none',
}))

const placeholderStyle = computed(() => ({
  width: '100%',
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
  textAlign: 'center',
  lineHeight: '1.5',
  color: '#64748b',
  fontSize: '13px',
  background: 'linear-gradient(135deg, rgba(248, 250, 252, 0.95), rgba(226, 232, 240, 0.85))',
}))

const overlayHintStyle = computed(() => ({
  position: 'absolute',
  left: '12px',
  right: '12px',
  bottom: '12px',
  padding: '6px 8px',
  borderRadius: '8px',
  background: 'rgba(15, 23, 42, 0.72)',
  color: '#f8fafc',
  fontSize: '11px',
  lineHeight: '1.4',
  backdropFilter: 'blur(6px)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}))

const modalBodyStyle = computed(() => ({
  padding: '0px',
  height: `${modalHeight.value}px`,
}))

const modalFrameShellStyle = computed(() => ({
  width: '100%',
  height: `${modalHeight.value}px`,
  overflow: 'hidden',
  background: props.config.backgroundFill || '#ffffff',
}))

const modalIframeStyle = computed(() => ({
  width: '100%',
  height: '100%',
  border: '0',
  background: props.config.backgroundFill || '#ffffff',
}))

const modalPlaceholderStyle = computed(() => ({
  width: '100%',
  height: `${modalHeight.value}px`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
  textAlign: 'center',
  color: '#64748b',
  fontSize: '13px',
  background: 'linear-gradient(135deg, rgba(248, 250, 252, 0.95), rgba(226, 232, 240, 0.85))',
}))

const handlePreviewLoad = () => {
  previewLoadState.value = 'loaded'
}
</script>
