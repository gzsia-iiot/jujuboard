import { toRaw } from 'vue'

export const cloneNodeSnapshot = (node) => {
  const source = toRaw(node)

  return typeof structuredClone === 'function'
    ? structuredClone(source)
    : JSON.parse(JSON.stringify(source))
}
