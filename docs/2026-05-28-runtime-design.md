可以，下面直接给你一版适合当前项目的 MQTT transport 设计。我按“前端浏览器直连 MQTT over WebSocket、tag 定义仍走 HTTP、snapshot 走 MQTT 推送”这个前提来定。

**目标**
前端保持现在这条主链不变：

`tag catalog(HTTP) -> tagRegistry -> mqtt transport -> tagRuntime(snapshot) -> propertyBindings -> element render`

也就是说，MQTT 只负责“动态状态流”，不负责 tag 定义管理。

**一、前端 Transport 接口**
建议保持和你现在 runtimeGatewayTransport.js 一样的抽象，这样 Index.vue 基本不用大改。

推荐接口：

```js
connect()
disconnect()
subscribe(tagIds)
unsubscribe(tagIds)
onSnapshots(listener)
onError(listener)
onConnectionStateChange(listener)
getConnectionState()
getSubscribedTagIds()
```

如果后面要补全，可以再加：

```js
publishCommand(command)
setAuthToken(token)
refreshSession(sessionInfo)
```

建议新建一个 MQTT 版实现，而不是改现有 polling 版。文件可以叫：

`src/runtime/createMqttGatewayTransport.js`

**二、连接方式**
浏览器端必须走：

`MQTT over WebSocket`

也就是 broker 或网关要提供类似：

```text
wss://your-domain/mqtt
```

不建议浏览器直接连传统 TCP MQTT 端口。

环境变量建议补成：

```env
VITE_MQTT_URL=wss://your-domain/mqtt
VITE_TAG_CATALOG_URL=https://your-domain/api/tags
VITE_RUNTIME_COMMAND_URL=https://your-domain/api/runtime/command
VITE_MQTT_CLIENT_PREFIX=jujuboard-preview
```

**三、推荐 Topic 设计**
我建议你先不要做“一 tag 一 topic”的极细粒度模型，先做“批量快照主题 + 可选状态主题”，更适合 HMI。

推荐分成 3 类 topic。

1. 快照主题
   前端订阅：

```text
runtime/snapshots
```

或者如果你有项目/站点维度：

```text
runtime/{projectId}/snapshots
```

消息体里直接带多个 snapshot：

```json
{
  "type": "snapshot-batch",
  "projectId": "demo-project",
  "timestamp": "2026-05-28T14:20:00.000Z",
  "snapshots": [
    {
      "tagId": "tag-tank-level",
      "value": 63.4,
      "quality": "good",
      "timestamp": "2026-05-28T14:20:00.000Z",
      "sourceTimestamp": "2026-05-28T14:19:59.950Z",
      "connectionState": "connected",
      "error": "",
      "sequence": 18231
    },
    {
      "tagId": "tag-pump-running",
      "value": true,
      "quality": "good",
      "timestamp": "2026-05-28T14:20:00.000Z",
      "sourceTimestamp": "2026-05-28T14:19:59.970Z",
      "connectionState": "connected",
      "error": "",
      "sequence": 9981
    }
  ]
}
```

这是最适合你当前 tagRuntime.js 的格式，因为前端收到后可以直接：

- `payload.snapshots`
- `createTagSnapshot(...)`
- `tagRuntime.setSnapshots(...)`

2. 连接状态主题
   前端订阅：

```text
runtime/status
```

消息体：

```json
{
  "type": "runtime-status",
  "connectionState": "connected",
  "timestamp": "2026-05-28T14:20:00.000Z",
  "message": ""
}
```

这个不是必须，但很适合给 preview debug 面板和全局状态提示使用。

3. 命令回执主题
   如果你后面想让命令也有异步回执，可以让前端订阅：

```text
runtime/commands/ack/{clientId}
```

消息体：

```json
{
  "requestId": "cmd-001",
  "ok": true,
  "code": "accepted",
  "message": "command accepted",
  "ackId": "ack-001",
  "timestamp": "2026-05-28T14:20:01.000Z"
}
```

但这块我建议先不做，先保留你现在的 HTTP command gateway 更稳。

**四、为什么推荐批量快照主题**
因为它更适合当前系统边界。

优点：

