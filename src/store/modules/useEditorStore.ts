import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useRouter } from 'vue-router'
import { getUnknownComponents } from '../../core/components/registry.ts'
import type { EditorEngine } from '../../core/EditorEngine.ts'
import { TEMPLATE_COMPONENT } from '../../core/templates/templateComponent.ts'
import { engineManager } from '../../core/engineManager.ts'
import type { BoardDocument, BoardNode, LayerItem, ViewportState } from '../../core/types.ts'
import {
  createBoardDocument,
  createDefaultDocumentMeta,
  DEFAULT_CANVAS_STATE,
  DEFAULT_THEME_SETTINGS,
  isBlankBoardDocument,
  normalizeBoardDocument,
  parseBoardDocument,
  ScreenError,
} from '../../utils/boardDocuments.ts'
import type { ScreenErrorReason } from '../../utils/boardDocuments.ts'
import { createUuid } from '../../utils/createUuid.ts'
import { getScreenRepository } from '../../runtime/screenRepository.ts'
import type { SavedScreen, ScreenSummary, ScreenVersion } from '../../runtime/screenRepository.ts'
import { formatTime } from '../../utils/formatTime.ts'
import { isSameJson } from '../../utils/isSameJson.ts'
import { useTemplateStore } from './useTemplateStore.ts'
import { hasDraft, readDraft, removeDraft, writeDraft } from '../../utils/screenDrafts.ts'

/** 导入时会被替换的画面。 */
export interface ImportConflict extends ScreenSummary {
  isCurrent: boolean
}

/** 画面没有打开的原因。empty 表示一个画面都没有。 */
export interface OpenProblem {
  /** 没有指定画面时为空字符串。 */
  screenId: string
  reason: ScreenErrorReason | 'empty'
  message: string
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : '未知错误')

const toOpenProblem = (screenId: string, error: unknown): OpenProblem => {
  const reason = error instanceof ScreenError ? error.reason : 'unreadable'
  const message = describeError(error)
  const isAboutScreen = reason === 'unreadable' || reason === 'unavailable'
  return {
    screenId,
    reason,
    message: screenId && isAboutScreen ? `画面 ${screenId} 无法打开：${message}` : message,
  }
}

const createScreenId = () => `screen-${createUuid()}`

/** 没有填写时自动生成。标识会写在网址和其他画面的跳转中，创建后不能修改。 */
const resolveNewScreenId = (value: string) => {
  const screenId = value.trim()
  if (!screenId) return createScreenId()
  if (!/^[\w-]+$/.test(screenId)) {
    throw new Error('画面标识只能包含字母、数字、下划线和连字符')
  }
  return screenId
}

