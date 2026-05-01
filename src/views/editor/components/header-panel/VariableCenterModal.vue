<template>
  <ar-modal
    v-model:visible="visible"
    title="全局变量中心"
    width="920px"
    :footer="false"
    unmount-on-close
  >
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <div class="text-sm text-gray-500">
          在这里统一维护变量的数据源，组件默认绑定全局变量；只有选择本地 HTTP 时才单独配置。
        </div>
        <ar-button type="primary" size="small" @click="handleAddVariable">新增变量</ar-button>
      </div>

      <div v-if="!variableCenter.variables.length" class="py-8 text-center text-sm text-gray-400">
        暂无全局变量
      </div>

      <div v-else class="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        <div
          v-for="(item, index) in variableCenter.variables"
          :key="item.id"
          class="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-4"
        >
          <div class="flex items-center justify-between">
            <div class="text-sm font-semibold text-gray-700">变量 {{ index + 1 }}</div>
            <ar-button status="danger" size="mini" @click="handleRemoveVariable(item.id)">
              删除
            </ar-button>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <ar-input v-model="item.name" placeholder="显示名称" allow-clear>
              <template #prepend>名称</template>
            </ar-input>
            <ar-input v-model="item.key" placeholder="唯一变量标识" allow-clear>
              <template #prepend>Key</template>
            </ar-input>
            <ar-select v-model="item.sourceType" :options="sourceOptions" placeholder="数据来源">
              <template #prepend>来源</template>
            </ar-select>
            <ar-input v-model="item.fallbackValue" placeholder="空值占位" allow-clear>
              <template #prepend>占位</template>
            </ar-input>
          </div>

          <div v-if="item.sourceType === 'mqtt'" class="grid grid-cols-2 gap-3">
            <ar-input v-model="item.mqttBrokerUrl" placeholder="mqtt://host:port" allow-clear>
              <template #prepend>Broker</template>
            </ar-input>
            <ar-input v-model="item.mqttTopic" placeholder="topic/name" allow-clear>
              <template #prepend>Topic</template>
            </ar-input>
            <ar-input v-model="item.mqttUsername" placeholder="用户名" allow-clear>
              <template #prepend>用户名</template>
            </ar-input>
            <ar-input-password v-model="item.mqttPassword" placeholder="密码" allow-clear>
              <template #prepend>密码</template>
            </ar-input-password>
          </div>

          <div v-else class="grid grid-cols-2 gap-3">
            <ar-input
              v-model="item.httpUrl"
              placeholder="https://api.example.com/value"
              allow-clear
            >
              <template #prepend>地址</template>
            </ar-input>
            <ar-select
              v-model="item.httpMethod"
              :options="httpMethodOptions"
              placeholder="请求方法"
            >
              <template #prepend>方法</template>
            </ar-select>
            <ar-input v-model="item.httpValuePath" placeholder="data.value" allow-clear>
              <template #prepend>取值路径</template>
            </ar-input>
            <ar-input-number v-model="item.httpInterval" :min="500" :step="500" mode="button">
              <template #prepend>间隔</template>
              <template #suffix>ms</template>
            </ar-input-number>
            <ar-input v-model="item.httpHeaders" placeholder='{"Authorization":"Bearer ..."}'>
              <template #prepend>请求头</template>
            </ar-input>
            <ar-input v-model="item.httpBody" placeholder="请求体，可留空">
              <template #prepend>请求体</template>
            </ar-input>
          </div>
        </div>
      </div>
    </div>
  </ar-modal>
</template>

<script setup>
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

const visible = defineModel('visible', { default: false })

const settingsStore = useEditorSettingsStore()
const { variableCenter, addVariableDefinition, removeVariableDefinition } = settingsStore

const sourceOptions = [
  { label: 'MQTT 订阅', value: 'mqtt' },
  { label: 'HTTP 拉取', value: 'http' },
]

const httpMethodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' },
  { label: 'PUT', value: 'PUT' },
  { label: 'PATCH', value: 'PATCH' },
]

const handleAddVariable = () => {
  addVariableDefinition()
}

const handleRemoveVariable = (id) => {
  removeVariableDefinition(id)
}
</script>
