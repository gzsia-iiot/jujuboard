import { parseDeviceTemplate } from '../core/templates/deviceTemplate.ts'
import type { DeviceTemplate } from '../core/templates/deviceTemplate.ts'
import { expandTemplates, getUsedTemplateIds } from '../core/templates/expandTemplates.ts'
import type { BoardDocument } from '../core/types.ts'
import { BoardDocumentError, ScreenError } from '../utils/boardDocuments.ts'
import { createLocalRegistry, getEntries, getVersion, hasEntry } from './localRegistry.ts'
import type { SavedVersion } from './localRegistry.ts'
import { ScreenInUseError, findLocalScreens } from './screenRepository.ts'

export interface SavedTemplate extends SavedVersion {
  template: DeviceTemplate
}

export interface TemplateSummary extends SavedVersion {
  id: string
  name: string
  /** 非空表示该模板无法使用。 */
  error: string
}

/** 设备模板的读取和保存，规则与画面相同。失败时抛出 ScreenError，message 可直接展示给用户。 */
export interface TemplateRepository {
  list(): Promise<TemplateSummary[]>
  read(id: string): Promise<SavedTemplate>
  /** 标识已存在时拒绝。 */
  create(template: DeviceTemplate): Promise<SavedVersion>
  /** revision 是读取时的版本号，与已保存的不同时拒绝，避免覆盖他人的修改。 */
  save(template: DeviceTemplate, revision: number): Promise<SavedVersion>
  /** 还有画面使用时抛出 ScreenInUseError，不能强制删除。已经不存在时算成功。 */
  remove(id: string, revision: number): Promise<void>
}

export const LOCAL_TEMPLATES_KEY = 'jujuboard:template-registry:v1'

const summarize = (id: string, value: unknown): TemplateSummary => {
  try {
    const { name } = parseDeviceTemplate(value)
    return { id, name, error: '', ...getVersion(value) }
  } catch (error) {
    const { name } = (value ?? {}) as { name?: unknown }
    return {
      id,
      name: typeof name === 'string' && name ? name : id,
      error: error instanceof Error ? error.message : '未知错误',
      ...getVersion(value),
    }
  }
}

/** 设备模板保存在当前浏览器中。单个模板损坏不影响其余模板。 */
export const createLocalTemplateRepository = (): TemplateRepository => {
  const registry = createLocalRegistry(LOCAL_TEMPLATES_KEY, '设备模板')
  return {
    list: async () => getEntries(registry.read()).map(([id, value]) => summarize(id, value)),

    read: async (id) => {
      const entries = registry.read()
      if (!hasEntry(entries, id)) throw new ScreenError('missing', `未找到设备模板 ${id}`)
      try {
        // 以存储键为准，内容中的标识不同时，保存会覆盖另一个模板。
        const template = { ...parseDeviceTemplate(entries[id]), id }
        return { template, ...getVersion(entries[id]) }
      } catch (error) {
        if (error instanceof BoardDocumentError) throw new ScreenError('unreadable', error.message)
        throw error
      }
    },

    create: async (template) => {
      const parsed = parseDeviceTemplate(template)
      return registry.create(parsed.id, parsed)
    },

    save: async (template, revision) => {
      const parsed = parseDeviceTemplate(template)
      return registry.save(parsed.id, parsed, revision)
    },

    remove: async (id, revision) =>
      registry.remove(id, revision, () => {
        const usedBy = findLocalScreens((document) => getUsedTemplateIds(document).includes(id))
        if (usedBy.length) throw new ScreenInUseError(usedBy, '还有画面在使用这个设备模板')
      }),
  }
}

let repository: TemplateRepository = createLocalTemplateRepository()

export const getTemplateRepository = () => repository

export const setTemplateRepository = (next: TemplateRepository) => {
  repository = next
}

/**
 * 读取画面用到的模板并展开，用于运行画面。
 * 读取失败不影响画面中的其他图元，原因在 problems 中，可直接展示给用户。
 */
export const expandScreen = async (document: BoardDocument) => {
  const templates = new Map<string, DeviceTemplate>()
  const failures = await Promise.all(
    getUsedTemplateIds(document).map(async (id) => {
      try {
        templates.set(id, (await repository.read(id)).template)
        return []
      } catch (error) {
        const message = error instanceof Error ? error.message : '未知错误'
        return [`设备模板 ${id} 无法使用：${message}`]
      }
    }),
  )
  const expanded = expandTemplates(document, templates)
  return {
    document: expanded.document,
    problems: [
      ...failures.flat(),
      ...expanded.problems.map(({ nodeName, message }) => `${nodeName}：${message}`),
    ],
  }
}
