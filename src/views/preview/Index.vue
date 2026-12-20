<template>
  <div class="preview-page">
    <!-- Konva 创建 Stage 时会清空挂载容器，DOM 控件必须放在容器之外 -->
    <div
      ref="runtimeMount"
      class="runtime-mount"
      role="img"
      :aria-label="currentDocument?.meta.title || '运行态画面'"
    ></div>
    <CanvasDomHost
      :style="canvasClipStyle"
      :widgets="domWidgets"
      :screen-id="currentDocument?.meta.screenId || ''"
      :visited-screen-ids="visitedScreenIds"
      :simulate="Boolean(simulation)"
      :open-modals="openModals"
      @open-modal="openDefaultModal"
      @close-modal="closeModal"
      @numeric-commit="commitNumericInput"
    />

    <div class="preview-notices">
      <!-- 嵌套画面由最外层统一提示，避免重复遮挡。 -->
      <div
        v-if="simulation && !outerScreenIds.length"
        class="preview-notice preview-notice-simulation"
        role="status"
      >
        <span>仿真数据，不是现场实际值</span>
        <span class="simulation-faults" role="group" aria-label="模拟故障">
          <button
            v-for="option in SIMULATION_FAULTS"
            :key="option.value"
            type="button"
            :aria-pressed="simulationFault === option.value"
            @click="changeSimulationFault(option.value)"
          >
            {{ option.label }}
          </button>
        </span>
      </div>
      <div v-if="unlistedTagsText" class="preview-notice preview-notice-simulation" role="alert">
        以下变量不在列表中，按 0–100 的数值仿真：{{ unlistedTagsText }}
      </div>
      <div
        v-if="connectionNotice"
        class="preview-notice"
        :class="{ 'preview-notice-warning': connectionState === 'disabled' }"
        role="alert"
      >
        {{ connectionNotice }}
      </div>
      <div v-if="isDraft" class="preview-notice preview-notice-info" role="status">
        正在预览未保存的修改，操作员看不到{{ simulation ? '' : '。命令仍会发送到真实设备' }}
      </div>
      <div v-if="isNavigating" class="preview-notice preview-notice-info" role="status">
        正在打开画面...
      </div>
      <div v-if="templateProblems.length" class="preview-notice" role="alert">
        <div v-for="problem in templateProblems.slice(0, MAX_LISTED_PROBLEMS)" :key="problem">
          {{ problem }}
        </div>
        <div v-if="templateProblems.length > MAX_LISTED_PROBLEMS">
          共 {{ templateProblems.length }} 处，相关数据和命令不可用
        </div>
      </div>
      <div v-if="missingParams.length" class="preview-notice" role="alert">
        缺少画面参数：{{ missingParams.join('、') }}。相关数据和命令不可用，请从带参数的入口打开
      </div>
    </div>

    <!-- 重试期间继续显示原因，避免每次重试时页面闪动。 -->
    <div v-if="loadError" class="preview-state preview-state-error" role="alert">
      <div class="preview-state-title">预览加载失败</div>
      <div>{{ loadError }}</div>
      <div v-if="willRetry">每 {{ RETRY_DELAY / 1000 }} 秒自动重试</div>
      <ar-button :loading="isLoading" @click="loadPreview">重试</ar-button>
    </div>
    <div v-else-if="isLoading" class="preview-state">
      <ar-spin /><span>画面加载中...</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Message, Modal } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import '@arco-design/web-vue/es/modal/style/css.js'
import { RuntimeEngine } from '@/core/RuntimeEngine'
import { readScreenParams, stringifyScreenParams } from '@/core/actions/screenParams'
import { engineManager } from '@/core/engineManager'
import CanvasDomHost from '@/components/dom/CanvasDomHost.vue'
import { createCommandGateway } from '@/runtime/commandGateway'
import { createMqttGatewayTransport } from '@/runtime/mqttGatewayTransport'
import { createRuntimeGatewayTransport } from '@/runtime/runtimeGatewayTransport'
import { createSimulation } from '@/runtime/simulation'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import { getScreenRepository } from '@/runtime/screenRepository'
import { expandScreen } from '@/runtime/templateRepository'
import { ScreenError } from '@/utils/boardDocuments'
import { fetchBoardDocument } from '@/utils/remoteDocument'
import { normalizeVisitedScreenIds } from '@/utils/screenResolver'
import { isTrustedDocumentUrl } from '@/utils/documentTrust'
import { readDraft } from '@/utils/screenDrafts'
import { withTimeout } from '@/utils/withTimeout'
import { getConnectionNotice } from './connectionNotice'

