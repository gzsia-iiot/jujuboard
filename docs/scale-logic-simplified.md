# 缩放逻辑简化说明

## 简化前的问题

1. **数据流复杂**：

   - Index.vue 中有独立的 scale 变量（来自 useCanvas）
   - ToolBar 通过 props 传递 canvasControls 来访问 scale
   - 存在多个层级的 scale 数据传递

2. **冗余的缩放逻辑**：
   - useCanvas 中有复杂的缩放方法
   - Index.vue 中需要复杂的 watch 逻辑
   - ToolBar 中需要通过 props 调用缩放方法

## 简化后的方案

### 1. 数据流简化

```
Store (scale) ← → ToolBar (直接使用store)
     ↓
   Index.vue (watch store变化)
     ↓
   Stage (应用缩放)
```

### 2. 各组件职责

#### Store (`useEditorSettingsStore`)

- **职责**：存储 scale 数据，提供 setScale 方法
- **作用**：作为唯一的数据源

#### ToolBar

- **职责**：展示当前缩放值，提供缩放操作UI
- **实现**：直接使用 `useEditorSettingsStore` 的 scale 和 setScale

```javascript
// 简化后的 ToolBar 逻辑
const settingsStore = useEditorSettingsStore()
const { scale } = settingsStore

const zoomIn = () => {
  const newScale = Math.min(MAX_SCALE, scale.value + SCALE_STEP)
  settingsStore.setScale(newScale)
}
```

#### Index.vue

- **职责**：监听 store 中 scale 变化，更新 stage 缩放
- **实现**：使用 watch 监听 store.scale 变化

```javascript
// 简化后的 Index.vue 缩放逻辑
watch(
  () => scale.value,
  (newScale) => {
    const stage = getStage()
    if (!stage) return

    // 更新 stage 缩放（以中心点为基准）
    // ... 缩放逻辑
  },
)
```

#### useCanvas

- **职责**：提供画布交互功能，简化缩放方法
- **实现**：移除复杂的缩放逻辑，直接调用 store 方法

```javascript
// 简化后的 useCanvas 缩放方法
const setScale = (newScale) => {
  storeSetScale(newScale) // 直接调用 store 方法
}
```

## 优势

1. **数据流清晰**：scale 数据只有一个来源（store）
2. **逻辑简单**：各组件职责明确，没有冗余
3. **易于维护**：修改缩放逻辑只需要修改少数几个地方
4. **响应式**：使用 Vue 的响应式系统，自动更新UI

## 操作流程

1. **用户在 ToolBar 中操作缩放**
   → ToolBar 调用 `settingsStore.setScale()`
   → Store 更新 scale 值

2. **Store scale 变化**
   → Index.vue 的 watch 监听到变化
   → 更新 stage 的缩放

3. **滚轮缩放**
   → useCanvas 中的 handleZoomWheel
   → 直接调用 `storeSetScale()`
   → 触发相同的响应式更新

## 移除的复杂性

- ❌ Index.vue 中不再需要独立的 scale 变量
- ❌ ToolBar 不再需要通过 props 获取 scale
- ❌ useCanvas 中不再有复杂的 setScale 实现
- ❌ 不再需要复杂的 props 传递链

## 保持的功能

- ✅ 所有缩放功能正常工作
- ✅ 键盘快捷键支持
- ✅ 滚轮缩放支持
- ✅ ToolBar 缩放控制
- ✅ 以鼠标位置为中心的缩放
