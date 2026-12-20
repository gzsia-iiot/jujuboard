import type { DeviceTemplate } from './deviceTemplate.ts'

const templates = new Map<string, DeviceTemplate>()

/** 编辑器绘制图元时不能等待读取，所以打开画面前先放到这里。 */
export const setCachedTemplates = (next: DeviceTemplate[]) => {
  templates.clear()
  next.forEach((template) => templates.set(template.id, template))
}

export const getCachedTemplate = (id: string) => templates.get(id)
