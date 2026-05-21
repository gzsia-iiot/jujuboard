# Preview Event Engine Design

## Goal

Add a preview-only event module for industrial HMI interactions so board documents can describe `events` and `actions` and the preview runtime can execute common scenarios such as opening modal iframes, navigating to another screen, and sending control commands.

## Scope

This design covers runtime execution in preview mode, node data schema for events/actions, and the minimum editor/runtime integration needed to prove the event system works.

Included:

- Node-level `events` and `actions` schema
- Preview-side event dispatch for click and screen lifecycle triggers
- Action executor MVP for `open-modal`, `navigate-screen`, and `send-command`
- Mock command gateway for industrial control command dispatch
- Runtime tests for trigger-to-action execution

Excluded:

- Complex conditional expressions
- Delayed/repeating workflows
- Multi-step branching state machines
- Production transport integration for control commands
- Full property panel authoring UI for events/actions in this first slice

## Current Context

The preview page in `src/views/preview/Index.vue` resolves a board document, hydrates `useEditorNodesStore`, and renders nodes through `createNodeRenderConfig`. Runtime behavior is currently passive: bindings resolve values, but no event execution engine consumes the existing `actions: []` node field.

`ArcModalIframe.vue` already contains a modal shell and local visible state, but it can only auto-open from `defaultOpen`. There is no central mechanism for another node to target that modal at runtime.

## Recommended Architecture

### 1. Node schema

Each node may declare:

```js
{
  events: [
    {
      id: 'event-click-open-modal',
      trigger: 'click',
      enabled: true,
      actionIds: ['action-open-modal-1'],
    },
  ],
  actions: [
    {
      id: 'action-open-modal-1',
      type: 'open-modal',
      enabled: true,
      targetNodeId: 'node-modal-1',
    },
  ],
}
```

Events describe when execution starts. Actions describe what to do. The relation is event -> `actionIds[]` -> action definitions on the same node.

### 2. Preview runtime session

Add a preview-only runtime state layer that is independent from persisted board document data. It should hold:

- open modal node ids
- command execution log / last result
- possibly transient node overrides later

This keeps preview interactions out of editor persistence and avoids abusing static document properties for transient UI state.

### 3. Central dispatcher

`Index.vue` should attach preview event handlers at the dynamic node render boundary. The dispatcher resolves a node's events for the incoming trigger and executes referenced actions through a single executor.

### 4. Action executor MVP

The first executor should support:

- `open-modal`: mark a target `arc-modal-iframe` node as open in runtime session state
- `navigate-screen`: push a new preview route query with `screenId` and accumulated `visitedScreens`
- `send-command`: call a command gateway abstraction that returns success/failure and stores the result for observability

### 5. Command gateway abstraction

Use a preview-safe interface like:

```js
executeCommand({ channel, topic, payload }) => Promise<{ ok: boolean, message?: string }>
```

The default implementation should be a mock/stub so the event engine can be tested now and real HTTP/WebSocket/MQTT transports can be attached later.

## Data Flow

1. Preview loads board document
2. Preview builds runtime context plus runtime session state
3. User clicks a node
4. Preview dispatcher resolves node events where `trigger === 'click'`
5. Dispatcher maps event `actionIds` to node actions
6. Executor runs each action against runtime dependencies
7. Preview UI reacts through runtime session state or router changes

## Error Handling

- Ignore disabled events/actions
- Ignore missing action ids, but report them to runtime log for debugging
- Ignore `open-modal` if target node is missing or not `arc-modal-iframe`
- Return failed result for `send-command` gateway errors without crashing preview
- Keep action execution best-effort for MVP: one failing action should not crash the screen

## Testing Strategy

- Unit tests for event resolution and action execution order
- Unit tests for `open-modal`, `navigate-screen`, and `send-command`
- Integration-style test for `createNodeRenderConfig` or preview runtime helper proving modal-open runtime state reaches `ArcModalIframe`
- Existing `propertyBindings` tests remain unchanged and should still pass

## MVP Decision

The first implementation slice should stop at runtime support. Event/action authoring UI in the property panel can come after the engine is proven with tests and document-level sample data.