export const useEditorStore = defineStore('editor', () => {
  const documentMeta = reactive(createDefaultDocumentMeta())
  const canvasState = reactive({ ...DEFAULT_CANVAS_STATE })
  const themeSettings = reactive({ ...DEFAULT_THEME_SETTINGS })
  const sidebarSettings = reactive({ canvasSettingVisible: false })

  const selectedIds = ref<string[]>([])
  const activeNodeForm = ref<BoardNode | null>(null)
  const layerTree = shallowRef<LayerItem[]>([])
  const nodeList = shallowRef<BoardNode[]>([])
  const saveError = ref('')
  /** 修改没有存为草稿的原因，这时离开画面会丢失修改。 */
  const draftError = ref('')
  const isDirty = ref(false)
  const isSaving = ref(false)
  /** 保存时发现画面已被他人修改，等待用户选择。 */
  const saveConflict = ref<ScreenVersion | null>(null)
  /** 打开画面时恢复了草稿，值为草稿的时间。 */
  const restoredDraftTime = ref('')
  const documentNotice = ref('')
  const hasDocument = ref(false)
  const isOpening = ref(false)
  const openProblem = ref<OpenProblem | null>(null)
  const isScreenListVisible = ref(false)
  const isSaveAsVisible = ref(false)
  const canUndo = ref(false)
  const canRedo = ref(false)
  const hasClipboard = ref(false)
  const editViewport = ref<ViewportState>({ x: 0, y: 0, scale: 1 })
  const editDomWidgets = shallowRef<BoardNode[]>([])

  const firstId = computed(() => selectedIds.value[0])
  const selectionCount = computed(() => selectedIds.value.length)
  const isEmpty = computed(() => selectionCount.value === 0)
  const selectedNodes = computed(() =>
    selectedIds.value
      .map((id) => nodeList.value.find((node) => node.id === id))
      .filter((node): node is BoardNode => Boolean(node)),
  )
  const saveStatus = computed(() => {
    if (isSaving.value) return 'saving'
    if (!isDirty.value) return 'saved'
    return saveError.value ? 'failed' : 'unsaved'
  })
  // 没有打开画面时的修改无处保存，正在切换时的修改会丢失。
  const canEdit = computed(() => hasDocument.value && !isOpening.value)
  const currentScalePercent = computed(() => Math.round(editViewport.value.scale * 100))
  const hasLockedSelection = computed(() => selectedNodes.value.some((node) => node.locked))
  const editorState = computed(() => ({
    hasSelection: selectionCount.value > 0,
    selectionCount: selectionCount.value,
    canAlignSelection: selectionCount.value > 1 && !hasLockedSelection.value,
    canDistributeSelection: selectionCount.value > 2 && !hasLockedSelection.value,
    hasClipboard: hasClipboard.value,
    hasDevices: selectedNodes.value.some(({ component }) => component === TEMPLATE_COMPONENT),
    canGroup: selectionCount.value > 1,
    canUngroup: selectedNodes.value.some((node) => Boolean(node.groupId)),
  }))

  const applyDocumentState = (document: BoardDocument) => {
    Object.assign(documentMeta, document.meta)
    Object.assign(canvasState, document.settings.canvasState)
    Object.assign(themeSettings, document.settings.themeSettings)
  }

  const loadDocument = (rawDocument: unknown) => {
    const document = normalizeBoardDocument(rawDocument)
    // 引擎先加载，失败时界面状态和自动保存都不受影响。
    engineManager.getEditor()?.loadDocument(document)
    applyDocumentState(document)
    return document
  }

  const exportDocument = () => {
    return (
      engineManager.getEditor()?.exportDocument() ??
      createBoardDocument({ meta: documentMeta, nodes: nodeList.value, canvasState, themeSettings })
    )
  }

  const syncDocumentSettings = () =>
    engineManager
      .getEditor()
      ?.updateDocumentSettings({ meta: documentMeta, canvasState, themeSettings })

  /** 已保存的内容，用来判断有没有未保存的修改。画面无法读取时为 null。 */
  let savedDocument: BoardDocument | null = null
  let revision = 0
  /** 上一次提交但没有确认成功的内容。响应丢失时，后端可能已经保存了它。 */
  let lastAttempt: BoardDocument | null = null
  let saving: Promise<boolean> | null = null
  /** 换画面或替换内容时递增，用于忽略之前的保存结果。 */
  let documentSession = 0

  /** 与已保存的内容比较，不同时存为草稿，相同时删除草稿。 */
  const trackChanges = () => {
    if (!hasDocument.value) return
    // 导出读取的是引擎中的设置，先同步才能得到最新的标题和画布设置。
    syncDocumentSettings()
    const document = exportDocument()
    const wasDirty = isDirty.value
    isDirty.value = !isSameJson(document, savedDocument)
    if (isDirty.value) {
      try {
        writeDraft(document, revision)
        draftError.value = ''
      } catch (error) {
        draftError.value = `修改没有存为草稿：${describeError(error)}。请点击“保存”，或通过“文件 → 导出”备份，否则关闭页面后会丢失。`
      }
      return
    }
    // 没有修改过时不删除，草稿可能是其他标签页刚写入的。
    if (wasDirty) removeDraft(document.meta.screenId)
    draftError.value = ''
    saveError.value = ''
    restoredDraftTime.value = ''
  }

  const isConflict = (error: unknown) => error instanceof ScreenError && error.reason === 'conflict'

  const submit = async (document: BoardDocument): Promise<ScreenVersion> => {
    const repository = getScreenRepository()
    const previousAttempt = lastAttempt
    lastAttempt = document
    try {
      return await repository.save(document, revision)
    } catch (error) {
      if (!isConflict(error)) throw error
      // 之前的保存可能已经成功，只是没有收到响应，不能当作他人的修改。
      const saved = await repository.read(document.meta.screenId)
      if (isSameJson(saved.document, document)) return saved
      if (previousAttempt && isSameJson(saved.document, previousAttempt)) {
        return repository.save(document, saved.revision)
      }
      lastAttempt = null
      saveConflict.value = { revision: saved.revision, updatedAt: saved.updatedAt }
      throw error
    }
  }

  const describeSaveError = (error: unknown) => {
    if (isConflict(error)) {
      const time = formatTime(saveConflict.value?.updatedAt ?? '')
      return `画面已${time ? `在 ${time} ` : ''}被修改，您的修改还没有保存。`
    }
    const reason = error instanceof ScreenError ? error.reason : ''
    const advice =
      reason === 'missing'
        ? '可以通过“文件 → 另存为新画面”保留修改'
        : reason === 'rejected'
          ? '修改仍保留在草稿中'
          : '请稍后再次保存'
    return `画面未保存：${describeError(error)}。${advice}。`
  }

  const saveOnce = async () => {
    const session = documentSession
    const document = exportDocument()
    isSaving.value = true
    try {
      const version = await submit(document)
      if (session !== documentSession) return true
      savedDocument = document
      revision = version.revision
      lastAttempt = null
      saveError.value = ''
      saveConflict.value = null
      // 保存期间继续修改的内容仍是未保存。
      trackChanges()
      return true
    } catch (error) {
      if (session === documentSession) saveError.value = describeSaveError(error)
      return false
    } finally {
      isSaving.value = false
      saving = null
    }
  }

  /** 保存后操作员才能看到。返回是否成功，失败原因在 saveError 中。 */
  const saveDocument = async (): Promise<boolean> => {
    // 同一时间只保存一次，等待期间的修改随后再保存。
    if (saving) await saving
    if (!hasDocument.value) return false
    if (saving) return saveDocument()
    trackChanges()
    if (!isDirty.value) return true
    saving = saveOnce()
    return saving
  }

  const getUnknownComponentsNotice = (nodes: BoardNode[]) => {
    const names = getUnknownComponents(nodes)
    return names.length
      ? `画面中有不认识的组件（${names.join('、')}），已显示为占位框，原有内容会保留。`
      : ''
  }

  // 每次切换画面时递增，只有最后一次选择的画面会显示。
  let openToken = 0

  const showDocument = (
    value: BoardDocument,
    saved: { document: BoardDocument | null; revision: number },
  ) => {
    const document = loadDocument(value)
    openToken += 1
    documentSession += 1
    isOpening.value = false
    openProblem.value = null
    hasDocument.value = true
    // 打开已保存的画面时，以引擎导出的内容为准，避免把格式整理当作修改。
    savedDocument = value === saved.document ? exportDocument() : saved.document
    revision = saved.revision
    lastAttempt = null
    isDirty.value = false
    saveError.value = ''
    draftError.value = ''
    saveConflict.value = null
    restoredDraftTime.value = ''
    documentNotice.value = getUnknownComponentsNotice(document.nodes)
    trackChanges()
    return document
  }

  // 离开前等待正在进行的保存，并确认修改已存为草稿，否则留在原画面，由 draftError 提示原因。
  // 返回 null 表示不能离开，或者等待期间又选择了其他画面。
  const leaveCurrent = async () => {
    const token = ++openToken
    openProblem.value = null
    isOpening.value = true
    if (saving) await saving
    if (token !== openToken) return null
    trackChanges()
    if (!hasDocument.value || !draftError.value) return token
    isOpening.value = false
    return null
  }

  /** 读取画面，有草稿时一起返回。画面不存在或无法识别时，仍可以打开草稿。 */
  const readScreen = async (
    screenId: string,
  ): Promise<{ saved: SavedScreen | null; draft: ReturnType<typeof readDraft>; notice: string }> => {
    let draft: ReturnType<typeof readDraft> = null
    let notice = ''
    try {
      draft = readDraft(screenId)
    } catch (error) {
      notice = `${describeError(error)}，已打开保存的内容。`
    }
    try {
      return { saved: await getScreenRepository().read(screenId), draft, notice }
    } catch (error) {
      const reason = error instanceof ScreenError ? error.reason : ''
      if (!draft || (reason !== 'missing' && reason !== 'unreadable')) throw error
      return { saved: null, draft, notice: `已保存的画面无法打开：${describeError(error)}。` }
    }
  }

  /** 列表中第一个能打开的画面。全部无法打开时返回第一个，以显示它的原因。 */
  const findFirstScreenId = async () => {
    const screens = await getScreenRepository().list()
    return (screens.find(({ error }) => !error) ?? screens[0])?.screenId
  }

  /** 打开画面，不指定时打开列表中的第一个。没有打开时返回 false，原来的画面不变。 */
  const openScreen = async (requestedId = '') => {
    if (hasDocument.value && requestedId === documentMeta.screenId) {
      openToken += 1
      isOpening.value = false
      openProblem.value = null
      return true
    }
    const token = await leaveCurrent()
    if (token === null) return false

    let screenId = requestedId
    // 画面中的设备要用模板绘制，每次打开画面时使用最新的模板。
    const templatesLoaded = useTemplateStore().load()
    try {
      screenId ||= (await findFirstScreenId()) ?? ''
      if (token !== openToken) return false
      if (!screenId) {
        isOpening.value = false
        openProblem.value = { screenId, reason: 'empty', message: '还没有画面，请新建或导入' }
        return false
      }
      const { saved, draft, notice } = await readScreen(screenId)
      await templatesLoaded
      if (token !== openToken) return false
      if (draft && !(saved && isSameJson(draft.document, saved.document))) {
        showDocument(draft.document, {
          document: saved?.document ?? null,
          revision: draft.revision,
        })
        restoredDraftTime.value = formatTime(draft.savedAt) || '上次'
        if (saved && saved.revision !== draft.revision) {
          saveConflict.value = { revision: saved.revision, updatedAt: saved.updatedAt }
        }
      } else {
        if (draft) removeDraft(screenId)
        showDocument(saved!.document, saved!)
      }
      documentNotice.value = `${notice}${documentNotice.value}`
      return true
    } catch (error) {
      if (token !== openToken) return false
      isOpening.value = false
      openProblem.value = toOpenProblem(screenId, error)
      if (openProblem.value.reason === 'missing') isScreenListVisible.value = true
      return false
    }
  }

  const retryOpen = () => openScreen(openProblem.value?.screenId)

  /** 全部画面数据都无法识别时，备份原始数据后重新开始。失败时抛出原因。 */
  const resetCorruptedScreens = async () => {
    const backup = await getScreenRepository().setAsideCorrupted?.()
    await openScreen()
    return backup
  }

  /** 编辑器页面关闭时使用，再次进入时重新读取画面。 */
  const closeDocument = () => {
    openToken += 1
    documentSession += 1
    isOpening.value = false
    openProblem.value = null
    hasDocument.value = false
    isDirty.value = false
  }

  /** 新建并打开画面。失败时抛出原因，当前画面不变。 */
  const createAndShow = async (document: BoardDocument, token: number, problem: OpenProblem | null) => {
    try {
      const version = await getScreenRepository().create(document)
      // 同名画面删除后可能留下旧草稿。
      removeDraft(document.meta.screenId)
      if (token !== openToken) return
      showDocument(document, { document, ...version })
    } catch (error) {
      if (token === openToken) {
        isOpening.value = false
        openProblem.value = problem
      }
      throw error
    }
  }

  /** 返回 false 表示不能离开当前画面。没有创建成功时抛出原因。 */
  const createScreen = async (title: string, requestedId = '') => {
    const screenId = resolveNewScreenId(requestedId)
    const problem = openProblem.value
    const token = await leaveCurrent()
    if (token === null) return false
    await createAndShow(createBoardDocument({ meta: { screenId, title } }), token, problem)
    return true
  }

  /** 正在编辑的内容（包括未保存的修改）存为新画面并打开，原来的画面保持已保存的内容。 */
  const saveAsNewScreen = async (title: string, requestedId = '') => {
    const screenId = resolveNewScreenId(requestedId)
    const previousScreenId = documentMeta.screenId
    if (saving) await saving
    syncDocumentSettings()
    const document = exportDocument()
    document.meta = { ...document.meta, screenId, title }
    const token = ++openToken
    isOpening.value = true
    await createAndShow(document, token, openProblem.value)
    removeDraft(previousScreenId)
  }

  /** 放弃未保存的修改，重新读取已保存的内容。读取失败时抛出原因，修改不变。 */
  const discardChanges = async () => {
    if (saving) await saving
    const { screenId } = documentMeta
    const token = ++openToken
    isOpening.value = true
    try {
      const saved = await getScreenRepository().read(screenId)
      if (token !== openToken) return
      removeDraft(screenId)
      showDocument(saved.document, saved)
    } finally {
      if (token === openToken) isOpening.value = false
    }
  }

  /** 删除画面和它的草稿。删除当前画面后打开列表中的第一个。失败时抛出原因。 */
  const deleteScreen = async (
    { screenId, revision: listedRevision }: Pick<ScreenSummary, 'screenId' | 'revision'>,
    options: { force?: boolean } = {},
  ) => {
    const isCurrent = () => hasDocument.value && documentMeta.screenId === screenId
    if (isCurrent() && saving) await saving
    // 当前画面可能刚保存过，列表中的版本号已经过时。
    await getScreenRepository().remove(screenId, isCurrent() ? revision : listedRevision, options)
    removeDraft(screenId)
    if (!isCurrent()) return
    closeDocument()
    await openScreen()
  }

  /** 用自己的内容覆盖他人的修改。确认期间又有人保存时会再次提示。 */
  const overwriteSaved = () => {
    if (!saveConflict.value) return Promise.resolve(false)
    revision = saveConflict.value.revision
    saveConflict.value = null
    return saveDocument()
  }

  /** 导入会替换已有内容时返回被替换的画面，供界面先询问用户。空白画面不算。 */
  const getImportConflict = async (rawDocument: unknown): Promise<ImportConflict | null> => {
    const { screenId } = parseBoardDocument(rawDocument).meta
    if (hasDocument.value && screenId === documentMeta.screenId) {
      // 以正在编辑的内容为准，保存的可能还不是最新。
      syncDocumentSettings()
      const document = exportDocument()
      if (isBlankBoardDocument(document)) return null
      const { title } = document.meta
      return {
        screenId,
        title,
        nodeCount: document.nodes.length,
        error: '',
        revision,
        updatedAt: '',
        isCurrent: true,
      }
    }
    const repository = getScreenRepository()
    const summary = (await repository.list()).find((item) => item.screenId === screenId)
    if (!summary) return null
    if (
      !summary.error &&
      !hasDraft(screenId) &&
      isBlankBoardDocument((await repository.read(screenId)).document)
    ) {
      return null
    }
    return { ...summary, isCurrent: false }
  }

  /**
   * 新画面直接保存。替换已有画面时，导入的内容作为草稿打开，保存后才生效。
   * asNew 为真时使用新的标识，不改动已有画面。
   */
  const importDocument = async (rawDocument: unknown, { asNew = false } = {}) => {
    const parsed = parseBoardDocument(rawDocument)
    if (asNew) {
      const { title } = parsed.meta
      parsed.meta.screenId = createScreenId()
      // 名称相同时在画面列表中分不清。
      const conflict = await getImportConflict(rawDocument)
      if (conflict?.title === title) parsed.meta.title = `${title}（导入）`
    }
    const { screenId } = parsed.meta
    if (hasDocument.value && screenId === documentMeta.screenId) {
      if (saving) await saving
      const conflict = saveConflict.value
      removeDraft(screenId)
      showDocument(parsed, { document: savedDocument, revision })
      saveConflict.value = conflict
      return
    }
    const problem = openProblem.value
    const token = await leaveCurrent()
    if (token === null) {
      throw new Error(draftError.value ? '当前画面的修改没有存为草稿，请先导出备份' : '已切换到其他画面')
    }
    try {
      const existing = (await getScreenRepository().list()).find((item) => item.screenId === screenId)
      if (existing) {
        if (token !== openToken) throw new Error('已切换到其他画面')
        removeDraft(screenId)
        showDocument(parsed, { document: null, revision: existing.revision })
        return
      }
    } catch (error) {
      if (token === openToken) {
        isOpening.value = false
        openProblem.value = problem
      }
      throw error
    }
    await createAndShow(parsed, token, problem)
  }

  const router = useRouter()
  /** 预览正在编辑的内容，不用先保存。 */
  const openPreview = ({ simulate = false } = {}) => {
    trackChanges()
    // 预览页读取的是草稿，没有存下时打开的会是旧画面。
    if (!hasDocument.value || draftError.value) return
    const target = router.resolve({
      name: 'preview',
      query: {
        screenId: documentMeta.screenId,
        ...(isDirty.value ? { draft: '1' } : {}),
        ...(simulate ? { simulate: '1' } : {}),
      },
    })
    const link = document.createElement('a')
    link.href = target.href
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const editorActions = {
    undo: () => engineManager.getEditor()?.undo(),
    redo: () => engineManager.getEditor()?.redo(),
    copySelection: () => engineManager.getEditor()?.copySelection(),
    cutSelection: () => engineManager.getEditor()?.cutSelection(),
    pasteSelection: () => engineManager.getEditor()?.pasteSelection(),
    duplicateSelection: () => engineManager.getEditor()?.duplicateSelection(),
    deleteSelection: () => engineManager.getEditor()?.removeSelectedNodes(),
    selectAll: () => engineManager.getEditor()?.selectAllNodes(),
    toggleLockSelection: () => engineManager.getEditor()?.toggleLockSelection(),
    groupSelection: () => engineManager.getEditor()?.groupSelection(),
    ungroupSelection: () => engineManager.getEditor()?.ungroupSelection(),
    moveSelectionForward: () => engineManager.getEditor()?.changeSelectionLayer('up'),
    moveSelectionBackward: () => engineManager.getEditor()?.changeSelectionLayer('down'),
    bringSelectionToFront: () => engineManager.getEditor()?.changeSelectionLayer('top'),
    sendSelectionToBack: () => engineManager.getEditor()?.changeSelectionLayer('bottom'),
    alignSelectionLeft: () => engineManager.getEditor()?.alignSelection('left'),
    alignSelectionRight: () => engineManager.getEditor()?.alignSelection('right'),
    alignSelectionTop: () => engineManager.getEditor()?.alignSelection('top'),
    alignSelectionBottom: () => engineManager.getEditor()?.alignSelection('bottom'),
    alignSelectionCenterHorizontally: () =>
      engineManager.getEditor()?.alignSelection('center-horizontal'),
    alignSelectionCenterVertically: () =>
      engineManager.getEditor()?.alignSelection('center-vertical'),
    distributeSelectionHorizontally: () => engineManager.getEditor()?.distributeSelection('x'),
    distributeSelectionVertically: () => engineManager.getEditor()?.distributeSelection('y'),
    zoomToSelection: () => engineManager.getEditor()?.zoomToSelection(),
    panToSelection: () => engineManager.getEditor()?.panToSelection(),
    clearSelection: () => engineManager.getEditor()?.clearSelection(),
    getCopySource: () => engineManager.getEditor()?.getCopySource() ?? null,
    expandNodes: (replacements: ReadonlyMap<string, BoardNode[]>) =>
      engineManager.getEditor()?.expandNodes(replacements) ?? false,
    replaceSelectedNodes: (schema: BoardNode) =>
      engineManager.getEditor()?.replaceSelectedNodes(schema) ?? false,
    copySelectionWith: (...args: Parameters<EditorEngine['copySelectionWith']>) =>
      engineManager.getEditor()?.copySelectionWith(...args) ?? false,
    saveDocument,
    openPreview,
  }

  const canvasControls = {
    zoomIn: () => engineManager.getEditor()?.zoomIn(),
    zoomOut: () => engineManager.getEditor()?.zoomOut(),
    zoomToFit: () => engineManager.getEditor()?.zoomToFit(),
    zoomToActualSize: () => engineManager.getEditor()?.zoomToActualSize(),
    setScale: (scale: number) => engineManager.getEditor()?.zoomTo(scale),
    panToPosition: (x: number, y: number) => {
      const viewport = editViewport.value
      engineManager.getEditor()?.setViewport(x, y, viewport.scale)
    },
  }

  const findNode = (id: string) => nodeList.value.find((node) => node.id === id)
  const updateNode = (id: string, props: Partial<BoardNode>) =>
    engineManager.getEditor()?.previewNodeProps(id, props)
  const updateNodeWithHistory = (id: string, props: Partial<BoardNode>) =>
    engineManager.getEditor()?.commitNodeProps(id, props)
  const updateNodesWithHistory = (updates: Array<{ id: string; newProps: Partial<BoardNode> }>) =>
    engineManager.getEditor()?.commitNodesWithHistory(
      updates.map(({ id, newProps }) => ({ id, props: newProps })),
    )
  // 图层列表中可以直接选中编组内的单个图元，也可以选中锁定或隐藏的图元。
  const selectLayers = (ids: string[]) =>
    engineManager.getEditor()?.selectNodes(ids, { direct: true, allowLocked: true })
  const setLayersVisible = (ids: string[], visible: boolean) =>
    engineManager.getEditor()?.setNodesVisible(ids, visible)
  const renameLayer = (id: string, name: string) => engineManager.getEditor()?.renameNode(id, name)
  const moveLayers = (ids: string[], anchorIds: string[], placement: 'above' | 'below') =>
    engineManager.getEditor()?.moveNodesInLayers(ids, anchorIds, placement)
  const setLayersLocked = (ids: string[], locked: boolean) =>
    engineManager.getEditor()?.setNodesLocked(ids, locked)
  const addWidget = (schema: BoardNode) => engineManager.getEditor()?.addNode(schema)

  watch([nodeList, documentMeta, canvasState, themeSettings], () => {
    trackChanges()
  }, { deep: true })

  watch(
    [documentMeta, canvasState, themeSettings],
    () => {
      engineManager.getEditor()?.updateDocumentSettings({ meta: documentMeta, canvasState, themeSettings })
    },
    { deep: true },
  )

  return {
    documentMeta,
    canvasState,
    themeSettings,
    sidebarSettings,
    selectedIds,
    activeNodeForm,
    layerTree,
    nodeList,
    saveError,
    draftError,
    isDirty,
    saveStatus,
    saveConflict,
    restoredDraftTime,
    documentNotice,
    hasDocument,
    isOpening,
    openProblem,
    isScreenListVisible,
    isSaveAsVisible,
    canEdit,
    canUndo,
    canRedo,
    hasClipboard,
    editViewport,
    editDomWidgets,
    firstId,
    selectionCount,
    isEmpty,
    selectedNodes,
    currentScalePercent,
    editorState,
    editorActions,
    canvasControls,
    loadDocument,
    openScreen,
    retryOpen,
    resetCorruptedScreens,
    closeDocument,
    createScreen,
    saveAsNewScreen,
    discardChanges,
    deleteScreen,
    overwriteSaved,
    getImportConflict,
    importDocument,
    exportDocument,
    saveDocument,
    openPreview,
    findNode,
    updateNode,
    updateNodeWithHistory,
    updateNodesWithHistory,
    updateActiveProps: (props: Partial<BoardNode>) => {
      if (firstId.value) updateNode(firstId.value, props)
    },
    selectLayers,
    setLayersVisible,
    setLayersLocked,
    renameLayer,
    moveLayers,
    addWidget,
    applySelection: (ids: Set<string>, activeNode: BoardNode | null) => {
      selectedIds.value = [...ids]
      activeNodeForm.value = activeNode
    },
    applyLayers: (layers: LayerItem[]) => {
      layerTree.value = layers
    },
    applyNodes: (nodes: BoardNode[]) => {
      nodeList.value = nodes
    },
    applyHistory: (undo: boolean, redo: boolean) => {
      canUndo.value = undo
      canRedo.value = redo
    },
    applyClipboard: (hasContent: boolean) => {
      hasClipboard.value = hasContent
    },
    applyRemovedActionTargets: (nodeNames: string[]) => {
      const notice = '删除的弹窗仍被动作引用'
      if (nodeNames.length) {
        const names = nodeNames.slice(0, 5).join('、')
        const rest = nodeNames.length > 5 ? ` 等 ${nodeNames.length} 个图元` : ''
        documentNotice.value = `${notice}：${names}${rest}。请修改这些动作，或撤销删除。`
      } else if (documentNotice.value.startsWith(notice)) {
        documentNotice.value = ''
      }
    },
    applyViewport: (viewport: ViewportState) => {
      editViewport.value = viewport
    },
    applyDomWidgets: (widgets: BoardNode[]) => {
      editDomWidgets.value = widgets
    },
  }
})
