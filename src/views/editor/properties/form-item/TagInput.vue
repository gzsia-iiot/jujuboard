<template>
  <div class="space-y-1">
    <div class="flex items-center gap-2">
      <div class="flex-1 min-w-0">
        <ar-select
          v-if="isLoading || tagOptions.length"
          size="small"
          allow-search
          allow-clear
          :allow-create="allowCreate"
          :loading="isLoading"
          placeholder="选择 Tag"
          :model-value="modelValue"
          :options="options"
          @change="(value) => emit('change', String(value ?? '').trim())"
        />
        <DraftInput
          v-else
          placeholder="Tag ID"
          :model-value="modelValue"
          @change="(value) => emit('change', value.trim())"
        />
      </div>
      <ar-button size="small" type="outline" @click="isSelectorVisible = true">选择</ar-button>
    </div>
    <div v-if="loadError" class="text-xs text-amber-600 pl-1">
      {{ loadError }}，当前回退为手动输入。
    </div>
    <div v-if="isUnlisted" class="text-xs text-amber-600 pl-1">
      变量列表中没有这个变量，请检查是否写错
    </div>
    <VariableSelectorDialog
      v-model:visible="isSelectorVisible"
      :current-value="modelValue"
      :variables="selectableVariables"
      :notice="status.notice"
      :can-retry="status.canRetry"
      @retry="retry"
      @select="({ id }) => emit('change', id)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import VariableSelectorDialog from '@/variables/VariableSelectorDialog.vue'
import DraftInput from './DraftInput.vue'

const props = withDefaults(defineProps<{ modelValue?: string; allowCreate?: boolean }>(), {
  modelValue: '',
})
const emit = defineEmits<{ change: [tagId: string] }>()

const {
  tagOptions,
  isLoading,
  loadError,
  ensureLoaded,
  selectableVariables,
  status,
  retry,
  getUnlistedTagIds,
} = useVariableCatalog()
const isUnlisted = computed(() => getUnlistedTagIds([props.modelValue]).length > 0)
const isSelectorVisible = ref(false)
void ensureLoaded()

// 列表中没有的 Tag 也要显示出来。
const options = computed(() => {
  const { modelValue } = props
  const isListed = !modelValue || tagOptions.value.some(({ value }) => value === modelValue)
  return isListed ? tagOptions.value : [{ label: modelValue, value: modelValue }, ...tagOptions.value]
})
</script>
