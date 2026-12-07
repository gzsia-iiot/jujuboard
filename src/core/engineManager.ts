import type { EditorEngine } from './EditorEngine'
import type { RuntimeEngine } from './RuntimeEngine'

let editorInstance: EditorEngine | null = null
let runtimeInstance: RuntimeEngine | null = null

export const engineManager = {
  setEditor: (e: EditorEngine | null) => (editorInstance = e),
  getEditor: () => editorInstance,
  setRuntime: (r: RuntimeEngine | null) => (runtimeInstance = r),
  getRuntime: () => runtimeInstance,
}
