import Konva from 'konva'
import { resolveCommandableDisplay } from '../../elements/componentStateProtocol.ts'
import type { ComponentTone, RawCommandFeedback } from '../../elements/componentStateProtocol.ts'
import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import {
  getStatusMarkColor,
  getStatusTextColor,
  isAbnormalTone,
} from '../../elements/statusColors.ts'
import { parseBooleanValue } from '../../utils/booleanValue.ts'
import { selectDisplaySnapshot } from '../bindings/bindingOutput.ts'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode, DataBindingRule, TagSnapshot } from '../types.ts'
import { OVERFLOW_TEXT, fitText } from './fitText.ts'
import { createHitArea, getNodeSize, getRootConfig, toNumber, toText } from './utils.ts'

const getBindingValues = (schema: BoardNode): Record<string, unknown> => {
  return typeof schema.bindingValues === 'object' && schema.bindingValues !== null
    ? (schema.bindingValues as Record<string, unknown>)
    : {}
}

const getValueBinding = (schema: BoardNode): DataBindingRule | null => {
  if (!Array.isArray(schema.dataBinding)) return null
  return schema.dataBinding.find((binding) => binding.property === 'value') ?? null
}

const getDisplayState = (schema: BoardNode) => {
  const runtimeContext = schema.runtimeContext as Record<string, any> | undefined
  const visualState = resolveSnapshotVisualState({
    snapshot: selectDisplaySnapshot(
      schema.bindingSnapshots as Record<string, TagSnapshot | null> | undefined,
    ),
    transportState: runtimeContext?.previewRuntime?.transportState,
  })
  return resolveCommandableDisplay({
    visualState,
    commandFeedback: (schema.commandFeedback as RawCommandFeedback | null) ?? { state: 'idle' },
  })
}

const isActiveValue = (value: unknown) => parseBooleanValue(value) === true

const updateStatusText = (
  group: Konva.Group,
  schema: BoardNode,
  text: string,
  fill: string,
  x = 0,
  width = group.width(),
) => {
  group.findOne<Konva.Text>('.status')?.setAttrs({
    x,
    y: Math.max(0, group.height() - 18),
    width,
    height: 16,
    padding: toNumber(schema.padding, 12, 0),
    align: toText(schema.align, 'center'),
    verticalAlign: 'middle',
    text,
    fontSize: 11,
    fontFamily: toText(schema.fontFamily, 'Arial'),
    fill,
    ellipsis: true,
    visible: Boolean(text) && schema.properties.visible,
  })
}

const createDataGroup = (schema: BoardNode, defaultWidth: number, defaultHeight: number) => {
  const { width, height } = getNodeSize(schema, defaultWidth, defaultHeight)
  const group = new Konva.Group(getRootConfig(schema, width, height))
  group.add(
    createHitArea(width, height),
    new Konva.Rect({ name: 'background', listening: false }),
    new Konva.Text({ name: 'label', listening: false }),
    new Konva.Text({ name: 'status', listening: false }),
  )
  return group
}

const CONTENT_GAP = 8
const UNIT_GAP = 4
const STATUS_HEIGHT = 12
const BADGE_RADIUS = 5
/** 放不下文字时用角标表示异常，形状也不同，不只靠颜色区分。 */
const BADGE_SYMBOLS: Partial<Record<ComponentTone, string>> = {
  offline: '×',
  bad: '!',
  uncertain: '?',
  error: '!',
}

const measureWidth = (node: Konva.Text, text: string, fontSize: number) => {
  node.fontSize(fontSize)
  return text ? node.measureSize(text).width : 0
}

/** 单位用小一号的字，数字很小时与数字一样大。 */
const getUnitSize = (fontSize: number) => Math.min(fontSize, Math.max(10, fontSize * 0.75))

interface VariableContent {
  text: string
  unit: string
  /** 编辑器中代替数值的说明，例如变量编号。 */
  isHint?: boolean
}