1. 前端实现简单，和 Index.vue 现有“收集绑定 tagId”逻辑兼容。
2. 后端可以决定只推当前授权范围和项目范围的数据。
3. broker topic 数量少，权限和运维更简单。
4. 前端只需要在本地按 `tagId` 过滤画面关心的数据。

如果你一开始做“一 tag 一 topic”，短期看很直观，但后面会遇到：

- 大量 topic 订阅管理
- 权限粒度复杂
- broker 压力变高
- reconnect 后批量恢复订阅麻烦

**五、前端本地行为规范**
MQTT transport 建议按下面规则工作：

1. `connect()`
   建立 MQTT WS 连接，连接成功后把状态切到 `connected`。

2. `subscribe(tagIds)`
   这里只是更新 transport 内部关心的 `tagId` 集合。
   如果你走批量快照主题，实际 MQTT 层可能只订阅一个固定 topic，前端收到后再本地过滤。

3. `onSnapshots(listener)`
   监听 snapshot-batch 消息。listener 收到的是已经标准化过的 snapshot 数组。

4. `unsubscribe(tagIds)`
   从本地关心集合里删掉 tagId，不一定真的发 MQTT unsubscribe。

5. `disconnect()`
   断开 broker 连接，把状态切到 `disconnected`。

**六、推荐的前端消息处理逻辑**
Transport 内部建议是这样：

```js
mqttClient.on('message', (topic, payloadBuffer) => {
  const payload = JSON.parse(payloadBuffer.toString())

  if (topic === 'runtime/snapshots') {
    const snapshots = (payload.snapshots || [])
      .map((item) => createTagSnapshot(item))
      .filter(Boolean)
      .filter((item) => subscribedTagIds.has(item.tagId))

    emitSnapshots(snapshots)
    return
  }

  if (topic === 'runtime/status') {
    setConnectionState(payload.connectionState || 'connected')
  }
})
```

注意这里有个关键点：

MQTT transport 负责“消息标准化 + 本地 tagId 过滤”
`tagRuntime` 负责“状态存储”
Index.vue 负责“接线”

不要把过滤和存储逻辑又塞回页面。

**七、QoS / retain 建议**
推荐默认值：

1. snapshot topic：`QoS 1`
   比 `QoS 0` 稳一点，浏览器端也够用。

2. retain：建议开启
   这样预览页刚连上 broker，就能立即拿到最近一帧 snapshot，不用等下一个采集周期。

3. 状态 topic：也建议 retain
   这样页面刚打开能立刻知道当前 runtime 是在线还是离线。

**八、陈旧值判定**
只靠 MQTT 连接状态不够，还要有“值是否过期”的判断。

建议前端后面补一个简单规则：

- 连接在，但某个 tag 超过 `$staleMs` 没更新
- 则该 snapshot 的展示状态视为 `stale`

这一步可以不改 broker payload，只在前端渲染层判断：

```js
isStale = now - new Date(snapshot.timestamp).getTime() > staleMs
```

这样后面 ArcTags.vue 之类的组件才能做灰态、闪烁、告警提示。

**九、建议保留 HTTP 的部分**
我建议你现在这样分工：

- tag 定义：HTTP
- snapshot：MQTT
- command：HTTP

这是最稳的组合。

原因：

1. tag catalog 天然适合 HTTP 拉取。
2. snapshot 天然适合 MQTT 推送。
3. command 更适合 HTTP，因为它需要权限、确认、回执、审计。

后面如果你真要把 command 也迁到 MQTT，再单独设计 request/ack topic，不要现在一起混进去。

**十、和当前代码的映射**
你现在下一步最自然的实现位置是：

1. 新增一个 MQTT transport 文件
   建议替代/并列于 runtimeGatewayTransport.js

2. 在 Index.vue 里实例化 MQTT transport
   替代当前 polling transport 的创建位置

3. 继续复用 tagRuntime.js
   它已经很适合承接 MQTT snapshot

4. 保留 commandGateway.js
   先不要动命令链

**给你一版最小可落地规范**
推荐先按这个收敛：

- HTTP:
  `GET /api/tags`
  返回全部 tag 定义

- MQTT:
  订阅 `runtime/snapshots`
  payload 为 `snapshot-batch`

- HTTP:
  `POST /api/runtime/command`
  发送控制命令

这个三件套已经足够把你的 web HMI 跑起来。

