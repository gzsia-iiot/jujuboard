<template>
  <div class="flex items-center gap-2 min-w-0 w-full">
    <ColorEditor
      v-if="kind === 'color'"
      class="shrink-0"
      hide-text
      :model-value="modelValue"
      @change="(value: string) => emit('change', value)"
    />
    <div
      v-else-if="kind === 'image' && modelValue"
      class="binding-image shrink-0 rounded border border-gray-200 bg-white"
      :style="{ backgroundImage: `url(${JSON.stringify(modelValue)})` }"
    ></div>
    <!-- 仍可直接填写，用于图片地址、rgba 颜色和清空。 -->
    <DraftInput
      class="flex-1 min-w-0"
      :placeholder="placeholder"
      :model-value="modelValue"
      @change="(value) => emit('change', value.trim())"
    />
    <template v-if="kind === 'image'">
      <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="loadFile" />
      <ar-button class="shrink-0" size="small" type="outline" @click="fileInput?.click()">
        选择图片
      </ar-button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import { readImageFile } from '@/utils/imageFile'
import ColorEditor from './ColorEditor.vue'
import DraftInput from './DraftInput.vue'

withDefaults(
  defineProps<{ kind: 'color' | 'image' | 'text'; modelValue?: string; placeholder?: string }>(),
  { modelValue: '', placeholder: '' },
)
const emit = defineEmits<{ change: [value: string] }>()
const fileInput = ref<HTMLInputElement>()

const loadFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const { url, width } = await readImageFile(file)
    if (width) emit('change', url)
    else Message.error('无法识别这个图片文件')
  } catch {
    Message.error('图片读取失败')
  } finally {
    // 清空后才能再次选择同一个文件。
    input.value = ''
  }
}
</script>

<style scoped>
.binding-image {
  width: 24px;
  height: 24px;
  background-position: center;
  background-repeat: no-repeat;
  background-size: contain;
}
</style>
