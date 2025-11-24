<template>
  <div class="canvas-settings p-4 bg-white border-l border-gray-200">
    <h3 class="text-sm font-semibold text-gray-700 mb-3">画布设置</h3>

    <!-- 显示设置 -->
    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <label class="text-sm text-gray-600">显示网格</label>
        <ar-switch v-model="canvasState.showGrid" size="small" />
      </div>

      <div class="flex items-center justify-between">
        <label class="text-sm text-gray-600">显示标尺</label>
        <ar-switch v-model="canvasState.showRulers" size="small" />
      </div>

      <div class="flex items-center justify-between">
        <label class="text-sm text-gray-600">网格对齐</label>
        <ar-switch v-model="canvasState.snapToGrid" size="small" />
      </div>

      <div class="flex items-center justify-between">
        <label class="text-sm text-gray-600">显示画布信息</label>
        <ar-switch v-model="canvasState.showCanvasInfo" size="small" />
      </div>
    </div>

    <!-- 画布尺寸 -->
    <div class="mt-6">
      <h4 class="text-sm font-medium text-gray-700 mb-2">画布尺寸</h4>
      <div class="grid grid-cols-2 gap-2">
        <ar-input-number
          v-model="canvasState.width"
          :min="100"
          :max="10000"
          :step="10"
          size="small"
          placeholder="宽度"
        />
        <ar-input-number
          v-model="canvasState.height"
          :min="100"
          :max="10000"
          :step="10"
          size="small"
          placeholder="高度"
        />
      </div>
      <div class="mt-2 space-y-1">
        <ar-button size="mini" @click="setCanvasSize(1920, 1080)" class="w-full">
          1920×1080 (Full HD)
        </ar-button>
        <ar-button size="mini" @click="setCanvasSize(1366, 768)" class="w-full">
          1366×768
        </ar-button>
        <ar-button size="mini" @click="setCanvasSize(1024, 768)" class="w-full">
          1024×768
        </ar-button>
      </div>
    </div>

    <!-- 背景颜色 -->
    <div class="mt-6">
      <h4 class="text-sm font-medium text-gray-700 mb-2">背景</h4>
      <div class="flex items-center justify-between">
        <label class="text-sm text-gray-600">画布背景色</label>
        <input
          type="color"
          v-model="themeSettings.canvasBackground"
          aria-label="Canvas background color"
          class="w-10 h-8 p-0 border-0"
        />
      </div>
    </div>

    <!-- 快捷键提示 -->
    <div class="mt-6">
      <h4 class="text-sm font-medium text-gray-700 mb-2">快捷键</h4>
      <div class="text-xs text-gray-500 space-y-1">
        <div>Ctrl + 滚轮: 缩放</div>
        <div>中键拖拽: 平移</div>
        <div>Ctrl + 左键: 平移</div>
        <div>空格 + 左键: 平移</div>
        <div>Ctrl + 0: 实际大小</div>
        <div>Ctrl + +/-: 放大/缩小</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { storeToRefs } from 'pinia'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const { canvasState, scale, themeSettings } = storeToRefs(settingsStore)

const setCanvasSize = (width, height) => {
  settingsStore.setCanvasSize(width, height)
}
</script>

<style scoped>
.canvas-settings {
  width: 280px;
  max-height: 100vh;
  overflow-y: auto;
}

.canvas-settings::-webkit-scrollbar {
  width: 4px;
}

.canvas-settings::-webkit-scrollbar-track {
  background: #f1f1f1;
}

.canvas-settings::-webkit-scrollbar-thumb {
  background: #c1c1c1;
  border-radius: 2px;
}
</style>