1. 如果你要，我下一步可以直接给你一版 `createMqttGatewayTransport` 的代码设计。
2. 也可以直接开始在项目里实现它，并把 Index.vue 切到 MQTT。

建议直接按现在的 transport 抽象复制一层 MQTT 实现，不要改现有的 polling 版。这样 Index.vue 基本只需要替换实例化位置，tagRuntime.js 和 usePreviewRuntime.js 都不用重构。

**设计目标**
MQTT transport 的职责只做三件事：

1. 建立 MQTT over WebSocket 连接
2. 接收 broker 推送的 snapshot 消息并标准化
3. 把标准化后的 snapshot 通过统一监听接口抛给 preview runtime

它不负责：

1. 管理 tag 定义
2. 存储 snapshot
3. 直接修改组件状态
4. 执行命令审计逻辑

这些分别还是由 useTagCatalog.js、tagRuntime.js、Index.vue、commandGateway.js 负责。

**建议接口**
保持和 runtimeGatewayTransport.js 一致：

```js
connect()
disconnect()
subscribe(tagIds)
unsubscribe(tagIds)
onSnapshots(listener)
onError(listener)
onConnectionStateChange(listener)
getConnectionState()
getSubscribedTagIds()
```

这样 Index.vue 现在的接线可以几乎原样复用。

**建议构造参数**
我建议构造函数至少接这些参数：

```js
createMqttGatewayTransport({
  url,
  topic,
  clientId,
  username,
  password,
  qos,
  retainedOnly,
  connectImpl,
})
```

其中：

- `url`: `wss://.../mqtt`
- `topic`: 快照主题，默认可设为 `runtime/snapshots`
- `clientId`: 浏览器实例标识，建议带时间戳
- `username/password`: 如果 broker 要鉴权
- `qos`: 默认 `1`
- `connectImpl`: 便于测试时 mock 掉 mqtt 客户端

**内部状态**
建议内部状态最少保留：

```js
let client = null
let connectionState = 'idle'
const subscribedTagIds = new Set()
const snapshotListeners = new Set()
const errorListeners = new Set()
const stateListeners = new Set()
```

这里的 `subscribedTagIds` 不是 MQTT topic 订阅集合，而是“当前画面关心的 tagId 集合”。如果你走批量快照主题，MQTT 层实际上可能一直只订阅一个固定 topic。

**推荐消息格式**
延续我前面建议的批量快照消息：

```json
{
  "type": "snapshot-batch",
  "timestamp": "2026-05-28T14:20:00.000Z",
  "snapshots": [
    {
      "tagId": "tag-tank-level",
      "value": 63.4,
      "quality": "good",
      "timestamp": "2026-05-28T14:20:00.000Z",
      "sourceTimestamp": "2026-05-28T14:19:59.950Z",
      "connectionState": "connected",
      "error": "",
      "sequence": 18231
    }
  ]
}
```

transport 收到后做两步：

1. 用 [createTagSnapshot](=tagRuntime.js) 的同样规则标准化
2. 按 `subscribedTagIds` 本地过滤

**核心处理逻辑**
代码骨架建议长这样：