/** 断网或后端出错时，隔多久自动重试。 */
const RETRY_DELAY = 10_000
const NAVIGATION_TIMEOUT = 10_000

const route = useRoute()
const router = useRouter()
const runtimeMount = ref(null)
const currentDocument = shallowRef(null)
const domWidgets = shallowRef([])
const viewport = shallowRef({ x: 0, y: 0, scale: 1 })
const openModals = ref({})
const missingParams = ref([])
const templateProblems = ref([])
const unlistedTagIds = ref([])
const isLoading = ref(false)
const loadError = ref('')
const willRetry = ref(false)
const isNavigating = ref(false)
const isDraft = ref(false)
const connectionState = ref('')
const dataProblem = ref('')
const hasBindings = ref(false)
let engine = null
let loadToken = 0
let closeConfirm = null
let retryTimer = null
/** 跳转前已经读取的画面，打开时直接使用。 */
let checkedScreen = null

// DOM 控件不在 Konva 中，需要单独按画布范围裁剪。弹窗挂在页面上，不受影响。
const canvasClipStyle = computed(() => {
  const canvas = currentDocument.value?.settings.canvasState
  if (!canvas) return {}
  const { x, y, scale } = viewport.value
  const right = x + canvas.width * scale
  const bottom = y + canvas.height * scale
  const points = [[x, y], [right, y], [right, bottom], [x, bottom]]
  return { clipPath: `polygon(${points.map((point) => point.map((v) => `${v}px`).join(' ')).join(', ')})` }
})

const connectionNotice = computed(() => {
  // 画面没有打开时只显示打开失败的原因。
  if (!currentDocument.value) return ''
  return getConnectionNotice({
    connectionState: connectionState.value,
    problem: dataProblem.value,
    hasBindings: hasBindings.value,
  })
})

// visitedScreens 只表示外层嵌套的画面，跳转历史不能算作嵌套。
const outerScreenIds = computed(() => normalizeVisitedScreenIds(route.query.visitedScreens))
const visitedScreenIds = computed(() => [
  ...outerScreenIds.value,
  currentDocument.value?.meta.screenId,
].filter(Boolean))

const normalizeEnv = (value) => typeof value === 'string' ? value.trim() : ''

// 只能由网址明确开启。没有配置数据源时不能自动改用仿真，否则假数据会被当成现场的值。
const createPreviewSimulation = () => {
  const { ensureLoaded, variables } = useVariableCatalog()
  return createSimulation({
    loadVariables: async () => {
      await ensureLoaded()
      return variables.value
    },
    storage: {
      getItem: (key) => window.sessionStorage.getItem(key),
      setItem: (key, value) => window.sessionStorage.setItem(key, value),
    },
  })
}
const simulation = route.query.simulate === '1' ? createPreviewSimulation() : null
const SIMULATION_FAULTS = [
  { value: 'none', label: '正常' },
  { value: 'offline', label: '断线' },
  { value: 'bad-quality', label: '坏质量' },
]
const simulationFault = ref(simulation?.getFault() ?? 'none')
const changeSimulationFault = (fault) => {
  simulation.setFault(fault)
  simulationFault.value = fault
}
const MAX_LISTED_TAGS = 5
const MAX_LISTED_PROBLEMS = 5
const unlistedTagsText = computed(() => {
  const ids = unlistedTagIds.value
  const text = ids.slice(0, MAX_LISTED_TAGS).join('、')
  return ids.length > MAX_LISTED_TAGS ? `${text} 等 ${ids.length} 个` : text
})

const createTransport = () => normalizeEnv(import.meta.env.VITE_MQTT_URL)
  ? createMqttGatewayTransport({
      url: normalizeEnv(import.meta.env.VITE_MQTT_URL),
      snapshotTopic: normalizeEnv(import.meta.env.VITE_MQTT_SNAPSHOT_TOPIC),
      statusTopic: normalizeEnv(import.meta.env.VITE_MQTT_STATUS_TOPIC),
      clientIdPrefix: normalizeEnv(import.meta.env.VITE_MQTT_CLIENT_PREFIX),
    })
  : createRuntimeGatewayTransport({
      url: normalizeEnv(import.meta.env.VITE_RUNTIME_SNAPSHOTS_URL),
    })
