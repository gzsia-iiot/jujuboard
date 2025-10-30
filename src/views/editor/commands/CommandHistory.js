import { Command, MergeableCommand } from './Command.js'

/**
 * 命令历史管理器
 */
export class CommandHistory {
  constructor() {
    this.history = []
    this.currentIndex = -1
    this.maxHistorySize = 100
    this.savePoint = -1
  }

  /**
   * 执行命令并添加到历史记录
   * @param {Command} command
   */
  executeCommand(command) {
    // 如果当前不在历史记录末尾，清除后面的记录
    if (this.currentIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.currentIndex + 1)
    }

    // 尝试与上一个命令合并
    if (this.canMergeWithLast(command)) {
      const lastCommand = this.history[this.currentIndex]
      lastCommand.mergeWith(command)
      // 重新执行合并后的命令
      lastCommand.execute()
    } else {
      // 执行命令
      command.execute()

      // 添加到历史记录
      this.history.push(command)
      this.currentIndex++

      // 限制历史记录大小
      this.limitHistorySize()
    }
  }

  /**
   * 撤销操作
   */
  undo() {
    if (!this.canUndo()) return false

    const command = this.history[this.currentIndex]
    command.undo()
    this.currentIndex--

    return true
  }

  /**
   * 重做操作
   */
  redo() {
    if (!this.canRedo()) return false

    this.currentIndex++
    const command = this.history[this.currentIndex]
    command.execute()

    return true
  }

  /**
   * 检查是否可以撤销
   */
  canUndo() {
    return this.currentIndex >= 0
  }

  /**
   * 检查是否可以重做
   */
  canRedo() {
    return this.currentIndex < this.history.length - 1
  }

  /**
   * 获取当前历史记录状态
   */
  getHistoryInfo() {
    return {
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
      undoDescription: this.canUndo()
        ? this.history[this.currentIndex].getDescription()
        : undefined,
      redoDescription: this.canRedo()
        ? this.history[this.currentIndex + 1].getDescription()
        : undefined,
      historySize: this.history.length,
      currentIndex: this.currentIndex,
    }
  }

  /**
   * 设置保存点
   */
  setSavePoint() {
    this.savePoint = this.currentIndex
  }

  /**
   * 检查是否有未保存的更改
   */
  hasUnsavedChanges() {
    return this.savePoint !== this.currentIndex
  }

  /**
   * 清空历史记录
   */
  clear() {
    this.history = []
    this.currentIndex = -1
    this.savePoint = -1
  }

  /**
   * 获取历史记录列表（用于调试或UI显示）
   */
  getHistory() {
    return this.history.map((command, index) => ({
      description: command.getDescription(),
      isCurrent: index <= this.currentIndex,
      isActive: index === this.currentIndex,
    }))
  }

  /**
   * 检查是否可以与上一个命令合并
   * @param {Command} command
   */
  canMergeWithLast(command) {
    if (this.currentIndex < 0) return false

    const lastCommand = this.history[this.currentIndex]

    if (!this.isMergeableCommand(lastCommand) || !this.isMergeableCommand(command)) {
      return false
    }

    return lastCommand.canMergeWith(command)
  }

  /**
   * 检查命令是否可合并
   * @param {Command} command
   */
  isMergeableCommand(command) {
    return command instanceof MergeableCommand
  }

  /**
   * 限制历史记录大小
   */
  limitHistorySize() {
    if (this.history.length > this.maxHistorySize) {
      const removeCount = this.history.length - this.maxHistorySize
      this.history.splice(0, removeCount)
      this.currentIndex -= removeCount
      this.savePoint -= removeCount
    }
  }
}
