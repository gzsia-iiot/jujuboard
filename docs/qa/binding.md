下面是当前预览页从"数据到达"到"组件画面更新"的完整链路，按数据流向分五段说明。

## 1. 订阅建立（画面加载时，一次性）

`loadPreviewDocument()`（`src/views/preview/Index.vue:383`）加载文档后：

- `collectBoundTagIds(nodeList)`（`Index.vue:200`）遍历所有节点的 `dataBinding`，用 `normalizeDataBindings` 归一化后收集全部 `tagId`，去重。
- `connectRuntimeTransport()`（`Index.vue:219`）拿着这组 tagId 调 `runtimeTransport.connect()` + `subscribe(boundTagIds)`。

transport 在 `createPreviewRuntimeTransport()`（`Index.vue:83`）二选一：

- **MQTT**（`VITE_MQTT_URL` 有值）：`mqttGatewayTransport.js`。订阅 broker 上固定的 snapshot topic（默认 `runtime/snapshots`），tagId 只存在本地 `subscribedTagIds` 集合里做**过滤**——broker 推全量，客户端按订阅集合筛（`mqttGatewayTransport.js:115`）。
- **HTTP 轮询**（无 MQTT）：`runtimeGatewayTransport.js`。把 tagId 拼成 `?tagIds=a,b,c` 查询参数，每 3 秒 `fetch` 一次（`runtimeGatewayTransport.js:76-98`）。

两条链路都把原始报文归一化成统一的 **tag snapshot** 结构（`tagRuntime.js:17` 的 `createTagSnapshot`）：

```js
{
  tagId, value, quality, timestamp, sourceTimestamp, connectionState, error, sequence
}
```

归一化后经 `emitSnapshots()` 通知监听者。

## 2. 写入运行时状态（非响应式层）

`Index.vue:113` 注册的回调：

```js
runtimeTransport.onSnapshots((snapshots) => {
  previewTagRuntime.setSnapshots(snapshots)
  syncRuntimeState()
})
```

- `previewTagRuntime`（`createTagRuntime`，`Index.vue:100`）是一个**普通 JS 闭包对象**，内部 `snapshots = { tagId: snapshot }` 按 tagId 全量覆盖式合并。它本身不是响应式的——这是刻意的，高频数据不直接进 Vue 响应式系统。
- `syncRuntimeState()`（`Index.vue:103`）把闭包里的数据"拍"进响应式世界：

```js
runtimeSnapshots.value = previewTagRuntime.getAllSnapshots() // 浅拷贝一个新对象
runtimeTransportState.value = runtimeTransport.getConnectionState()
```

**关键拐点**：每次快照批次到达，`runtimeSnapshots` 这个 `ref` 被整体替换成一个新对象。这是整条链上唯一的高频响应式信号。

另外连接状态变化（`onConnectionStateChange`，`Index.vue:108`）也会写入 `tagRuntime.setConnectionState()` 和 `runtimeTransportState`。

## 3. 快照 → 节点渲染配置（本次优化的位置）

模板里每个节点的 `config` prop 来自 `nodeRenderConfigs.get(item.id)`（`Index.vue:24`）。这一层负责把"节点定义 + 快照"合并成组件能直接用的 props：

- `boundNodeRenderConfigs`（`Index.vue:335`）依赖 `runtimeSnapshots`，每次快照批次到达时**只对有绑定的节点**重算；
- `staticNodeRenderConfigs`（`Index.vue:324`）不读 `runtimeSnapshots`，静态节点 config 引用不变，组件直接跳过重渲。

重算时调 `createNodeRenderConfig(node, context, false, snapshots)`（`src/utils/runtimeContext.js:21`），核心是里面的 `resolveNodeBindings(node, runtimeData)`（`src/utils/propertyBindings.js:177`）。它对节点的每条启用绑定规则做三件事：

1. **解析值**：按 `tagId` 从 `runtimeSnapshots` 里取快照。取到快照用 `snapshot.value`，取不到用绑定规则的 `fallbackValue`，再没有就保留节点字面值（`normalizeResolvedValue`，`propertyBindings.js:152`）。还会按 `valueType` 做 number/boolean coercion。
2. **写值**：绑定的 `property` 是 `value` 时写进 `bindingValues.value`（伪属性，避免和 Konva 的 value 冲突），其他属性（如 `fill`、`visible`）直接写到节点对应路径上（`setResolvedBindingValue`，`propertyBindings.js:168`）。
3. **附快照元数据**：把该属性对应的完整 snapshot 存进 `bindingSnapshots[property]`，供组件判断质量/离线/陈旧。

