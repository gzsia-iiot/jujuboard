import type { BoardNode } from './types.ts'

export const collectBoardNodeIds = (nodes: BoardNode[]): string[] => {
  return nodes.flatMap((node) => [node.id, ...collectBoardNodeIds(node.children ?? [])])
}

export const flattenBoardNodes = (node: BoardNode): BoardNode[] => [
  node,
  ...(node.children ?? []).flatMap(flattenBoardNodes),
]

/** 子图元的坐标也以画布为准，需要一起移动。 */
export const moveBoardNode = (node: BoardNode, offset: { x: number; y: number }): BoardNode => ({
  ...node,
  x: node.x + offset.x,
  y: node.y + offset.y,
  ...(node.children
    ? { children: node.children.map((child) => moveBoardNode(child, offset)) }
    : {}),
})
