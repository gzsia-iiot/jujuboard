export interface ConnectionNoticeInput {
  connectionState: string
  /** 收不到数据的原因，正常时为空。 */
  problem: string
  /** 画面中有图元绑定了变量。 */
  hasBindings: boolean
}

/** 预览页顶部的数据连接提示，不需要提示时返回空字符串。 */
export const getConnectionNotice = ({
  connectionState,
  problem,
  hasBindings,
}: ConnectionNoticeInput) => {
  if (connectionState === 'disabled') {
    return hasBindings ? '没有配置数据源，画面不会更新。可以使用“仿真预览”查看效果' : ''
  }
  const reason = problem && `。原因：${problem}`
  if (['disconnected', 'offline', 'error'].includes(connectionState)) {
    return `数据连接已断开，画面显示的是最后一次收到的值${reason}`
  }
  if (connectionState === 'connecting') return `正在连接数据源，画面数据可能不是最新${reason}`
  return reason && `部分数据收不到${reason}`
}
