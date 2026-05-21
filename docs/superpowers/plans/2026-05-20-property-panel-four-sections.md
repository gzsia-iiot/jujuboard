# Property Panel Four Sections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the property panel from a flat property list into a four-section model that cleanly separates basic, data, event, and action content, starting with working basic and data tabs.

**Architecture:** Keep the existing property definition file as the single source of truth, but enrich each property group with a section key so the panel can filter without duplicating definitions. Move the existing data binding UI into the data section, and leave event/action as structured empty states until their runtime models exist.

**Tech Stack:** Vue 3, Pinia, Arco Design Vue, node:test

---

### Task 1: Add section-aware config tests

**Files:**

- Create: `src/views/editor/properties/config/definitions.test.js`
- Modify: `src/views/editor/properties/config/definitions.js`

- [ ] **Step 1: Write the failing test**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { getCanvasConfig, getNodeConfig } from './definitions.js'

test('getCanvasConfig marks all canvas groups as basic section', () => {
  const groups = getCanvasConfig()

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
})

test('getNodeConfig returns basic groups for shape nodes only', () => {
  const groups = getNodeConfig({ component: 'konva-rect' })

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
})

test('getNodeConfig includes a data section placeholder for bindable nodes', () => {
  const groups = getNodeConfig({ component: 'arc-tags' })

  assert.ok(groups.some((group) => group.section === 'data'))
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/views/editor/properties/config/definitions.test.js`
Expected: FAIL because existing groups do not define `section` metadata.

- [ ] **Step 3: Write minimal implementation**

```js
const withSection = (groups, section) => {
  return groups.map((group) => ({ ...group, section }))
}
```

Apply `withSection(..., 'basic')` to existing visual groups, and add a minimal data-section group for nodes that support bindings.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/views/editor/properties/config/definitions.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/views/editor/properties/config/definitions.js src/views/editor/properties/config/definitions.test.js
git commit -m "feat: add section-aware property config"
```

### Task 2: Render the selected section in the property panel

**Files:**

- Modify: `src/views/editor/properties/PropertyPanel.vue`
- Modify: `src/views/editor/properties/BindingsPanel.vue`
- Test: `src/views/editor/properties/config/definitions.test.js`

- [ ] **Step 1: Write the failing test**

Add a test that proves bindable nodes expose both `basic` and `data` sections through config, so the panel can switch tabs without fallback logic.

```js
test('getNodeConfig keeps basic and data sections separate for bindable nodes', () => {
  const groups = getNodeConfig({ component: 'arc-tags' })

  assert.ok(groups.some((group) => group.section === 'basic'))
  assert.ok(groups.some((group) => group.section === 'data'))
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/views/editor/properties/config/definitions.test.js`
Expected: FAIL until `arc-tags` returns both section types.

- [ ] **Step 3: Write minimal implementation**

```vue
<ar-tabs v-model:active-key="activeSection"></ar-tabs>
```

```js
const activeSection = ref('basic')
const visibleGroups = computed(() =>
  currentConfig.value.filter((group) => group.section === activeSection.value),
)
```

Render `BindingsPanel` only inside the data tab path, and show a scoped empty state for unsupported sections.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/views/editor/properties/config/definitions.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/views/editor/properties/PropertyPanel.vue src/views/editor/properties/BindingsPanel.vue src/views/editor/properties/config/definitions.test.js
git commit -m "feat: add tabbed property sections"
```

### Task 3: Verify no regression in data binding logic

**Files:**

- Test: `src/utils/propertyBindings.test.js`

- [ ] **Step 1: Run focused regression tests**

Run: `node --test src/utils/propertyBindings.test.js src/views/editor/properties/config/definitions.test.js`
Expected: PASS

- [ ] **Step 2: Smoke-check build if needed**

Run: `npm run build`
Expected: PASS or existing unrelated issues only

- [ ] **Step 3: Commit**

```bash
git add .
git commit -m "test: verify property section changes"
```
