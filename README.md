# jujuboard

基于 Vue 3、Pinia、Konva 的可视化看板编辑器。当前仓库已经覆盖编辑态、预览态、节点历史记录、基础文档协议和部分运行时能力，适合作为组态编辑器原型继续迭代。

## 快速开始

安装依赖：

```sh
pnpm install
```

启动开发环境：

```sh
pnpm dev
```

生产构建（会先执行 TypeScript 类型检查）：

```sh
pnpm build
```

单独执行类型检查：

```sh
pnpm typecheck
```

运行时联调配置：

```sh
cp .env.example .env.local
```

然后按实际后端地址填写以下变量：

- `VITE_TAG_CATALOG_URL`：tag 定义 HTTP 接口。
- `VITE_RUNTIME_COMMAND_URL`：命令下发 HTTP 接口。
- `VITE_MQTT_URL`：MQTT over WebSocket 地址；如果有值，预览页优先走 MQTT snapshot。
- `VITE_MQTT_SNAPSHOT_TOPIC`：snapshot 批量推送 topic。
- `VITE_MQTT_STATUS_TOPIC`：可选的 runtime 状态 topic。
- `VITE_RUNTIME_SNAPSHOTS_URL`：未配置 MQTT 时的 HTTP 轮询回退地址。

本地预览构建产物：

```sh
pnpm preview
```

生成元素清单：

```sh
pnpm gen-elements
```

## 入口说明

- 编辑器入口：`/`
- 预览入口：`/preview`

路由定义在 [src/router/index.js](src/router/index.js)。

编辑器主页面是 [src/views/editor/Workspace.vue](src/views/editor/Workspace.vue)。
预览页面是 [src/views/preview/Index.vue](src/views/preview/Index.vue)。

## 核心目录

- `src/views/editor/`：编辑器主界面、画布、工具栏、属性面板、命令系统。
- `src/views/preview/`：画面预览态加载与渲染。
- `src/store/modules/`：节点、设置、历史、选区、运行时数据等 store。
- `src/elements/`：内置图元与业务元素组件，例如图形、文本、iframe、标签。
- `src/utils/boardDocuments.js`：文档协议、registry 读写和文档归一化。
- `docs/`：阶段计划和局部设计说明。

## 当前主链路

1. 在编辑器里拖入元素并编辑属性。
2. 节点修改通过命令系统写入历史记录。
3. 当前画面会被保存成 `board document` 并写入本地 registry。
4. 预览页通过 `screenId` 或 `documentUrl` 读取文档并渲染。

## Runtime 联调

- 预览页的 transport 选择逻辑在 [src/views/preview/Index.vue](src/views/preview/Index.vue)。
- 当 `VITE_MQTT_URL` 有值时，预览页会创建 MQTT transport 并订阅 snapshot topic。
- 当 `VITE_MQTT_URL` 为空时，预览页会回退到 `VITE_RUNTIME_SNAPSHOTS_URL` 对应的 HTTP polling transport。
- MQTT snapshot transport 实现在 [src/runtime/mqttGatewayTransport.js](src/runtime/mqttGatewayTransport.js)。
- 建议在本地联调时使用 `.env.local`，并以 [.env.example](.env.example) 作为模板。

## 历史记录

- 历史记录由 `useEditorHistory` store 管理，对外统一通过 `useEditorNodesStore()` 暴露。
- 工具栏按钮和 `Ctrl/Cmd + Z`、`Ctrl/Cmd + Shift + Z`、`Ctrl/Cmd + Y` 走的是同一套撤销重做接口。
- `setSavePoint()` 和 `hasUnsavedChanges` 已可用。
- `UpdateNodeCommand` 支持 500ms 时间窗内的连续命令合并。
- 当前没有独立的历史面板 UI；如需查看历史列表，可使用 `getHistory()` 和 `getHistoryInfo()`。

## 文档协议

- 当前唯一标准格式是 `board document`。
- 结构固定为 `version + meta + nodes + settings`。
- 编辑器导出始终生成完整 `board document` JSON。
- 编辑器导入要求使用完整 `board document` JSON。
- 编辑态会按 `meta.screenId` 将文档保存到本地 registry，供预览页读取。
- 预览页支持两种来源：
  - `screenId`：从本地 registry 加载。
  - `documentUrl`：从远程 JSON 加载。

## 当前已完成能力

- 基础画布交互：缩放、平移、滚轮、触摸、标尺显示、框选。
- 节点编辑：拖拽、属性修改、图层调整、复制、删除。
- 历史记录：撤销、重做、保存点、命令合并。
- 文档链路：导出、导入、本地 registry 持久化、预览加载。
- 预览运行时：按 `screenId` 切换画面，支持 iframe 画面跳转上下文。
- 变量展示雏形：`ArcTags` 可按 `dataBinding.variableKey` 从运行时数据 store 读取最新值。

## 当前明确边界

