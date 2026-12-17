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
      <div class="flex items-center justify-between">
        <div v-if="panelHeader.id" class="text-xs text-gray-400 mt-0.5 font-mono">
          ID: {{ panelHeader.id }}
        </div>
        <div v-if="panelHeader.summary" class="text-xs text-gray-400 mt-0.5">
          {{ panelHeader.summary }}
        </div>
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
            <label
              class="text-sm text-gray-600 w-20 truncate select-none shrink-0"
              :title="item.label"
            >
              {{ item.label }}
            </label>

            <div class="flex-1 ml-2 flex min-w-0">
              <!-- 动态组件 -->
              <component
                :is="getEditorComponent(item.type)"
                :model-value="getValue(item)"
                @update:model-value="(val) => updateValue(item, val)"
                @change="(val) => commitChange(item, val)"
                @upload="(payload) => handleImageUpload(item, payload)"
                v-bind="item"
                size="small"
              />
            </div>
          </div>
        </div>
      </div>

      <div v-if="hasContextVariables" class="space-y-3">
        <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider">上下文变量</h4>
        <div
          v-for="(value, key) in selectedNode.contextVars"
          :key="key"
          class="flex items-center justify-between gap-2"
        >
          <label class="text-sm text-gray-600 w-20 truncate">${{ key }}</label>
          <ar-input
            size="small"
            :model-value="value"
            :disabled="hasLockedSelection"
            @change="(nextValue) => updateContextVariable(key, nextValue)"
          />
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
import { get, has, set } from 'lodash-es'
import { useEditorStore } from '@/store/modules/useEditorStore'
import {
  getNodeConfig,
  getMultiNodeConfig,
  getCanvasConfig,
  EDITOR_TYPES,
} from './config/definitions'
import { IconSettings, IconLayers, IconApps } from '@arco-design/web-vue/es/icon'

// 导入编辑器组件
import ColorEditor from './form-item/ColorEditor.vue'
import ImageUploadEditor from './form-item/ImageUploadEditor.vue'
// 使用 Arco Design 组件
import { InputNumber, Input, Slider, Switch, Select } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/input-number/style/css.js'
import '@arco-design/web-vue/es/input/style/css.js'
import '@arco-design/web-vue/es/slider/style/css.js'
import '@arco-design/web-vue/es/switch/style/css.js'
import '@arco-design/web-vue/es/select/style/css.js'
import BindingsPanel from './BindingsPanel.vue'
import EventPanel from './EventPanel.vue'
import ActionPanel from './ActionPanel.vue'

const nodesStore = useEditorStore()
const selectionStore = nodesStore
const settingsStore = nodesStore

const { firstId, isEmpty, selectedIds } = storeToRefs(selectionStore)
const activeSection = ref('basic')

const selectedNodes = computed(() => {
  return selectedIds.value.map((id) => nodesStore.findNode(id)).filter(Boolean)
})

const hasLockedSelection = computed(() => selectedNodes.value.some((node) => node?.locked))

const isMultiSelection = computed(() => selectedNodes.value.length > 1)

const isGroupMode = computed(() => !isEmpty.value && isExpandedGroupSelection.value)

const isBatchMode = computed(() => !isEmpty.value && isMultiSelection.value)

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

  if (hasLockedSelection.value) {
    return [{ key: 'basic', title: '基础' }]
  }

  if (isBatchMode.value) {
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

const hasContextVariables = computed(() => {
  return Boolean(
    !isBatchMode.value &&
    selectedNode.value?.contextVars &&
    Object.keys(selectedNode.value.contextVars).length > 0,
  )
})

const updateContextVariable = (key, value) => {
  if (!firstId.value || !selectedNode.value) return
  nodesStore.updateNodeWithHistory(firstId.value, {
    contextVars: {
      ...selectedNode.value.contextVars,
      [key]: value,
    },
  })
}

const panelHeader = computed(() => {
  if (isEmpty.value) {
    return {
      kind: 'canvas',
      id: '',
      summary: '',
    }
  }

  if (isGroupMode.value) {
    const [groupId] = selectedGroupIds.value
    return {
      kind: 'group',
      id: groupId?.slice(0, 8) || '',
      summary: `包含 ${selectedNodes.value.length} 个元素`,
    }
  }

  if (isBatchMode.value) {
    return {
      kind: 'element',
      id: '',
      summary: hasLockedSelection.value
        ? `已选 ${selectedNodes.value.length} 个元素（含锁定）`
        : `已选 ${selectedNodes.value.length} 个元素`,
    }
  }

  if (selectedGroupIds.value.length > 0) {
    return {
      kind: 'element',
      id: firstId.value?.slice(0, 8) || '',
      summary: hasLockedSelection.value ? '已锁定' : '',
    }
  }

  return {
    kind: 'element',
    id: firstId.value?.slice(0, 8) || '',
    summary: hasLockedSelection.value ? '已锁定' : '',
  }
})

// 面板标题
const panelTitle = computed(() => {
  if (isEmpty.value) return '画布设置'
  if (isGroupMode.value) return '组'
  if (isBatchMode.value) return '批量编辑'
  return selectedNode.value?.name || '元素属性'
})

const groupBounds = computed(() => {
  if (!isBatchMode.value || !selectedNodes.value.length) {
    return null
  }

  const xs = selectedNodes.value
    .map((node) => Number(node.x))
    .filter((value) => Number.isFinite(value))
  const ys = selectedNodes.value
    .map((node) => Number(node.y))
    .filter((value) => Number.isFinite(value))

  return {
    x: xs.length ? Math.min(...xs) : 0,
    y: ys.length ? Math.min(...ys) : 0,
  }
})

// 获取配置
const currentConfig = computed(() => {
  if (isEmpty.value) {
    return getCanvasConfig()
  }

  if (isBatchMode.value) {
    return getMultiNodeConfig(selectedNodes.value)
  }

  return getNodeConfig(selectedNode.value)
})

const isLockToggleItem = (item) => item?.key === 'locked'

const visibleGroups = computed(() => {
  return currentConfig.value
    .filter((group) => group.section === activeSection.value)
    .map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        disabled: Boolean(item.disabled) || (hasLockedSelection.value && !isLockToggleItem(item)),
      })),
    }))
})