产物是一个新 config 对象：`{ ...节点原有属性, dataBinding: 归一化后的规则, bindingValues: { value: 实时值 }, bindingSnapshots: { value: {...} }, draggable: false, runtimeContext }`。

注意此时**值已经解析完毕**，组件不再碰 `runtimeSnapshots`，只消费自己 config 里的 `bindingValues` / `bindingSnapshots`。

## 4. 组件内部：值 + 视觉状态

以 `ArcTags.vue` 为例，config 进来后分两条线：

**显示值**（`ArcTags.vue:61`）：

```js
props.config.bindingValues?.value ?? valueBinding?.fallbackValue ?? '--'
```

再套用户配置的文本模板（`{value}` 替换）得到最终文字，进 `konva-text` 的 config。

**状态视觉**（`useSnapshotVisualState.js:38`）：组件内部 computed 读 `config.bindingSnapshots.value` 和 `config.runtimeContext.previewRuntime.transportState`，交给 `resolveSnapshotVisualState`（`snapshotVisualState.js:25`）判定四态：

- 离线：`connectionState ∈ {disconnected, offline, error, disabled}`
- 坏质量：`quality ∈ {bad, error, not-connected}`
- 质量不确定：`quality = uncertain`
- 陈旧：非离线且 `now - timestamp > staleMs`（默认 15s；组件内置 1 秒定时器刷 `now`，所以即使没有新快照，"陈旧"状态也会随时间自动浮现）

判定结果经 `resolveCommandableDisplay` 映射成 tone，`resolveTonePalette` 换成具体颜色（`ArcTags.vue:72`），叠加状态角标文字（如"离线 · 14:23:01"），最终写进背景/文字/角标的 Konva config。

## 5. 命令回写旁路

按钮下发命令成功后不走 transport，而是本地立即回写：`syncCommandSnapshot()`（`Index.vue:140`）手动构造一条 `quality: 'good'` 的快照 `setSnapshot()` 进 `tagRuntime`，再 `syncRuntimeState()` 触发同样的第 3、4 段链路。所以操作员点完按钮能立刻看到值变化，不用等下一轮推送。

## 更新粒度总结

一次快照批次到达后的实际开销：

1. `tagRuntime` 闭包合并：O（批次大小），非响应式；
2. `runtimeSnapshots.value` 整体换引用：触发一次响应式调度；
3. `boundNodeRenderConfigs` 重算：O（绑定节点数）次 `resolveNodeBindings`——**这里还有进一步优化空间**，目前只要任何一个 tag 变了，所有绑定节点都重算，即便它们的 tag 没变化；
4. 静态节点：config 引用不变，vue-konva prop 浅比较跳过，零开销；
5. 绑定节点组件：config 换新引用 → 组件重渲 → Konva 节点属性更新。

另外每个带状态显示的组件还挂着一个独立的 1s 定时器（用于陈旧判定），节点很多时这也是一笔固定开销——未来可以收敛成页面级单一时钟。

### 当前数据绑定 vs 控件级订阅更新

两种方案没有绝对优劣，但对**这个项目**我倾向于维持当前方案（顶层解析配置下传），理由和取舍如下。

## 两种方案的本质差异

| 维度          | 当前方案：顶层解析 + props 下传                                                           | 控件内订阅 store                                                       |
| ------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 组件纯度      | 纯展示组件，props 进、Konva 出                                                            | 组件耦合数据源，需要知道 mode/store                                    |
| 绑定语义归属  | `resolveNodeBindings` 一处收口：fallback、valueType 转换、`value` 伪属性、快照元数据      | 每个组件（或共享 composable）各自解析，容易实现不一致                  |
| 更新粒度      | 批次级：任何 tag 变化 → 所有绑定节点重算 config                                           | tag 级：只有订阅了变化 tag 的组件重渲                                  |
| 批量一致性    | 天然按批次原子更新：一条 MQTT 消息 = 一次 ref 替换 = 一次渲染刷新，值和快照元数据必然同步 | 依赖 Vue 调度器合并同 tick 的多次 key 变更，跨 tick 还是会拆成多次刷新 |
| 编辑/预览双态 | 编辑态不传快照即可，组件无感知                                                            | 组件在编辑态要么订阅空 store，要么分支处理                             |
| 可测试性      | 组件输入输出明确，单测直接构造 config                                                     | 测试要起 store、灌数据                                                 |

