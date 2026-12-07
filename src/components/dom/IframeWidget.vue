<template>
  <div class="iframe-widget">
    <iframe
      v-if="resolvedTarget.src"
      :key="resolvedTarget.src"
      :src="resolvedTarget.src"
      :title="title"
      class="iframe-widget-frame"
      :style="{ pointerEvents: interactive ? 'auto' : 'none' }"
      frameborder="0"
      loading="lazy"
      allow="fullscreen"
      @load="loaded = true"
    ></iframe>
    <div v-else class="iframe-widget-placeholder">{{ placeholderText }}</div>
    <div v-if="showHint" class="iframe-widget-hint">{{ hintText }}</div>

    <ar-modal
      v-if="isModal"
      :visible="modalOpen"
      :title="schema.modalTitle || title"
      :width="schema.modalWidth || 960"
      :footer="false"
      :closable="schema.modalClosable !== false"
      :mask-closable="schema.maskClosable !== false"
      unmount-on-close
      @cancel="emit('close', schema.id)"
    >
      <div class="iframe-widget-modal">
        <iframe
          v-if="resolvedTarget.src"
          :src="resolvedTarget.src"
          :title="title"
          frameborder="0"
          allow="fullscreen"
        ></iframe>
        <div v-else class="iframe-widget-placeholder">{{ placeholderText }}</div>
      </div>
    </ar-modal>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { resolveScreenTarget } from '@/utils/screenResolver'
import { createRuntimeContext } from '@/utils/runtimeContext'

const props = defineProps({
  schema: { type: Object, required: true },
  interactive: { type: Boolean, default: false },
  screenId: { type: String, default: '' },
  visitedScreenIds: { type: Array, default: () => [] },
  modalOpen: { type: Boolean, default: false },
})
const emit = defineEmits(['open', 'close'])
const loaded = ref(false)

const isModal = computed(() => props.schema.component === 'arc-modal-iframe')
const title = computed(() => props.schema.title || props.schema.name || 'Iframe')
const runtimeContext = computed(() =>
  createRuntimeContext({
    mode: props.interactive ? 'preview' : 'editor',
    screenId: props.screenId,
    visitedScreenIds: props.visitedScreenIds,
  }),
)
const resolvedTarget = computed(() =>
  resolveScreenTarget({
    sourceKind: props.schema.sourceKind,
    screenId: props.schema.screenId,
    url: props.schema.url,
    runtimeContext: runtimeContext.value,
  }),
)
const placeholderText = computed(() => {
  if (resolvedTarget.value.error) return resolvedTarget.value.error
  return props.schema.sourceKind === 'url' ? '请填写目标地址' : '请填写画面标识'
})
const showHint = computed(() => Boolean(resolvedTarget.value.src || resolvedTarget.value.error))
const hintText = computed(() => {
  if (resolvedTarget.value.error) return resolvedTarget.value.error
  if (!props.interactive) return '编辑态已禁用交互'
  if (!loaded.value) return '内容加载中...'
  return resolvedTarget.value.src || props.schema.screenId || ''
})

watch(
  () => [props.interactive, props.schema.defaultOpen, resolvedTarget.value.src],
  ([interactive, defaultOpen, src]) => {
    if (interactive && isModal.value && defaultOpen && src) emit('open', props.schema.id)
  },
  { immediate: true },
)
</script>

<style scoped>
.iframe-widget {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  background: v-bind('schema.backgroundFill || "#ffffff"');
}
.iframe-widget-frame {
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
}
.iframe-widget-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
  color: #64748b;
  font-size: 13px;
  text-align: center;
  background: #f8fafc;
}
.iframe-widget-hint {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  padding: 6px 8px;
  border-radius: 6px;
  color: #f8fafc;
  background: rgba(15, 23, 42, 0.72);
  font-size: 11px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}
.iframe-widget-modal {
  width: 100%;
  height: 480px;
}
.iframe-widget-modal iframe {
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
