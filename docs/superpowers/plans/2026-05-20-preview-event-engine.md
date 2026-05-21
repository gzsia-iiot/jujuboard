# Preview Event Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a preview-only event engine that can execute node click events into modal open, screen navigation, and mock command dispatch actions.

**Architecture:** Keep runtime execution centralized in preview mode. Nodes declare `events` and `actions`, preview dispatch resolves triggers centrally, and actions execute through a runtime session plus a command gateway abstraction. Modal state is transient runtime state, not persisted board document state.

**Tech Stack:** Vue 3, Pinia, Vue Router, node:test

---

### Task 1: Define runtime schema helpers

**Files:**

- Create: `src/utils/runtimeEvents.js`
- Create: `src/utils/runtimeEvents.test.js`
- Modify: `src/store/modules/useEditorNodes.js`

- [ ] **Step 1: Write the failing test**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { getNodeEventsForTrigger, getNodeActionsByIds } from './runtimeEvents.js'

test('getNodeEventsForTrigger returns enabled events for a trigger', () => {
  const node = {
    events: [
      { id: 'a', trigger: 'click', enabled: true, actionIds: ['x'] },
      { id: 'b', trigger: 'click', enabled: false, actionIds: ['y'] },
      { id: 'c', trigger: 'screen-enter', enabled: true, actionIds: ['z'] },
    ],
  }

  assert.deepEqual(
    getNodeEventsForTrigger(node, 'click').map((item) => item.id),
    ['a'],
  )
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/utils/runtimeEvents.test.js`
Expected: FAIL because runtime event helpers do not exist.

- [ ] **Step 3: Write minimal implementation**

Create helpers for:

- normalizing `events`
- normalizing `actions`
- filtering enabled events by trigger
- resolving action ids to enabled actions

Also add `events: []` to default node props.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/utils/runtimeEvents.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/runtimeEvents.js src/utils/runtimeEvents.test.js src/store/modules/useEditorNodes.js
git commit -m "feat: add runtime event schema helpers"
```

### Task 2: Implement action executor

**Files:**

- Create: `src/utils/actionExecutor.js`
- Create: `src/utils/actionExecutor.test.js`
- Create: `src/views/preview/usePreviewRuntime.js`

- [ ] **Step 1: Write the failing test**

Add tests for:

- `open-modal` marks target node id as open in runtime state
- `navigate-screen` calls injected router/navigation dependency with screen id
- `send-command` calls injected gateway and returns result

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/utils/actionExecutor.test.js`
Expected: FAIL because executor does not exist.

- [ ] **Step 3: Write minimal implementation**

Implement executor with injected dependencies:

- `openModal(nodeId)`
- `navigateToScreen(screenId)`
- `commandGateway.execute(payload)`

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/utils/actionExecutor.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/actionExecutor.js src/utils/actionExecutor.test.js src/views/preview/usePreviewRuntime.js
git commit -m "feat: add preview action executor"
```

### Task 3: Wire preview trigger dispatch

**Files:**

- Modify: `src/views/preview/Index.vue`
- Modify: `src/utils/runtimeContext.js`
- Test: `src/utils/runtimeEvents.test.js`
- Test: `src/utils/actionExecutor.test.js`

- [ ] **Step 1: Write the failing test**

Add a test proving preview runtime dispatch executes actions linked to a click event in order.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/utils/runtimeEvents.test.js src/utils/actionExecutor.test.js`
Expected: FAIL until dispatcher integration exists.

- [ ] **Step 3: Write minimal implementation**

In preview:

- create runtime session state
- attach `@click` to rendered node components
- dispatch `click` trigger through runtime helpers and executor
- inject runtime session into `runtimeContext`

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/utils/runtimeEvents.test.js src/utils/actionExecutor.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/views/preview/Index.vue src/utils/runtimeContext.js
git commit -m "feat: dispatch preview click events"
```

### Task 4: Connect modal iframe to runtime open state

**Files:**

- Modify: `src/elements/ArcModalIframe.vue`
- Test: `src/utils/actionExecutor.test.js`

- [ ] **Step 1: Write the failing test**

Add a test proving `open-modal` affects runtime state consumed by modal iframe config.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/utils/actionExecutor.test.js`
Expected: FAIL until modal runtime state is exposed.

- [ ] **Step 3: Write minimal implementation**

Let `ArcModalIframe` derive visibility from runtime context session state plus existing `defaultOpen` fallback.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/utils/actionExecutor.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/elements/ArcModalIframe.vue src/utils/actionExecutor.test.js
git commit -m "feat: support runtime modal open state"
```

### Task 5: Verify focused regression and build

**Files:**

- Test: `src/utils/propertyBindings.test.js`
- Test: `src/utils/runtimeEvents.test.js`
- Test: `src/utils/actionExecutor.test.js`

- [ ] **Step 1: Run focused tests**

Run: `node --test src/utils/runtimeEvents.test.js src/utils/actionExecutor.test.js src/utils/propertyBindings.test.js`
Expected: PASS

- [ ] **Step 2: Run build**

Run: `npm run build`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add .
git commit -m "test: verify preview event engine"
```
