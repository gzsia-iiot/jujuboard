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

    <div v-else ref="previewViewport" class="preview-scroll-shell">
      <div class="preview-stage-frame" :style="stageFrameStyle">
        <div class="preview-stage-shell" :style="stageShellStyle">
          <div class="preview-canvas-background" :style="canvasBackgroundStyle"></div>

          <konva-stage ref="stage" :config="stageConfig">
            <konva-layer ref="staticLayer">
              <component
                v-for="item in staticNodeList"
                :is="item.component"
                :key="item.id"
                :config="getNodeConfig(item)"
                @click="handleNodeClick(item)"
              ></component>
            </konva-layer>
            <konva-layer>
              <component
                v-for="item in boundNodeList"
                :is="item.component"
                :key="item.id"
                :config="getNodeConfig(item)"
                @click="handleNodeClick(item)"
              ></component>
            </konva-layer>
          </konva-stage>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowReactive,
  watch,
  watchEffect,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTagCatalog } from '@/composables/useTagCatalog'
import { createCommandGateway } from '@/runtime/commandGateway'
import { createMqttGatewayTransport } from '@/runtime/mqttGatewayTransport'
import { createRuntimeGatewayTransport } from '@/runtime/runtimeGatewayTransport'
import { createTagRuntime } from '@/runtime/tagRuntime'
import {
  getBoardDocumentFromRegistry,
  getBoardDocumentSchema,
  normalizeBoardDocument,
  normalizeCanvasState,
  normalizeThemeSettings,
} from '@/utils/boardDocuments'
import { normalizeDataBindings } from '@/utils/propertyBindings'
import { createNodeRenderConfig, createRuntimeContext } from '@/utils/runtimeContext'
import { normalizeVisitedScreenIds } from '@/utils/screenResolver'
import { createPreviewRuntime } from './usePreviewRuntime.js'

const route = useRoute()
const router = useRouter()
const boardDocumentSchema = getBoardDocumentSchema()
const {
  ensureLoaded: ensureTagCatalogLoaded,
  loadError: tagCatalogLoadError,
  tags,
} = useTagCatalog()

const isLoading = ref(false)
const loadError = ref('')
const currentDocument = ref(normalizeBoardDocument())
const nodeList = ref([])
// 逐 key 响应式：批次内只有引用变化的 tag 会触发依赖它的节点配置重算，
// 不要整体替换这个对象，否则所有绑定节点都会失效。
const runtimeSnapshots = shallowReactive({})
const previewViewport = ref(null)
const previewViewportSize = ref({ width: 0, height: 0 })

const PREVIEW_SHELL_PADDING = 0
let resizeObserver = null

const stopPreviewViewportObserver = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
}

const normalizeEnvString = (value) => (typeof value === 'string' ? value.trim() : '')

const createPreviewRuntimeTransport = () => {
  const mqttUrl = normalizeEnvString(import.meta.env.VITE_MQTT_URL)

  if (mqttUrl) {
    return createMqttGatewayTransport({
      url: mqttUrl,
      snapshotTopic: normalizeEnvString(import.meta.env.VITE_MQTT_SNAPSHOT_TOPIC),
      statusTopic: normalizeEnvString(import.meta.env.VITE_MQTT_STATUS_TOPIC),
      clientIdPrefix: normalizeEnvString(import.meta.env.VITE_MQTT_CLIENT_PREFIX),
    })
  }

  return createRuntimeGatewayTransport({
    url: normalizeEnvString(import.meta.env.VITE_RUNTIME_SNAPSHOTS_URL),
  })
}

const previewTagRuntime = createTagRuntime()
const runtimeTransport = createPreviewRuntimeTransport()

let pendingSyncFrame = null

const cancelPendingSync = () => {
  if (pendingSyncFrame === null) return

  if (typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(pendingSyncFrame)
  } else {
    clearTimeout(pendingSyncFrame)
  }

  pendingSyncFrame = null
}

// 高频推送按帧合并：同一帧内到达的多批快照只在帧尾触发一次响应式同步。
// 后台标签页 rAF 不触发，快照在 tagRuntime 里累积，回前台后一次性同步。
const scheduleRuntimeStateSync = () => {
  if (pendingSyncFrame !== null) return

  const run = () => {
    pendingSyncFrame = null
    syncRuntimeState()
  }

  pendingSyncFrame =
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 16)
}

