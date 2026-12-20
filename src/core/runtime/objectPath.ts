export const getPath = (source: unknown, path: string) => {
  return path.split('.').reduce<unknown>((value, key) => {
    return value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
  }, source)
}

export const setPath = (target: Record<string, unknown>, path: string, value: unknown) => {
  const keys = path.split('.').filter(Boolean)
  if (!keys.length) return
  let current = target
  for (const key of keys.slice(0, -1)) {
    const child = current[key]
    if (!child || typeof child !== 'object') current[key] = {}
    current = current[key] as Record<string, unknown>
  }
  current[keys.at(-1)!] = value
}
