<template>
  <div class="screen-params space-y-2">
    <div v-for="(value, name) in params" :key="name" class="flex items-center gap-1">
      <DraftInput
        class="w-20 shrink-0"
        placeholder="参数名"
        :model-value="String(name).slice(1)"
        @change="(text) => rename(String(name), text)"
      />
      <DraftInput
        class="flex-1"
        placeholder="值，例如 pump_01"
        :model-value="value"
        @change="(text) => emit('change', { ...params, [name]: text.trim() })"
      />
      <ar-button size="mini" status="danger" @click="remove(String(name))">删除</ar-button>
    </div>
    <div v-if="firstName" class="text-xs text-gray-400">
      目标画面中用 <code>{{ '${' + firstName + '}' }}</code> 引用
    </div>
    <ar-button size="mini" type="text" @click="emit('change', addParam(params))">
      添加画面参数
    </ar-button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import type { ScreenParams } from '@/core/actions/screenParams'
import { addParam, renameParam } from '@/utils/eventEditing'
import DraftInput from './DraftInput.vue'

const props = withDefaults(defineProps<{ params?: ScreenParams }>(), { params: () => ({}) })
const emit = defineEmits<{ change: [params: ScreenParams] }>()

const firstName = computed(() => Object.keys(props.params)[0] ?? '')

const rename = (name: string, text: string) => {
  const params = renameParam(props.params, name, text)
  if (params) emit('change', params)
  else Message.warning('参数名不能重复，也不能包含空格、点、$ 或大括号')
}

const remove = (name: string) =>
  emit('change', Object.fromEntries(Object.entries(props.params).filter(([key]) => key !== name)))
</script>