/** 编辑器中没有实时值，没有名称时显示变量编号，看得出每个图元显示的是什么。 */
const getDesignContent = (schema: BoardNode): VariableContent => {
  const unit = toText(schema.unit).trim()
  const hint = (text: string) => ({ text, unit: '', isHint: true })
  const binding = getValueBinding(schema)
  const isFormula = binding?.mode === 'expression'
  const source = (isFormula ? binding.expression : binding?.tagId)?.trim()
  if (!binding || !source) return hint('未绑定')
  if (!binding.enabled) return hint('绑定已停用')
  if (toText(schema.label).trim()) return { text: '--', unit }
  return hint(isFormula ? '公式' : source)
}

/** 开关量的值，不是开关量时返回 null。映射输出的文字由用户填写，不转换。 */
const getSwitchValue = (schema: BoardNode, value: unknown) => {
  const mode = getValueBinding(schema)?.mode
  if (mode === 'map' || mode === 'range') return null
  // 变量值按文本绑定，true 已经转成了文字。
  return value === true || value === 'true' ? true : value === false || value === 'false' ? false : null
}

/**
 * 变量值和是否显示单位。文字状态没有单位；没有数据而使用空值回退时也不带单位，
 * 否则看起来像真实数据。
 */
const getValueContent = (schema: BoardNode, isAbnormal: boolean): VariableContent => {
  const fallback = getValueBinding(schema)?.fallbackValue
  const value = getBindingValues(schema).value ?? fallback ?? '--'
  const switchValue = getSwitchValue(schema, value)
  if (switchValue !== null) {
    const text = switchValue ? toText(schema.trueText) || '开' : toText(schema.falseText) || '关'
    return { text, unit: '' }
  }
  const text = value === '' ? '--' : String(value)
  const isNumber = text.trim() !== '' && Number.isFinite(Number(text))
  const isFallback = isAbnormal && text === String(fallback ?? '')
  return { text, unit: isNumber && !isFallback ? toText(schema.unit).trim() : '' }
}

/**
 * 名称在左，数值和单位在剩余的位置按对齐方式排列。
 * 数字必须完整显示：先缩小字号，仍放不下时省略名称，最后才显示 ###。
 * 返回数值下方的空余高度。
 */
