<template>
  <div class="preview-page">
    <div v-if="isLoading" class="preview-state">
      <ar-spin />
      <span>画面加载中...</span>
    </div>

    <div v-else-if="loadError" class="preview-state preview-state-error">
      <div class="preview-state-title">预览加载失败</div>
      <div class="preview-state-detail">{{ loadError }}</div>
    </div>

    <div v-else class="preview-scroll-shell">
      <div class="preview-stage-shell" :style="stageShellStyle">
        <div class="preview-canvas-background" :style="canvasBackgroundStyle"></div>

        <konva-stage ref="stage" :config="stageConfig">
          <konva-layer>
            <component
              v-for="item in nodeList"
              :is="item.component"
              :key="item.id"
              :config="getNodeRenderConfig(item)"
              @click="handleNodeClick(item)"
            ></component>
          </konva-layer>
        </konva-stage>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useRealtimeDataStore } from '@/store/modules/useRealtimeData'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import {
  getBoardDocumentFromRegistry,
  getBoardDocumentSchema,
  normalizeBoardDocument,
} from '@/utils/boardDocuments'
import { createNodeRenderConfig, createRuntimeContext } from '@/utils/runtimeContext'
import { normalizeVisitedScreenIds } from '@/utils/screenResolver'
import { createPreviewRuntime } from './usePreviewRuntime.js'

const route = useRoute()
const router = useRouter()
const nodeStore = useEditorNodesStore()
const realtimeDataStore = useRealtimeDataStore()
const settingsStore = useEditorSettingsStore()
const { nodeList } = storeToRefs(nodeStore)
const boardDocumentSchema = getBoardDocumentSchema()

const isLoading = ref(false)
const loadError = ref('')
const currentDocument = ref(normalizeBoardDocument())

const previewCommandGateway = {
  execute: async ({ topic, payload }) => {
    console.info('Preview command dispatched', {
      screenId: currentDocument.value.meta.screenId,
      topic,
      payload,
    })

    return {
      ok: true,
      message: 'mock command sent',
    }
  },
}

const previewRuntime = createPreviewRuntime({
  navigateToScreen: (screenId) => {
    const nextVisitedScreens = [
      ...normalizeVisitedScreenIds(route.query.visitedScreens),
      currentDocument.value.meta.screenId,
    ]

    router.push({
      query: {
        screenId,
        visitedScreens: nextVisitedScreens,
      },
    })
  },
  commandGateway: previewCommandGateway,
})

const stageConfig = computed(() => ({
  width: settingsStore.canvasState.width,
  height: settingsStore.canvasState.height,
}))

const runtimeContext = computed(() =>
  createRuntimeContext({
    mode: 'preview',
    screenId: currentDocument.value.meta.screenId,
    visitedScreenIds: [
      ...normalizeVisitedScreenIds(route.query.visitedScreens),
      currentDocument.value.meta.screenId,
    ],
    previewRuntime: {
      session: previewRuntime.session,
      openModal: previewRuntime.openModal,
      closeModal: previewRuntime.closeModal,
    },
  }),
)

const stageShellStyle = computed(() => ({
  width: `${settingsStore.canvasState.width}px`,
  height: `${settingsStore.canvasState.height}px`,
}))

const canvasBackgroundStyle = computed(() => ({
  background: settingsStore.themeSettings.canvasBackground || '#ffffff',
}))

const getNodeRenderConfig = (node) =>
  createNodeRenderConfig(node, runtimeContext.value, false, realtimeDataStore.values)

const handleNodeClick = async (node) => {
  await previewRuntime.dispatchNodeTrigger(node, 'click')
}

const dispatchScreenEnterEvents = async () => {
  for (const node of nodeList.value) {
    await previewRuntime.dispatchNodeTrigger(node, 'screen-enter')
  }
}

const loadBoardDocumentFromUrl = async (documentUrl) => {
  const response = await fetch(documentUrl)

  if (!response.ok) {
    throw new Error(`请求画面文档失败: ${response.status}`)
  }

  const payload = await response.json()
  return normalizeBoardDocument(payload)
}

const resolvePreviewDocument = async () => {
  const screenId = typeof route.query.screenId === 'string' ? route.query.screenId.trim() : ''
  const documentUrl =
    typeof route.query.documentUrl === 'string' ? route.query.documentUrl.trim() : ''

  if (screenId) {
    const document = getBoardDocumentFromRegistry(screenId)
    if (document) {
      return document
    }

    throw new Error(`未找到画面 ${screenId}`)
  }

  if (documentUrl) {
    return loadBoardDocumentFromUrl(documentUrl)
  }

  throw new Error('缺少 screenId 或 documentUrl 参数')
}

const loadPreviewDocument = async () => {
  isLoading.value = true
  loadError.value = ''

  try {
    const document = await resolvePreviewDocument()
    currentDocument.value = document
    settingsStore.applyBoardDocumentSettings(document)
    nodeStore.importNodes(document.nodes)
    await dispatchScreenEnterEvents()
  } catch (error) {
    currentDocument.value = normalizeBoardDocument()
    nodeStore.clearAllNodes()
    loadError.value = error instanceof Error ? error.message : '预览加载失败'
  } finally {
    isLoading.value = false
  }
}

console.info('Preview expects board document payloads', {
  schema: boardDocumentSchema.shape,
  version: boardDocumentSchema.version,
  sources: ['screenId registry entry', 'documentUrl remote JSON'],
})

watch(
  () => route.fullPath,
  () => {
    loadPreviewDocument()
  },
  { immediate: true },
)
</script>

<style scoped>
.preview-page {
  width: 100vw;
  height: 100vh;
  overflow: auto;
  background:
    radial-gradient(circle at top, rgba(148, 163, 184, 0.15), transparent 40%),
    linear-gradient(180deg, #f8fafc 0%, #e2e8f0 100%);
}

.preview-scroll-shell {
  min-width: 100%;
  min-height: 100%;
  padding: 24px;
  box-sizing: border-box;
  display: flex;
  align-items: flex-start;
  justify-content: center;
}

.preview-stage-shell {
  position: relative;
  flex: 0 0 auto;
  overflow: hidden;
  border-radius: 20px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18);
}

.preview-canvas-background {
  position: absolute;
  inset: 0;
}

.preview-state {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #475569;
}

.preview-state-error {
  color: #991b1b;
}

.preview-state-title {
  font-size: 18px;
  font-weight: 700;
}

.preview-state-detail {
  font-size: 14px;
  line-height: 1.5;
}
</style>
