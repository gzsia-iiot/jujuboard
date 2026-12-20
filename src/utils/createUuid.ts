/**
 * 生成 UUID。crypto.randomUUID 只在 https 和 localhost 下可用，
 * 现场常用 http 加 IP 地址访问，所以用没有这个限制的 getRandomValues 生成。
 */
export const createUuid = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  // UUID 第 4 版规定的版本号和变体标记。
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
