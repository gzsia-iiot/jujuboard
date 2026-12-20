<template>
  <ar-modal
    visible
    title="复制到其他设备"
    width="640px"
    ok-text="生成"
    cancel-text="取消"
    :mask-closable="false"
    :ok-button-props="{ disabled: !canCreate }"
    @ok="create"
    @cancel="emit('close')"
  >
    <p v-if="!devices.length" class="text-sm text-gray-600">
      选中的图元没有使用“设备编号.信号”形式的变量，例如 pump_01.temp，无法识别设备。引用模板的设备请先在右侧填写设备名。
    </p>
    <div v-else class="space-y-4 text-sm">
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="block mb-1 text-gray-600">当前设备</span>
          <ar-select v-model="sourceDevice" :options="deviceOptions" />
        </label>
        <label class="block">
          <span class="block mb-1 text-gray-600">画面上显示的名称</span>
          <ar-input v-model="sourceLabel" placeholder="例如 1 号泵，没有可以不填" />
        </label>
      </div>

      <div>
        <div class="flex items-center justify-between mb-1">
          <span class="text-gray-600">要生成的设备</span>
          <ar-button v-if="newDevices.length" size="mini" type="text" @click="selectAll">
            全选画面中没有的 {{ newDevices.length }} 台
          </ar-button>
        </div>
        <ar-select
          v-model="targetDevices"
          multiple
          allow-search
          allow-create
          allow-clear
          :max-tag-count="6"
          :options="candidateOptions"
          :loading="isLoading"
          placeholder="从列表选择，或输入设备编号后按回车"
        />
        <p class="mt-1 text-xs text-gray-400">{{ candidateHint }}</p>
      </div>

      <div v-if="sourceLabel.trim() && targets.length">
        <span class="block mb-1 text-gray-600">每台显示的名称</span>
        <div class="grid grid-cols-2 gap-x-4 gap-y-1 max-h-40 overflow-y-auto">
          <div v-for="target in targets" :key="target.device" class="flex items-center gap-2">
            <span class="w-28 truncate text-xs text-gray-500" :title="target.device">
              {{ target.device }}
            </span>
            <ar-input
              size="small"
              :model-value="target.label"
              @update:model-value="(value) => (customLabels[target.device] = value)"
            />
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="block mb-1 text-gray-600">每行几台（包括当前这台）</span>
          <ar-input-number v-model="columns" :min="1" :precision="0" />
        </label>
        <label class="block">
          <span class="block mb-1 text-gray-600">间距</span>
          <ar-input-number v-model="gap" :min="0" :precision="0" />
        </label>
      </div>

      <div class="p-3 text-xs rounded bg-gray-50 max-h-36 overflow-y-auto">
        <p v-for="item in replacements" :key="item.from" class="text-gray-700">
          {{ item.from }} → {{ item.to }}
        </p>
        <p v-if="sharedTagIds.length" class="mt-1 text-gray-500">
          不替换，各台共用：{{ sharedTagIds.join('、') }}
        </p>
      </div>

      <ar-alert v-if="problem" type="error">{{ problem }}</ar-alert>
      <ar-alert v-if="unlistedTagIds.length" type="warning">
        变量列表中没有 {{ unlistedTagIds.length }} 个变量：{{ unlistedTagIds.slice(0, 5).join('、')
        }}{{ unlistedTagIds.length > 5 ? ' 等' : '' }}
      </ar-alert>
      <ar-alert v-if="reusedDevices.length" type="warning">
        画面中已经有 {{ reusedDevices.join('、') }}，请确认不是重复添加
      </ar-alert>
    </div>
  </ar-modal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Message } from '@arco-design/web-vue'
import { getGridOffsets } from '@/core/editorGeometry'
import { useEditorStore } from '@/store/modules/useEditorStore'
import {
  deriveDeviceLabel,
  findDeviceLabel,
  findDevices,
  findSimilarDevices,
  getDeviceNameProblem,
  getUsedTagIds,
  replaceDevice,
  replaceTagDevice,
  splitTagId,
} from '@/utils/deviceReplace'
import { useVariableCatalog } from '@/variables/useVariableCatalog'

const emit = defineEmits<{ close: [] }>()

const editorStore = useEditorStore()
const { ensureLoaded, selectableVariables, isLoading, getUnlistedTagIds } = useVariableCatalog()
void ensureLoaded()

// 弹窗打开期间不能修改画面，打开时读取一次即可。
const source = editorStore.editorActions.getCopySource()
const nodes = source?.nodes ?? []
const bounds = source?.bounds ?? { x: 0, y: 0, width: 0, height: 0 }
const canvas = source?.canvas ?? { width: 0, height: 0 }
const devices = findDevices(nodes)
const usedTagIds = getUsedTagIds(nodes)
const screenDevices = new Set(findDevices(editorStore.nodeList).map(({ device }) => device))