- 没有独立的历史面板 UI。
- 没有正式测试体系，当前主要依赖手工回归和构建验证。
- 编辑态不维护运行时数据 store，绑定解析始终使用空运行时数据；实时值只存在于预览态的 `tagRuntime`。
- 节点侧只保留 `dataBinding.variableKey` 和可选 `fallbackValue`，不再从节点结构进入 transport 配置。
- 编辑态与预览态的元素渲染会共享同一套 `runtimeContext` 组装逻辑，但值来源接入仍是后续阶段工作。
- 快捷键配置虽然在设置 store 中有定义，但实际解析仍有部分硬编码路径。
- 预览态会复用持久化设置 store，编辑态与预览态的状态隔离还不彻底。

## 建议阅读顺序

1. [src/views/editor/Workspace.vue](src/views/editor/Workspace.vue)
2. [src/views/editor/composables/useCanvas.js](src/views/editor/composables/useCanvas.js)
3. [src/store/modules/useEditorNodes.js](src/store/modules/useEditorNodes.js)
4. [src/store/modules/useEditorHistory.js](src/store/modules/useEditorHistory.js)
5. [src/utils/boardDocuments.js](src/utils/boardDocuments.js)

## 开发规范草案

下面这组约束是当前仓库继续开发时的默认规则。没有明确理由时，新代码应遵守这些入口和边界。

### TypeScript 开发约定

- 新功能默认使用 TypeScript：普通模块使用 `.ts`，Vue 单文件组件使用 `<script setup lang="ts">`，对应测试使用 `.test.ts`。
- 现有 JavaScript 文件可以继续维护和运行，不要求一次性迁移；`tsconfig.json` 已通过 `allowJs` 支持 TS / JS 共存，并通过 `checkJs: false` 避免强制检查旧代码。
- TypeScript 代码遵循 `strict` 模式；提交前运行 `pnpm typecheck`，生产构建也会自动执行类型检查。

### 1. 画布交互入口

- 所有画布平移、缩放、滚轮、触摸、拖放相关逻辑统一收口到 `useCanvas.js`。
- `Workspace.vue` 只负责装配和事件接线，不再新增第二套并行交互实现。
- 工具栏、快捷键、画布事件如果需要驱动画布行为，应优先调用 `canvasControls` 暴露的方法，而不是各自复制一份控制逻辑。

### 2. 文档协议入口

- 文档协议统一走 `src/utils/boardDocuments.js`。
- 新增导入、导出、保存、预览相关能力时，默认操作对象是完整 `board document`，不是裸节点数组。
- 文档结构、版本号、registry key、归一化逻辑应只在 `boardDocuments.js` 中维护，其他模块只消费，不重新定义。

### 3. 节点修改入口

- 会影响画布内容的节点变更，默认通过命令系统接入历史记录。
- UI 层优先调用 `useEditorNodesStore()` 暴露的历史代理方法，例如 `addNodeWithHistory()`、`updateNodeWithHistory()`、`removeNodesWithHistory()`。
- 只有在命令执行内部或明确不需要历史记录的场景，才直接调用底层 `addNode()`、`updateNode()`、`removeNode()`。

### 4. 编辑态与预览态边界

- 预览态不应直接引入新的编辑器交互逻辑。
- 预览页允许复用文档协议、元素渲染能力和共享的 `runtimeContext` 组装逻辑，但不应把运行时行为写回编辑器持久化状态。
- 如果必须共享 store，优先共享只读数据、运行时缓存或归一化后的文档数据，避免让预览逻辑污染编辑态设置。

### 5. 状态归属规则

- 画布尺寸、缩放、主题、侧边栏和文档元信息归 `useEditorSettingsStore()`。
- 节点内容和节点级历史代理归 `useEditorNodesStore()`。
- 命令栈、撤销重做、保存点归 `useEditorHistoryStore()`。
- 选区语义归 `useEditorSelectionStore()`。
- 运行时数据只在预览态维护，归 `src/runtime/tagRuntime.js` 和预览页内部状态，不进入编辑器 store。
- editor / preview 的运行时上下文拼装统一归 `src/utils/runtimeContext.js`。
- 真实 transport 接入仍未进入主模型；新增数据接入时，不要把 broker、topic 一类字段重新写回节点结构。

### 6. 废弃代码处理

- 废弃模块应删除，不长期保留双轨入口。
- 如果某条旧链路暂时还不能删，必须在调用方和文件头明确标注“过渡用途”和后续收口目标。
- 文档如果描述了某个能力，而实现暂时不存在，应在文档中明确标成“后续阶段”，不要写成当前已落地能力。

### 7. 新功能接线建议

- 新画布行为：先看 `Workspace.vue` 和 `useCanvas.js`。
- 新节点能力：先看 `useEditorNodesStore()`、`NodeCommands.js`、对应元素组件。
- 新文档字段：先改 `boardDocuments.js`，再同步设置 store、导入导出、预览链路。
- 新预览能力：先看 `Index.vue` 和 `screenResolver.js`，确认不会反向污染编辑态。

### 8. 最低验证要求

- 涉及运行时代码的改动，至少通过一次 `pnpm build`。
- 涉及画布、历史、导入导出、预览链路的改动，至少补一轮对应手工回归。
- 如果改动改变了公共入口、协议或职责边界，应同步更新 README 或 docs。