## 为什么这个项目适合当前方案

1. **组件是双态复用的**。`src/elements/` 的组件同时服务编辑器和预览页。当前方案下组件完全不感知"数据从哪来"——编辑器传静态字面值，预览传解析后的实时值，组件代码零分支。控件内订阅 store 会把这个差异推进每个组件。

2. **绑定解析逻辑必须集中**。fallback 链（runtime value → binding fallback → 节点字面值 → 组件默认值）、`valueType` 数字/布尔转换、`value` 伪属性写 `bindingValues` 这些规则，如果散到各组件里，加新组件时必漏。这正是 `propertyBindings.js` 存在的意义。

3. **真正的瓶颈不在这一层**。vue-konva 组件重渲本身很轻，贵的是 Konva 节点的 attr 更新和 layer 重绘。store 订阅方案减少的只是 `resolveNodeBindings` 的 JS 重算次数，Konva 绘制成本两种方案一样。为一个非瓶颈引入架构耦合，不划算。

## 当前方案的真实短板

唯一实质问题是**粒度**：`runtimeSnapshots.value` 整体换引用，导致一个 tag 变化、所有绑定节点的 config 都重建。但这个可以在**不改变架构**的前提下修掉——把整体 ref 替换改成逐 key 写入：

- `runtimeSnapshots` 改为 `shallowReactive({})`，`syncRuntimeState` 里按 tagId 逐个赋值，而不是 `getAllSnapshots()` 整体拷贝；
- 每个绑定节点的 config 改成独立的 per-node computed，只读取自己 `dataBinding` 里的那几个 key。

Vue 的响应式按 key 追踪，这样节点 A 的 tag 变了，只有节点 A 的 config computed 失效重算，其他绑定节点的 config 引用不变、组件跳过重渲。**用很小的改动拿到 store 订阅方案的粒度优势，同时保留集中解析和组件纯度**——我认为这是下一步该做的，而不是切换到控件订阅。

## 什么情况下控件订阅更好

如果将来出现：绑定节点数量到几千、各 tag 更新频率差异悬殊（有的 100ms 有的几分钟）、且组件只在预览态使用——那时 store 订阅的天然细粒度会赢。但即便如此，也应该做成"组件通过统一 composable 订阅"，解析逻辑仍收口在一处，而不是各组件自己读 store。

一句话：当前方案方向正确，问题只在粒度实现；先把 `runtimeSnapshots` 改成逐 key 响应式，比换架构收益大得多。需要的话我可以直接做这个改造。

### 优化

基于前面读过的代码和基准数据，剩下的优化点按投入产出排个序。前三项是真正影响大场景的，后面是顺手可做的小改进。

## 高价值

**1. per-key 响应式 + 每节点独立 computed config**
之前讨论过的方案，现在是最大的剩余优化。当前每批快照到达仍有三处全量开销：`syncRuntimeState` 里 `getAllSnapshots()` 全量浅拷贝（0.9ms）、`runtimeSnapshots.value` 整体换引用导致所有绑定节点 config 重算（1.3ms）、合并 Map 重建 + 1 万 vnode patch（几 ms）。改成 `shallowReactive` 逐 key 写入、每个绑定节点一个只读自己 tagId 的 computed 后，50 个 tag 变化的成本降到 0.01ms 级，未受影响的节点 Vue 完全跳过。注意合并 Map 那个 computed 需要一并拆掉的（比如静态配置放普通 Map、绑定配置放响应式 Map），否则每批仍会触发父级重渲染走一遍全量 vnode diff。

**2. Konva 分层 + 静态层位图缓存**
这是绘制侧的天花板。所有节点挤在一个 `konva-layer`（`Index.vue:19`），任何子节点变 attr 整层重绘，1 万节点时占单帧预算的大头。做法：

- 静态节点（无绑定）放一个 layer，内容稳定后调 `layer.cache()` 或转成 `Konva.Image`，之后每帧零成本；
- 绑定节点单独一个动态 layer，每批只重绘这一层；
- 顺带把纯展示 shape 的 `listening` 关掉、`perfectDrawEnabled: false` 省 hit graph 和抗锯齿计算。

编辑器的画布同理，但优先级低（编辑态没有高频更新）。

**3. 共享时钟替代每组件 1s 定时器**
`useSnapshotVisualState.js:26` 每个组件挂一个 `setInterval`，1 万个节点就是每秒 1 万次 ref 更新 + computed 重算，零数据流量也在烧 CPU。改成预览页一个定时器，`now` 放进 `runtimeContext` 下发，组件只读。改动小，收益恒定。

