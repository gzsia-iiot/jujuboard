<template>
  <div class="color-editor flex items-center gap-2">
    <div
      class="relative w-6 h-6 rounded border border-gray-300 overflow-hidden shadow-sm cursor-pointer hover:border-blue-500 transition-colors"
    >
      <input
        type="color"
        :value="modelValue"
        @input="handleInput"
        @change="handleChange"
        class="absolute -top-1/2 -left-1/2 w-[200%] h-[200%] p-0 m-0 border-0 cursor-pointer opacity-0"
      />
      <div class="w-full h-full" :style="{ backgroundColor: modelValue }"></div>
    </div>
    <span class="text-xs text-gray-500 font-mono uppercase">{{ modelValue }}</span>
  </div>
</template>

<script setup>
defineProps({
  modelValue: {
    type: String,
    default: '#000000',
  },
})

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