const sourceDevice = ref(devices[0]?.device ?? '')
const sourceLabel = ref('')
const targetDevices = ref<string[]>([])
/** 手动改过的名称，没有改过的按编号推算。 */
const customLabels = reactive<Record<string, string>>({})
const gap = ref(40)
const columns = ref(
  Math.max(1, Math.floor((canvas.width - bounds.x + gap.value) / (bounds.width + gap.value)) || 1),
)

watch(
  sourceDevice,
  (device) => {
    sourceLabel.value = findDeviceLabel(nodes, device)
    targetDevices.value = targetDevices.value.filter((target) => target !== device)
  },
  { immediate: true },
)

const deviceOptions = devices.map(({ device, count }) => ({
  value: device,
  label: `${device}（${count} 处）`,
}))
const candidates = computed(() => {
  const usage = devices.find(({ device }) => device === sourceDevice.value)
  return usage ? findSimilarDevices(selectableVariables.value.map(({ id }) => id), usage) : []
})
const newDevices = computed(() => candidates.value.filter((device) => !screenDevices.has(device)))
const candidateOptions = computed(() =>
  candidates.value.map((device) => ({
    value: device,
    label: screenDevices.has(device) ? `${device}（画面中已有）` : device,
  })),
)
const candidateHint = computed(() =>
  candidates.value.length
    ? `列出变量列表中信号相同的 ${candidates.value.length} 台设备，也可以手动输入`
    : '变量列表中没有找到信号相同的设备，请手动输入设备编号',
)
const selectAll = () => {
  targetDevices.value = [...new Set([...targetDevices.value, ...newDevices.value])]
}

const targets = computed(() =>
  [...new Set(targetDevices.value.map((device) => device.trim()).filter(Boolean))].map((device) => ({
    device,
    label:
      customLabels[device] ??
      (deriveDeviceLabel(sourceLabel.value, sourceDevice.value, device) || device),
  })),
)

const isSourceTag = (tagId: string) => splitTagId(tagId)?.device === sourceDevice.value
const sourceTagIds = computed(() => usedTagIds.filter(isSourceTag))
const sharedTagIds = computed(() => usedTagIds.filter((tagId) => !isSourceTag(tagId)))
const toTargetTags = (device: string) =>
  sourceTagIds.value.map((tagId) => replaceTagDevice(tagId, sourceDevice.value, device))
const replacements = computed(() => {
  const example = targets.value[0]?.device
  const next = example ? toTargetTags(example) : []
  return sourceTagIds.value.map((from, index) => ({ from, to: next[index] ?? '（请选择设备）' }))
})
const unlistedTagIds = computed(() =>
  getUnlistedTagIds(targets.value.flatMap(({ device }) => toTargetTags(device))),
)
const reusedDevices = computed(() =>
  targets.value.map(({ device }) => device).filter((device) => screenDevices.has(device)),
)

const offsets = computed(() =>
  getGridOffsets(bounds, targets.value.length, columns.value || 1, gap.value || 0),
)
const problem = computed(() => {
  for (const { device } of targets.value) {
    if (device === sourceDevice.value) return `${device} 就是当前设备，请从列表中去掉`
    const nameProblem = getDeviceNameProblem(device)
    if (nameProblem) return nameProblem
  }
  if (!targets.value.length) return ''
  const right = Math.ceil(bounds.x + bounds.width + Math.max(0, ...offsets.value.map(({ x }) => x)))
  const bottom = Math.ceil(
    bounds.y + bounds.height + Math.max(0, ...offsets.value.map(({ y }) => y)),
  )
  // 画布外的图元在预览中看不到。
  return right > canvas.width || bottom > canvas.height
    ? `画布放不下：需要 ${Math.max(right, canvas.width)} × ${Math.max(bottom, canvas.height)}，现在是 ${canvas.width} × ${canvas.height}。请调整每行台数和间距，或先加大画布`
    : ''
})
const canCreate = computed(() => targets.value.length > 0 && !problem.value)

const create = () => {
  if (!canCreate.value) return
  const from = { device: sourceDevice.value, label: sourceLabel.value }
  const isCreated = editorStore.editorActions.copySelectionWith(
    targets.value.map((target, index) => ({
      offset: offsets.value[index]!,
      transform: (node) => replaceDevice(node, from, target),
    })),
  )
  if (isCreated) Message.success(`已生成 ${targets.value.length} 台设备`)
  emit('close')
}
</script>
