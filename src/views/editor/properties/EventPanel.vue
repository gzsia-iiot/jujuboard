<template>
  <div class="space-y-3">
    <div v-if="!normalizedEvents.length" class="text-xs text-gray-400 pl-1">当前元素还没有事件</div>

    <div class="space-y-3 pl-1">
      <div
        v-for="eventItem in normalizedEvents"
        :key="eventItem.id"
        class="rounded-lg border border-gray-100 p-3 space-y-3 bg-gray-50"
      >
        <div class="flex items-center gap-2">
          <ar-select
            class="flex-1"
            size="small"
            :model-value="eventItem.trigger"
            :options="triggerOptions"
            @change="(value) => commitEventChange(eventItem.id, 'trigger', value)"
          />
          <ar-switch
            size="small"
            :model-value="eventItem.enabled"
            @change="(value) => commitEventChange(eventItem.id, 'enabled', value)"
          />
          <ar-button size="small" status="danger" @click="removeEvent(eventItem.id)"
            >删除</ar-button
          >
        </div>

        <ar-select
          size="small"
          multiple
          allow-clear
          placeholder="绑定动作"
          :model-value="eventItem.actionIds"
          :options="actionOptions"
          @change="(value) => commitEventChange(eventItem.id, 'actionIds', value)"
        />
      </div>

      <ar-button long size="small" type="outline" @click="addEvent">新增事件</ar-button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { cloneDeep } from 'lodash-es'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { createDefaultNodeEvent } from '@/utils/runtimeEvents'

const triggerOptions = [
  { label: '点击', value: 'click' },
  { label: '双击', value: 'dblclick' },
  { label: '画面进入', value: 'screen-enter' },
  { label: '画面离开', value: 'screen-leave' },
]

const props = defineProps({
  node: {
    type: Object,
    default: null,
  },
})

const nodesStore = useEditorNodesStore()

const normalizedEvents = computed(() => {
  if (!Array.isArray(props.node?.events)) {
    return []
  }

  return props.node.events.map((eventItem, index) => ({
    ...createDefaultNodeEvent(`event-${index + 1}`),
    ...eventItem,
    id: eventItem?.id || `event-${index + 1}`,
    actionIds: Array.isArray(eventItem?.actionIds) ? eventItem.actionIds.filter(Boolean) : [],
  }))
})

const actionOptions = computed(() => {
  if (!Array.isArray(props.node?.actions)) {
    return []
  }

  return props.node.actions
    .filter((action) => action?.id)
    .map((action) => ({
      label: `${action.type || '动作'} · ${action.id}`,
      value: action.id,
    }))
})

const updateNodeEvents = (nextEvents, withHistory = false) => {
  if (!props.node?.id) return

  const updatePayload = {
    events: nextEvents,
  }

  if (withHistory) {
    nodesStore.updateNodeWithHistory(props.node.id, updatePayload)
    return
  }

  nodesStore.updateNode(props.node.id, updatePayload)
}

const commitEventChange = (eventId, field, value) => {
  const nextEvents = cloneDeep(normalizedEvents.value)
  const targetEvent = nextEvents.find((eventItem) => eventItem.id === eventId)
  if (!targetEvent) return

  targetEvent[field] = field === 'actionIds' ? (Array.isArray(value) ? value : []) : value
  updateNodeEvents(nextEvents, true)
}

const addEvent = () => {
  const nextEvents = cloneDeep(normalizedEvents.value)
  nextEvents.push(createDefaultNodeEvent(`event-${nextEvents.length + 1}`))
  updateNodeEvents(nextEvents, true)
}

const removeEvent = (eventId) => {
  const nextEvents = cloneDeep(normalizedEvents.value).filter(
    (eventItem) => eventItem.id !== eventId,
  )
  updateNodeEvents(nextEvents, true)
}
</script>
