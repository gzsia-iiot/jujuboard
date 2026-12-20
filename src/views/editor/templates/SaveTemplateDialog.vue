<template>
  <ar-modal
    visible
    title="存为设备模板"
    width="720px"
    ok-text="保存"
    cancel-text="取消"
    :mask-closable="false"
    :ok-loading="isSaving"
    :ok-button-props="{ disabled: !canSave }"
    @ok="save"
    @cancel="emit('close')"
  >
    <p v-if="unsupported" class="text-sm text-gray-600">{{ unsupported }}</p>
    <div v-else class="space-y-4 text-sm">
      <div class="grid grid-cols-3 gap-3">
        <label class="block">
          <span class="block mb-1 text-gray-600">模板名称</span>
          <ar-input v-model="name" placeholder="例如 水泵" />
        </label>
        <label class="block">
          <span class="block mb-1 text-gray-600">当前设备</span>
          <ar-select v-model="device" :options="deviceOptions" />
        </label>
        <label class="block">
          <span class="block mb-1 text-gray-600">画面上显示的名称</span>
          <ar-input v-model="label" placeholder="例如 1 号泵，没有可以不填" />
        </label>
      </div>
      <p class="text-xs text-gray-400">
        设备和显示的名称会换成参数，以后每台设备分别填写。其他内容各台相同。
      </p>

      <div>
        <span class="block mb-1 text-gray-600">信号</span>
        <div class="signal-row text-xs text-gray-400">
          <span>变量</span><span>名称</span><span>类型</span><span>单位</span><span>必须有</span>
        </div>
        <div class="max-h-60 overflow-y-auto">
          <div v-for="signal in signals" :key="signal.name" class="signal-row py-1">
            <span class="truncate" :title="`${device}.${signal.name}`">{{ signal.name }}</span>
            <ar-input v-model="signal.label" size="small" :aria-label="`${signal.name} 的名称`" />
            <ar-select v-model="signal.dataType" size="small" :options="DATA_TYPES" />
            <ar-input v-model="signal.unit" size="small" :aria-label="`${signal.name} 的单位`" />
            <ar-switch v-model="signal.required" size="small" />
          </div>
        </div>
        <p class="mt-1 text-xs text-gray-400">
          添加设备时，只列出必须的信号都有的设备。不是每台都有的信号请关闭“必须有”。
        </p>
      </div>

      <ar-alert v-if="sharedTagIds.length">
        以下变量不属于 {{ device }}，各台设备共用：{{ sharedTagIds.join('、') }}
      </ar-alert>
      <ar-alert v-if="problem" type="error">{{ problem }}</ar-alert>
    </div>
  </ar-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Message } from '@arco-design/web-vue'
import { getComponentDefinition } from '@/core/components/registry'
import { flattenBoardNodes } from '@/core/nodeTree'
import { createTemplate, createTemplateNode } from '@/core/templates/createTemplate'
import type { TemplateSignal } from '@/core/templates/deviceTemplate'
import { DEVICE_PARAM, TEMPLATE_COMPONENT, TITLE_PARAM } from '@/core/templates/templateComponent'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { useTemplateStore } from '@/store/modules/useTemplateStore'
import { createUuid } from '@/utils/createUuid'
import { findDeviceLabel, findDevices, getUsedTagIds, splitTagId } from '@/utils/deviceReplace'
import { getCatalogDeviceName } from '@/utils/templateDevices'
import { useVariableCatalog } from '@/variables/useVariableCatalog'

const DATA_TYPES = [
  { value: 'boolean', label: '开关' },
  { value: 'number', label: '数值' },
  { value: 'text', label: '文字' },
]

const emit = defineEmits<{ close: [] }>()
const editorStore = useEditorStore()
const templateStore = useTemplateStore()
const { ensureLoaded, selectableVariables } = useVariableCatalog()
void ensureLoaded()

// 弹窗打开期间不能修改画面，打开时读取一次即可。
const source = editorStore.editorActions.getCopySource()
const nodes = source?.nodes ?? []
const allNodes = nodes.flatMap(flattenBoardNodes)
const devices = findDevices(nodes)
const usedTagIds = getUsedTagIds(nodes)

const unsupported = (() => {
  if (allNodes.some(({ component }) => component === TEMPLATE_COMPONENT)) {
    return '选中的内容已经引用了设备模板，模板中不能再放模板。'
  }
  if (allNodes.some(({ locked }) => locked)) return '选中的图元中有锁定的，请先解锁。'
  if (!devices.length) {
    return '选中的图元没有使用“设备编号.信号”形式的变量，例如 pump_01.temp，无法识别设备。'
  }
  return ''
})()

/** 默认用设备图形的名称，例如“水泵”。 */
const getDefaultName = () => {
  for (const { component } of allNodes) {
    const element = getComponentDefinition(component)?.elements?.[0]
    if (element?.category === '动态设备') return element.name
  }
  return ''
}

const name = ref(getDefaultName())
const device = ref(devices[0]?.device ?? '')
const label = ref('')
const signals = ref<TemplateSignal[]>([])
const saveError = ref('')
const isSaving = ref(false)

const deviceOptions = devices.map((item) => ({
  value: item.device,
  label: `${item.device}（${item.count} 处）`,
}))
const sharedTagIds = computed(() =>
  usedTagIds.filter((tagId) => splitTagId(tagId)?.device !== device.value),
)

watch(
  // 变量列表可能在弹窗打开后才读取到。
  [device, selectableVariables],
  ([current, variables], previous) => {
    if (current !== previous[0]) label.value = findDeviceLabel(nodes, current)
    const deviceName = getCatalogDeviceName(current, variables)
    signals.value = (devices.find((item) => item.device === current)?.signals ?? []).map((signal) => {
      const variable = variables.find(({ id }) => id === `${current}.${signal}`)
      const shortName = variable?.name.startsWith(deviceName)
        ? variable.name.slice(deviceName.length).trim()
        : variable?.name
      return {
        name: signal,
        label: shortName || signal,
        dataType: variable?.dataType ?? 'number',
        unit: variable?.unit ?? '',
        required: true,
      }
    })
  },
  { immediate: true },
)
watch(name, () => (saveError.value = ''))

const problem = computed(() =>
  templateStore.items.some((item) => item.name === name.value.trim())
    ? `已经有叫“${name.value.trim()}”的模板，请换一个名称`
    : saveError.value,
)
const canSave = computed(
  () => !unsupported && name.value.trim() && !problem.value && !isSaving.value,
)

const save = async () => {
  if (!canSave.value || !source) return
  isSaving.value = true
  try {
    const template = createTemplate({
      id: `tpl-${createUuid()}`,
      name: name.value.trim(),
      nodes,
      bounds: source.bounds,
      device: { device: device.value, label: label.value },
      signals: signals.value,
    })
    await templateStore.create(template)
    const { x, y } = source.bounds
    const title = label.value.trim()
    editorStore.editorActions.replaceSelectedNodes({
      ...createTemplateNode(
        template,
        { [DEVICE_PARAM]: device.value, ...(title ? { [TITLE_PARAM]: title } : {}) },
        createUuid(),
      ),
      x,
      y,
    })
    Message.success(`已存为模板“${template.name}”，画面中的图元已换成引用`)
    emit('close')
  } catch (error) {
    saveError.value = `没有保存：${error instanceof Error ? error.message : '未知错误'}`
  } finally {
    isSaving.value = false
  }
}
</script>

<style scoped>
.signal-row {
  display: grid;
  grid-template-columns: 1fr 1.4fr 88px 72px 48px;
  align-items: center;
  gap: 8px;
}
</style>
