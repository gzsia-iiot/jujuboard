# jujuboard 工业 Web HMI 后续开发计划

> 制定日期：2026-08-17  
> 适用仓库：基于 Vue 3 + Pinia + Konva 的 `jujuboard` 可视化组态/HMI 编辑器

## 一、项目现状与定位

`jujuboard` 目前已经不是单纯的“画布编辑器原型”，而是跑通了完整 Web HMI 主链路的系统雏形：

```
编辑器（src/views/editor/Workspace.vue）
   ↓
board document v1（src/utils/boardDocuments.js）
   ↓
本地 registry / 远程 documentUrl
   ↓
预览页（src/views/preview/Index.vue）
   ↓
HTTP Tag Catalog（src/runtime/tagCatalogClient.js）
   ↓
Runtime Transport（MQTT 优先，HTTP polling 回退）
   ↓
Tag Snapshot（src/runtime/tagRuntime.js）
   ↓
Property Bindings（src/utils/propertyBindings.js）
   ↓
元素组件（ArcTags / ArcStatusLight / ArcButton / ArcNumericInput ...）
```

命令链路也已成型：

```
按钮 / 数值输入
   ↓
actionExecutor.js
   ↓
commandGateway.js（POST /api/runtime/command）
   ↓
后端执行
```

### 1.1 技术栈

| 层级 | 选型 |
| --- | --- |
| 前端框架 | Vue 3 Composition API + Vite 8 |
| 状态管理 | Pinia + pinia-plugin-persistedstate |
| UI 组件 | Arco Design Web Vue + Tailwind CSS 4 |
| 画布渲染 | Konva 10 + vue-konva |
| 实时通信 | MQTT over WebSocket / HTTP 轮询 |
| 测试 | Node.js native test runner（`scripts/run-tests.js`） |

### 1.2 已完成的核心能力

- **编辑器**：画布缩放/平移/滚轮/双指缩放、节点拖拽、框选、对齐/分布、属性面板、撤销重做、命令合并、导入导出
- **文档协议**：`board document v1`（version + meta + nodes + settings），本地 `localStorage` registry 持久化
- **运行时**：snapshot 模型（value / quality / timestamp / connectionState / error）、transport 抽象、命令网关
- **视觉状态协议**：`componentStateProtocol.js` + `snapshotVisualState.js` 统一处理离线/坏质量/陈旧值/命令反馈
- **预览性能优化**：静态/动态分层、按节点缓存 computed、`requestAnimationFrame` 批量合并快照、静态层 `cache()`
- **元素库**：基础图形、变量显示、状态灯、按钮、数值输入、管道、时间、文本、Iframe/Modal Iframe、自定义图片

---

## 二、与工业 HMI / 数据大屏目标的差距

| 能力 | 现状 | 差距 |
| --- | --- | --- |
| 实时数据 | ✅ 已通 MQTT/HTTP | 命令配置仍是手填 topic，未与 Tag 写权限结合 |
| 历史数据 | ❌ 无 | 没有历史查询、趋势图、时序表格 |
| 数据大屏 | ⚠️ 单画面 | 缺少大屏布局模板、多屏轮播、响应式适配策略 |
| 报警事件 | ❌ 无 | 没有报警列表、确认、消音、历史查询 |
| 项目管理 | ⚠️ 单画面 | 没有项目级多画面、公共符号、模板复用 |
| 权限审计 | ❌ 无 | 没有角色、操作确认、命令审计日志 |
| 工程化 | ⚠️ 半成熟 | 有测试脚本，但无 CI、无 lint、文档更新不及时 |
| 大屏性能 | ⚠️ 已做基础优化 | 缺少视口裁剪、自定义元素插件化、移动端适配 |

---

## 三、后续开发计划

### Phase 1：Runtime 闭环 + 工程化（2–3 周）

**目标**：把现有能力从“可演示”提升到“可接入真实系统”。

1. **命令链路产品化**
   - `ActionPanel.vue` 中 `send-command` 不再手填 `commandTopic`，改为从 `useTagCatalog` 选择可写 Tag
   - 根据 Tag 的 `access` 属性控制按钮/输入框是否可写
   - 增加写值确认弹窗、命令结果反馈、失败重试提示
   - 命令审计日志：谁在什么画面、对哪个 Tag、下发了什么值、结果如何

2. **预览页体验完善**
   - 全屏、刷新、连接状态角标
   - 最小调试抽屉：tag catalog 加载状态、transport 连接状态、最近 snapshot、最近命令结果
   - 出错时展示重连/重试入口

3. **工程化补全**
   - 增加 GitHub Actions：install → test → build
   - 接入 `eslint` / `prettier --check`
   - 更新 README，删除与实现不符的旧文档
   - 为新模块补充 `node:test` 单元测试

4. **Mock / 本地联调环境**
   - 提供一个最小后端 mock（Node + Express / Fastify），返回 tag catalog、snapshot、command ack
   - 或补充 `docker-compose` 示例，方便本地一键联调

### Phase 2：历史数据与趋势（3–4 周）

**目标**：实现“历史数据、趋势曲线、数据大屏”。

1. **历史数据接入层**
   - 新增 `historyGateway.js`：统一接口 `queryHistory({ tagIds, start, end, interval, aggregate })`
   - 支持 SSE / HTTP 轮询 / WebSocket
   - 数据归一化为 `{ tagId, timestamp, value, quality }`

