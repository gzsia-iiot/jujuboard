import { ScreenError } from '../utils/boardDocuments.ts'

export interface SavedVersion {
  /** 修改次数，每次保存加 1。 */
  revision: number
  updatedAt: string
}

export type Registry = Record<string, unknown>

export const getVersion = (value: unknown): SavedVersion => {
  const { revision, updatedAt } = (value ?? {}) as Record<string, unknown>
  return {
    revision: typeof revision === 'number' && Number.isInteger(revision) ? revision : 0,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : '',
  }
}

/** 内容已删除，只保留版本号。重新使用相同标识时接着编号，旧页面才不会误覆盖新内容。 */
const isDeleted = (value: unknown) => (value as { deleted?: unknown } | null)?.deleted === true

export const getEntries = (registry: Registry) =>
  Object.entries(registry).filter(([, value]) => !isDeleted(value))

export const hasEntry = (registry: Registry, id: string) =>
  Object.hasOwn(registry, id) && !isDeleted(registry[id])

/** 在浏览器中按标识保存一组内容，画面和设备模板共用。label 用于提示，例如“画面”。 */
export const createLocalRegistry = (key: string, label: string) => {
  const read = (): Registry => {
    let text: string | null
    try {
      text = window.localStorage.getItem(key)
    } catch {
      throw new ScreenError('storage', '浏览器禁止了本地存储，请检查浏览器设置')
    }
    if (!text) return {}
    try {
      const registry = JSON.parse(text)
      if (registry && typeof registry === 'object' && !Array.isArray(registry)) return registry
    } catch {
      // 统一在下方报错。不能当作空数据返回，否则下一次保存会覆盖全部内容。
    }
    throw new ScreenError('corrupted', `本地${label}数据无法读取`)
  }

  const write = (registry: Registry) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(registry))
    } catch {
      throw new ScreenError('storage', '浏览器本地存储不可用或空间不足')
    }
  }

  const store = (registry: Registry, id: string, value: object, revision: number) => {
    const version: SavedVersion = { revision, updatedAt: new Date().toISOString() }
    write({ ...registry, [id]: { ...value, ...version } })
    return version
  }

  const checkRevision = (registry: Registry, id: string, revision: number) => {
    if (getVersion(registry[id]).revision !== revision) {
      throw new ScreenError('conflict', `${label}已被修改`)
    }
  }

  return {
    read,

    create: (id: string, value: object) => {
      const registry = read()
      if (hasEntry(registry, id)) {
        throw new ScreenError('exists', `标识 ${id} 已被其他${label}使用`)
      }
      return store(registry, id, value, getVersion(registry[id]).revision + 1)
    },

    save: (id: string, value: object, revision: number) => {
      const registry = read()
      if (!hasEntry(registry, id)) throw new ScreenError('missing', `${label} ${id} 已被删除`)
      checkRevision(registry, id, revision)
      return store(registry, id, value, revision + 1)
    },

    /** 已经不存在时算成功。check 抛出错误时不删除。 */
    remove: (id: string, revision: number, check: (registry: Registry) => void) => {
      const registry = read()
      if (!hasEntry(registry, id)) return
      checkRevision(registry, id, revision)
      check(registry)
      write({ ...registry, [id]: { deleted: true, revision } })
    },
  }
}