## 中等价值

**4. 快照更新按帧合并（rAF throttle）**
MQTT 高频推送时（比如 100ms 一条），每条消息都触发一次 `syncRuntimeState` → 响应式调度。用 rAF 合并：一帧内无论来几条消息，只触发一次 `runtimeSnapshots` 更新。配合第 1 项做，效果才完整。

**5. `runtimeContext` 的稳定性**
`createRuntimeContext` 每次重算都返回新对象，且里面塞了 `transportState`——连接状态一抖，所有节点 config 全部重建。可以把 context 拆成稳定部分（screenId、previewRuntime 方法）和易变部分（transportState），或者对稳定部分做 memo，让状态变化只影响真正读它的组件。

**6. HTTP 轮询的健壮性**
`runtimeGatewayTransport.js` 有几个实际问题：

- `pollOnce` 没有 in-flight 守卫，请求慢于轮询间隔时请求会堆积；
- 后台标签页 `setInterval` 被节流后，回前台瞬间可能补发；
- 失败没有退避，挂掉的后端会被匀速锤；
- 大 tag 集合时 query string 超长（上一轮说过），需要 POST 或分批。

## 小改进

- **`sequence` / 乱序丢弃**：`createTagSnapshot` 已经带了 `sequence` 和 `timestamp` 字段但目前没人用，可以在 `tagRuntime` 合并时丢弃比现有快照更旧的条目，防 MQTT 乱序把旧值盖新值；
- **`normalizeDataBindings` 重复调用**：`hasActiveBindings`、`resolveNodeBindings`、`collectBoundTagIds` 各调一遍，每个节点每批重复归一化，可以在节点加载时归一化一次缓存起来（第 1 项实施时顺带做）；
- **`dispatchScreenEnterEvents`** 目前 `await` 串行遍历所有节点（`Index.vue:345`），节点多时画面进入有延迟，无依赖的话可以并发。

## 建议

如果是冲着"支撑几千到一万节点"去的，顺序就是 1 → 2 → 3，这三个做完架构层面就没有明显短板了，再往下要靠视口裁剪（只渲染可见节点），那是另一个量级的改造。4–6 可以穿插着做。无论先做哪个，建议保留现在的基准脚本思路，改完用数据验证——尤其第 2 项需要浏览器里实测帧率，不能靠猜。

要我按这个顺序开工的话，从第 1 项开始。

完成了。79 个测试全部通过（新增 3 个），构建正常。

第 6 项改动（`src/runtime/runtimeGatewayTransport.js`）：

- **in-flight 守卫**：上一轮请求没结束时直接跳过本轮，请求慢于轮询间隔不再堆积
- **失败退避**：连续失败按 2ⁿ 放大轮询间隔，封顶 30s，成功后重置；`setInterval` 改为 `setTimeout` 链，顺带消除了轮询漂移
- **大 tag 集合分批**：订阅超过 200 个 tag 时拆成多个并行请求再合并（`allSettled`，部分失败不丢成功的批次），避免 query string 超长被服务器拒绝
- **后台标签页跳过**：`document.hidden` 时跳过本轮且不计失败，回前台自然恢复
- 新增 3 个测试：分批（450 tag → 200/200/50）、重叠轮询跳过、退避间隔翻倍序列

一个小的行为变化：空批次不再触发 `onSnapshots` 回调（之前空数组也会 emit），对预览页无影响——空数组本来就什么都不做。

至此优化清单的 6 项全部落地：

| 项                                  | 状态                    |
| ----------------------------------- | ----------------------- |
| 0. `setSnapshots` 批量合并          | ✅ 40.9ms → 0.96ms      |
| 1. per-key 响应式 + 每节点 computed | ✅                      |
| 2. Konva 分层 + 静态层位图缓存      | ✅ 实测每帧 77ms → 32ms |
| 3. 共享时钟                         | ✅                      |
| 4. 快照按帧合并                     | ✅                      |
| 5. runtimeContext 稳定性            | ✅                      |
| 6. HTTP 轮询健壮性                  | ✅                      |

建议收尾做两件事：一是 `pnpm dev` 手工回归预览页全链路（加载、实时刷新、命令回写、画面切换、静态层点击）；二是把这轮改动 `git commit` 保存下来——需要我提交的话说一声，我会先列出拟提交的文件清单给你确认。
