import type { BoardNode } from './types.ts'

export const collectBoardNodeIds = (nodes: BoardNode[]): string[] => {
  return nodes.flatMap((node) => [node.id, ...collectBoardNodeIds(node.children ?? [])])
}
