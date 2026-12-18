# jujuboard

jujuboard 是一个基于 Vue 3、TypeScript、Pinia 和 Konva 的可视化组态看板编辑器。项目使用 Vite 构建，界面使用 Arco Design Vue 和 Tailwind CSS。

## 快速开始

建议使用 Node.js 24 LTS 和 pnpm。安装依赖后即可在本地编辑画面和预览静态内容。

```sh
pnpm install
pnpm dev
```

开发服务器默认使用 `http://localhost:5555`。

| 命令                | 用途                                                               |
| ------------------- | ------------------------------------------------------------------ |
| `pnpm dev`          | 启动开发服务器                                                     |
| `pnpm typecheck`    | 使用 `vue-tsc` 执行类型检查                                        |
| `pnpm test`         | 用 Node.js 内置测试运行器执行 `src/` 下的 `.test.js` 和 `.test.ts` |
| `pnpm build`        | 先检查类型，再构建到 `dist/`                                       |
| `pnpm preview`      | 本地预览 `dist/`，请先执行 `pnpm build`                            |
| `pnpm format`       | 使用 Prettier 格式化 `src/`                                        |
| `pnpm gen-elements` | 扫描 `public/elements/` 并生成 `public/elements-manifest.json`     |

编辑器的素材面板读取 `src/assets/elements-manifest.json`。更新内置素材目录时，需要同步这份清单。

## 编辑、保存和预览

1. 打开 `/`，从左侧素材面板拖入图元，在右侧修改属性、绑定数据并配置事件和动作。画布支持缩放、平移、框选、吸附和标尺。节点支持分组、锁定、图层排序、对齐和分布。
2. 通过「文件 → 导出」下载完整的 `BoardDocument` JSON。通过「文件 → 导入」加载文档会替换当前编辑内容。编辑器会按 `meta.screenId` 将画面保存到当前浏览器的 `localStorage`，也可以用 `Ctrl/Cmd + S` 手动保存。
3. 点击「预览」会先保存当前画面，再在新标签页打开 `/preview?screenId=<画面标识>`。同源页面可以通过该标识读取本地画面。也可以使用 `/preview?documentUrl=<编码后的 JSON 地址>` 加载远程文档。两个参数同时提供时优先使用 `screenId`，本地查找失败会显示错误。

工具栏和快捷键共用 `EditorEngine` 的撤销、重做历史。`Ctrl/Cmd + Z` 撤销，`Ctrl/Cmd + Shift + Z` 或 `Ctrl/Cmd + Y` 重做。

### 画面文档

`BoardDocument` 当前版本为 `1`，包含 `version`、`meta`、`nodes` 和 `settings`。`meta` 保存画面标识和标题，`settings` 包含画布与主题设置。节点可包含 `children` 和 `contextVars`，导入和导出保留嵌套结构。格式与归一化逻辑见 [BoardDocument 类型](src/core/types.ts)、[文档工具](src/utils/boardDocuments.ts) 和 [示例文档](src/core/fixtures/board-document-v1.json)。

## 数据绑定

选中单个节点，在「数据」页签中为目标属性添加绑定规则。变量选择器优先显示远程 Tag 目录，目录为空时显示内置示例变量。展开规则下的「在线测试」可以输入模拟值并查看计算结果。画面的实时值由预览页接入。

| 模式                    | 用法                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 直接绑定 `direct`       | 读取单个 Tag，支持小数位数和 `{val}` 格式字符串，例如 `{val} kW`                                                  |
| 值映射 `map`            | 将离散值映射到节点属性，例如用 `true` 和 `false` 映射不同颜色                                                     |
| 区间映射 `range`        | 取第一个匹配区间的输出。最小值包含在区间内，最大值排除在区间外，两端均可留空                                      |
| 公式表达式 `expression` | 用 `${tagId}` 引用一个或多个 Tag，支持算术、比较和逻辑运算，例如 `${pump_01.voltage} * ${pump_01.current} / 1000` |

每条规则可设置 `fallbackValue`。嵌套节点继承父节点的 `contextVars`，也可覆盖同名变量。例如将 `$dev` 设为 `pump_01` 后，`${$dev}.temp` 会解析为 `pump_01.temp`。属性面板可以修改文档中已有的上下文变量。规则编译见 [BindingCompiler](src/core/bindings/BindingCompiler.ts)。

