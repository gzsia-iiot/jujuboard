import Konva from 'konva'
import type { ComponentTone } from './componentStateProtocol.ts'

interface StatusColor {
  /** 线条、指示灯等图形使用，在深浅背景上都能看清。 */
  mark: string
  /** 浅色背景上的文字。 */
  onLight: string
  /** 深色背景上的文字。 */
  onDark: string
}

type AbnormalTone = 'offline' | 'bad' | 'uncertain' | 'error'

/**
 * 所有图元、所有画面共用的异常颜色，不允许图元单独设置：同一种颜色必须始终表示同一个意思。
 * 红色只表示命令失败，数据异常不用红色，避免与工艺超限、设备故障混淆。
 */
export const ABNORMAL_COLORS: Readonly<Record<AbnormalTone, StatusColor>> = {
  offline: { mark: '#64748b', onLight: '#475569', onDark: '#cbd5e1' },
  bad: { mark: '#a855f7', onLight: '#7e22ce', onDark: '#d8b4fe' },
  uncertain: { mark: '#d97706', onLight: '#92400e', onDark: '#fcd34d' },
  error: { mark: '#ef4444', onLight: '#b91c1c', onDark: '#fca5a5' },
}

const NORMAL_TEXT = { onLight: '#64748b', onDark: '#e2e8f0' }

const getAbnormalColor = (tone: ComponentTone): StatusColor | undefined =>
  ABNORMAL_COLORS[tone as AbnormalTone]

export const isAbnormalTone = (tone: ComponentTone) => Boolean(getAbnormalColor(tone))

/** 异常时的线条和图形颜色，正常时返回 undefined。 */
export const getStatusMarkColor = (tone: ComponentTone) => getAbnormalColor(tone)?.mark

const getLuminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
  const [red, green, blue] = [r, g, b].map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** 两种颜色的对比度，1 到 21。 */
export const getContrast = (left: string, right: string) => {
  const [dark, light] = [left, right]
    .map((color) => getLuminance(Konva.Util.colorToRGBA(color) ?? { r: 0, g: 0, b: 0 }))
    .sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

// Konva 把空字符串当成黑色，这里表示没有设置。
const isOpaque = (color: string) =>
  Boolean(color) && (Konva.Util.colorToRGBA(color)?.a ?? 0) >= 0.5

/**
 * 状态文字的颜色，按背景深浅选择看得清的一种。
 * 背景透明时不知道后面是什么，按图元自己的文字颜色推断：在白底上看不清的文字，说明背景是深色。
 */
export const getStatusTextColor = (
  tone: ComponentTone,
  { background = '', text = '' }: { background?: string; text?: string },
) => {
  const { onLight, onDark } = getAbnormalColor(tone) ?? NORMAL_TEXT
  if (isOpaque(background)) {
    return getContrast(onDark, background) > getContrast(onLight, background) ? onDark : onLight
  }
  return isOpaque(text) && getContrast(text, '#ffffff') < 3 ? onDark : onLight
}
