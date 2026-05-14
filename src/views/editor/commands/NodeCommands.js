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

    // 如果是位置变化且时间间隔小于500ms，可以合并
    const timeDiff = other.timestamp - this.timestamp
    const isPositionUpdate =
      ('x' in this.newProps || 'y' in this.newProps) &&
      ('x' in other.newProps || 'y' in other.newProps)

    return isPositionUpdate && timeDiff < 500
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
