# Variable Binding and Realtime Display Design

## Problem

The project already has the core pieces for variable binding and realtime display:

- a global variable center in `useEditorSettingsStore`
- a runtime-ish binding store in `useVariableBindings`
- a display-oriented store in `useRealtimeData`
- a bound component implementation in `ArcTags`

However, the current design splits runtime state across two stores, and the component path is not fully converged. That makes it harder to reason about ownership, reuse the same logic in both editor and preview, and extend the system safely.

## Goals

- Use one runtime source of truth for variable values and connection state.
- Keep variable source definitions in the global variable center.
- Let both the editor page and preview page use the same runtime behavior.
- Keep component bindings simple: components reference a variable key and render a display value.
- Show fallback text by default when data is unavailable.
- Keep errors and connection state available for debugging/status views without leaking raw error text into canvas components.

## Non-Goals

- Per-component local HTTP overrides.
- Persisting runtime connection objects or last runtime status across refreshes.
- Building a full monitoring dashboard in this phase.

## Recommended Approach

Introduce a single runtime layer, `useVariableRuntimeStore`, that becomes the only source of truth for active variable subscriptions, polled values, connection state, and display state.

`useEditorSettingsStore.variableCenter.variables` remains the configuration source for variable definitions. Components do not own source configuration. A component only declares which variable it consumes.

## Architecture

### 1. Variable Definition Layer

Stored in `useEditorSettingsStore.variableCenter.variables`.

Each definition contains:

- `key`
- `name`
- `sourceType`
- `fallbackValue`
- source-specific config for MQTT or HTTP

This layer is editable and persisted.

### 2. Variable Runtime Layer

Managed by a new unified runtime store.

Responsibilities:

- normalize variable definitions for runtime use
- manage MQTT client reuse and topic subscription reuse
- manage HTTP polling lifecycles
- track active consumers by variable key
- store current normalized values
- store connection/runtime state
- expose stable read APIs for components and status tooling

This layer is not persisted.

### 3. Component Binding Layer

Stored on nodes as minimal binding metadata:

```js
dataBinding: {
  variableKey: 'demo.variable'
}
```

Components do not contain transport configuration. They only reference a variable key and request display data from the runtime layer.

## Data Flow

1. The user configures variables in the global variable center.
2. A component on the editor or preview page mounts and declares that it consumes `variableKey=X`.
3. The runtime store increments the consumer count for `X`.
4. If `X` is not active yet, the runtime store resolves the global variable definition and starts the required MQTT subscription or HTTP poller.
5. Incoming payloads are normalized into a display-safe value and written to the runtime record for `X`.
6. The component reads the current display value by variable key.
7. If the last consumer for `X` is released, the runtime store tears down the unused polling/subscription resources for that variable.

## Runtime State Model

The runtime store maintains one record per `variableKey`.

Suggested shape:

```js
{
  definition,
  value,
  status,
  error,
  lastUpdatedAt,
  consumerCount
}
```

Where:

- `value`: latest normalized display value
- `status`: one of `idle | connecting | live | error | stale`
- `error`: latest runtime failure summary
- `lastUpdatedAt`: timestamp of latest successful value update
- `consumerCount`: number of active consumers for this variable

Low-level transport objects such as MQTT clients, topic maps, and HTTP timer IDs stay in internal maps and do not become persisted editor state.

## Display Rules

- Components render the runtime value when present.
- If no successful value exists yet, components render the configured fallback.
- If a previous successful value exists and a later request fails, the component keeps showing the last successful value.
- Errors do not replace the visible canvas text by default.
- Errors and runtime status are available through state APIs for status panels, debug tools, or future diagnostics UI.

This preserves a stable board view while still keeping failure information available.

## Error Handling

The runtime layer records failures for:

- MQTT connection failures
- MQTT subscription failures
- HTTP non-2xx responses
- malformed JSON headers
- request exceptions
- invalid value path extraction
- missing variable definitions

Rules:

- HTTP polling continues after individual failures.
- MQTT reconnect behavior relies on the MQTT client reconnect mechanism.
- Editing a variable definition rebuilds only the affected runtime entry.
- Deleting a variable currently referenced by components causes that variable to fall back to `idle` or `error`, and components render fallback.
- Runtime failures are surfaced through store state, not thrown into component render paths.

## Page Integration

Both the editor page and preview page can consume the same runtime store.

The runtime logic should live in a store/composable layer, not inside `Workspace.vue` or the preview page component. Page components are responsible only for mounting consumers and reading values.

## Component Integration

`ArcTags` should be the first component migrated to the new runtime API.

Planned changes:

- stop reading from both `useVariableBindings` and `useRealtimeData`
- depend on the runtime store only
- register interest in `variableKey` on mount/watch
- release interest on unmount
- compute visible text from the runtime display value plus its local template

Later realtime-aware components should reuse the same API shape.

## Suggested Public Runtime API

The runtime store should expose a small, stable interface:

- `ensureVariableActive(key, consumerId)`
- `releaseVariable(key, consumerId)`
- `getDisplayValue(key)`
- `getVariableState(key)`
- `refreshVariable(key)`

Most components only need activation/release plus `getDisplayValue`. Diagnostics tooling can use `getVariableState`.

## Editor UX Adjustments

### Global Variable Center

Keep it as the single source configuration UI, but add basic validation:

- unique variable key
- required source fields
- HTTP interval lower bound
- JSON header format validation

### Property Panel

For bound components, expose:

- variable selector
- optional display template controls already owned by the component

Do not expose per-component HTTP override controls.

## Persistence Rules

Persist:

- node bindings (`variableKey`)
- variable definitions
- editor settings

Do not persist:

- active MQTT client objects
- topic subscriptions
- HTTP timers
- transient runtime status or stale last-session errors

## Verification Criteria

The design is considered correctly implemented when:

1. Multiple components bound to the same variable reuse one underlying transport setup.
2. Editor and preview render the same current value for the same variable.
3. Updating one variable definition rebuilds only that variable's runtime entry.
4. Removing a variable causes dependent components to fall back safely.
5. HTTP failures do not crash components or replace visible text with raw error strings.
6. MQTT reconnection restores live updates without requiring component rebind.
7. Refreshing the app restores configuration, but runtime resources are recreated fresh.

## Implementation Order

1. Introduce the unified runtime store and move runtime responsibilities into it.
2. Migrate `ArcTags` to the runtime store.
3. Simplify binding data so components only store `variableKey`.
4. Remove or internalize obsolete duplicated runtime state from the older stores.
5. Integrate the same runtime behavior into the preview page.
6. Add a lightweight runtime status/debug surface if needed.

## Trade-off Summary

This design chooses explicit centralization over smaller incremental changes. The main cost is a targeted refactor now. The payoff is lower long-term complexity, clearer ownership, and safer reuse across editor and preview.
