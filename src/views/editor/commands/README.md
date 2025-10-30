# 编辑器历史记录功能使用指南

## 功能概述

本编辑器实现了基于命令模式的完整历史记录功能，包括：

- ✅ Undo/Redo 操作
- ✅ 命令合并（连续相同操作自动合并）
- ✅ 键盘快捷键支持
- ✅ 历史记录面板
- ✅ 保存点管理
- ✅ 未保存状态提示

## 功能特性

### 1. 撤销/重做操作

- **撤销**: `Ctrl+Z` (Windows/Linux) 或 `Cmd+Z` (Mac)
- **重做**: `Ctrl+Y` 或 `Ctrl+Shift+Z` (Windows/Linux) 或 `Cmd+Shift+Z` (Mac)
- 工具栏按钮：左侧的撤销/重做按钮

### 2. 支持的操作类型

#### 节点操作

- **添加节点**: 拖拽元素到画布
- **删除节点**: 选中后按 Delete 键
- **移动节点**: 拖拽节点到新位置
- **复制节点**: `Ctrl+D` 复制选中节点
- **属性修改**: 在属性面板修改节点属性

#### 命令合并

- 连续的位置移动会自动合并为一个命令
- 快速连续的属性修改会合并
- 合并时间窗口：500ms

### 3. 历史记录面板

位于右侧面板下方，显示：

- 所有执行过的命令列表
- 当前命令位置指示
- 命令描述信息
- 历史记录统计

### 4. 保存状态管理

- **保存**: `Ctrl+S` (Windows/Linux) 或 `Cmd+S` (Mac)
- 工具栏显示未保存状态（橙色星号）
- 标题栏显示保存状态

## 技术实现

### 命令模式架构

```
Command (抽象基类)
├── MergeableCommand (可合并命令)
│   ├── UpdateNodeCommand (更新节点)
│   └── ...
├── AddNodeCommand (添加节点)
├── RemoveNodeCommand (删除节点)
├── DuplicateNodeCommand (复制节点)
└── ChangeNodeLayerCommand (层级调整)
```

### 核心组件

1. **Command.js** - 命令基类定义
2. **NodeCommands.js** - 节点操作命令实现
3. **CommandHistory.js** - 历史记录管理器
4. **useEditorNodes** - 增强的节点管理器

### 使用方式

```javascript
// 获取节点管理器
const nodeManager = useEditorNodes()

// 执行带历史记录的操作
nodeManager.addNodeWithHistory(elementData, position)
nodeManager.updateNodeWithHistory(nodeId, newProps)
nodeManager.removeNodeWithHistory(nodeId)

// 历史记录操作
nodeManager.undo()
nodeManager.redo()
nodeManager.getHistoryInfo()
```

## 扩展指南

### 添加新命令类型

1. 继承 `Command` 或 `MergeableCommand` 类
2. 实现 `execute()`, `undo()`, `getDescription()` 方法
3. 如果是可合并命令，实现 `canMergeWith()` 和 `mergeWith()` 方法

```javascript
export class CustomCommand extends Command {
  execute() {
    // 执行操作逻辑
  }

  undo() {
    // 撤销操作逻辑
  }

  getDescription() {
    return '自定义操作描述'
  }
}
```

### 集成到编辑器

```javascript
// 在节点管理器中添加新方法
customOperationWithHistory(params) {
  const command = new CustomCommand(this, params)
  this.commandHistory.executeCommand(command)
}
```

## 注意事项

1. **性能优化**: 历史记录限制为100条，超出自动清理
2. **内存管理**: 命令对象保存操作前后状态，注意避免循环引用
3. **状态一致性**: 所有修改操作都应通过命令系统执行
4. **错误处理**: 命令执行失败时需要适当的错误处理机制

## 快捷键总结

- `Ctrl/Cmd + Z`: 撤销
- `Ctrl/Cmd + Shift + Z`: 重做
- `Ctrl/Cmd + Y`: 重做（Windows风格）
- `Ctrl/Cmd + S`: 保存
- `Ctrl/Cmd + D`: 复制选中元素
- `Delete`: 删除选中元素
