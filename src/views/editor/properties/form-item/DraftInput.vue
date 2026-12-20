<template>
  <ar-input v-model="text" size="small" @change="commit" />
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

// ar-input 传入 model-value 后，不更新它就会还原键入的内容。
// 这里先保留草稿，失焦或回车时才提交，避免每个字符都产生一条历史。
const props = withDefaults(defineProps<{ modelValue?: string }>(), { modelValue: '' })
const emit = defineEmits<{ change: [value: string] }>()
const text = ref(props.modelValue)

const reset = () => {
  text.value = props.modelValue
}
const commit = () => {
  emit('change', text.value)
  // 提交被拒绝时显示实际保存的值。
  void nextTick(reset)
}

watch(() => props.modelValue, reset)
</script>
