/**
 * 命令接口 - 定义所有命令的基本结构
 */
export class Command {
  /**
   * 执行命令
   */
  execute() {
    throw new Error('execute method must be implemented')
  }

  /**
   * 撤销命令
   */
  undo() {
    throw new Error('undo method must be implemented')
  }

  /**
   * 获取命令描述
   */
  getDescription() {
    throw new Error('getDescription method must be implemented')
  }
}

/**
 * 可合并命令接口 - 仅在历史记录管理器显式启用合并时生效
 */
export class MergeableCommand extends Command {
  /**
   * 检查是否可以与另一个命令合并
   * @param {Command} other
   */
  canMergeWith(other) {
    return false
  }

  /**
   * 与另一个命令合并
   * @param {Command} other
   */
  mergeWith(other) {
    throw new Error('mergeWith method must be implemented')
  }
}