const showBindingsPanel = computed(() => {
  return !isBatchMode.value && activeSection.value === 'data' && Boolean(selectedNode.value)
})

const showEventPanel = computed(() => {
  return !isBatchMode.value && activeSection.value === 'event' && Boolean(selectedNode.value)
})

const showActionPanel = computed(() => {
  return !isBatchMode.value && activeSection.value === 'action' && Boolean(selectedNode.value)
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
    [EDITOR_TYPES.IMAGE]: ImageUploadEditor,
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
  }

  if (isBatchMode.value) {
    return getBatchValue(item.key)
  }

  return get(selectedNode.value, item.key)
}

// 更新值逻辑 (实时更新，不一定记历史)
const updateValue = (item, value) => {
  if (item.disabled) {
    return
  }

  if (isEmpty.value) {
    // 画布模式：直接更新 store 状态
    const [objName, ...path] = item.key.split('.')
    const stateObj = settingsStore[objName]
    if (stateObj) {
      // 使用 lodash set 处理深层路径
      set(stateObj, path.join('.'), value)
    }
    return
  }

  if (isBatchMode.value) {
    applyBatchUpdates(buildBatchUpdates(item.key, value), false)
    return
  }

  nodesStore.updateNode(firstId.value, buildUpdateObj(item.key, value))
}

// 提交更改 (记历史)
const commitChange = (item, value) => {
  if (item.disabled) {
    return
  }

  if (isEmpty.value) {
    return
  }

  if (isBatchMode.value) {
    applyBatchUpdates(buildBatchUpdates(item.key, value), true)
    return
  }

  nodesStore.updateNodeWithHistory(firstId.value, buildUpdateObj(item.key, value))
}

const MAX_UPLOAD_IMAGE_SIZE = 240

const handleImageUpload = (item, payload) => {
  if (item.disabled || !payload || isEmpty.value || isBatchMode.value) {
    return
  }

  const { url, width, height } = payload
  const imageUpdate = buildUpdateObj(item.key, url)

  if (width > 0 && height > 0) {
    const scale = Math.min(1, MAX_UPLOAD_IMAGE_SIZE / Math.max(width, height))
    imageUpdate.width = Math.round(width * scale)
    imageUpdate.height = Math.round(height * scale)
  }

  nodesStore.updateNodeWithHistory(firstId.value, imageUpdate)
}

// 构建更新对象 (支持 properties.visible 这种路径)
const buildUpdateObj = (key, value) => {
  const updateObj = {}
  set(updateObj, key, value)
  return updateObj
}

const getSharedValue = (nodes, key) => {
  if (!nodes.length) return undefined

  const [firstNode, ...restNodes] = nodes
  const firstValue = get(firstNode, key)

  return restNodes.every((node) => get(node, key) === firstValue) ? firstValue : undefined
}

const canApplyBatchKeyToNode = (node, key) => {
  if (!node) return false

  if (
    key === 'x' ||
    key === 'y' ||
    key === 'opacity' ||
    key === 'locked' ||
    key === 'properties.visible'
  ) {
    return true
  }

  return has(node, key)
}

const getBatchValue = (key) => {
  if (!isBatchMode.value) return undefined

  if (key === 'x' || key === 'y') {
    return groupBounds.value?.[key]
  }

  return getSharedValue(selectedNodes.value, key)
}

const buildBatchUpdates = (key, value) => {
  if (!isBatchMode.value || !selectedNodes.value.length) {
    return []
  }

  if ((key === 'x' || key === 'y') && groupBounds.value) {
    const currentValue = groupBounds.value[key]
    const nextValue = Number(value)
    if (!Number.isFinite(nextValue)) {
      return []
    }

    const delta = nextValue - currentValue
    if (!delta) {
      return []
    }

    return selectedNodes.value.map((node) => ({
      id: node.id,
      newProps: {
        [key]: (Number(node[key]) || 0) + delta,
      },
    }))
  }

  return selectedNodes.value
    .filter((node) => canApplyBatchKeyToNode(node, key))
    .map((node) => ({
      id: node.id,
      newProps: buildUpdateObj(key, value),
    }))
}

const applyBatchUpdates = (updates, withHistory) => {
  if (!updates.length) {
    return
  }

  if (withHistory) {
    nodesStore.updateNodesWithHistory(updates)
    return
  }

  updates.forEach(({ id, newProps }) => {
    nodesStore.updateNode(id, newProps)
  })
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
