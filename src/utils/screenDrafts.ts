import type { BoardDocument } from '../core/types.ts'
import { parseBoardDocument, ScreenError } from './boardDocuments.ts'

/** 还没有保存的修改，只存在当前浏览器中，操作员看不到。 */
export interface ScreenDraft {
  document: BoardDocument
  /** 修改前读取到的版本号，保存时用来判断是否被他人修改过。 */
  revision: number
  savedAt: string
}

const DRAFT_PREFIX = 'jujuboard:screen-draft:'

export const getDraftKey = (screenId: string) => `${DRAFT_PREFIX}${screenId}`

const readItem = (screenId: string) => {
  try {
    return window.localStorage.getItem(getDraftKey(screenId))
  } catch {
    throw new ScreenError('storage', '浏览器禁止了本地存储，请检查浏览器设置')
  }
}

export const hasDraft = (screenId: string) => {
  try {
    return readItem(screenId) !== null
  } catch {
    return false
  }
}

/** 没有草稿时返回 null，草稿无法识别时抛出 ScreenError。 */
export const readDraft = (screenId: string): ScreenDraft | null => {
  const text = readItem(screenId)
  if (text === null) return null
  try {
    const { document: raw, revision, savedAt } = JSON.parse(text)
    const document = parseBoardDocument(raw)
    document.meta.screenId = screenId
    return {
      document,
      revision: Number.isInteger(revision) ? revision : 0,
      savedAt: typeof savedAt === 'string' ? savedAt : '',
    }
  } catch (error) {
    throw new ScreenError('unreadable', '草稿无法识别', { cause: error })
  }
}

export const writeDraft = (document: BoardDocument, revision: number) => {
  const draft: ScreenDraft = { document, revision, savedAt: new Date().toISOString() }
  try {
    window.localStorage.setItem(getDraftKey(document.meta.screenId), JSON.stringify(draft))
  } catch {
    throw new ScreenError('storage', '浏览器本地存储不可用或空间不足')
  }
}

export const removeDraft = (screenId: string) => {
  try {
    window.localStorage.removeItem(getDraftKey(screenId))
  } catch {
    // 不能访问本地存储时，也不会有草稿。
  }
}
