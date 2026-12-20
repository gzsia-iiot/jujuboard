import type { BoardDocument } from '../core/types.ts'
import {
  BoardDocumentError,
  ScreenError,
  normalizeBoardDocument,
  normalizeDocumentMeta,
  parseBoardDocument,
} from '../utils/boardDocuments.ts'
import { getReferencedScreenIds } from '../utils/screenReferences.ts'
import { createLocalRegistry, getEntries, getVersion, hasEntry } from './localRegistry.ts'
import type { Registry, SavedVersion } from './localRegistry.ts'

export type ScreenVersion = SavedVersion

export interface SavedScreen extends ScreenVersion {
  document: BoardDocument
}

export interface ScreenSummary extends ScreenVersion {
  screenId: string
  title: string
  nodeCount: number
  /** 非空表示该画面无法打开。 */
  error: string
}

export interface ScreenReference {
  screenId: string
  title: string
}

/** 还有画面在使用要删除的画面或设备模板。 */
export class ScreenInUseError extends ScreenError {
  readonly usedBy: ScreenReference[]

  constructor(usedBy: ScreenReference[], message = '其他画面还在使用这个画面') {
    super('in-use', message)
    this.usedBy = usedBy
  }
}

/** 画面的读取和保存。失败时抛出 ScreenError，message 可直接展示给用户。 */
export interface ScreenRepository {
  list(): Promise<ScreenSummary[]>
  read(screenId: string): Promise<SavedScreen>
  /** 标识已存在时拒绝。 */
  create(document: BoardDocument): Promise<ScreenVersion>
  /** revision 是读取时的版本号，与已保存的不同时拒绝，避免覆盖他人的修改。 */
  save(document: BoardDocument, revision: number): Promise<ScreenVersion>
  /** 其他画面还在使用时抛出 ScreenInUseError，force 为真时仍然删除。已经不存在时算成功。 */
  remove(screenId: string, revision: number, options?: { force?: boolean }): Promise<void>
  /** 全部数据都无法识别时，把原始数据移到一旁并重新开始，返回备份的位置。只用于浏览器存储。 */
  setAsideCorrupted?(): Promise<string>
}

export const LOCAL_SCREENS_KEY = 'jujuboard:board-registry:v1'

const localScreens = createLocalRegistry(LOCAL_SCREENS_KEY, '画面')

const describeError = (error: unknown) => (error instanceof Error ? error.message : '未知错误')

const findScreens = (registry: Registry, matches: (document: BoardDocument) => boolean) =>
  getEntries(registry).flatMap(([screenId, value]): ScreenReference[] => {
    try {
      const document = parseBoardDocument(value)
      return matches(document) ? [{ screenId, title: document.meta.title }] : []
    } catch {
      return []
    }
  })

/** 当前浏览器中符合条件的画面，无法识别的画面不检查。 */
export const findLocalScreens = (matches: (document: BoardDocument) => boolean) =>
  findScreens(localScreens.read(), matches)

const summarize = (screenId: string, value: unknown): ScreenSummary => {
  try {
    const { meta, nodes } = parseBoardDocument(value)
    return { screenId, title: meta.title, nodeCount: nodes.length, error: '', ...getVersion(value) }
  } catch (error) {
    const { title } = normalizeDocumentMeta((value as { meta?: unknown } | null)?.meta)
    return { screenId, title, nodeCount: 0, error: describeError(error), ...getVersion(value) }
  }
}

/** 画面保存在当前浏览器中。单个画面损坏不影响其余画面。 */
export const createLocalScreenRepository = (): ScreenRepository => ({
  list: async () =>
    getEntries(localScreens.read()).map(([screenId, value]) => summarize(screenId, value)),

  read: async (screenId) => {
    const registry = localScreens.read()
    if (!hasEntry(registry, screenId)) {
      throw new ScreenError('missing', `未找到画面 ${screenId}`)
    }
    try {
      const document = parseBoardDocument(registry[screenId])
      // 以存储键为准，内容中的标识不同时，保存会覆盖另一个画面。
      document.meta.screenId = screenId
      return { document, ...getVersion(registry[screenId]) }
    } catch (error) {
      if (error instanceof BoardDocumentError) throw new ScreenError('unreadable', error.message)
      throw error
    }
  },

  create: async (value) => {
    const document = normalizeBoardDocument(value)
    return localScreens.create(document.meta.screenId, document)
  },

  save: async (value, revision) => {
    const document = normalizeBoardDocument(value)
    return localScreens.save(document.meta.screenId, document, revision)
  },

  remove: async (screenId, revision, { force = false } = {}) =>
    localScreens.remove(screenId, revision, (registry) => {
      if (force) return
      const { [screenId]: _target, ...others } = registry
      const usedBy = findScreens(others, (document) =>
        getReferencedScreenIds(document).has(screenId),
      )
      if (usedBy.length) throw new ScreenInUseError(usedBy)
    }),

  setAsideCorrupted: async () => {
    const backupKey = `${LOCAL_SCREENS_KEY}:unreadable-${Date.now()}`
    try {
      window.localStorage.setItem(backupKey, window.localStorage.getItem(LOCAL_SCREENS_KEY) ?? '')
    } catch {
      throw new ScreenError('storage', '浏览器空间不足，没有备份，原始数据未改动')
    }
    window.localStorage.removeItem(LOCAL_SCREENS_KEY)
    return backupKey
  },
})

let repository: ScreenRepository = createLocalScreenRepository()

/** 编辑器、预览、跳转和画面列表都通过它读写，不直接访问浏览器存储。 */
export const getScreenRepository = () => repository

export const setScreenRepository = (next: ScreenRepository) => {
  repository = next
}