const syncRuntimeState = () => {
  const allSnapshots = previewTagRuntime.getAllSnapshots()

  // tagRuntime 合并时未变化的条目保持原引用，这里只写入真正变化的 key。
  Object.entries(allSnapshots).forEach(([tagId, snapshot]) => {
    if (runtimeSnapshots[tagId] !== snapshot) {
      runtimeSnapshots[tagId] = snapshot
    }
  })

  Object.keys(runtimeSnapshots).forEach((tagId) => {
    if (!Object.prototype.hasOwnProperty.call(allSnapshots, tagId)) {
      delete runtimeSnapshots[tagId]
    }
  })

  previewRuntimeContext.transportState = runtimeTransport.getConnectionState()
}

runtimeTransport.onConnectionStateChange((state) => {
  previewTagRuntime.setConnectionState(state)
  previewRuntimeContext.transportState = state
})

runtimeTransport.onSnapshots((snapshots) => {
  previewTagRuntime.setSnapshots(snapshots)
  scheduleRuntimeStateSync()
})

runtimeTransport.onError((error) => {
  console.warn('Preview runtime transport error', error)
})

const baseCommandGateway = createCommandGateway({
  url:
    typeof import.meta.env.VITE_RUNTIME_COMMAND_URL === 'string'
      ? import.meta.env.VITE_RUNTIME_COMMAND_URL.trim()
      : '',
})

const previewCommandGateway = {
  execute: async ({ topic, payload }) => {
    return baseCommandGateway.execute({
      topic,
      payload,
      screenId: currentDocument.value.meta.screenId,
      timestamp: new Date().toISOString(),
    })
  },
}

const syncCommandSnapshot = ({ tagId, value, result } = {}) => {
  const normalizedTagId = typeof tagId === 'string' ? tagId.trim() : ''

  if (!normalizedTagId || result?.ok !== true) {
    return null
  }

  const nextSnapshot = previewTagRuntime.setSnapshot({
    tagId: normalizedTagId,
    value,
    quality: 'good',
    timestamp:
      typeof result?.timestamp === 'string' && result.timestamp.trim()
        ? result.timestamp.trim()
        : new Date().toISOString(),
    connectionState: previewTagRuntime.getConnectionState(),
  })

  if (nextSnapshot) {
    syncRuntimeState()
  }

  return nextSnapshot
}

const updateNodeProperty = (nodeId, property, value) => {
  const node = nodeList.value.find((item) => item.id === nodeId)
  if (!node || !property) {
    return { ok: false, message: 'target node or property missing' }
  }

  node[property] = value
  return { ok: true }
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
  updateNodeProperty,
  commandGateway: previewCommandGateway,
})

// previewRuntime 上下文是浅响应式对象：方法身份稳定，易变字段（transportState 等）
// 原地更新。连接状态抖动时 runtimeContext 不换引用，节点配置不重建，
// 读取这些字段的组件 computed 仍会被精确通知。
const previewRuntimeContext = shallowReactive({
  session: previewRuntime.session,
  openModal: previewRuntime.openModal,
  closeModal: previewRuntime.closeModal,
  reportCommandResult: previewRuntime.reportCommandResult,
  syncCommandSnapshot,
  executeCommand: previewCommandGateway.execute,
  transportState: runtimeTransport.getConnectionState(),
  tagCatalogLoadError: tagCatalogLoadError.value,
  tagCount: tags.value.length,
})

watchEffect(() => {
  previewRuntimeContext.tagCatalogLoadError = tagCatalogLoadError.value
  previewRuntimeContext.tagCount = tags.value.length
})

const canvasState = computed(() =>
  normalizeCanvasState(currentDocument.value.settings?.canvasState),
)
const themeSettings = computed(() =>
  normalizeThemeSettings(currentDocument.value.settings?.themeSettings),
)

