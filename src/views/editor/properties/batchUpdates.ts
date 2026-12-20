import type { BoardNode } from '../../../core/types.ts'

/** 支持 properties.visible 这种路径。 */
export const buildUpdateObj = (key: string, value: unknown): Partial<BoardNode> =>
  key.split('.').reduceRight<unknown>((inner, name) => ({ [name]: inner }), value) as Partial<BoardNode>

/**
 * 多选时面板只列出所有图元都支持的设置，因此直接写入每个图元，
 * 包括还在使用默认值、数据中没有这个属性的图元。
 * 坐标显示的是整个选区的位置，修改时所有图元移动相同的距离。
 */
export const buildBatchUpdates = (
  nodes: BoardNode[],
  key: string,
  value: unknown,
  bounds?: { x: number; y: number } | null,
): Array<{ id: string; newProps: Partial<BoardNode> }> => {
  if ((key === 'x' || key === 'y') && bounds) {
    const delta = Number(value) - bounds[key]
    if (!Number.isFinite(delta)) return []
    // 距离为 0 也要返回：输入时已经预览过新位置，提交时才记入撤销历史。
    return nodes.map((node) => ({
      id: node.id,
      newProps: { [key]: (Number(node[key]) || 0) + delta },
    }))
  }
  return nodes.map((node) => ({ id: node.id, newProps: buildUpdateObj(key, value) }))
}
