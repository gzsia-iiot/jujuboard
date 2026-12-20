/** 比较两份 JSON 数据，不受对象中字段顺序的影响。 */
export const isSameJson = (left: unknown, right: unknown): boolean => {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const leftEntries = Object.entries(left)
  return (
    leftEntries.length === Object.keys(right).length &&
    leftEntries.every(
      ([key, value]) =>
        Object.hasOwn(right, key) && isSameJson(value, (right as Record<string, unknown>)[key]),
    )
  )
}