```js
import mqtt from 'mqtt'
import { createTagSnapshot } from './tagRuntime.js'

export const createMqttGatewayTransport = (options = {}) => {
  const topic = options.topic || 'runtime/snapshots'
  const url = options.url || ''
  const qos = Number.isInteger(options.qos) ? options.qos : 1
  const connectImpl = options.connectImpl || mqtt.connect

  let client = null
  let connectionState = url ? 'idle' : 'disabled'

  const subscribedTagIds = new Set()
  const snapshotListeners = new Set()
  const errorListeners = new Set()
  const stateListeners = new Set()

  const emitSnapshots = (snapshots) => {
    snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const emitError = (error) => {
    errorListeners.forEach((listener) => listener(error))
  }

  const setConnectionState = (nextState) => {
    connectionState = nextState
    stateListeners.forEach((listener) => listener(connectionState))
    return connectionState
  }

  const handleSnapshotMessage = (payload) => {
    const snapshots = Array.isArray(payload?.snapshots) ? payload.snapshots : []
    const normalizedSnapshots = snapshots
      .map((item) => createTagSnapshot(item))
      .filter(Boolean)
      .filter((item) => subscribedTagIds.has(item.tagId))

    if (normalizedSnapshots.length) {
      emitSnapshots(normalizedSnapshots)
    }
  }

  const connect = async () => {
    if (!url) {
      return setConnectionState('disabled')
    }

    client = connectImpl(url, {
      clientId: options.clientId,
      username: options.username,
      password: options.password,
      clean: true,
      reconnectPeriod: 3000,
    })

    return await new Promise((resolve, reject) => {
      client.on('connect', () => {
        client.subscribe(topic, { qos }, (error) => {
          if (error) {
            setConnectionState('error')
            reject(error)
            return
          }

          setConnectionState('connected')
          resolve(connectionState)
        })
      })

      client.on('message', (_topic, payloadBuffer) => {
        try {
          const payload = JSON.parse(payloadBuffer.toString())
          handleSnapshotMessage(payload)
        } catch (error) {
          emitError(error)
        }
      })

      client.on('reconnect', () => {
        setConnectionState('reconnecting')
      })

      client.on('close', () => {
        setConnectionState('disconnected')
      })

      client.on('error', (error) => {
        setConnectionState('error')
        emitError(error)
      })
    })
  }

  const disconnect = () => {
    if (client) {
      client.end(true)
      client = null
    }
    return setConnectionState(url ? 'disconnected' : 'disabled')
  }

  const subscribe = async (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => subscribedTagIds.add(tagId))
    return Array.from(subscribedTagIds)
  }

  const unsubscribe = (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => subscribedTagIds.delete(tagId))
    return Array.from(subscribedTagIds)
  }

  return {
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    onSnapshots: (listener) => {
      snapshotListeners.add(listener)
      return () => snapshotListeners.delete(listener)
    },
    onError: (listener) => {
      errorListeners.add(listener)
      return () => errorListeners.delete(listener)
    },
    onConnectionStateChange: (listener) => {
      stateListeners.add(listener)
      return () => stateListeners.delete(listener)
    },
    getConnectionState: () => connectionState,
    getSubscribedTagIds: () => Array.from(subscribedTagIds),
  }
}
```

**为什么本地过滤 tagId**
因为你现在在 Index.vue 已经有“收集当前画面绑定 tagId”的逻辑。即使 broker 统一推整个批量快照主题，前端也可以只取当前画面关心的数据。这样你就不用一开始做复杂的动态 topic 订阅设计。

**和当前项目的接线方式**
后面接入时建议只改这一处：

现在 Index.vue 里创建的是 polling transport，后面把它替换成 MQTT transport 即可：

```js
const runtimeTransport = createMqttGatewayTransport({
  url: import.meta.env.VITE_MQTT_URL,
  topic: import.meta.env.VITE_MQTT_SNAPSHOT_TOPIC || 'runtime/snapshots',
  clientId: `${import.meta.env.VITE_MQTT_CLIENT_PREFIX || 'jujuboard-preview'}-${Date.now()}`,
})
```

后续这几段可以保持不变：

- `runtimeTransport.onConnectionStateChange(...)`
- `runtimeTransport.onSnapshots(...)`
- `runtimeTransport.onError(...)`
- `connectRuntimeTransport(...)`

因为我们故意把 MQTT 版接口做成和 polling 版一致。

**测试建议**
和你现在的风格一致，优先写纯单元测试，不先接真实 broker。

建议补一个新的测试文件，覆盖：

1. `connect()` 成功后状态变为 `connected`
2. 收到合法 snapshot-batch 后能发出过滤后的 snapshots
3. 收到无效 JSON 时会走 `onError`
4. `subscribe()` / `unsubscribe()` 正确维护本地 `tagId` 集合
5. `disconnect()` 后状态变为 `disconnected`

这样就能和现在 runtimeGatewayTransport.test.js 保持同一个测试层级。

**实现建议**
如果你准备马上做，我建议顺序是：

1. 加 `mqtt` 依赖
2. 新增 MQTT transport 实现
3. 补 transport 单测
4. 在 Index.vue 切换实例化
5. 保留 runtimeGatewayTransport.js 作为 HTTP polling fallback

6. 如果你要，我下一步可以直接开始实现这个 MQTT transport。
7. 或者我先给你补一版更严格的消息协议定义，包含 topic、payload 和错误处理约定。
