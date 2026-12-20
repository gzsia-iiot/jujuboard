<template>
  <div class="space-y-3 text-sm">
    <div v-for="param in template.params" :key="param.name">
      <span class="block mb-1 text-gray-600">{{ param.label }}</span>
      <ar-select
        v-if="param.type === 'device'"
        size="small"
        allow-search
        allow-create
        :disabled="disabled"
        :loading="isLoading"
        :model-value="modelValue[param.name] || undefined"
        :options="deviceOptions"
        placeholder="选择设备，或输入设备编号后按回车"
        @change="(value) => changeDevice(param.name, String(value ?? '').trim())"
      />
      <TagInput
        v-else-if="param.type === 'tag'"
        :model-value="modelValue[param.name]"
        @change="(value) => change({ [param.name]: value })"
      />
      <DraftInput
        v-else
        :disabled="disabled"
        :model-value="modelValue[param.name]"
        :placeholder="param.defaultValue ? `不填时显示“${param.defaultValue}”` : ''"
        @change="(value) => change({ [param.name]: value.trim() })"
      />
    </div>
    <p v-if="!isLoading && !candidates.length" class="text-xs text-gray-400">
      变量列表中没有找到适合这个模板的设备，请手动输入设备编号
    </p>
    <ar-alert v-if="unlistedTagIds.length" type="warning">
      变量列表中没有：{{ unlistedTagIds.join('、') }}
    </ar-alert>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DeviceTemplate } from '@/core/templates/deviceTemplate'
import { TITLE_PARAM } from '@/core/templates/templateComponent'
import { findTemplateDevices, getCatalogDeviceName } from '@/utils/templateDevices'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import DraftInput from '../properties/form-item/DraftInput.vue'
import TagInput from '../properties/form-item/TagInput.vue'

const props = defineProps<{
  template: DeviceTemplate
  modelValue: Record<string, string>
  disabled?: boolean
  /** 画面中已有的设备，在列表中标出。 */
  usedDevices?: Set<string>
}>()
const emit = defineEmits<{ change: [values: Record<string, string>] }>()

const { ensureLoaded, selectableVariables, isLoading, getUnlistedTagIds } = useVariableCatalog()
void ensureLoaded()

const candidates = computed(() =>
  findTemplateDevices(
    props.template,
    selectableVariables.value.map(({ id }) => id),
  ),
)
const deviceOptions = computed(() =>
  candidates.value.map(({ device, missing }) => {
    const notes = [
      getCatalogDeviceName(device, selectableVariables.value),
      props.usedDevices?.has(device) ? '画面中已有' : '',
      missing.length ? `缺少${missing.join('、')}` : '',
    ].filter(Boolean)
    return { value: device, label: notes.length ? `${device}（${notes.join('，')}）` : device }
  }),
)

const change = (values: Record<string, string>) =>
  emit('change', { ...props.modelValue, ...values })

const changeDevice = (name: string, device: string) => {
  const title = props.modelValue[TITLE_PARAM]?.trim() ?? ''
  const previous = props.modelValue[name]?.trim() ?? ''
  const getName = (value: string) => getCatalogDeviceName(value, selectableVariables.value) || value
  // 标题跟着设备变化，手动改过的不动。
  const isAutomatic = !title || title === getName(previous)
  const hasTitle = props.template.params.some((param) => param.name === TITLE_PARAM)
  change({ [name]: device, ...(hasTitle && isAutomatic ? { [TITLE_PARAM]: getName(device) } : {}) })
}

const unlistedTagIds = computed(() =>
  getUnlistedTagIds(
    props.template.params
      .filter(({ type }) => type === 'device')
      .map(({ name }) => props.modelValue[name]?.trim() ?? '')
      // 含画面参数时，要到运行时才知道是哪台设备。
      .filter((device) => device && !device.includes('${'))
      .flatMap((device) =>
        props.template.signals
          .filter(({ required }) => required)
          .map((signal) => `${device}.${signal.name}`),
      ),
  ),
)
</script>
