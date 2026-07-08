<template>
  <div class="space-y-3">
    <div v-if="!normalizedActions.length" class="text-xs text-gray-400 pl-1">
      当前元素还没有动作
    </div>

    <div class="space-y-3 pl-1">
      <div
        v-for="actionItem in normalizedActions"
        :key="actionItem.id"
        class="rounded-lg border border-gray-100 p-3 space-y-3 bg-gray-50"
      >
        <div class="flex items-center gap-2">
          <ar-select
            class="flex-1"
            size="small"
            :model-value="actionItem.type"
            :options="actionTypeOptions"
            @change="(value) => commitActionChange(actionItem.id, 'type', value)"
          />
          <ar-switch
            size="small"
            :model-value="actionItem.enabled"
            @change="(value) => commitActionChange(actionItem.id, 'enabled', value)"
          />
          <ar-button size="small" status="danger" @click="removeAction(actionItem.id)"
            >删除</ar-button
          >
        </div>

        <ar-select
          v-if="actionItem.type === 'open-modal'"
          size="small"
          allow-clear
          placeholder="目标弹窗节点"
          :model-value="actionItem.targetNodeId"
          :options="modalNodeOptions"
          @change="(value) => commitActionChange(actionItem.id, 'targetNodeId', value)"
        />

        <ar-input
          v-else-if="actionItem.type === 'navigate-screen'"
          size="small"
          placeholder="目标画面 ID"
          :model-value="actionItem.targetScreenId || ''"
          @change="(value) => commitActionChange(actionItem.id, 'targetScreenId', value)"
        />

        <template v-else-if="actionItem.type === 'send-command'">
          <ar-input
            size="small"
            placeholder="命令主题，例如 valve.close"
            :model-value="actionItem.commandTopic || ''"
            @change="(value) => commitActionChange(actionItem.id, 'commandTopic', value)"
          />
          <ar-input
            size="small"
            placeholder="命令载荷，支持 JSON 或普通文本"
            :model-value="stringifyPayload(actionItem.commandPayload)"
            @change="
              (value) =>
                commitActionChange(actionItem.id, 'commandPayload', parseCommandPayload(value))
            "
          />
        </template>

        <template v-else-if="actionItem.type === 'control-pipeline'">
          <ar-select
            size="small"
            allow-clear
            placeholder="目标管线节点"
            :model-value="actionItem.targetNodeId || ''"
            :options="pipelineNodeOptions"
            @change="(value) => commitActionChange(actionItem.id, 'targetNodeId', value)"
          />
          <div class="flex items-center justify-between text-xs text-gray-600">
            <span>启用流动</span>
            <ar-switch
              size="small"
              :model-value="actionItem.flowEnabled !== false"
              @change="(value) => commitActionChange(actionItem.id, 'flowEnabled', value)"
            />
          </div>
        </template>
      </div>

      <ar-button long size="small" type="outline" @click="addAction">新增动作</ar-button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { cloneDeep } from 'lodash-es'
import { storeToRefs } from 'pinia'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { createDefaultNodeAction } from '@/utils/runtimeEvents'

const actionTypeOptions = [
  { label: '打开弹窗', value: 'open-modal' },
  { label: '跳转画面', value: 'navigate-screen' },
  { label: '发送命令', value: 'send-command' },
  { label: '控制管线', value: 'control-pipeline' },
]

const props = defineProps({
  node: {
    type: Object,
    default: null,
  },
})

const nodesStore = useEditorNodesStore()
const { nodeList } = storeToRefs(nodesStore)

const normalizedActions = computed(() => {
  if (!Array.isArray(props.node?.actions)) {
    return []
  }

  return props.node.actions.map((actionItem, index) => ({
    ...createDefaultNodeAction(`action-${index + 1}`),
    ...actionItem,
    id: actionItem?.id || `action-${index + 1}`,
  }))
})

const modalNodeOptions = computed(() => {
  return nodeList.value
    .filter((node) => node.component === 'arc-modal-iframe')
    .map((node) => ({
      label: `${node.name || node.component} · ${node.id.slice(0, 8)}`,
      value: node.id,
    }))
})

const pipelineNodeOptions = computed(() => {
  return nodeList.value
    .filter((node) => node.component === 'arc-pipeline')
    .map((node) => ({
      label: `${node.name || node.component} · ${node.id.slice(0, 8)}`,
      value: node.id,
    }))
})

const parseCommandPayload = (value) => {
  if (typeof value !== 'string') {
    return value ?? {}
  }

  const nextValue = value.trim()
  if (!nextValue) {
    return {}
  }

  if (!nextValue.startsWith('{') && !nextValue.startsWith('[')) {
    return nextValue
  }

  try {
    return JSON.parse(nextValue)
  } catch {
    return value
  }
}

const stringifyPayload = (value) => {
  if (value == null) return ''
  if (typeof value === 'string') return value

  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const updateNodeActions = (nextActions, withHistory = false) => {
  if (!props.node?.id) return

  const updatePayload = {
    actions: nextActions,
  }

  if (withHistory) {
    nodesStore.updateNodeWithHistory(props.node.id, updatePayload)
    return
  }

  nodesStore.updateNode(props.node.id, updatePayload)
}

const commitActionChange = (actionId, field, value) => {
  const nextActions = cloneDeep(normalizedActions.value)
  const targetAction = nextActions.find((actionItem) => actionItem.id === actionId)
  if (!targetAction) return

  targetAction[field] = value

  if (field === 'type') {
    if (value === 'open-modal') {
      delete targetAction.targetScreenId
      delete targetAction.commandTopic
      delete targetAction.commandPayload
      targetAction.targetNodeId = targetAction.targetNodeId || ''
    } else if (value === 'navigate-screen') {
      delete targetAction.targetNodeId
      delete targetAction.commandTopic
      delete targetAction.commandPayload
      targetAction.targetScreenId = targetAction.targetScreenId || ''
    } else if (value === 'send-command') {
      delete targetAction.targetNodeId
      delete targetAction.targetScreenId
      targetAction.commandTopic = targetAction.commandTopic || ''
      targetAction.commandPayload = targetAction.commandPayload ?? {}
    } else if (value === 'control-pipeline') {
      delete targetAction.targetScreenId
      delete targetAction.commandTopic
      delete targetAction.commandPayload
      targetAction.targetNodeId = targetAction.targetNodeId || ''
      targetAction.flowEnabled = targetAction.flowEnabled !== false
    }
  }

  updateNodeActions(nextActions, true)
}

const addAction = () => {
  const nextActions = cloneDeep(normalizedActions.value)
  nextActions.push(createDefaultNodeAction(`action-${nextActions.length + 1}`))
  updateNodeActions(nextActions, true)
}

const removeAction = (actionId) => {
  const nextActions = cloneDeep(normalizedActions.value).filter(
    (actionItem) => actionItem.id !== actionId,
  )
  updateNodeActions(nextActions, true)
}
</script>
