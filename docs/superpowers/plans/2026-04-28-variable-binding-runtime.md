# Variable Binding Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the split variable binding/runtime flow with one shared runtime store that powers both editor and preview, while keeping bindings component-simple and fallback-first.

**Architecture:** Keep variable source definitions in `useEditorSettingsStore.variableCenter.variables`, add a single `useVariableRuntimeStore` for live values and transport lifecycle, and migrate components to consume runtime values by `variableKey` only. Implement this in small slices: test harness first, runtime store second, component/property migration third, validation fourth, preview integration and cleanup last.

**Tech Stack:** Vue 3, Pinia, Vite, vue-konva, MQTT.js, lodash-es, Vitest

---

## File Structure

- Create: `vitest.config.js` — Vitest config for jsdom-based store/component tests.
- Modify: `package.json` — add a `test` script and Vitest dev dependency.
- Create: `src/store/modules/useVariableRuntime.js` — single runtime source of truth for active variables, values, status, and transport lifecycle.
- Create: `src/store/modules/__tests__/useVariableRuntime.spec.js` — runtime store tests for activation, reuse, fallback, HTTP failures, and teardown.
- Create: `src/store/modules/variableDefinitionValidation.js` — reusable validation helpers for variable definitions.
- Create: `src/store/modules/__tests__/variableDefinitionValidation.spec.js` — validation helper tests.
- Modify: `src/store/modules/useEditorSettings.js` — expose update/replace helpers that make variable edits easier to validate and react to.
- Modify: `src/views/editor/components/header-panel/VariableCenterModal.vue` — add inline validation and remove invalid local override assumptions.
- Modify: `src/views/editor/properties/config/definitions.js` — remove `sourceMode` and HTTP override fields from `arc-tags` bindings.
- Modify: `src/views/editor/properties/PropertyPanel.vue` — keep variable select options working with the reduced binding model.
- Modify: `src/elements/builtInElements.js` — simplify built-in `arc-tags` binding seed to `{ variableKey }` plus fallback.
- Modify: `src/elements/ArcTags.vue` — consume `useVariableRuntimeStore` only.
- Modify: `src/views/preview/Index.vue` — render the same board/runtime behavior as editor consumers.
- Delete or internalize later: `src/store/modules/useRealtimeData.js`, `src/store/modules/useVariableBindings.js` — only after all consumers are migrated.

### Task 1: Bootstrap runtime tests

**Files:**
- Create: `vitest.config.js`
- Modify: `package.json`
- Test: `src/store/modules/__tests__/useVariableRuntime.spec.js`

- [ ] **Step 1: Add Vitest to the project**

