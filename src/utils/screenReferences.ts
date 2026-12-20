import type { BoardDocument, BoardNode } from '../core/types.ts'

/** 画面中的跳转动作、Iframe 和弹窗指向的画面。含变量的目标运行时才能确定，原样返回。 */
export const getReferencedScreenIds = ({ nodes }: BoardDocument) => {
  const screenIds = new Set<string>()
  const visit = (node: BoardNode) => {
    const { sourceKind, screenId } = node as { sourceKind?: unknown; screenId?: unknown }
    if (sourceKind !== 'url' && typeof screenId === 'string' && screenId) screenIds.add(screenId)
    for (const { steps } of node.events ?? []) {
      for (const step of steps) {
        if (step.type === 'navigate-screen' && step.targetScreenId) {
          screenIds.add(step.targetScreenId)
        }
      }
    }
    node.children?.forEach(visit)
  }
  nodes.forEach(visit)
  return screenIds
}
