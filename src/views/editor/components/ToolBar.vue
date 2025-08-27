<template>
  <div class="w-full h-full flex items-center justify-center">
    <ar-input-number
      class="w-36"
      mode="button"
      v-model="scale"
      :formatter="formatter"
      :parser="parser"
      :min="0.1"
      :max="10"
      :step="0.1"
      :precision="1"
    ></ar-input-number>
  </div>
</template>
<script setup>
import { ref, onMounted, computed, watch, nextTick } from 'vue'

const scale = defineModel('scale', { default: 1 })
const formatter = (value) => {
  return `${value * 100} %`
}
const parser = (value) => {
  return parseFloat(value.replace(' %', '')) / 100
}
</script>
