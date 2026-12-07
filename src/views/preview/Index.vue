<template>
  <div class="preview-page">
    <div
      ref="runtimeMount"
      class="runtime-mount"
      role="img"
      :aria-label="currentDocument?.meta.title || '运行态画面'"
    >
      <CanvasDomHost
        :widgets="domWidgets"
        :screen-id="currentDocument?.meta.screenId || ''"
        :visited-screen-ids="visitedScreenIds"
        :open-modal-node-ids="openModalNodeIds"
        @open-modal="openModal"
        @close-modal="closeModal"
        @numeric-commit="commitNumericInput"
      />
    </div>

    <div v-if="isLoading" class="preview-state">
      <ar-spin /><span>画面加载中...</span>
    </div>
    <div v-else-if="loadError" class="preview-state preview-state-error">
      <div class="preview-state-title">预览加载失败</div>
      <div>{{ loadError }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { RuntimeEngine } from '@/core/RuntimeEngine'
import { engineManager } from '@/core/engineManager'
import CanvasDomHost from '@/components/dom/CanvasDomHost.vue'
import { createCommandGateway } from '@/runtime/commandGateway'
import { createMqttGatewayTransport } from '@/runtime/mqttGatewayTransport'
import { createRuntimeGatewayTransport } from '@/runtime/runtimeGatewayTransport'
import {
  getBoardDocumentFromRegistry,
  normalizeBoardDocument,
} from '@/utils/boardDocuments'
import { normalizeVisitedScreenIds } from '@/utils/screenResolver'

const route = useRoute()
const router = useRouter()
const runtimeMount = ref(null)
const currentDocument = shallowRef(null)
const domWidgets = shallowRef([])
const openModalNodeIds = ref([])
const isLoading = ref(false)
const loadError = ref('')
let engine = null

const visitedScreenIds = computed(() => [
  ...normalizeVisitedScreenIds(route.query.visitedScreens),
  currentDocument.value?.meta.screenId,
].filter(Boolean))

const normalizeEnv = (value) => typeof value === 'string' ? value.trim() : ''
const transport = normalizeEnv(import.meta.env.VITE_MQTT_URL)
  ? createMqttGatewayTransport({
      url: normalizeEnv(import.meta.env.VITE_MQTT_URL),
      snapshotTopic: normalizeEnv(import.meta.env.VITE_MQTT_SNAPSHOT_TOPIC),
      statusTopic: normalizeEnv(import.meta.env.VITE_MQTT_STATUS_TOPIC),
      clientIdPrefix: normalizeEnv(import.meta.env.VITE_MQTT_CLIENT_PREFIX),
    })
  : createRuntimeGatewayTransport({
      url: normalizeEnv(import.meta.env.VITE_RUNTIME_SNAPSHOTS_URL),
    })
const commandGateway = createCommandGateway({
  url: normalizeEnv(import.meta.env.VITE_RUNTIME_COMMAND_URL),
})

const upsertDomWidget = (widget) => {
  const index = domWidgets.value.findIndex((item) => item.schema.id === widget.schema.id)
  if (index === -1) domWidgets.value = [...domWidgets.value, widget]
  else domWidgets.value = domWidgets.value.map((item, itemIndex) => itemIndex === index ? widget : item)
}
const openModal = (nodeId) => {
  if (!openModalNodeIds.value.includes(nodeId)) {
    openModalNodeIds.value = [...openModalNodeIds.value, nodeId]
  }
}
const closeModal = (nodeId) => {
  openModalNodeIds.value = openModalNodeIds.value.filter((id) => id !== nodeId)
}
const commitNumericInput = (nodeId, value) => engine?.commitNumericInput(nodeId, value)

const loadRemoteDocument = async (url) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`请求画面文档失败: ${response.status}`)
  return normalizeBoardDocument(await response.json())
}
const resolveDocument = async () => {
  const screenId = normalizeEnv(route.query.screenId)
  const documentUrl = normalizeEnv(route.query.documentUrl)
  if (screenId) {
    const document = getBoardDocumentFromRegistry(screenId)
    if (document) return document
    throw new Error(`未找到画面 ${screenId}`)
  }
  if (documentUrl) return loadRemoteDocument(documentUrl)
  throw new Error('缺少 screenId 或 documentUrl 参数')
}

const loadPreview = async () => {
  if (!engine) return
  isLoading.value = true
  loadError.value = ''
  engine.disconnectRuntime()
  openModalNodeIds.value = []
  domWidgets.value = []

  try {
    const document = await resolveDocument()
    currentDocument.value = document
    engine.loadDocument(document)
    await engine.connectRuntime()
  } catch (error) {
    currentDocument.value = null
    loadError.value = error instanceof Error ? error.message : '预览加载失败'
  } finally {
    isLoading.value = false
  }
}

watch(() => route.fullPath, loadPreview)

onMounted(() => {
  engine = new RuntimeEngine(runtimeMount.value, {
    onDomWidgetChange: upsertDomWidget,
    onDomWidgetRemove: (id) => {
      domWidgets.value = domWidgets.value.filter((widget) => widget.schema.id !== id)
    },
    onOpenModal: openModal,
    onNavigate: (screenId) => {
      router.push({
        query: {
          screenId,
          visitedScreens: visitedScreenIds.value,
        },
      })
    },
    onRuntimeError: (error) => console.warn('运行态传输错误', error),
  }, { transport, commandGateway })
  engineManager.setRuntime(engine)
  void loadPreview()
})

onUnmounted(() => {
  engineManager.setRuntime(null)
  engine?.destroy()
  engine = null
})
</script>

<style scoped>
.preview-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #e2e8f0;
}
.runtime-mount {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #ffffff;
}
.preview-state {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #475569;
  background: #ffffff;
}
.preview-state-error {
  color: #991b1b;
}
.preview-state-title {
  font-size: 18px;
  font-weight: 700;
}
</style>
