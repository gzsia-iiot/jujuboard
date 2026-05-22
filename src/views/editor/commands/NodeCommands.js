import { Command, MergeableCommand } from './Command.js'

/**
 * 添加节点命令
 */
export class AddNodeCommand extends Command {
  constructor(nodeManager, nodeData) {
    super()
    this.nodeManager = nodeManager
    this.nodeData = nodeData
    this.nodeId = null
  }

  execute() {
    const node = this.nodeManager.addNode(this.nodeData.element, this.nodeData.position)
    this.nodeId = node.id
  }

  undo() {
    if (this.nodeId) {
      this.nodeManager.removeNode(this.nodeId)
    }
  }

  getDescription() {
    return `Add ${this.nodeData.element.name || 'node'}`
  }
}

/**
 * 恢复已有节点命令
 */
export class RestoreNodesCommand extends Command {
  constructor(nodeManager, nodeDataList = []) {
    super()
    this.nodeManager = nodeManager
    this.nodeDataList = nodeDataList
      .filter(Boolean)
      .map((nodeData) =>
        typeof structuredClone === 'function'
          ? structuredClone(nodeData)
          : JSON.parse(JSON.stringify(nodeData)),
      )
    this.restoredIds = []
  }

  execute() {
    this.restoredIds = []
    this.nodeDataList.forEach((nodeData) => {
      const restoredNode = this.nodeManager.restoreNode(nodeData)
      if (restoredNode?.id) {
        this.restoredIds.push(restoredNode.id)
      }
    })
  }

  undo() {
    this.restoredIds.forEach((nodeId) => {
      this.nodeManager.removeNode(nodeId)
    })
  }

  getDescription() {
    return `Restore ${this.restoredIds.length || this.nodeDataList.length} nodes`
  }
}

/**
 * 删除节点命令
 */
export class RemoveNodeCommand extends Command {
  constructor(nodeManager, nodeId) {
    super()
    this.nodeManager = nodeManager
    this.nodeId = nodeId
    this.nodeData = null
    this.nodeIndex = -1
  }

  execute() {
    // 保存节点数据以便撤销
    this.nodeIndex = this.nodeManager.getNodeIndex(this.nodeId)
    this.nodeData = this.nodeManager.getNode(this.nodeId)
    this.nodeManager.removeNode(this.nodeId)
  }

  undo() {
    if (this.nodeData) {
      this.nodeManager.restoreNode(this.nodeData, this.nodeIndex)
    }
  }

  getDescription() {
    return `Remove ${this.nodeData?.name || 'node'}`
  }
}

/**
 * 批量删除节点命令
 */
export class RemoveNodesCommand extends Command {
  constructor(nodeManager, nodeIds = []) {
    super()
    this.nodeManager = nodeManager
    this.nodeIds = [...new Set(nodeIds.filter(Boolean))]
    this.removedNodes = []
  }

  execute() {
    this.removedNodes = this.nodeIds
      .map((nodeId) => ({
        id: nodeId,
        index: this.nodeManager.getNodeIndex(nodeId),
        nodeData: this.nodeManager.getNode(nodeId),
      }))
      .filter((item) => item.index > -1 && item.nodeData)
      .sort((left, right) => right.index - left.index)

    this.removedNodes.forEach(({ id }) => {
      this.nodeManager.removeNode(id)
    })
  }

  undo() {
    this.removedNodes
      .slice()
      .sort((left, right) => left.index - right.index)
      .forEach(({ nodeData, index }) => {
        this.nodeManager.restoreNode(nodeData, index)
      })
  }

  getDescription() {
    return `Remove ${this.removedNodes.length || this.nodeIds.length} nodes`
  }
}

/**
 * 更新节点属性命令
 */
export class UpdateNodeCommand extends MergeableCommand {
  constructor(nodeManager, nodeId, newProps, oldProps = null) {
    super()
    this.nodeManager = nodeManager
    this.nodeId = nodeId
    this.newProps = { ...newProps }
    this.oldProps = oldProps
    this.timestamp = Date.now()
  }

