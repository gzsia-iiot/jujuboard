<template>
  <div class="image-upload-editor flex flex-col gap-2 w-full">
    <div
      v-if="modelValue"
      class="preview rounded border border-gray-200 overflow-hidden bg-gray-50"
      :style="previewStyle"
    ></div>

    <div class="flex items-center gap-2">
      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        class="hidden"
        @change="handleFileChange"
      />
      <ar-button size="small" type="outline" @click="openFilePicker"> 选择图片 </ar-button>
      <ar-button v-if="modelValue" size="small" type="outline" status="danger" @click="clear">
        清除
      </ar-button>
    </div>

    <ar-input v-if="modelValue" size="small" :model-value="modelValue" readonly class="text-xs" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue', 'change', 'upload'])

const fileInput = ref(null)

const previewStyle = computed(() => ({
  height: '80px',
  backgroundImage: `url(${props.modelValue})`,
  backgroundSize: 'contain',
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'center',
}))

const readFileAsDataUrl = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = (error) => reject(error)
    reader.readAsDataURL(file)
  })
}

const getImageDimensions = (url) => {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
      })
    }
    img.onerror = () => {
      resolve({ width: 0, height: 0 })
    }
    img.src = url
  })
}

const openFilePicker = () => {
  fileInput.value?.click()
}

const handleFileChange = async (event) => {
  const file = event.target.files?.[0]
  if (!file) return

  try {
    const url = await readFileAsDataUrl(file)
    const dimensions = await getImageDimensions(url)

    emit('update:modelValue', url)
    emit('upload', { url, ...dimensions })
  } catch (error) {
    console.warn('Failed to read image file:', error)
  } finally {
    if (fileInput.value) {
      fileInput.value.value = ''
    }
  }
}

const clear = () => {
  emit('update:modelValue', '')
  emit('change', '')
}
</script>

<style scoped>
.image-upload-editor .preview {
  min-height: 80px;
}
</style>