2. **趋势图组件**
   - 推荐引入 `lightweight-charts` 或 `echarts`
   - 新增 `ArcTrend` 元素：多曲线、时间范围选择、缩放、刷新、图例
   - 渲染方式：通过 `KonvaDomOverlay` 在 Konva 上叠加 DOM，或在独立大屏页面中使用常规 DOM 布局

3. **历史数据表格组件**
   - 新增 `ArcHistoryTable`：按时间列出各 Tag 值、质量码、来源时间戳
   - 支持分页 / 滚动加载

4. **数据大屏模板**
   - 提供一组大屏布局模板：顶部 KPI 区、中部趋势区、底部报警/设备状态区
   - 在编辑器中支持“大屏尺寸”预设（如 1920×1080、3840×1080、5760×1080）
   - 预览页自适应缩放已有基础，需补充“等比拉伸 / 铺满 / 居中”策略

### Phase 3：报警与事件（2–3 周）

**目标**：补齐工业现场最关键的“异常可见、可确认、可追溯”。

1. **报警模型**
   - 报警规则配置：阈值报警、变化率报警、离散报警
   - 报警状态：未确认 / 已确认 / 已恢复 / 已屏蔽

2. **报警组件**
   - `ArcAlarmList`：实时报警列表，支持确认、消音、跳转
   - `ArcAlarmBanner`：顶部滚动报警条
   - 状态灯 / 变量显示组件根据报警状态变色

3. **事件日志**
   - 系统事件、命令事件、报警事件统一入口
   - 支持按时间范围和类型筛选

4. **报警历史查询**
   - 查询某时间段内所有报警，支持导出

### Phase 4：项目级多画面管理（2–3 周）

**目标**：从“单画面编辑器”升级为“项目级 HMI 系统”。

1. **Project Document 模型**
   - 在 `board document` 之上扩展 `project document`：项目元信息、screens、assets、共享 tags 引用、roles
   - 保持单画面文档可导入为项目中的一个 screen

2. **画面管理 UI**
   - 编辑器左侧增加画面列表：新建、复制、重命名、删除、切换
   - 跨画面导航动作从“手填 screenId”改为画面选择器

3. **公共符号 / 模板库**
   - 将一组节点保存为符号/模板，多画面复用
   - 支持模板实例同步/独立开关

4. **导入导出升级**
   - 项目级 JSON 导出/导入
   - 可选 ZIP 打包（含图片资源）

### Phase 5：性能、扩展性与部署（持续）

**目标**：支撑大屏长时间运行与二次开发。

1. **大屏性能优化**
   - 静态背景层进一步缓存为 `Konva.Image`
   - 视口裁剪 / 虚拟化：只渲染可见节点
   - 高频 snapshot 下的 FPS 节流
   - DOM 覆盖层 transform 同步节流

2. **插件化元素体系**
   - 扩展现有 `scripts/generate-elements.js`
   - 支持第三方自定义元素注册：约定 `manifest.json` + 组件入口

3. **移动端与触摸**
   - 完善触摸选择、拖拽、缩放
   - 针对小屏优化属性面板

4. **只读 Viewer 模式**
   - 独立 viewer 路由 `/view?screenId=xxx&token=xxx`
   - 支持嵌入 iframe、URL 参数注入 token / 画面 ID
   - 角色控制：viewer 只读，operator 可写值，engineer 可编辑

---

## 四、推荐优先级

如果资源有限，建议按以下顺序投入：

1. **P0：Phase 1（Runtime 闭环 + 工程化）**
   - 这是所有后续功能的地基。命令链路不规范，后面报警、权限都会变成临时逻辑。

2. **P1：Phase 2（历史数据与趋势）**
   - 与“历史数据、数据大屏”直接相关，也是工业 HMI 的核心卖点。

3. **P2：Phase 3（报警与事件）**
   - 决定能否真正替代现场 HMI。

4. **P3：Phase 4（项目级多画面）**
   - 决定能否从 demo 升级为可管理的系统。

5. **P4：Phase 5（性能与插件化）**
   - 功能稳定后再大规模优化。

---

## 五、近期可立即开始的 5 个任务

1. **接入 CI**：新增 `.github/workflows/ci.yml`，跑 `pnpm install → pnpm test → pnpm build`。
2. **命令配置改造**：把 `ActionPanel.vue` 中 `send-command` 的 `commandTopic` 手输改为 `useTagCatalog` 下拉选择可写 Tag。
3. **预览调试抽屉**：在 `src/views/preview/Index.vue` 增加一个可折叠的 debug 面板，展示连接状态、已订阅 Tag、最近 snapshot、最近命令结果。
4. **历史数据接入**：新增 `src/runtime/historyGateway.js` 和一个趋势图元素 `ArcTrend.vue`，先用 mock 数据跑通历史查询 → 图表渲染链路。
5. **数据大屏模板**：在 `builtInElements.js` 或新建 `templates` 目录中，提供 2–3 个大屏布局模板，并在编辑器中支持快速创建。

---

## 六、开发边界约束（继续遵守）

- 画布交互逻辑统一收口到 `src/views/editor/composables/useCanvas.js`
- 文档协议统一走 `src/utils/boardDocuments.js`
- 节点变更默认通过命令系统接入历史记录
- 运行时数据只在预览态维护，不进入编辑器 store
- 新增 transport/adapter 时保持统一接口：`connect / disconnect / subscribe / unsubscribe / onSnapshots / onError / onConnectionStateChange`
