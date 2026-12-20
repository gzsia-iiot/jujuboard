const pad = (value: number) => String(value).padStart(2, '0')

/** 当天只显示时间，其他日期加上月和日。无法识别时返回空字符串。 */
export const formatTime = (value: string, now = new Date()) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return date.toDateString() === now.toDateString()
    ? time
    : `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`
}