const collectBoundTagIds = (nodes = []) => {
  return Array.from(
    new Set(
      nodes
        .flatMap((node) => normalizeDataBindings(node?.dataBinding))
        .map((binding) => binding.tagId)
        .filter(Boolean),
    ),
  )
}

const resetPreviewRuntimeState = () => {
  cancelPendingSync()
  runtimeTransport.unsubscribe(runtimeTransport.getSubscribedTagIds())
  runtimeTransport.disconnect()
  previewTagRuntime.clearAll()
  syncRuntimeState()
}

const connectRuntimeTransport = async (nodes = []) => {
  const boundTagIds = collectBoundTagIds(nodes)

  if (!boundTagIds.length) {
    resetPreviewRuntimeState()
    return
  }

  await runtimeTransport.connect()
  await runtimeTransport.subscribe(boundTagIds)
  syncRuntimeState()
}

const stageConfig = computed(() => ({
  width: canvasState.value.width,
  height: canvasState.value.height,
}))

const previewScale = computed(() => {
  const canvasWidth = Math.max(1, canvasState.value.width)
  const canvasHeight = Math.max(1, canvasState.value.height)
  const availableWidth = Math.max(1, previewViewportSize.value.width - PREVIEW_SHELL_PADDING * 2)
  const availableHeight = Math.max(1, previewViewportSize.value.height - PREVIEW_SHELL_PADDING * 2)
  const widthScale = availableWidth / canvasWidth
  const heightScale = availableHeight / canvasHeight

  return Math.min(widthScale, heightScale, 1)
})

const runtimeContext = computed(() =>
  createRuntimeContext({
    mode: 'preview',
    screenId: currentDocument.value.meta.screenId,
    visitedScreenIds: [
      ...normalizeVisitedScreenIds(route.query.visitedScreens),
      currentDocument.value.meta.screenId,
    ],
    previewRuntime: previewRuntimeContext,
  }),
)

const stageFrameStyle = computed(() => ({
  width: `${Math.round(canvasState.value.width * previewScale.value)}px`,
  height: `${Math.round(canvasState.value.height * previewScale.value)}px`,
}))

const stageShellStyle = computed(() => ({
  width: `${canvasState.value.width}px`,
  height: `${canvasState.value.height}px`,
  transform: `scale(${previewScale.value})`,
  transformOrigin: 'top left',
}))

const canvasBackgroundStyle = computed(() => {
  const bgColor = themeSettings.value.canvasBackground || '#ffffff'
  const bgImage = themeSettings.value.canvasBackgroundImage
  const fit = themeSettings.value.canvasBackgroundImageFit || 'cover'

  const style = {
    backgroundColor: bgColor,
  }

  if (bgImage) {
    style.backgroundImage = `url(${bgImage})`
    style.backgroundPosition = 'center'

    if (fit === 'cover') {
      style.backgroundSize = 'cover'
      style.backgroundRepeat = 'no-repeat'
    } else if (fit === 'contain') {
      style.backgroundSize = 'contain'
      style.backgroundRepeat = 'no-repeat'
    } else if (fit === 'repeat') {
      style.backgroundSize = 'auto'
      style.backgroundRepeat = 'repeat'
    } else {
      style.backgroundSize = 'auto'
      style.backgroundRepeat = 'no-repeat'
    }
  }

  return style
})

const EMPTY_RUNTIME_SNAPSHOTS = {}

const hasActiveBindings = (node) =>
  normalizeDataBindings(node?.dataBinding).some((rule) => rule.enabled && rule.tagId)

// 静态节点的渲染配置不依赖快照，只在节点或上下文变化时重建，
// 避免每次快照推送都重算全部节点并触发整棵 Konva 子树更新。
const staticNodeRenderConfigs = computed(() => {
  const configs = new Map()
  const context = runtimeContext.value

  nodeList.value.forEach((node) => {
    if (hasActiveBindings(node)) return
    configs.set(node.id, createNodeRenderConfig(node, context, false, EMPTY_RUNTIME_SNAPSHOTS))
  })

  return configs
})

// 绑定节点按节点维度缓存 computed：每个 computed 只读取自己绑定的 tag key，
// 快照批次只会让受影响节点的配置失效重建，其余节点 config 引用不变、组件跳过更新。
const boundNodeIds = computed(() => {
  const ids = new Set()

  nodeList.value.forEach((node) => {
    if (hasActiveBindings(node)) ids.add(node.id)
  })

  return ids
})

