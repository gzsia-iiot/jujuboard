<template>
  <div class="color-editor flex items-center gap-2">
    <div
      class="relative w-6 h-6 rounded border border-gray-300 overflow-hidden shadow-sm cursor-pointer hover:border-blue-500 transition-colors"
    >
      <input
        type="color"
        :value="pickerValue"
        @input="handleInput"
        @change="handleChange"
        class="absolute -top-1/2 -left-1/2 w-[200%] h-[200%] p-0 m-0 border-0 cursor-pointer opacity-0"
      />
      <div class="w-full h-full" :style="{ backgroundColor: modelValue }"></div>
    </div>
    <span v-if="!hideText" class="text-xs text-gray-500 font-mono uppercase">{{ modelValue }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: String,
    default: '#000000',
  },
  hideText: {
    type: Boolean,
    default: false,
  },
})

// 浏览器的颜色选择器只接受 #rrggbb，空值和 rgba 等写法从黑色开始选。
const pickerValue = computed(() =>
  /^#[0-9a-f]{6}$/i.test(props.modelValue ?? '') ? props.modelValue : '#000000',
)

const emit = defineEmits(['update:modelValue', 'change'])

// 实时更新（拖动时）
const handleInput = (e) => {
  emit('update:modelValue', e.target.value)
}

// 最终提交（松开鼠标时，用于记录历史）
const handleChange = (e) => {
  emit('change', e.target.value)
}
</script>
