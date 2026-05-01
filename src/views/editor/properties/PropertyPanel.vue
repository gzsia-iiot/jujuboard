<template>
  <div class="property-panel h-full bg-white flex flex-col border-l border-gray-200 w-full">
    <!-- 标题栏 -->
    <div class="px-4 py-3 border-b border-gray-100 bg-gray-50">
      <h3 class="text-sm font-semibold text-gray-800 flex items-center gap-2">
        <icon-settings v-if="isEmpty" />
        <icon-layers v-else />
        {{ panelTitle }}
      </h3>
      <div v-if="!isEmpty" class="text-xs text-gray-400 mt-0.5 font-mono">
        ID: {{ firstId.slice(0, 8) }}
      </div>
    </div>

    <!-- 属性列表 -->
    <div class="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
      <div v-for="(group, index) in currentConfig" :key="index" class="space-y-3">
        <!-- 分组标题 -->
        <h4
          class="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2"
        >
          {{ group.title }}
          <div class="h-px bg-gray-100 flex-1"></div>
        </h4>

        <!-- 表单项 -->
        <div class="space-y-3 pl-1">
          <div
            v-for="item in group.items"
            :key="item.key"
            class="flex items-center justify-between group min-h-[28px]"
          >
            <label class="text-sm text-gray-600 w-24 truncate select-none" :title="item.label">
              {{ item.label }}
            </label>

            <div class="flex-1 ml-2 flex">
              <!-- 动态组件 -->
              <component
                :is="getEditorComponent(item.type)"
                :model-value="getValue(item)"
                @update:model-value="(val) => updateValue(item, val)"
                @change="(val) => commitChange(item, val)"
                v-bind="item"
                size="small"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 空状态提示 -->
      <div v-if="!currentConfig.length" class="text-center text-gray-400 py-8 text-xs">
        暂无可用属性
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { get, set, cloneDeep } from 'lodash-es'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { getNodeConfig, getCanvasConfig, EDITOR_TYPES } from './config/definitions'
import { IconSettings, IconLayers } from '@arco-design/web-vue/es/icon'

// 导入编辑器组件
import ColorEditor from './form-item/ColorEditor.vue'
// 使用 Arco Design 组件
import { InputNumber, Input, Slider, Switch, Select } from '@arco-design/web-vue'

const nodesStore = useEditorNodesStore()
const selectionStore = useEditorSelectionStore()
const settingsStore = useEditorSettingsStore()

const { firstId, isEmpty } = storeToRefs(selectionStore)
const variableOptions = computed(() => {
  return settingsStore.variableCenter.variables.map((item) => ({
    label: item.name || item.key,
    value: item.key,
  }))
})

// 当前选中的节点
const selectedNode = computed(() => {
  if (isEmpty.value) return null
  return nodesStore.findNode(firstId.value)
})

// 面板标题
const panelTitle = computed(() => {
  if (isEmpty.value) return '画布设置'
  return selectedNode.value?.name || '元素属性'
})

// 获取配置
const currentConfig = computed(() => {
  if (isEmpty.value) {
    return getCanvasConfig()
  }
  return getNodeConfig(selectedNode.value, {
    variableOptions: variableOptions.value,
  })
})

// 组件映射
const getEditorComponent = (type) => {
  const map = {
    [EDITOR_TYPES.COLOR]: ColorEditor,
    [EDITOR_TYPES.NUMBER]: InputNumber,
    [EDITOR_TYPES.TEXT]: Input,
    [EDITOR_TYPES.SLIDER]: Slider,
    [EDITOR_TYPES.SWITCH]: Switch,
    [EDITOR_TYPES.SELECT]: Select,
  }
  return map[type] || Input
}

// 获取值逻辑
const getValue = (item) => {
  if (isEmpty.value) {
    // 画布模式：从 settingsStore 读取
    // item.key 可能是 'canvasState.width' 或 'themeSettings.canvasBackground'
    const [objName, ...path] = item.key.split('.')
    const stateObj = settingsStore[objName]
    if (!stateObj) return undefined
    return get(stateObj, path.join('.'))
  } else {
    // 节点模式：从 selectedNode 读取
    return get(selectedNode.value, item.key)
  }
}

// 更新值逻辑 (实时更新，不一定记历史)
const updateValue = (item, value) => {
  if (isEmpty.value) {
    // 画布模式：直接更新 store 状态
    const [objName, ...path] = item.key.split('.')
    const stateObj = settingsStore[objName]
    if (stateObj) {
      // 使用 lodash set 处理深层路径
      set(stateObj, path.join('.'), value)
    }
  } else {
    // 节点模式：调用 updateNode (无历史记录，用于拖拽流畅性)
    nodesStore.updateNode(firstId.value, buildUpdateObj(item.key, value))
  }
}

// 提交更改 (记历史)
const commitChange = (item, value) => {
  if (!isEmpty.value) {
    nodesStore.updateNodeWithHistory(firstId.value, buildUpdateObj(item.key, value))
  }
}

// 构建更新对象 (支持 properties.visible 这种路径)
const buildUpdateObj = (key, value) => {
  const updateObj = {}
  set(updateObj, key, value)
  return updateObj
}
</script>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: #e5e7eb;
  border-radius: 2px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: #d1d5db;
}
</style>
