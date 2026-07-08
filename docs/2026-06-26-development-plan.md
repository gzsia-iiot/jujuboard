# jujuboard 项目分析与后续开发计划

> 基于当前代码库（Vue 3 + Pinia + Konva + Arco Design + Tailwind）的静态分析整理。

## 一、项目定位

`jujuboard` 是一个基于 Web 的组态/HMI 编辑器原型，核心目标是让用户通过拖拽方式组态工业/物联网监控画面，并在预览态接入实时设备数据做展示与下发命令。

当前已跑通“编辑 → 保存 → 预览 → 实时数据 → 命令下发”主链路，但距离可落地的工业 HMI 产品还差一层系统能力。

## 二、技术栈与现状

| 层级     | 现状                                                               |
| -------- | ------------------------------------------------------------------ |
| 前端框架 | Vue 3（Composition API）+ Vite 8                                   |
| 状态管理 | Pinia + pinia-plugin-persistedstate                                |
| UI 组件  | Arco Design Web Vue + Tailwind CSS 4                               |
| 画布渲染 | Konva 10 + vue-konva                                               |
| 通信     | MQTT over WebSocket、HTTP 轮询                                     |
| 测试     | `node:test` 用例约 20 个，但 `package.json` 未配置统一 test script |

## 三、已完成能力

1. **编辑器核心**

   - 画布缩放、平移、滚轮、触摸双指缩放、惯性平移（`useCanvas.js`）
   - 节点拖拽、选中、框选、复制、删除、图层调整、对齐/分布
   - 属性面板、绑定面板、事件/动作面板
   - 撤销/重做、命令合并、保存点
   - 导入/导出完整 `board document`

2. **元素组件**

   - 基础图形：矩形、圆形、星形、直线、箭头、折线
   - 文本、图片、SVG
   - HMI 组件：变量显示（`ArcTags`）、状态灯（`ArcStatusLight`）、按钮（`ArcButton`）、数值输入（`ArcNumericInput`）、时间（`ArcTime`）、文本（`ArcText`）
   - 容器：Iframe、Modal Iframe

3. **运行时与数据**

   - 远程 Tag Catalog 拉取与本地 Registry 缓存（`useTagCatalog.js`）
   - Tag Snapshot 模型（value / quality / timestamp / connectionState / error）
   - MQTT 与 HTTP 轮询两种 transport（`mqttGatewayTransport.js`、`runtimeGatewayTransport.js`）
   - 命令网关（`commandGateway.js`）与动作执行器（`actionExecutor.js`）
   - 预览页画面切换、弹窗、命令结果记录

4. **文档协议**
   - `board document v1`：`version + meta + nodes + settings`
   - 本地 `localStorage` registry 持久化
   - 支持 `screenId` 和 `documentUrl` 两种预览来源

## 四、核心短板与风险

### 1. 预览渲染性能

- `src/views/preview/Index.vue:275` 在模板中直接调用 `createNodeRenderConfig`，每次快照变化都会重建所有节点的 props，导致整棵 Konva 子树重绘。
- `runtimeContext` computed 每次返回新对象，进一步放大不必要的更新。
- 所有节点放在单个 `konva-layer`，没有按静态/动态分层。

### 2. 编辑器与预览态状态边界仍不清晰

- 虽然预览页没有直接修改 editor store，但 `useTagCatalog` 是模块级单例，多预览实例/嵌套 iframe 时可能出现串扰。
- 预览页 fullscreen、刷新、连接状态、调试视图缺失。

### 3. 数据与命令模型还不够“工业”

- `useRealtimeDataStore` 仍是 key-value，编辑器侧尚未统一到 snapshot 模型。
- 动作中的 `send-command` 仍是自由 topic/payload，未与 Tag Registry 关联，缺少写值确认、类型校验、失败回执 UI。
- 缺少质量码驱动的禁用态、陈旧态、离线态统一视觉。

### 4. 项目级能力缺失

- 当前还是“单画面”模型，没有项目（project）概念。
- 多画面管理、公共符号/模板库、资源共享均未落地。
- 跨画面导航依赖手填 `screenId`。

### 5. 工程化薄弱

- `package.json` 没有统一 `test` 脚本，也没有 CI/lint。
- 部分文档（如 `scale-logic-simplified.md`）与当前实现不符。
- 缺少组件使用说明和接入约定。

### 6. HMI 专项能力未开始

- 报警与事件、趋势图、历史数据、权限与审计、操作留痕等均未涉及。

## 五、后续开发计划

### Phase 1：稳定底座与工程化（2–3 周）

目标：让现有能力更可靠、更易维护，修复明显体验问题。

1. **补齐工程化**

   - 在 `package.json` 增加 `"test": "node --test src/**/*.test.js"` 并修复失败用例
   - 增加 `lint` 脚本（如 `eslint`）或至少接入 `prettier --check`
   - 补最小 CI（GitHub Actions：install → test → build）

2. **预览体验打磨**

   - 增加全屏、刷新、连接状态指示器
   - 增加最小调试抽屉：tag registry 加载状态、连接状态、最近 snapshot、最近命令结果

3. **性能热身**
   - 将 `getNodeRenderConfig` 从模板调用改为 computed 缓存
   - 对无绑定节点避免深拷贝

### Phase 2：运行时与数据模型统一（3–4 周）

目标：建立可接真实设备的 HMI runtime 基础层。

