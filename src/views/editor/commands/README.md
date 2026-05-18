# 编辑器历史记录功能使用指南

## 功能概述

本编辑器实现了基于命令模式的完整历史记录功能，包括：

- ✅ Undo/Redo 操作
- ✅ 命令合并（连续相同操作自动合并）
- ✅ 键盘快捷键支持
- ✅ 保存点管理
- ✅ 未保存状态提示

当前实现没有独立的“历史记录面板”UI。历史状态通过工具栏按钮、快捷键，以及 `getHistory()` / `getHistoryInfo()` 调试接口暴露。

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

- 同一节点在 500ms 内的连续 `UpdateNodeCommand` 会自动合并为一个命令
- 这覆盖了拖拽位移和短时间内连续属性修改两类更新
- 合并时间窗口：500ms

### 3. 保存状态管理

- **保存**: `Ctrl+S` (Windows/Linux) 或 `Cmd+S` (Mac)
- `setSavePoint()` 会把当前历史索引标记为已保存
- `hasUnsavedChanges` 会在后续命令执行后重新变为 `true`
- 当前工具栏只提供保存快捷键入口，不显示独立的未保存状态 UI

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
3. **useEditorHistory.js** - 历史记录 store
4. **useEditorNodes.js** - 对外统一暴露节点操作和历史代理接口

### 使用方式

```javascript
// 获取节点管理 store
const nodeManager = useEditorNodesStore()

// 执行带历史记录的操作
nodeManager.addNodeWithHistory(elementData, position)
nodeManager.updateNodeWithHistory(nodeId, newProps)
nodeManager.removeNodeWithHistory(nodeId)

// 历史记录操作
nodeManager.undo()
nodeManager.redo()
nodeManager.getHistoryInfo()
nodeManager.getHistory()
nodeManager.setSavePoint()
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
import { useEditorHistoryStore } from '@/store/modules/useEditorHistory'

const historyStore = useEditorHistoryStore()

const customOperationWithHistory = (commandManager, params) => {
  const command = new CustomCommand(commandManager, params)
  historyStore.executeCommand(command)
}
```

## 注意事项

1. **性能优化**: 历史记录限制为50条，超出自动清理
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
