import { ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { DeviceTemplate } from '../../core/templates/deviceTemplate.ts'
import { setCachedTemplates } from '../../core/templates/templateCache.ts'
import { getTemplateRepository } from '../../runtime/templateRepository.ts'
import type { TemplateSummary } from '../../runtime/templateRepository.ts'

export interface TemplateItem extends TemplateSummary {
  /** 模板无法使用时为 null，原因在 error 中。 */
  template: DeviceTemplate | null
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : '未知错误')

const readItem = async (summary: TemplateSummary): Promise<TemplateItem> => {
  if (summary.error) return { ...summary, template: null }
  try {
    const { template, ...version } = await getTemplateRepository().read(summary.id)
    return { ...summary, ...version, name: template.name, template }
  } catch (error) {
    return { ...summary, error: describeError(error), template: null }
  }
}

/** 编辑器使用的设备模板库。 */
export const useTemplateStore = defineStore('templates', () => {
  const items = shallowRef<TemplateItem[]>([])
  const loadError = ref('')

  const setItems = (next: TemplateItem[]) => {
    items.value = next
    setCachedTemplates(next.flatMap(({ template }) => template ?? []))
  }

  let loadToken = 0
  /** 打开画面前读取。失败时不影响画面打开，原因在 loadError 中。 */
  const load = async () => {
    const token = ++loadToken
    try {
      const summaries = await getTemplateRepository().list()
      const next = await Promise.all(summaries.map(readItem))
      if (token !== loadToken) return
      setItems(next)
      loadError.value = ''
    } catch (error) {
      if (token === loadToken) loadError.value = describeError(error)
    }
  }

  /** 保存新模板。失败时抛出原因。 */
  const create = async (template: DeviceTemplate) => {
    const version = await getTemplateRepository().create(template)
    loadToken += 1
    const { id, name } = template
    setItems([...items.value, { id, name, error: '', ...version, template }])
  }

  /** 删除模板。画面还在使用时抛出 ScreenInUseError。 */
  const remove = async ({ id, revision }: TemplateItem) => {
    await getTemplateRepository().remove(id, revision)
    loadToken += 1
    setItems(items.value.filter((item) => item.id !== id))
  }

  return { items, loadError, load, create, remove }
})
