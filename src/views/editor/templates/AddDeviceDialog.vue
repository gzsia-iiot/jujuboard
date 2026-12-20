<template>
  <ar-modal
    visible
    :title="`添加${template.name}`"
    width="480px"
    ok-text="添加"
    cancel-text="取消"
    :mask-closable="false"
    :ok-button-props="{ disabled: Boolean(problem) }"
    @ok="add"
    @cancel="emit('close')"
  >
    <TemplateParamsForm
      :template="template"
      :model-value="values"
      :used-devices="usedDevices"
      @change="(next) => (values = next)"
    />
    <ar-alert v-if="reusedDevice" type="warning" class="mt-3">
      画面中已经有 {{ reusedDevice }}，请确认不是重复添加
    </ar-alert>
    <ar-checkbox v-model="isAddingMore" class="mt-3">接着添加其他同类设备</ar-checkbox>
  </ar-modal>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DeviceTemplate } from '@/core/templates/deviceTemplate'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { getParamsProblem, getScreenDevices } from '@/utils/templateDevices'
import TemplateParamsForm from './TemplateParamsForm.vue'

const props = defineProps<{ template: DeviceTemplate }>()
const emit = defineEmits<{ add: [values: Record<string, string>, isAddingMore: boolean]; close: [] }>()

const deviceParams = props.template.params
  .filter(({ type }) => type === 'device')
  .map(({ name }) => name)
const usedDevices = getScreenDevices(useEditorStore().nodeList, deviceParams)

const isAddingMore = ref(false)
const values = ref<Record<string, string>>({})
const problem = computed(() => getParamsProblem(props.template, values.value))
const reusedDevice = computed(
  () => deviceParams.map((name) => values.value[name]!).find((device) => usedDevices.has(device)) ?? '',
)
const add = () => {
  if (!problem.value) emit('add', values.value, isAddingMore.value)
}
</script>