const transport = simulation?.transport ?? createTransport()
const commandGateway = simulation?.commandGateway ?? createCommandGateway({
  url: normalizeEnv(import.meta.env.VITE_RUNTIME_COMMAND_URL),
})

const upsertDomWidget = (widget) => {
  const index = domWidgets.value.findIndex((item) => item.schema.id === widget.schema.id)
  if (index === -1) domWidgets.value = [...domWidgets.value, widget]
  else domWidgets.value = domWidgets.value.map((item, itemIndex) => itemIndex === index ? widget : item)
}
const openModal = (nodeId, params) => {
  openModals.value = { ...openModals.value, [nodeId]: params }
}
// 动作可能已经带参数打开了它，不能覆盖。
const openDefaultModal = (nodeId) => {
  if (!openModals.value[nodeId]) openModal(nodeId, {})
}
const closeModal = (nodeId) => {
  const { [nodeId]: _closed, ...rest } = openModals.value
  openModals.value = rest
}
const isScreenMissing = (error) => error instanceof ScreenError && error.reason === 'missing'
const describeScreenError = (screenId, error) => {
  const message = error instanceof Error ? error.message : '未知错误'
  return isScreenMissing(error) ? message : `画面 ${screenId} 无法打开：${message}`
}
// 读取成功后才离开当前画面，失败时留在原画面。
const checkNavigation = async (screenId) => {
  if (outerScreenIds.value.includes(screenId)) return `画面 ${screenId} 已在外层打开，不能再嵌套`
  const token = loadToken
  isNavigating.value = true
  try {
    const { document } = await withTimeout(
      getScreenRepository().read(screenId),
      NAVIGATION_TIMEOUT,
      '等待超时，请重试',
    )
    if (token === loadToken) checkedScreen = { screenId, document, token }
    return ''
  } catch (error) {
    return describeScreenError(screenId, error)
  } finally {
    if (token === loadToken) isNavigating.value = false
  }
}
const navigate = (screenId, params) => {
  // 读取期间用后退键等方式换了画面，以后来的操作为准。
  if (checkedScreen?.token !== loadToken) return
  const paramsText = stringifyScreenParams(params)
  const target = router.resolve({
    query: {
      screenId,
      ...(paramsText ? { params: paramsText } : {}),
      ...(simulation ? { simulate: '1' } : {}),
      ...(outerScreenIds.value.length ? { visitedScreens: outerScreenIds.value } : {}),
    },
  })
  if (target.fullPath === route.fullPath) {
    checkedScreen = null
    return
  }
  void router.push(target)
}
const commitNumericInput = (nodeId, value) => engine?.commitNumericInput(nodeId, value)

const confirmCommand = ({ nodeName, tagId, value, current }) =>
  new Promise((resolve) => {
    const finish = (confirmed) => {
      closeConfirm = null
      resolve(confirmed)
    }
    const modal = Modal.confirm({
      title: simulation ? '确认下发命令（仿真）' : '确认下发命令',
      content: `${nodeName || '命令'}：将 ${tagId} ${
        current === undefined ? '' : `由 ${String(current)} `
      }设为 ${String(value)}`,
      okText: '下发',
      cancelText: '取消',
      maskClosable: false,
      onOk: () => finish(true),
      onCancel: () => finish(false),
    })
    closeConfirm = () => {
      modal.close()
      finish(false)
    }
  })

const loadRemoteDocument = async (url) => {
  const { document, url: finalUrl } = await fetchBoardDocument(url)
  const trusted = isTrustedDocumentUrl(finalUrl, {
    pageUrl: window.location.href,
    trustedOrigins: import.meta.env.VITE_TRUSTED_DOCUMENT_ORIGINS,
  })
  return { document, trusted }
}
const resolveDocument = async () => {
  const screenId = normalizeEnv(route.query.screenId)
  const documentUrl = normalizeEnv(route.query.documentUrl)
  const checked = checkedScreen
  checkedScreen = null
  if (screenId) {
    if (checked?.screenId === screenId) return { document: checked.document, trusted: true }
    // 只用于编辑器打开的预览。跳转、弹窗和 Iframe 中的画面显示已保存的内容。
    const draft = route.query.draft === '1' ? readDraft(screenId) : null
    if (draft) return { document: draft.document, trusted: true, isDraft: true }
    try {
      const { document } = await getScreenRepository().read(screenId)
      return { document, trusted: true }
    } catch (error) {
      if (!(error instanceof ScreenError)) throw error
      throw new ScreenError(error.reason, describeScreenError(screenId, error), { cause: error })
    }
  }
  if (documentUrl) return loadRemoteDocument(documentUrl)
  throw new Error('缺少 screenId 或 documentUrl 参数')
}

