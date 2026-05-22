<template>
  <div class="property-panel h-full bg-white flex flex-col border-l border-gray-200 w-full">
    <!-- 标题栏 -->
    <div class="px-4 py-3 border-b border-gray-100 bg-gray-50">
      <h3 class="text-sm font-semibold text-gray-800 flex items-center gap-2">
        <icon-settings v-if="panelHeader.kind === 'canvas'" />
        <icon-layers v-else-if="panelHeader.kind === 'group'" />
        <icon-apps v-else />
        {{ panelTitle }}
      </h3>
      <div v-if="panelHeader.id" class="text-xs text-gray-400 mt-0.5 font-mono">
        ID: {{ panelHeader.id }}
      </div>
    </div>

    <!-- 属性列表 -->
    <ar-tabs v-model:active-key="activeSection">
      <ar-tab-pane
        v-for="section in availableSections"
        :key="section.key"
        :title="section.title"
      ></ar-tab-pane>
    </ar-tabs>
    <div class="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
      <div v-for="(group, index) in visibleGroups" :key="index" class="space-y-3">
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

      <BindingsPanel v-if="showBindingsPanel" :node="selectedNode" />
      <EventPanel v-if="showEventPanel" :node="selectedNode" />
      <ActionPanel v-if="showActionPanel" :node="selectedNode" />

      <!-- 空状态提示 -->
      <div v-if="!hasSectionContent" class="text-center text-gray-400 py-8 text-xs">
        {{ sectionEmptyMessage }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { get, set } from 'lodash-es'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { getNodeConfig, getCanvasConfig, EDITOR_TYPES } from './config/definitions'
import { IconSettings, IconLayers, IconApps } from '@arco-design/web-vue/es/icon'

// 导入编辑器组件
import ColorEditor from './form-item/ColorEditor.vue'
// 使用 Arco Design 组件
import { InputNumber, Input, Slider, Switch, Select } from '@arco-design/web-vue'
import BindingsPanel from './BindingsPanel.vue'
import EventPanel from './EventPanel.vue'
import ActionPanel from './ActionPanel.vue'

const nodesStore = useEditorNodesStore()
const selectionStore = useEditorSelectionStore()
const settingsStore = useEditorSettingsStore()

const { firstId, isEmpty, selectedIds } = storeToRefs(selectionStore)
const activeSection = ref('basic')

const selectedNodes = computed(() => {
  return selectedIds.value.map((id) => nodesStore.findNode(id)).filter(Boolean)
})

const selectedGroupIds = computed(() => {
  return [...new Set(selectedNodes.value.map((node) => node.groupId).filter(Boolean))]
})

const isExpandedGroupSelection = computed(() => {
  if (isEmpty.value || selectedGroupIds.value.length !== 1) return false

  const [groupId] = selectedGroupIds.value
  const groupNodeIds = nodesStore.nodeList
    .filter((node) => node.groupId === groupId)
    .map((node) => node.id)
    .sort()
  const currentSelectedIds = [...selectedIds.value].sort()

  return (
    groupNodeIds.length > 0 &&
    groupNodeIds.length === currentSelectedIds.length &&
    groupNodeIds.every((id, index) => id === currentSelectedIds[index])
  )
})

const availableSections = computed(() => {
  if (isEmpty.value) {
    return [{ key: 'basic', title: '基础' }]
  }

  return [
    { key: 'basic', title: '基础' },
    { key: 'data', title: '数据' },
    { key: 'event', title: '事件' },
    { key: 'action', title: '动作' },
  ]
})

// 当前选中的节点
const selectedNode = computed(() => {
  if (isEmpty.value) return null
  return nodesStore.findNode(firstId.value)
})

const panelHeader = computed(() => {
  if (isEmpty.value) {
    return {
      kind: 'canvas',
      id: '',
    }
  }

  if (isExpandedGroupSelection.value) {
    const [groupId] = selectedGroupIds.value
    return {
      kind: 'group',
      id: groupId?.slice(0, 8) || '',
    }
  }

  if (selectedGroupIds.value.length > 0) {
    return {
      kind: 'element',
      id: firstId.value?.slice(0, 8) || '',
    }
  }

  return {
    kind: 'element',
    id: firstId.value?.slice(0, 8) || '',
  }
})

// 面板标题
const panelTitle = computed(() => {
  if (isEmpty.value) return '画布设置'
  if (isExpandedGroupSelection.value) return '组'
  return selectedNode.value?.name || '元素属性'
})

// 获取配置
const currentConfig = computed(() => {
  if (isEmpty.value) {
    return getCanvasConfig()
  }
  return getNodeConfig(selectedNode.value)
})

const visibleGroups = computed(() => {
  return currentConfig.value.filter((group) => group.section === activeSection.value)
})

const showBindingsPanel = computed(() => {
  return activeSection.value === 'data' && Boolean(selectedNode.value)
})

const showEventPanel = computed(() => {
  return activeSection.value === 'event' && Boolean(selectedNode.value)
})

const showActionPanel = computed(() => {
  return activeSection.value === 'action' && Boolean(selectedNode.value)
})

const hasSectionContent = computed(() => {
  return (
    visibleGroups.value.length > 0 ||
    showBindingsPanel.value ||
    showEventPanel.value ||
    showActionPanel.value
  )
})

const sectionEmptyMessage = computed(() => {
  if (activeSection.value === 'data') {
    return '当前元素暂不支持数据配置'
  }

  if (activeSection.value === 'event') {
    return '事件配置即将开放'
  }

  if (activeSection.value === 'action') {
    return '动作配置即将开放'
  }

  return '暂无可用属性'
})

watch([firstId, isEmpty], () => {
  activeSection.value = 'basic'
})

watch(availableSections, (sections) => {
  if (sections.some((section) => section.key === activeSection.value)) {
    return
  }

  activeSection.value = sections[0]?.key || 'basic'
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
