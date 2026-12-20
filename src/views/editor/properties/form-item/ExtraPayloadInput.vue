<template>
  <div>
    <ar-input
      v-model="text"
      size="small"
      placeholder="JSON 对象，例如 {&quot;source&quot;:&quot;hmi&quot;}"
      :error="Boolean(error)"
      @change="commit"
    />
    <div v-if="error" class="mt-1 text-xs text-red-500">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatExtraPayload, parseExtraPayloadText } from '@/utils/commandEditing'

const props = defineProps<{ modelValue?: Record<string, unknown> }>()
const emit = defineEmits<{ change: [payload: Record<string, unknown> | undefined] }>()

const savedText = computed(() => formatExtraPayload(props.modelValue))
const text = ref(savedText.value)
const error = computed(() => parseExtraPayloadText(text.value).error)

// 格式不对时不保存，保留输入的内容供修改。
const commit = () => {
  const { payload } = parseExtraPayloadText(text.value)
  if (payload) emit('change', Object.keys(payload).length ? payload : undefined)
}

watch(savedText, (value) => {
  text.value = value
})
</script>