const loadPreview = async () => {
  if (!engine) return
  const token = ++loadToken
  clearTimeout(retryTimer)
  closeConfirm?.()
  isLoading.value = true
  isNavigating.value = false
  engine.disconnectRuntime()
  openModals.value = {}
  missingParams.value = []
  templateProblems.value = []
  unlistedTagIds.value = []
  domWidgets.value = []

  try {
    const params = readScreenParams(route.query.params)
    const { document, trusted, isDraft: isDraftDocument = false } = await resolveDocument()
    if (token !== loadToken || !engine) return
    const expanded = await expandScreen(document)
    if (token !== loadToken || !engine) return
    engine.setCommandBlockReason(trusted ? '' : '画面来源不受信任，已禁止下发命令')
    currentDocument.value = document
    isDraft.value = isDraftDocument
    loadError.value = ''
    engine.loadDocument(expanded.document, params)
    templateProblems.value = expanded.problems
    hasBindings.value = engine.hasBindings()
    missingParams.value = engine.getMissingVariables().map((name) => name.slice(1))
    await engine.connectRuntime()
    if (token === loadToken) unlistedTagIds.value = simulation?.getUnlistedTagIds() ?? []
  } catch (error) {
    if (token !== loadToken) return
    currentDocument.value = null
    loadError.value = error instanceof Error ? error.message : '预览加载失败'
    // 现场断电恢复后，显示屏可能比后端先启动，不应该要人去点。
    willRetry.value = error instanceof ScreenError && error.reason === 'unavailable'
    if (willRetry.value) retryTimer = setTimeout(loadPreview, RETRY_DELAY)
  } finally {
    if (token === loadToken) isLoading.value = false
  }
}

watch(() => route.fullPath, () => {
  loadError.value = ''
  void loadPreview()
})

onMounted(() => {
  engine = new RuntimeEngine(runtimeMount.value, {
    onDomWidgetChange: upsertDomWidget,
    onViewportChange: (value) => {
      viewport.value = value
    },
    onDomWidgetRemove: (id) => {
      domWidgets.value = domWidgets.value.filter((widget) => widget.schema.id !== id)
    },
    onOpenModal: openModal,
    onConnectionStateChange: (state) => {
      connectionState.value = state
    },
    onDataProblemChange: (problem) => {
      dataProblem.value = problem
    },
    confirmCommand,
    // 普通图形没有状态文字，命令失败和回读超时需要在页面上提示。
    onCommandResult: ({ tagId, result }) => {
      if (result.ok) return
      Message.error(`${tagId ? `${tagId}：` : ''}${result.message || '命令发送失败'}`)
    },
    onActionFailure: (_action, result) => Message.error(`操作未完成：${result.message}`),
    onCommandReadback: ({ tagId, expected, status }) => {
      if (status !== 'timeout') return
      Message.warning({
        content: `${tagId} 未回读到 ${String(expected)}，请核对现场状态`,
        duration: 8000,
      })
    },
    checkNavigation,
    onNavigate: navigate,
    onRuntimeError: (error) => console.warn('运行态传输错误', error),
  }, { transport, commandGateway })
  engineManager.setRuntime(engine)
  void loadPreview()
})

onUnmounted(() => {
  loadToken += 1
  clearTimeout(retryTimer)
  closeConfirm?.()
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
.preview-notices {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 10;
  pointer-events: none;
}
.preview-notice {
  padding: 6px 12px;
  color: #ffffff;
  background: #b91c1c;
  font-size: 13px;
  text-align: center;
}
.preview-notice-simulation,
.preview-notice-warning {
  background: #b45309;
}
.preview-notice-info {
  background: #1d4ed8;
}
.simulation-faults {
  display: inline-flex;
  gap: 4px;
  margin-left: 12px;
  pointer-events: auto;
}
.simulation-faults button {
  padding: 0 8px;
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 3px;
  color: #ffffff;
  background: transparent;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}
.simulation-faults button[aria-pressed='true'] {
  color: #b45309;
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
