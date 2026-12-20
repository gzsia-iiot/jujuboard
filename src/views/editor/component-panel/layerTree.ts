import type { LayerItem } from '../../../core/types.ts'

export interface LayerTreeNode {
  key: string
  name: string
  /** 编组只在编辑时存在，不是真正的图元。 */
  isGroup: boolean
  /** 点击这一行时选中的图元。编组为全部成员。 */
  ids: string[]
  visible: boolean
  locked: boolean
  children: LayerTreeNode[]
}

export interface LayerTreeRow {
  node: LayerTreeNode
  depth: number
  expanded: boolean
}

const createGroup = (groupId: string, members: LayerTreeNode[]): LayerTreeNode => ({
  key: `group:${groupId}`,
  name: `编组（${members.length}）`,
  isGroup: true,
  ids: members.flatMap(({ ids }) => ids),
  visible: members.some(({ visible }) => visible),
  locked: members.every(({ locked }) => locked),
  children: members,
})

/** 图元按绘制顺序传入，返回时上层的排在前面。编组放在其中最上层成员的位置。 */
export const buildLayerTree = (layers: LayerItem[]): LayerTreeNode[] => {
  const siblings = new Map<string | null, LayerItem[]>()
  for (const layer of layers) {
    const items = siblings.get(layer.parentId)
    if (items) items.push(layer)
    else siblings.set(layer.parentId, [layer])
  }

  const build = (parentId: string | null): LayerTreeNode[] => {
    const items = [...(siblings.get(parentId) ?? [])].reverse()
    const members = new Map<string, LayerTreeNode[]>()
    const entries = items.map((layer) => {
      const node: LayerTreeNode = {
        key: layer.id,
        name: layer.name || layer.id,
        isGroup: false,
        ids: [layer.id],
        visible: layer.visible,
        locked: layer.locked,
        children: build(layer.id),
      }
      if (layer.groupId) {
        members.set(layer.groupId, [...(members.get(layer.groupId) ?? []), node])
      }
      return { node, groupId: layer.groupId }
    })

    const placed = new Set<string>()
    return entries.flatMap(({ node, groupId }) => {
      const group = groupId ? members.get(groupId)! : []
      // 编组只剩一个成员时没有必要再多一层。
      if (!groupId || group.length < 2) return [node]
      if (placed.has(groupId)) return []
      placed.add(groupId)
      return [createGroup(groupId, group)]
    })
  }
  return build(null)
}

/** 保留名称匹配的图元，以及找到它们所需的上级。 */
export const filterLayerTree = (tree: LayerTreeNode[], query: string): LayerTreeNode[] => {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return tree
  return tree.flatMap((node) => {
    const children = filterLayerTree(node.children, query)
    const matched = !node.isGroup && node.name.toLowerCase().includes(keyword)
    return matched || children.length ? [{ ...node, children }] : []
  })
}

export const flattenLayerTree = (
  tree: LayerTreeNode[],
  collapsed: ReadonlySet<string>,
  depth = 0,
): LayerTreeRow[] =>
  tree.flatMap((node) => {
    const expanded = !collapsed.has(node.key)
    return [
      { node, depth, expanded },
      ...(expanded ? flattenLayerTree(node.children, collapsed, depth + 1) : []),
    ]
  })

/** 图元的所有上级，从外到内。 */
export const findLayerAncestors = (tree: LayerTreeNode[], id: string): string[] => {
  const find = (nodes: LayerTreeNode[]): string[] | null => {
    for (const node of nodes) {
      if (node.key === id) return []
      const path = find(node.children)
      if (path) return [node.key, ...path]
    }
    return null
  }
  return find(tree) ?? []
}

/** 与指定图元同一层的全部项：同一编组、同一父图元或最外层。 */
const findSiblings = (tree: LayerTreeNode[], key: string): LayerTreeNode[] | null => {
  if (tree.some((node) => node.key === key)) return tree
  for (const node of tree) {
    const siblings = findSiblings(node.children, key)
    if (siblings) return siblings
  }
  return null
}

const containsLayer = (node: LayerTreeNode, key: string): boolean =>
  node.key === key || node.children.some((child) => containsLayer(child, key))

/** 拖动已选中的图元时，包括同一层中其他选中的图元。 */
export const getDraggedLayerKeys = (
  tree: LayerTreeNode[],
  key: string,
  selectedIds: ReadonlySet<string>,
): string[] => {
  const isSelected = (node: LayerTreeNode) => node.ids.every((id) => selectedIds.has(id))
  const siblings = findSiblings(tree, key) ?? []
  const dragged = siblings.find((node) => node.key === key)
  if (!dragged || !isSelected(dragged)) return dragged ? [key] : []
  const selected = siblings.filter(isSelected)
  // 整层都选中时一起拖动没有意义，例如选中编组后拖动其中一个成员。
  return selected.length === siblings.length ? [key] : selected.map((node) => node.key)
}

export interface LayerDrop {
  ids: string[]
  anchorIds: string[]
  placement: 'above' | 'below'
  /** 放置后排在下面的一项，null 表示放到这一层的最后。 */
  nextKey: string | null
  lastKey: string
}

/**
 * 计算拖放后的位置，不能放置时返回 null。只调整同一层内的顺序，不会加入或离开编组。
 * 编组成员之间可能夹着其他图元，所以以下一项为准插入，不改变其余图元的相对顺序。
 */
export const resolveLayerDrop = (
  tree: LayerTreeNode[],
  draggedKeys: string[],
  hoverKey: string | null,
  isLowerHalf: boolean,
): LayerDrop | null => {
  const dragged = new Set(draggedKeys)
  const siblings = draggedKeys.length ? findSiblings(tree, draggedKeys[0]!) : null
  const rest = siblings?.filter((node) => !dragged.has(node.key)) ?? []
  if (!siblings || !rest.length) return null

  let index = siblings.length
  if (hoverKey !== null) {
    const hovered = siblings.findIndex((node) => containsLayer(node, hoverKey))
    if (hovered < 0) return null
    // 指向某一项的下级时，放到这一项的后面。
    const isAfter = isLowerHalf || siblings[hovered]!.key !== hoverKey
    index = hovered + (isAfter ? 1 : 0)
  }
  const next = siblings.slice(index).find((node) => !dragged.has(node.key))
  return {
    ids: siblings.filter((node) => dragged.has(node.key)).flatMap((node) => node.ids),
    anchorIds: next ? next.ids : rest.flatMap((node) => node.ids),
    placement: next ? 'above' : 'below',
    nextKey: next?.key ?? null,
    lastKey: siblings.at(-1)!.key,
  }
}