## 运行时联调

将 [.env.example](.env.example) 复制为 `.env.local`，按需填写实际地址，再重启开发服务器。Bash 使用 `cp .env.example .env.local`，PowerShell 使用 `Copy-Item .env.example .env.local`。

| 环境变量                     | 用途                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| `VITE_TAG_CATALOG_URL`       | 编辑器获取 Tag 定义的 HTTP 地址                                         |
| `VITE_RUNTIME_SNAPSHOTS_URL` | 预览页轮询快照的 HTTP 地址，请求通过 `tagIds` 参数传入逗号分隔的 Tag ID |
| `VITE_MQTT_URL`              | 预览页的 MQTT over WebSocket 地址，例如 `wss://example.com/mqtt`        |
| `VITE_MQTT_SNAPSHOT_TOPIC`   | MQTT 快照主题，默认 `runtime/snapshots`                                 |
| `VITE_MQTT_STATUS_TOPIC`     | 可选的 MQTT 连接状态主题                                                |
| `VITE_MQTT_CLIENT_PREFIX`    | MQTT 客户端 ID 前缀，默认 `jujuboard-preview`                           |
| `VITE_RUNTIME_COMMAND_URL`   | 运行态命令网关的 HTTP POST 地址，供命令动作及配置了写入的数值输入使用   |

预览页根据 `VITE_MQTT_URL` 选择快照传输。设置该变量时使用 MQTT，留空时使用 HTTP 轮询。两种传输都接受快照数组，例如 `[{"tagId":"process.temperature","value":72.5}]`。`RuntimeEngine` 按 Tag 依赖批量更新受影响的节点，实时值保存在运行态。接口实现见 [MQTT 快照](src/runtime/mqttGatewayTransport.js)、[HTTP 轮询](src/runtime/runtimeGatewayTransport.js) 和 [命令网关](src/runtime/commandGateway.js)。

预览页可执行打开 iframe 弹窗、跳转画面、发送命令和控制管线流动等动作。iframe 支持外部 URL 或本地画面标识，本地画面嵌套会检测循环引用。动作执行和画面解析见 [actionExecutor](src/utils/actionExecutor.js) 和 [screenResolver](src/utils/screenResolver.js)。

## 代码入口

| 文件或目录                                                                 | 职责                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------ |
| [src/views/editor/Workspace.vue](src/views/editor/Workspace.vue)           | 编辑器页面，装配工具栏、素材面板、画布和属性面板       |
| [src/store/modules/useEditorStore.ts](src/store/modules/useEditorStore.ts) | 编辑器 UI 状态、文档保存和预览入口，向画布引擎转发操作 |
| [src/core/EditorEngine.ts](src/core/EditorEngine.ts)                       | 编辑态画布交互、选区、节点操作和撤销重做               |
| [src/views/preview/Index.vue](src/views/preview/Index.vue)                 | 预览页面，加载文档并接入快照传输和命令网关             |
| [src/core/RuntimeEngine.ts](src/core/RuntimeEngine.ts)                     | 绑定依赖索引、实时属性更新和运行态事件分发             |
| [src/core/BaseCanvas.ts](src/core/BaseCanvas.ts)                           | 两个引擎共享的 Konva 画布和节点挂载逻辑                |
| [src/core/renderers/](src/core/renderers/)                                 | 内置 Konva 图元渲染器                                  |
| [src/components/dom/](src/components/dom/)                                 | iframe、弹窗和数值输入的 DOM 组件                      |
| [src/utils/boardDocuments.ts](src/utils/boardDocuments.ts)                 | 文档格式、归一化和本地 registry                        |

## 开发约定

- 新模块优先使用 TypeScript，Vue 组件使用 `<script setup lang="ts">`。项目开启 `strict`，已有 JavaScript 模块可继续维护。
- 画布交互和节点历史由 `EditorEngine` 维护。属性面板通过 `useEditorStore()` 提交可撤销的变更。
- 导入、导出、保存和预览统一使用完整的 `BoardDocument`。协议相关改动集中在类型与文档工具中。
- 修改运行时代码后执行 `pnpm test` 和 `pnpm build`。涉及画布、历史、导入导出或预览时，再手动走一遍受影响的操作。