const layoutVariable = (group: Konva.Group, schema: BoardNode, content: VariableContent) => {
  const label = group.findOne<Konva.Text>('.label')!
  const unit = group.findOne<Konva.Text>('.unit')!
  const caption = group.findOne<Konva.Text>('.caption')!
  const height = group.height()
  const padding = toNumber(schema.padding, 12, 0)
  const innerWidth = Math.max(0, group.width() - padding * 2)
  const designSize = toNumber(schema.fontSize, 22, 1)
  const lineHeight = toNumber(schema.lineHeight, 1.2)
  const align = toText(schema.align, 'center')

  const measureUnit = (size: number) =>
    content.unit ? measureWidth(unit, content.unit, getUnitSize(size)) + UNIT_GAP : 0
  const fit = (width: number) => {
    const result = fitText({
      text: content.text,
      fontSize: designSize,
      lineHeight,
      width,
      height: height - padding * 2,
      measure: (part, size) => measureWidth(label, part, size) + measureUnit(size),
    })
    // 变量编号中的数字不是数值，放不下时可以省略。
    return content.isHint && result?.text === OVERFLOW_TEXT ? null : result
  }

  const name = toText(schema.label).trim()
  const nameWidth = Math.ceil(measureWidth(caption, name, designSize))
  // 名称太长时最多让数值缩小到一半的宽度。
  const reserved = name ? Math.min(nameWidth, innerWidth / 2) + CONTENT_GAP : 0
  let fitted = fit(innerWidth - reserved)
  if (name && (!fitted || fitted.text === OVERFLOW_TEXT)) fitted = fit(innerWidth) ?? fitted

  const text = fitted?.text ?? content.text
  const fontSize = fitted?.fontSize ?? designSize
  const unitText = fitted && text !== OVERFLOW_TEXT ? content.unit : ''
  const unitWidth = unitText ? measureUnit(fontSize) : 0
  const lines = text.split('\n')
  const textWidth = Math.max(...lines.map((line) => measureWidth(label, line, fontSize)))
  // 名称使用数值以外的全部位置。
  const valueX = name
    ? Math.max(0, Math.min(nameWidth + CONTENT_GAP, innerWidth - textWidth - unitWidth))
    : 0
  const labelWidth = Math.max(0, innerWidth - valueX - unitWidth)
  const blockHeight = lines.length * lineHeight * fontSize
  const verticalAlign = toText(schema.verticalAlign, 'middle')
  // 图元很矮时内边距随之缩小，不能把文字挤出去。
  const inset = Math.max(0, Math.min(padding, (height - blockHeight) / 2))
  const direction = verticalAlign === 'top' ? 1 : verticalAlign === 'bottom' ? -1 : 0
  /** 字号不同的文字与数值的中线对齐。 */
  const getY = (size: number) => direction * (inset + ((fontSize - size) * lineHeight) / 2)

  const captionWidth = Math.max(0, valueX - CONTENT_GAP)

  caption.setAttrs({
    x: padding,
    y: getY(designSize),
    width: captionWidth,
    height,
    verticalAlign,
    text: name,
    fontSize: designSize,
    // 连一个字都放不下时不显示。
    visible:
      Boolean(name) &&
      captionWidth >= Math.min(nameWidth, designSize * 2) &&
      schema.properties.visible,
  })
  // 已经排好行，不再由 Konva 换行：它会在负号后面断开。
  label.setAttrs({
    x: padding + valueX,
    y: getY(fontSize),
    width: labelWidth,
    height,
    align,
    verticalAlign,
    opacity: content.isHint ? 0.6 : 1,
    text,
    fontSize,
    wrap: fitted ? 'none' : 'word',
    ellipsis: !fitted,
  })
  const textOffset =
    align === 'right' ? labelWidth - textWidth : align === 'left' ? 0 : (labelWidth - textWidth) / 2
  const unitSize = getUnitSize(fontSize)
  unit.setAttrs({
    x: padding + valueX + textOffset + textWidth + UNIT_GAP,
    // 与数值的底部对齐。
    y: getY(unitSize) + (fontSize - unitSize) * 0.35,
    height,
    verticalAlign,
    text: unitText,
    fontSize: unitSize,
    visible: Boolean(unitText) && schema.properties.visible,
  })
  const leading = ((lineHeight - 1) * fontSize) / 2
  const centered = (height - blockHeight) / 2
  return centered - direction * (inset - centered) + leading
}

/** 异常提示不占用数值的位置：下方有空余时显示文字，否则在右上角显示角标。 */
const updateVariableStatus = (
  group: Konva.Group,
  schema: BoardNode,
  { text, tone, fill, room }: { text: string; tone: ComponentTone; fill: string; room: number },
) => {
  const { width, height } = group.size()
  const padding = toNumber(schema.padding, 12, 0)
  const status = group.findOne<Konva.Text>('.status')!
  const hasRoom =
    room >= STATUS_HEIGHT &&
    status.measureSize(text).width <= width - padding * 2
  status.setAttrs({
    x: padding,
    y: height - STATUS_HEIGHT - 2,
    width: Math.max(0, width - padding * 2),
    height: STATUS_HEIGHT,
    align: toText(schema.align, 'center'),
    text,
    fill,
    visible: Boolean(text) && hasRoom && schema.properties.visible,
  })
  const badge = group.findOne<Konva.Group>('.badge')!
  badge.setAttrs({
    x: width - BADGE_RADIUS - 1,
    y: BADGE_RADIUS + 1,
    visible: Boolean(text) && !hasRoom && schema.properties.visible,
  })
  badge.findOne<Konva.Circle>('.badge-mark')!.fill(getStatusMarkColor(tone) ?? '#64748b')
  badge.findOne<Konva.Text>('.badge-symbol')!.text(BADGE_SYMBOLS[tone] ?? '…')
}

