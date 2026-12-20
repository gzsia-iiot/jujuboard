import { createUuid } from './createUuid.ts'

interface PresenceMessage {
  type: 'opened' | 'editing'
  screenId: string
  from: string
}

/**
 * 发现同一浏览器的其他标签页正在编辑同一个画面。
 * 草稿只有一份，两边同时修改会互相替换。
 */
export const createEditingPresence = (
  getScreenId: () => string,
  onConflict: (screenId: string) => void,
) => {
  const id = createUuid()
  const channel = new BroadcastChannel('jujuboard:editing')
  const send = (type: PresenceMessage['type'], screenId: string) =>
    channel.postMessage({ type, screenId, from: id } satisfies PresenceMessage)

  channel.onmessage = ({ data }: MessageEvent<PresenceMessage>) => {
    if (data.from === id || !data.screenId || data.screenId !== getScreenId()) return
    // 只回复刚打开的标签页，不再回复 editing，否则会一直互相发送。
    if (data.type === 'opened') send('editing', data.screenId)
    onConflict(data.screenId)
  }

  return {
    announce: () => {
      const screenId = getScreenId()
      if (screenId) send('opened', screenId)
    },
    dispose: () => channel.close(),
  }
}