let boundNodeConfigComputeds = new Map()

const rebuildBoundNodeConfigComputeds = () => {
  const nextComputeds = new Map()

  nodeList.value.forEach((node) => {
    if (!boundNodeIds.value.has(node.id)) return

    nextComputeds.set(
      node.id,
      computed(() => createNodeRenderConfig(node, runtimeContext.value, false, runtimeSnapshots)),
    )
  })

  boundNodeConfigComputeds = nextComputeds
}

// 画面加载或节点绑定关系变化（动作改写 dataBinding）时重建 computed 集合。
// computed 是惰性求值的，重建本身不触发任何配置计算。
watch(boundNodeIds, rebuildBoundNodeConfigComputeds, { immediate: true })

const getNodeConfig = (node) =>
  boundNodeConfigComputeds.get(node.id)?.value ?? staticNodeRenderConfigs.value.get(node.id)

// 静态/动态分层渲染：静态层位图缓存后每帧零成本，快照更新只触发动态层重绘。
// 代价是静态节点整体位于动态节点之下，文档内跨层叠放顺序不再保留。
const staticLayer = ref(null)

const staticNodeList = computed(() =>
  nodeList.value.filter((node) => !boundNodeIds.value.has(node.id)),
)
const boundNodeList = computed(() =>
  nodeList.value.filter((node) => boundNodeIds.value.has(node.id)),
)

const refreshStaticLayerCache = async () => {
  await nextTick()

  const layerNode = staticLayer.value?.getNode?.()
  if (!layerNode) return

  if (!staticNodeList.value.length) {
    layerNode.clearCache()
    return
  }

  // pixelRatio 对齐设备分辨率，避免高分屏下缓存位图发虚。
  layerNode.cache({ pixelRatio: Math.max(1, window.devicePixelRatio || 1) })
}

// 静态配置变化（画面加载、动作改写静态节点属性、runtimeContext 变化）后重新光栅化。
watch(staticNodeRenderConfigs, refreshStaticLayerCache, { flush: 'post' })

// 静态层本身在 v-else 分支里，画面就绪挂载时也需要补一次缓存。
watch(staticLayer, refreshStaticLayerCache, { flush: 'post' })

const handleNodeClick = async (node) => {
  await previewRuntime.dispatchNodeTrigger(node, 'click')
}

const updatePreviewViewportSize = () => {
  const element = previewViewport.value
  if (!element) {
    previewViewportSize.value = { width: 0, height: 0 }
    return
  }

  previewViewportSize.value = {
    width: element.clientWidth,
    height: element.clientHeight,
  }
}

const syncPreviewViewportObserver = () => {
  stopPreviewViewportObserver()
  updatePreviewViewportSize()

  if (typeof ResizeObserver !== 'undefined' && previewViewport.value) {
    resizeObserver = new ResizeObserver(() => {
      updatePreviewViewportSize()
    })
    resizeObserver.observe(previewViewport.value)
  }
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
  resetPreviewRuntimeState()

  try {
    const document = await resolvePreviewDocument()
    currentDocument.value = document
    nodeList.value = Array.isArray(document.nodes) ? document.nodes : []
    await ensureTagCatalogLoaded()
    await connectRuntimeTransport(nodeList.value)
    await dispatchScreenEnterEvents()
  } catch (error) {
    currentDocument.value = normalizeBoardDocument()
    nodeList.value = []
    resetPreviewRuntimeState()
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

watch(previewViewport, () => {
  syncPreviewViewportObserver()
})

onMounted(() => {
  window.addEventListener('resize', updatePreviewViewportSize)
  syncPreviewViewportObserver()
})

onUnmounted(() => {
  window.removeEventListener('resize', updatePreviewViewportSize)
  stopPreviewViewportObserver()
  resetPreviewRuntimeState()
})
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
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
}

.preview-stage-frame {
  position: relative;
  flex: 0 0 auto;
}

.preview-stage-shell {
  position: relative;
  overflow: hidden;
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