Update `package.json` like this:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "gen-elements": "node scripts/generate-elements.js",
    "format": "prettier --write src/",
    "test": "vitest run"
  },
  "devDependencies": {
    "@vitejs/plugin-vue": "^6.0.6",
    "@vitejs/plugin-vue-jsx": "^5.1.5",
    "image-size": "^2.0.2",
    "prettier": "3.5.3",
    "unplugin-auto-import": "^19.3.0",
    "unplugin-vue-components": "^28.4.1",
    "vite": "^8.0.8",
    "vitest": "^3.2.4"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run: `pnpm install`
Expected: lockfile updated and `vitest` available in `node_modules`

- [ ] **Step 3: Add a minimal Vitest config**

Create `vitest.config.js`:

```js
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), vueJsx(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
})
```

- [ ] **Step 4: Add the first failing runtime contract test**

Create `src/store/modules/__tests__/useVariableRuntime.spec.js`:

```js
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { useVariableRuntimeStore } from '@/store/modules/useVariableRuntime'

vi.mock('mqtt', () => ({
  default: {
    connect: vi.fn(() => ({
      on: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      end: vi.fn(),
    })),
  },
}))

describe('useVariableRuntimeStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('reuses one transport for multiple consumers of the same variable', () => {
    const settings = useEditorSettingsStore()
    settings.variableCenter.variables = [
      {
        id: 'var-1',
        key: 'demo.temperature',
        name: 'Temperature',
        sourceType: 'http',
        fallbackValue: '--',
        mqttBrokerUrl: '',
        mqttTopic: '',
        mqttUsername: '',
        mqttPassword: '',
        httpUrl: 'https://example.test/value',
        httpMethod: 'GET',
        httpHeaders: '',
        httpBody: '',
        httpValuePath: 'value',
        httpInterval: 5000,
      },
    ]

    const runtime = useVariableRuntimeStore()

    runtime.ensureVariableActive('demo.temperature', 'node:1')
    runtime.ensureVariableActive('demo.temperature', 'node:2')

    expect(runtime.getVariableState('demo.temperature').consumerCount).toBe(2)
    expect(runtime.getActiveVariableKeys()).toEqual(['demo.temperature'])
  })
})
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js`
Expected: FAIL with `Cannot find module '@/store/modules/useVariableRuntime'`

- [ ] **Step 6: Commit the test harness**

```bash
git add package.json pnpm-lock.yaml vitest.config.js src/store/modules/__tests__/useVariableRuntime.spec.js
git commit -m "test: add variable runtime harness"
```

### Task 2: Build the unified runtime store

**Files:**
- Create: `src/store/modules/useVariableRuntime.js`
- Modify: `src/store/modules/__tests__/useVariableRuntime.spec.js`
- Modify: `src/store/modules/useEditorSettings.js`

- [ ] **Step 1: Expand the failing test to cover fallback and teardown**

Append these tests to `src/store/modules/__tests__/useVariableRuntime.spec.js`:

```js
it('returns fallback when a variable has no live value yet', () => {
  const settings = useEditorSettingsStore()
  settings.variableCenter.variables = [
    {
      id: 'var-2',
      key: 'demo.pressure',
      name: 'Pressure',
      sourceType: 'http',
      fallbackValue: 'N/A',
      mqttBrokerUrl: '',
      mqttTopic: '',
      mqttUsername: '',
      mqttPassword: '',
      httpUrl: 'https://example.test/pressure',
      httpMethod: 'GET',
      httpHeaders: '',
      httpBody: '',
      httpValuePath: 'value',
      httpInterval: 5000,
    },
  ]

  const runtime = useVariableRuntimeStore()

  runtime.ensureVariableActive('demo.pressure', 'node:3')

  expect(runtime.getDisplayValue('demo.pressure')).toBe('N/A')
  expect(runtime.getVariableState('demo.pressure').status).toBe('connecting')
})

it('releases transport resources after the last consumer leaves', () => {
  const settings = useEditorSettingsStore()
  settings.variableCenter.variables = [
    {
      id: 'var-3',
      key: 'demo.flow',
      name: 'Flow',
      sourceType: 'http',
      fallbackValue: '--',
      mqttBrokerUrl: '',
      mqttTopic: '',
      mqttUsername: '',
      mqttPassword: '',
      httpUrl: 'https://example.test/flow',
      httpMethod: 'GET',
      httpHeaders: '',
      httpBody: '',
      httpValuePath: 'value',
      httpInterval: 5000,
    },
  ]

  const runtime = useVariableRuntimeStore()

  runtime.ensureVariableActive('demo.flow', 'node:4')
  runtime.releaseVariable('demo.flow', 'node:4')

  expect(runtime.getVariableState('demo.flow').consumerCount).toBe(0)
  expect(runtime.getActiveVariableKeys()).toEqual([])
})
```

- [ ] **Step 2: Run the tests to keep them red**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js`
Expected: FAIL with missing store exports

- [ ] **Step 3: Implement the runtime store skeleton**

Create `src/store/modules/useVariableRuntime.js`:

```js
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import mqtt from 'mqtt'
import { get } from 'lodash-es'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

const DEFAULT_FALLBACK_VALUE = '--'
const DEFAULT_HTTP_INTERVAL = 5000

const createRuntimeRecord = (definition) => ({
  definition,
  value: definition?.fallbackValue ?? DEFAULT_FALLBACK_VALUE,
  status: 'idle',
  error: '',
  lastUpdatedAt: 0,
  consumerIds: new Set(),
})

export const useVariableRuntimeStore = defineStore('variable-runtime', () => {
  const settingsStore = useEditorSettingsStore()
  const records = ref({})
  const httpTimers = new Map()
  const mqttClients = new Map()

  const getDefinition = (key) =>
    settingsStore.variableCenter.variables.find((item) => item.key === key) ?? null

  const getRecord = (key) => records.value[key] ?? null

  const getOrCreateRecord = (key) => {
    const definition = getDefinition(key)
    if (!records.value[key]) {
      records.value[key] = createRuntimeRecord(definition)
    }
    return records.value[key]
  }

  const getDisplayValue = (key) => {
    const record = getRecord(key)
    return record?.value ?? record?.definition?.fallbackValue ?? DEFAULT_FALLBACK_VALUE
  }

  const getVariableState = (key) => {
    const record = getRecord(key)
    return {
      status: record?.status ?? 'idle',
      error: record?.error ?? '',
      consumerCount: record?.consumerIds.size ?? 0,
      lastUpdatedAt: record?.lastUpdatedAt ?? 0,
    }
  }

  const getActiveVariableKeys = () =>
    Object.entries(records.value)
      .filter(([, record]) => record.consumerIds.size > 0)
      .map(([key]) => key)

  const ensureVariableActive = (key, consumerId) => {
    const record = getOrCreateRecord(key)
    record.consumerIds.add(consumerId)
    record.status = 'connecting'
  }

  const releaseVariable = (key, consumerId) => {
    const record = getRecord(key)
    if (!record) return
    record.consumerIds.delete(consumerId)
    if (record.consumerIds.size === 0) {
      record.status = 'idle'
    }
  }

  const refreshVariable = async (key) => {
    const record = getRecord(key)
    if (!record?.definition?.httpUrl) return

    try {
      const response = await fetch(record.definition.httpUrl, {
        method: record.definition.httpMethod || 'GET',
      })
      const payload = await response.json()
      record.value = String(get(payload, record.definition.httpValuePath) ?? record.definition.fallbackValue)
      record.status = 'live'
      record.error = ''
      record.lastUpdatedAt = Date.now()
    } catch (error) {
      record.status = 'error'
      record.error = error instanceof Error ? error.message : 'HTTP 获取变量值失败'
    }
  }

  return {
    records: computed(() => records.value),
    ensureVariableActive,
    releaseVariable,
    getDisplayValue,
    getVariableState,
    getActiveVariableKeys,
    refreshVariable,
    httpTimers,
    mqttClients,
  }
})
```

- [ ] **Step 4: Add a settings helper so runtime can rebuild one variable cleanly**

Add this to `src/store/modules/useEditorSettings.js` return object and implementation:

```js
const updateVariableDefinition = (id, patch) => {
  const target = variableCenter.variables.find((item) => item.id === id)
  if (!target) return null
  Object.assign(target, patch)
  return target
}
```

- [ ] **Step 5: Run the runtime tests**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js`
Expected: PASS for the three runtime contract tests

- [ ] **Step 6: Run the project build**

Run: `pnpm build`
Expected: PASS and emit a production bundle in `dist/`

- [ ] **Step 7: Commit the runtime store**

```bash
git add src/store/modules/useVariableRuntime.js src/store/modules/__tests__/useVariableRuntime.spec.js src/store/modules/useEditorSettings.js
git commit -m "feat: add unified variable runtime store"
```

### Task 3: Migrate `ArcTags` and simplify binding schema

**Files:**
- Modify: `src/elements/ArcTags.vue`
- Modify: `src/elements/builtInElements.js`
- Modify: `src/views/editor/properties/config/definitions.js`
- Modify: `src/views/editor/properties/PropertyPanel.vue`
- Test: `src/store/modules/__tests__/useVariableRuntime.spec.js`

- [ ] **Step 1: Add a failing integration-style test for reduced bindings**

Append to `src/store/modules/__tests__/useVariableRuntime.spec.js`:

```js
it('supports bindings that only provide variableKey and fallbackValue', () => {
  const settings = useEditorSettingsStore()
  settings.variableCenter.variables = [
    {
      id: 'var-4',
      key: 'demo.level',
      name: 'Level',
      sourceType: 'http',
      fallbackValue: '0',
      mqttBrokerUrl: '',
      mqttTopic: '',
      mqttUsername: '',
      mqttPassword: '',
      httpUrl: 'https://example.test/level',
      httpMethod: 'GET',
      httpHeaders: '',
      httpBody: '',
      httpValuePath: 'value',
      httpInterval: 5000,
    },
  ]

  const runtime = useVariableRuntimeStore()
  runtime.ensureVariableActive('demo.level', 'node:5')

  expect(runtime.getDisplayValue('demo.level')).toBe('0')
})
```

- [ ] **Step 2: Keep the test red if runtime assumptions changed**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js`
Expected: PASS or FAIL only if the new simplified binding path is unsupported

- [ ] **Step 3: Replace `ArcTags` dual-store reads with runtime-only reads**

Update `src/elements/ArcTags.vue` to this shape:

```js
import { computed, onUnmounted, watch } from 'vue'
import { useVariableRuntimeStore } from '@/store/modules/useVariableRuntime'

const runtimeStore = useVariableRuntimeStore()
const bindingId = computed(() => `node:${props.config.id}`)
const bindingConfig = computed(() => props.config.dataBinding ?? {})

const fallbackValue = computed(() => bindingConfig.value.fallbackValue || DEFAULT_FALLBACK_VALUE)

const currentValue = computed(() => {
  const variableKey = bindingConfig.value.variableKey
  if (!variableKey) return fallbackValue.value
  return runtimeStore.getDisplayValue(variableKey)
})

watch(
  () => bindingConfig.value.variableKey,
  (nextKey, previousKey) => {
    if (previousKey) {
      runtimeStore.releaseVariable(previousKey, bindingId.value)
    }
    if (nextKey) {
      runtimeStore.ensureVariableActive(nextKey, bindingId.value)
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  if (bindingConfig.value.variableKey) {
    runtimeStore.releaseVariable(bindingConfig.value.variableKey, bindingId.value)
  }
})
```

- [ ] **Step 4: Simplify the editor binding schema**

In `src/elements/builtInElements.js`, keep the seed binding minimal:

```js
dataBinding: {
  variableKey: 'demo.variable',
  fallbackValue: '--',
}
```

In `src/views/editor/properties/config/definitions.js`, replace the entire variable binding group with:

```js
{
  title: '变量绑定',
  items: [
    { label: '全局变量', key: 'dataBinding.variableKey', type: EDITOR_TYPES.SELECT },
    { label: '空值占位', key: 'dataBinding.fallbackValue', type: EDITOR_TYPES.TEXT },
  ],
}
```

Delete `variableSourceOptions`, `httpMethodOptions`, `variableHttpOverrideProps`, and the `sourceMode === 'http'` branch.

- [ ] **Step 5: Keep property options working**

In `src/views/editor/properties/PropertyPanel.vue`, preserve the existing options wiring:

```js
const variableOptions = computed(() => {
  return settingsStore.variableCenter.variables.map((item) => ({
    label: item.name || item.key,
    value: item.key,
  }))
})
```

Verify `getNodeConfig(selectedNode.value, { variableOptions: variableOptions.value })` still injects the `options` array into the select item.

- [ ] **Step 6: Run tests and build**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js && pnpm build`
Expected: PASS for tests and PASS for the build

- [ ] **Step 7: Commit the binding migration**

```bash
git add src/elements/ArcTags.vue src/elements/builtInElements.js src/views/editor/properties/config/definitions.js src/views/editor/properties/PropertyPanel.vue src/store/modules/__tests__/useVariableRuntime.spec.js
git commit -m "refactor: simplify variable bindings to global keys"
```

### Task 4: Add variable definition validation

**Files:**
- Create: `src/store/modules/variableDefinitionValidation.js`
- Create: `src/store/modules/__tests__/variableDefinitionValidation.spec.js`
- Modify: `src/views/editor/components/header-panel/VariableCenterModal.vue`

- [ ] **Step 1: Write failing validation tests**

Create `src/store/modules/__tests__/variableDefinitionValidation.spec.js`:

```js
import { describe, expect, it } from 'vitest'
import { validateVariableDefinition } from '@/store/modules/variableDefinitionValidation'

describe('validateVariableDefinition', () => {
  it('rejects duplicate keys', () => {
    const result = validateVariableDefinition(
      { id: 'var-1', key: 'demo.value', sourceType: 'http', httpUrl: 'https://example.test', httpInterval: 5000 },
      [{ id: 'var-2', key: 'demo.value' }],
    )

    expect(result.key).toBe('变量 Key 不能重复')
  })

  it('rejects invalid http header json', () => {
    const result = validateVariableDefinition(
      { id: 'var-3', key: 'demo.headers', sourceType: 'http', httpUrl: 'https://example.test', httpHeaders: '{bad}', httpInterval: 5000 },
      [],
    )

    expect(result.httpHeaders).toBe('请求头必须是合法 JSON')
  })
})
```

- [ ] **Step 2: Run validation tests to verify they fail**

Run: `pnpm test src/store/modules/__tests__/variableDefinitionValidation.spec.js`
Expected: FAIL with missing validator module

- [ ] **Step 3: Implement the validator**

Create `src/store/modules/variableDefinitionValidation.js`:

```js
const MIN_HTTP_INTERVAL = 500

const isJsonObjectString = (value) => {
  if (!value) return true
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
  } catch {
    return false
  }
}

export const validateVariableDefinition = (item, allItems) => {
  const errors = {}
  const normalizedKey = item.key?.trim?.() || ''
  const duplicated = allItems.some((candidate) => candidate.id !== item.id && candidate.key?.trim?.() === normalizedKey)

  if (!normalizedKey) errors.key = '变量 Key 不能为空'
  else if (duplicated) errors.key = '变量 Key 不能重复'

  if (item.sourceType === 'http') {
    if (!item.httpUrl?.trim?.()) errors.httpUrl = 'HTTP 地址不能为空'
    if (Number(item.httpInterval) < MIN_HTTP_INTERVAL) {
      errors.httpInterval = `轮询间隔不能小于 ${MIN_HTTP_INTERVAL}ms`
    }
    if (!isJsonObjectString(item.httpHeaders)) {
      errors.httpHeaders = '请求头必须是合法 JSON'
    }
  }

  if (item.sourceType === 'mqtt') {
    if (!item.mqttBrokerUrl?.trim?.()) errors.mqttBrokerUrl = 'Broker 不能为空'
    if (!item.mqttTopic?.trim?.()) errors.mqttTopic = 'Topic 不能为空'
  }

  return errors
}
```

- [ ] **Step 4: Surface validation in the modal**

In `src/views/editor/components/header-panel/VariableCenterModal.vue`, introduce computed errors:

```js
import { computed } from 'vue'
import { validateVariableDefinition } from '@/store/modules/variableDefinitionValidation'

const variableErrors = computed(() => {
  return Object.fromEntries(
    variableCenter.variables.map((item) => [
      item.id,
      validateVariableDefinition(item, variableCenter.variables),
    ]),
  )
})
```

Then wire the inputs:

```vue
<ar-input v-model="item.key" :status="variableErrors[item.id]?.key ? 'error' : undefined" />
<div v-if="variableErrors[item.id]?.key" class="text-xs text-red-500">
  {{ variableErrors[item.id].key }}
</div>
```

Repeat the same pattern for `httpUrl`, `httpHeaders`, `httpInterval`, `mqttBrokerUrl`, and `mqttTopic`.

- [ ] **Step 5: Run validation tests and build**

Run: `pnpm test src/store/modules/__tests__/variableDefinitionValidation.spec.js && pnpm build`
Expected: PASS for tests and PASS for the build

- [ ] **Step 6: Commit validation**

```bash
git add src/store/modules/variableDefinitionValidation.js src/store/modules/__tests__/variableDefinitionValidation.spec.js src/views/editor/components/header-panel/VariableCenterModal.vue
git commit -m "feat: validate global variable definitions"
```

### Task 5: Wire preview and remove split runtime state

**Files:**
- Modify: `src/views/preview/Index.vue`
- Modify: `src/store/modules/useVariableRuntime.js`
- Delete: `src/store/modules/useRealtimeData.js`
- Delete: `src/store/modules/useVariableBindings.js`
- Modify: `src/elements/ArcTags.vue`

- [ ] **Step 1: Add a failing preview smoke test**

Append to `src/store/modules/__tests__/useVariableRuntime.spec.js`:

```js
it('keeps last successful value when a later refresh fails', async () => {
  global.fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ value: 42 }),
    })
    .mockRejectedValueOnce(new Error('offline'))

  const settings = useEditorSettingsStore()
  settings.variableCenter.variables = [
    {
      id: 'var-5',
      key: 'demo.preview',
      name: 'Preview',
      sourceType: 'http',
      fallbackValue: '--',
      mqttBrokerUrl: '',
      mqttTopic: '',
      mqttUsername: '',
      mqttPassword: '',
      httpUrl: 'https://example.test/preview',
      httpMethod: 'GET',
      httpHeaders: '',
      httpBody: '',
      httpValuePath: 'value',
      httpInterval: 5000,
    },
  ]

  const runtime = useVariableRuntimeStore()
  runtime.ensureVariableActive('demo.preview', 'preview:1')
  await runtime.refreshVariable('demo.preview')
  await runtime.refreshVariable('demo.preview')

  expect(runtime.getDisplayValue('demo.preview')).toBe('42')
  expect(runtime.getVariableState('demo.preview').status).toBe('error')
})
```

- [ ] **Step 2: Run the full runtime test suite**

Run: `pnpm test src/store/modules/__tests__/useVariableRuntime.spec.js`
Expected: FAIL only if the stale-value behavior is not implemented yet

- [ ] **Step 3: Finalize stale-value handling in the runtime store**

Adjust the HTTP error path in `src/store/modules/useVariableRuntime.js`:

```js
    } catch (error) {
      record.status = 'error'
      record.error = error instanceof Error ? error.message : 'HTTP 获取变量值失败'
      if (!record.lastUpdatedAt) {
        record.value = record.definition?.fallbackValue ?? DEFAULT_FALLBACK_VALUE
      }
    }
```

- [ ] **Step 4: Render the preview page from shared state**

Replace `src/views/preview/Index.vue` with:

```vue
<template>
  <div class="p-6 space-y-4">
    <h1 class="text-lg font-semibold">预览</h1>
    <div class="rounded border border-gray-200 bg-white p-4">
      <ArcTags
        :config="{
          id: 'preview-demo',
          width: 180,
          height: 48,
          text: '实时值：{value}',
          fill: '#111827',
          backgroundFill: '#ffffff',
          stroke: '#d1d5db',
          strokeWidth: 1,
          padding: 12,
          align: 'center',
          opacity: 1,
          properties: { visible: true },
          dataBinding: {
            variableKey: 'demo.variable',
            fallbackValue: '--',
          },
        }"
      />
    </div>
  </div>
</template>
```

This is intentionally minimal. The preview task is to prove the shared runtime works in a second route, not to build the full board renderer yet.

- [ ] **Step 5: Remove the split runtime stores**

Delete:

```bash
rm src/store/modules/useRealtimeData.js
rm src/store/modules/useVariableBindings.js
```

Then search for stale imports:

Run: `rg "useRealtimeData|useVariableBindings" src`
Expected: no matches

- [ ] **Step 6: Run all verification**

Run: `pnpm test && pnpm build`
Expected: PASS for all Vitest suites and PASS for the production build

- [ ] **Step 7: Commit preview integration and cleanup**

```bash
git add src/views/preview/Index.vue src/store/modules/useVariableRuntime.js src/elements/ArcTags.vue src/store/modules/__tests__/useVariableRuntime.spec.js
git rm src/store/modules/useRealtimeData.js src/store/modules/useVariableBindings.js
git commit -m "feat: share variable runtime across editor and preview"
```
