<template>
  <div class="w-full min-w-0 space-y-1">
    <ar-select
      size="small"
      allow-search
      allow-clear
      :allow-create="!nested"
      :disabled="disabled"
      :placeholder="nested ? '选择画面' : '选择目标画面，或输入 ${$dev} 等变量'"
      :model-value="modelValue || undefined"
      :options="options"
      :loading="isLoading"
      @popup-visible-change="(visible) => visible && load()"
      @change="(value) => emit('change', typeof value === 'string' ? value.trim() : '')"
    />
    <div v-if="errorText" class="text-xs text-red-500">{{ errorText }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getScreenRepository } from '@/runtime/screenRepository'
import type { ScreenSummary } from '@/runtime/screenRepository'
import { useEditorStore } from '@/store/modules/useEditorStore'

// 属性面板会把整条配置传进来，只使用声明过的部分。
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string
    disabled?: boolean
    /** 用于 Iframe 和弹窗：不支持变量，也不能嵌套当前画面。 */
    nested?: boolean
  }>(),
  { modelValue: '' },
)
const emit = defineEmits<{ change: [screenId: string] }>()

const { documentMeta } = useEditorStore()
const screens = ref<ScreenSummary[]>([])
const isLoading = ref(false)
const loadError = ref('')
const hasLoaded = ref(false)

// 标题可以重复，带上标识才能区分。
const options = computed(() =>
  screens.value.map(({ screenId, title }) => ({
    label: `${title}（${screenId}）`,
    value: screenId,
    disabled: props.nested && screenId === documentMeta.screenId,
  })),
)

const errorText = computed(() => {
  const screenId = props.modelValue
  if (loadError.value) return `画面列表加载失败：${loadError.value}`
  if (!screenId) return ''
  if (props.nested && screenId === documentMeta.screenId) return '不能嵌套当前画面，请重新选择'
  // 动作目标中的模板变量在运行时才能确定，不检查。
  if (!hasLoaded.value || (!props.nested && screenId.includes('${'))) return ''
  return screens.value.some((screen) => screen.screenId === screenId)
    ? ''
    : '画面不存在或无法打开，请重新选择'
})

const load = async () => {
  if (isLoading.value) return
  isLoading.value = true
  try {
    const allScreens = await getScreenRepository().list()
    screens.value = allScreens.filter(({ error }) => !error)
    hasLoaded.value = true
    loadError.value = ''
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '未知错误'
  } finally {
    isLoading.value = false
  }
}

onMounted(load)
</script>