export const tagsRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 150, 40)
    const group = new Konva.Group(getRootConfig(schema, width, height))
    const badge = new Konva.Group({ name: 'badge', listening: false })
    badge.add(
      new Konva.Circle({ name: 'badge-mark', radius: BADGE_RADIUS }),
      new Konva.Text({
        name: 'badge-symbol',
        x: -BADGE_RADIUS,
        y: -BADGE_RADIUS,
        width: BADGE_RADIUS * 2,
        height: BADGE_RADIUS * 2,
        align: 'center',
        verticalAlign: 'middle',
        fontSize: 9,
        fontStyle: 'bold',
        fill: '#ffffff',
        wrap: 'none',
      }),
    )
    group.add(
      createHitArea(width, height),
      new Konva.Rect({ name: 'background', listening: false }),
      new Konva.Text({
        name: 'caption',
        listening: false,
        verticalAlign: 'middle',
        wrap: 'none',
        ellipsis: true,
      }),
      new Konva.Text({ name: 'label', listening: false, verticalAlign: 'middle' }),
      new Konva.Text({ name: 'unit', listening: false, verticalAlign: 'middle', wrap: 'none' }),
      new Konva.Text({
        name: 'status',
        listening: false,
        verticalAlign: 'middle',
        fontSize: 11,
        wrap: 'none',
        ellipsis: true,
      }),
      badge,
    )
    tagsRenderer.update?.(group, {}, schema)
    return group
  },
  // 创建之后才知道是在编辑器中还是在运行画面中。
  mount: (node, schema) => tagsRenderer.update?.(node, {}, schema),
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const { width, height } = getNodeSize(schema, 150, 40)
    group.size({ width, height })
    group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
    const { tone, statusText } = getDisplayState(schema)
    const isAbnormal = isAbnormalTone(tone)
    const background = toText(schema.backgroundFill) || '#ffffff'
    const textFill = toText(schema.fill) || '#111827'
    const statusFill = getStatusTextColor(tone, { background, text: textFill })
    const valueFill = isAbnormal ? statusFill : textFill

    group.findOne<Konva.Rect>('.background')?.setAttrs({
      width,
      height,
      // 离线和异常只改变边框和文字，背景始终不变。
      fill: background,
      stroke: getStatusMarkColor(tone) ?? (toText(schema.stroke) || '#d1d5db'),
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      cornerRadius: toNumber(schema.cornerRadius, 0, 0),
      visible: schema.properties.visible,
    })
    const font = {
      fontFamily: toText(schema.fontFamily, 'Arial'),
      fontStyle: toText(schema.fontStyle, 'normal'),
      lineHeight: toNumber(schema.lineHeight, 1.2),
    }
    group.findOne<Konva.Text>('.caption')!.setAttrs({ ...font, fill: textFill })
    group.findOne<Konva.Text>('.unit')!.setAttrs({ ...font, fill: valueFill })
    group
      .findOne<Konva.Text>('.label')!
      .setAttrs({ ...font, fill: valueFill, visible: schema.properties.visible })
    group.findOne<Konva.Text>('.status')!.fontFamily(font.fontFamily)

    const isEditor = group.getAttr('rendererMode') === 'editor'
    const content = isEditor ? getDesignContent(schema) : getValueContent(schema, isAbnormal)
    const room = layoutVariable(group, schema, content)
    updateVariableStatus(group, schema, { text: statusText, tone, fill: statusFill, room })
  },
}