1. **统一 Snapshot 模型**

   - 将编辑器侧 `useRealtimeDataStore` 升级为 snapshot 模型（value + quality + timestamp + connectionState + error）
   - 让编辑器设计态也能模拟实时数据，预览与编辑使用同一套 `tagRuntime` 语义

2. **Transport 抽象完善**

   - 统一 `connect / disconnect / subscribe / unsubscribe / write` 接口
   - 补齐 SSE 适配器，优化 HTTP 轮询后台标签页行为（避免后台堆积请求）
   - 增加批量订阅与重连策略

3. **命令链路产品化**

   - `send-command` 支持从 Tag Registry 选择目标 tag，而非手填 topic
   - 增加写值确认弹窗、命令结果反馈、失败重试/提示
   - 命令结果与 snapshot 联动更新

4. **HMI 视觉状态统一**

   - 所有数据组件按 `quality` / `connectionState` / `stale` 统一渲染离线/坏质量/陈旧态
   - 按钮等写值组件支持“无权限/离线/忙碌”禁用态

5. **Preview Runtime 隔离**
   - 将预览页对 editor store 的依赖降到零
   - `useTagCatalog` 改为 preview-scoped 实例，避免多预览实例串扰

### Phase 3：项目结构与多画面管理（2–3 周）

目标：从“单画面编辑器”升级到“项目级 HMI 工作流”。

1. **项目文档模型**

   - 在 `board document` 基础上扩展 `project document`：项目元信息、screens、tags、dataSources、assets、roles（引用）
   - 保持单画面文档可导入为项目中的一个 screen

2. **画面管理 UI**

   - 编辑器内画面列表：新建、复制、重命名、删除、切换
   - 当前画面元信息（title / screenId）可视化编辑

3. **公共符号与模板**

   - 支持将一组节点保存为符号/模板，并在多个画面中复用
   - 模板实例修改是否同步可配置

4. **跨画面导航**

   - 动作中的 `navigate-screen` 使用画面选择器，而非手填 ID
   - 嵌套 iframe 预览的循环检测已存在，继续完善

5. **导入导出升级**
   - 支持项目级 JSON 导出/导入
   - 可选 ZIP 打包（含图片资源）

### Phase 4：HMI 业务能力（3–4 周）

目标：补齐工业 HMI 核心功能，让系统可试点上线。

1. **更多 HMI 组件**

   - 仪表盘、进度条、滑动条、开关、趋势迷你图、报警条、设备面板
   - 统一组件接入协议：props.config + bindingSnapshots + runtimeContext

2. **报警与事件**

   - 报警规则配置（tag 阈值、变化率、离散报警）
   - 报警列表、确认、消音、历史查询
   - 报警条/报警弹窗组件

3. **趋势与历史数据**

   - 趋势图组件，支持多曲线、时间范围选择、缩放
   - 历史数据 API 接入（按 tag + 时间范围）

4. **权限与审计**

   - 角色定义（viewer / operator / engineer）
   - 按钮/写值动作按角色控制可用性
   - 命令审计日志：谁在什么时间对哪个 tag 下发什么值，结果如何

5. **部署与运行**
   - 独立 viewer 模式（只读预览）
   - 支持将画面发布为可嵌入 iframe 的 URL
   - 运行时参数通过 URL 注入（如 `?screenId=xxx&token=xxx`）

### Phase 5：性能与扩展性（持续）

1. **大屏性能优化**

   - 静态背景层缓存为 `Konva.Image`
   - 视口裁剪/虚拟化，只渲染可见节点
   - `requestAnimationFrame` 批量合并 snapshot 更新
   - DOM 覆盖层 transform 同步节流

2. **插件化元素体系**

   - 约定式元素注册：按目录自动扫描并注册
   - 支持第三方自定义元素

3. **移动端与触摸**
   - 完善触摸选择、拖拽、缩放体验
   - 针对小屏优化属性面板与组件面板

## 六、推荐优先级

如果资源有限，建议按以下顺序投入：

1. **P0：运行时统一 + 工程化（Phase 1 + Phase 2 前半）**

   - 这是所有后续功能的地基。没有稳定的 snapshot 和命令模型，报警、趋势、权限都会变成临时逻辑。

2. **P1：预览性能 + 预览 UX（Phase 1 性能 + 调试）**

   - 直接影响用户当前预览体验，改动相对独立，收益明显。

3. **P2：项目级多画面（Phase 3）**

   - 决定项目能否从“demo”变成“可管理多个监控画面的系统”。

4. **P3：HMI 业务能力（Phase 4）**

   - 决定是否能真正替代现场 HMI 使用。

5. **P4：性能与插件化（Phase 5）**
   - 在功能稳定后再大规模优化，避免过早设计。

## 七、近期可立即开始的 5 个任务

1. 给 `package.json` 增加 `test` 脚本并跑一次全量测试，修复失败用例。
2. 将 `preview/Index.vue` 的 `getNodeRenderConfig` 改为 computed 缓存，避免每次渲染重建节点配置。
3. 给预览页增加连接状态角标 + 最小调试抽屉。
4. 把 `useRealtimeDataStore` 升级为 snapshot 模型，与 preview 的 `tagRuntime` 语义对齐。
5. 重写 `scale-logic-simplified.md` 或删除，避免后续开发者被旧文档误导。

---

_计划时间：约 10–14 周完成 Phase 1–4 的可用 HMI 版本，Phase 5 作为持续迭代。_
