# jujuboard

基于 Vue 3、Pinia 和 Konva 的可视化看板编辑器。

## Recommended IDE Setup

[VSCode](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
pnpm install
```

## History Notes

- 编辑器历史记录通过 `useEditorHistory` store 管理，节点相关入口统一由 `useEditorNodesStore()` 代理暴露。
- 工具栏撤销/重做按钮与 `Ctrl/Cmd + Z`、`Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y` 使用的是同一套历史接口。
- `setSavePoint()` 和 `hasUnsavedChanges` 已接入当前实现，可用于保存点判断。
- 当前没有独立的历史面板 UI；如需查看历史列表，可使用 `getHistory()` 和 `getHistoryInfo()` 调试接口。
- `UpdateNodeCommand` 支持 500ms 时间窗内的连续命令合并。

### Compile and Hot-Reload for Development

```sh
pnpm dev
```

### Compile and Minify for Production

```sh
pnpm build
```