export const statusLightRenderer: NodeRenderer = {
  create: (schema) => {
    const { width, height } = getNodeSize(schema, 160, 60)
    const group = new Konva.Group(getRootConfig(schema, width, height))
    group.add(
      createHitArea(width, height),
      new Konva.Circle({ name: 'lamp', listening: false }),
      new Konva.Text({ name: 'label', listening: false }),
      new Konva.Text({ name: 'status', listening: false }),
    )
    statusLightRenderer.update?.(group, {}, schema)
    return group
  },
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const { width, height } = getNodeSize(schema, 160, 60)
    group.size({ width, height })
    group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
    const display = getDisplayState(schema)
    const markColor = getStatusMarkColor(display.tone)
    // 数据异常时不知道是否激活，不能显示成激活的光晕。
    const active = !markColor && isActiveValue(getBindingValues(schema).value)
    const lampFill =
      markColor ??
      (active ? toText(schema.activeFill, '#22c55e') : toText(schema.inactiveFill, '#cbd5e1'))
    const labelFill = toText(schema.labelFill, '#0f172a')
    const radius = toNumber(schema.radius, 14, 8)
    // 文字排在灯的右侧，灯变大时随之右移。
    const labelX = radius * 2 + 8
    const labelWidth = Math.max(30, width - labelX - 6)
    const hasStatus = Boolean(display.statusText)

    group.findOne<Konva.Circle>('.lamp')?.setAttrs({
      x: radius + 6,
      y: height / 2,
      radius,
      fill: lampFill,
      stroke: toText(schema.stroke, '#0f172a'),
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      shadowColor: lampFill,
      shadowBlur: active ? 12 : 4,
      shadowOpacity: 0.35,
      visible: schema.properties.visible,
    })
    group.findOne<Konva.Text>('.label')?.setAttrs({
      x: labelX,
      y: hasStatus ? 9 : 0,
      width: labelWidth,
      height: hasStatus ? height - 18 : height,
      padding: 8,
      text: toText(schema.text, '状态灯'),
      fontSize: toNumber(schema.fontSize, 14, 1),
      fontFamily: toText(schema.fontFamily, 'Arial'),
      fontStyle: 'bold',
      fill: labelFill,
      verticalAlign: 'middle',
      align: 'left',
      visible: schema.properties.visible,
    })
    updateStatusText(
      group,
      schema,
      display.statusText,
      getStatusTextColor(display.tone, { text: labelFill }),
      labelX,
      labelWidth,
    )
  },
}

export const buttonRenderer: NodeRenderer = {
  create: (schema) => {
    const group = createDataGroup(schema, 140, 52)
    buttonRenderer.update?.(group, {}, schema)
    return group
  },
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const { width, height } = getNodeSize(schema, 140, 52)
    group.size({ width, height })
    group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
    const display = getDisplayState(schema)
    const markColor = getStatusMarkColor(display.tone)
    // 激活配色只反映回读值：不能盖住离线和错误，也不能因命令发送成功而出现。
    const active = !markColor && isActiveValue(getBindingValues(schema).value)
    const background = active
      ? toText(schema.activeFill) || '#2563eb'
      : toText(schema.backgroundFill) || '#f8fafc'
    const stroke = active
      ? toText(schema.activeStroke) || '#1d4ed8'
      : toText(schema.stroke) || '#cbd5e1'
    const textFill = active
      ? toText(schema.activeTextFill) || '#ffffff'
      : toText(schema.fill) || '#0f172a'
    const hasStatus = Boolean(display.statusText)

    group.findOne<Konva.Rect>('.background')?.setAttrs({
      width,
      height,
      fill: background,
      stroke: markColor ?? stroke,
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      cornerRadius: toNumber(schema.cornerRadius, 12, 0),
      listening: true,
      shadowColor: active ? background : '#000000',
      shadowBlur: active ? 16 : 6,
      shadowOpacity: active ? 0.28 : 0.12,
      shadowOffsetY: active ? 6 : 2,
      visible: schema.properties.visible,
    })
    group.findOne<Konva.Text>('.label')?.setAttrs({
      x: 0,
      y: hasStatus ? 4 : 0,
      width,
      height: hasStatus ? height - 18 : height,
      padding: toNumber(schema.padding, 12, 0),
      text: toText(schema.text, '按钮'),
      fontSize: toNumber(schema.fontSize, 15, 1),
      fontFamily: toText(schema.fontFamily, 'Arial'),
      fontStyle: 'bold',
      fill: textFill,
      verticalAlign: 'middle',
      align: toText(schema.align, 'center'),
      visible: schema.properties.visible,
    })
    updateStatusText(
      group,
      schema,
      display.statusText,
      getStatusTextColor(display.tone, { background, text: textFill }),
    )
  },
}
