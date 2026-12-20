<template>
  <!-- 运行时弹窗只在打开后显示：画布上的内容拿不到打开时传入的参数。 -->
  <div v-if="!isModal || !interactive" class="iframe-widget">
    <iframe
      v-if="resolvedTarget.src"
      :key="resolvedTarget.src"
      :src="resolvedTarget.src"
      :title="title"
      :sandbox="IFRAME_SANDBOX"
      class="iframe-widget-frame"
      :style="{ pointerEvents: interactive ? 'auto' : 'none' }"
      frameborder="0"
      loading="lazy"
      allow="fullscreen"
      @load="loaded = true"
    ></iframe>
    <div v-else class="iframe-widget-placeholder">{{ placeholderText }}</div>
    <div v-if="hintText" class="iframe-widget-hint">{{ hintText }}</div>
  </div>

  <ar-modal
    v-if="isModal"
    :visible="Boolean(modalParams)"
    :title="schema.modalTitle || title"
    :width="`min(${schema.modalWidth || 960}px, calc(100vw - 32px))`"
    :footer="false"
    :closable="schema.modalClosable !== false"
    :mask-closable="schema.maskClosable !== false"
    unmount-on-close
    @cancel="emit('close', schema.id)"
  >
    <div class="iframe-widget-modal" :style="{ height: `${schema.modalHeight || 640}px` }">
      <iframe
        v-if="modalTarget.src"
        :key="modalTarget.src"
        :src="modalTarget.src"
        :title="title"
        :sandbox="IFRAME_SANDBOX"
        frameborder="0"
        allow="fullscreen"
      ></iframe>
      <div v-else class="iframe-widget-placeholder">{{ placeholderText }}</div>
    </div>
  </ar-modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { isModalComponent } from '@/core/components/registry'
import { resolveScreenTarget } from '@/utils/screenResolver'
import { createRuntimeContext } from '@/utils/runtimeContext'

// 不授予 allow-top-navigation，防止嵌入页面把操作员带离当前画面。
const IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads'

const props = defineProps({
  schema: { type: Object, required: true },
  interactive: { type: Boolean, default: false },
  screenId: { type: String, default: '' },
  visitedScreenIds: { type: Array, default: () => [] },
  simulate: { type: Boolean, default: false },
  /** 弹窗打开时传给画面的参数，null 表示没有打开。 */
  modalParams: { type: Object, default: null },
})
const emit = defineEmits(['open', 'close'])
const loaded = ref(false)

const isModal = computed(() => isModalComponent(props.schema.component))
const title = computed(() => props.schema.title || props.schema.name || 'Iframe')
const runtimeContext = computed(() =>
  createRuntimeContext({
    mode: props.interactive ? 'preview' : 'editor',
    screenId: props.screenId,
    visitedScreenIds: props.visitedScreenIds,
    simulate: props.simulate,
  }),
)
const resolveTarget = (params) =>
  resolveScreenTarget({
    sourceKind: props.schema.sourceKind,
    screenId: props.schema.screenId,
    url: props.schema.url,
    params,
    runtimeContext: runtimeContext.value,
  })
const resolvedTarget = computed(() => resolveTarget({}))
const modalTarget = computed(() => resolveTarget(props.modalParams ?? {}))
const placeholderText = computed(() => {
  if (resolvedTarget.value.error) return resolvedTarget.value.error
  return props.schema.sourceKind === 'url' ? '请填写目标地址' : '请选择画面'
})
// 运行时只在加载过程中提示，加载完成后不能挡住内容；出错原因已显示在中间。
const hintText = computed(() => {
  const { src, error } = resolvedTarget.value
  if (!props.interactive) return error || (src ? '编辑态已禁用交互' : '')
  return src && !loaded.value ? '内容加载中...' : ''
})
// 地址变化后会重新加载。
watch(
  () => resolvedTarget.value.src,
  () => {
    loaded.value = false
  },
)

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
  border-radius: v-bind('`${schema.borderRadius || 0}px`');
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
  /* 标题栏 48px、内容上下边距 48px、弹窗与窗口边缘的间隔 32px。 */
  max-height: calc(100vh - 128px);
}
.iframe-widget-modal iframe {
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
