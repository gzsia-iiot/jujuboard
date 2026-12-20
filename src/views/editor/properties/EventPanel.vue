<template>
  <div class="space-y-3">
    <div v-if="!events.length" class="text-xs text-gray-400 pl-1">当前元素还没有事件</div>

    <div class="space-y-3 pl-1">
      <div
        v-for="(event, eventIndex) in events"
        :key="`${node.id}-${eventIndex}-${event.id}`"
        class="event-item rounded-lg border border-gray-100 p-3 space-y-3 bg-gray-50"
      >
        <div class="flex items-center gap-2">
          <span class="flex-1 text-xs text-gray-600">{{ TRIGGER_LABELS[event.trigger] }}</span>
          <ar-switch
            size="small"
            :model-value="event.enabled"
            @change="(enabled) => updateEvent(eventIndex, { enabled: Boolean(enabled) })"
          />
          <ar-button size="small" status="danger" @click="removeEvent(eventIndex)">删除</ar-button>
        </div>

        <ActionStep
          v-for="(step, index) in event.steps"
          :key="`${index}-${step.id}`"
          :step="step"
          :index="index"
          :count="event.steps.length"
          :modal-options="modalOptions"
          @change="(next) => updateSteps(eventIndex, replaceAt(event.steps, index, next))"
          @move="(offset) => updateSteps(eventIndex, moveItem(event.steps, index, offset))"
          @remove="updateSteps(eventIndex, removeAt(event.steps, index))"
        />
        <div v-if="!event.steps.length" class="text-xs text-gray-400">还没有动作</div>

        <ar-button
          size="mini"
          type="text"
          @click="updateSteps(eventIndex, [...event.steps, createNodeAction()])"
        >
          添加动作
        </ar-button>
      </div>

      <ar-button long size="small" type="outline" @click="addEvent">新增事件</ar-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { TRIGGER_LABELS } from '@/core/actions/nodeEvents'
import { isModalComponent } from '@/core/components/registry'
import type { BoardNode, NodeAction, NodeEvent } from '@/core/types'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { createNodeAction, createNodeEvent, moveItem } from '@/utils/eventEditing'
import ActionStep from './ActionStep.vue'

const props = defineProps<{ node: BoardNode }>()

const nodesStore = useEditorStore()
const { nodeList } = storeToRefs(nodesStore)

const events = computed(() => props.node.events ?? [])

const flattenNodes = (nodes: BoardNode[]): BoardNode[] =>
  nodes.flatMap((node) => [node, ...flattenNodes(node.children ?? [])])

const modalOptions = computed(() =>
  flattenNodes(nodeList.value)
    .filter((node) => isModalComponent(node.component))
    .map((node) => ({
      label: `${node.name || node.component} · ${node.id.slice(0, 8)}`,
      value: node.id,
    })),
)

// 编号来自导入的文件时可能重复，按位置修改。
const replaceAt = <T,>(items: T[], index: number, next: T) =>
  items.map((item, itemIndex) => (itemIndex === index ? next : item))

const removeAt = <T,>(items: T[], index: number) =>
  items.filter((_, itemIndex) => itemIndex !== index)

const saveEvents = (next: NodeEvent[]) =>
  nodesStore.updateNodeWithHistory(props.node.id, { events: next })

const updateEvent = (index: number, patch: Partial<NodeEvent>) =>
  saveEvents(replaceAt(events.value, index, { ...events.value[index]!, ...patch }))

const updateSteps = (index: number, steps: NodeAction[]) => updateEvent(index, { steps })

const addEvent = () => saveEvents([...events.value, createNodeEvent()])

const removeEvent = (index: number) => saveEvents(removeAt(events.value, index))
</script>