  execute() {
    // 如果没有旧属性，先获取当前属性
    if (!this.oldProps) {
      const node = this.nodeManager.getNode(this.nodeId)
      this.oldProps = {}
      for (const key in this.newProps) {
        this.oldProps[key] = node[key]
      }
    }
    this.nodeManager.updateNode(this.nodeId, this.newProps)
  }

  undo() {
    if (this.oldProps) {
      this.nodeManager.updateNode(this.nodeId, this.oldProps)
    }
  }

  canMergeWith(other) {
    if (!(other instanceof UpdateNodeCommand)) return false
    if (other.nodeId !== this.nodeId) return false

    // 同一节点在短时间内的连续更新可以合并为一条历史记录。
    const timeDiff = other.timestamp - this.timestamp
    return timeDiff < 500
  }

  mergeWith(other) {
    if (other instanceof UpdateNodeCommand) {
      // 合并新属性
      Object.assign(this.newProps, other.newProps)
      this.timestamp = other.timestamp
    }
  }

  getDescription() {
    const node = this.nodeManager.getNode(this.nodeId)
    const propNames = Object.keys(this.newProps).join(', ')
    return `Update ${node?.name || 'node'} (${propNames})`
  }
}

/**
 * 批量更新节点属性命令
 */
export class UpdateNodesCommand extends Command {
  constructor(nodeManager, updates = []) {
    super()
    this.nodeManager = nodeManager
    this.updates = updates
      .filter((item) => item?.id && item?.newProps)
      .map((item) => ({
        id: item.id,
        newProps: { ...item.newProps },
      }))
    this.oldPropsById = new Map()
  }

  execute() {
    this.oldPropsById = new Map()

    this.updates.forEach(({ id, newProps }) => {
      const node = this.nodeManager.getNode(id)
      if (!node) return

      const oldProps = {}
      Object.keys(newProps).forEach((key) => {
        oldProps[key] = node[key]
      })

      this.oldPropsById.set(id, oldProps)
      this.nodeManager.updateNode(id, newProps)
    })
  }

  undo() {
    this.updates.forEach(({ id }) => {
      const oldProps = this.oldPropsById.get(id)
      if (!oldProps) return

      this.nodeManager.updateNode(id, oldProps)
    })
  }

  getDescription() {
    const propNames = Array.from(
      new Set(this.updates.flatMap(({ newProps }) => Object.keys(newProps))),
    ).join(', ')

    return `Update ${this.updates.length} nodes${propNames ? ` (${propNames})` : ''}`
  }
}

/**
 * 复制节点命令
 */
export class DuplicateNodeCommand extends Command {
  constructor(nodeManager, nodeId) {
    super()
    this.nodeManager = nodeManager
    this.sourceNodeId = nodeId
    this.newNodeId = null
  }

  execute() {
    const sourceNode = this.nodeManager.getNode(this.sourceNodeId)
    if (sourceNode) {
      const duplicatedNode = this.nodeManager.duplicateNode(this.sourceNodeId)
      this.newNodeId = duplicatedNode.id
    }
  }

  undo() {
    if (this.newNodeId) {
      this.nodeManager.removeNode(this.newNodeId)
    }
  }

  getDescription() {
    const node = this.nodeManager.getNode(this.sourceNodeId)
    return `Duplicate ${node?.name || 'node'}`
  }
}

/**
 * 移动节点层级命令
 */
export class ChangeNodeLayerCommand extends Command {
  constructor(nodeManager, nodeId, direction) {
    super()
    this.nodeManager = nodeManager
    this.nodeId = nodeId
    this.direction = direction // 'up', 'down', 'top', 'bottom'
    this.oldIndex = null
    this.newIndex = null
  }

  execute() {
    this.oldIndex = this.nodeManager.getNodeIndex(this.nodeId)
    this.newIndex = this.nodeManager.changeNodeLayer(this.nodeId, this.direction)
  }

  undo() {
    if (this.oldIndex !== null) {
      this.nodeManager.setNodeIndex(this.nodeId, this.oldIndex)
    }
  }

  getDescription() {
    const node = this.nodeManager.getNode(this.nodeId)
    return `Move ${node?.name || 'node'} ${this.direction}`
  }
}
