import Konva from 'konva'
import {
  resolveCommandableDisplay,
} from '../../elements/componentStateProtocol.js'
import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.js'
import {
  BUTTON_TONE_PALETTE_DEFAULTS,
  STATUS_LIGHT_TONE_PALETTE_DEFAULTS,
  TAGS_TONE_PALETTE_DEFAULTS,
  resolveTonePalette,
} from '../../elements/tonePalette.js'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode, DataBindingRule } from '../types.ts'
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
  const snapshots =
    typeof schema.bindingSnapshots === 'object' && schema.bindingSnapshots !== null
      ? (schema.bindingSnapshots as Record<string, unknown>)
      : {}
  const runtimeContext = schema.runtimeContext as Record<string, any> | undefined
  const visualState = resolveSnapshotVisualState({
    snapshot: snapshots.value,
    transportState: runtimeContext?.previewRuntime?.transportState,
    staleMs: toNumber(schema.staleMs, 15000, 1),
  } as any)
  return resolveCommandableDisplay({
    visualState,
    commandFeedback: schema.commandFeedback ?? { state: 'idle' },
  })
}

const isActiveValue = (value: unknown) =>
  value === true || value === 1 || value === '1' || value === 'true' || value === 'on'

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

export const tagsRenderer: NodeRenderer = {
  create: (schema) => {
    const group = createDataGroup(schema, 150, 40)
    tagsRenderer.update?.(group, {}, schema)
    return group
  },
  update: (node, _props, schema) => {
    const group = node as Konva.Group
    const { width, height } = getNodeSize(schema, 150, 40)
    group.size({ width, height })
    group.findOne<Konva.Rect>('.hit-area')?.size({ width, height })
    const display = getDisplayState(schema)
    const palette = resolveTonePalette(display.tone, {
      offline: TAGS_TONE_PALETTE_DEFAULTS.offline,
      error: TAGS_TONE_PALETTE_DEFAULTS.error,
      warning: TAGS_TONE_PALETTE_DEFAULTS.warning,
      normal: {
        backgroundFill:
          toText(schema.backgroundFill) || TAGS_TONE_PALETTE_DEFAULTS.normal.backgroundFill,
        stroke: toText(schema.stroke) || TAGS_TONE_PALETTE_DEFAULTS.normal.stroke,
        textFill: toText(schema.fill) || TAGS_TONE_PALETTE_DEFAULTS.normal.textFill,
        statusFill: TAGS_TONE_PALETTE_DEFAULTS.normal.statusFill,
      },
    })
    const currentValue = getBindingValues(schema).value ?? getValueBinding(schema)?.fallbackValue ?? '--'
    const template = toText(schema.text, '{value}') || '{value}'
    const value = currentValue == null || currentValue === '' ? '--' : String(currentValue)
    const text = template.includes('{value}') ? template.replaceAll('{value}', value) : template
    const hasStatus = Boolean(display.statusText)

    group.findOne<Konva.Rect>('.background')?.setAttrs({
      width,
      height,
      fill: palette.backgroundFill,
      stroke: palette.stroke,
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      cornerRadius: toNumber(schema.cornerRadius, 0, 0),
      visible: schema.properties.visible,
    })
    group.findOne<Konva.Text>('.label')?.setAttrs({
      x: 0,
      y: hasStatus ? 2 : 0,
      width,
      height: hasStatus ? Math.max(1, height - 16) : height,
      padding: toNumber(schema.padding, 12, 0),
      align: toText(schema.align, 'center'),
      verticalAlign: 'middle',
      text,
      fontSize: toNumber(schema.fontSize, 22, 1),
      fontStyle: toText(schema.fontStyle, 'normal'),
      fontFamily: toText(schema.fontFamily, 'Arial'),
      fill: palette.textFill,
      lineHeight: toNumber(schema.lineHeight, 1.2),
      ellipsis: true,
      visible: schema.properties.visible,
    })
    updateStatusText(group, schema, display.statusText, palette.statusFill)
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
    const active = isActiveValue(getBindingValues(schema).value)
    const display = getDisplayState(schema)
    const palette = resolveTonePalette(display.tone, {
      offline: {
        lampFill: toText(schema.offlineFill) || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.offline.lampFill,
        statusFill: STATUS_LIGHT_TONE_PALETTE_DEFAULTS.offline.statusFill,
      },
      error: {
        lampFill: toText(schema.errorFill) || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.error.lampFill,
        statusFill: STATUS_LIGHT_TONE_PALETTE_DEFAULTS.error.statusFill,
      },
      warning: {
        lampFill: toText(schema.staleFill) || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.warning.lampFill,
        statusFill: STATUS_LIGHT_TONE_PALETTE_DEFAULTS.warning.statusFill,
      },
      normal: {
        lampFill: active
          ? toText(schema.activeFill, '#22c55e')
          : toText(schema.inactiveFill, STATUS_LIGHT_TONE_PALETTE_DEFAULTS.normal.lampFill),
        statusFill: STATUS_LIGHT_TONE_PALETTE_DEFAULTS.normal.statusFill,
      },
    })
    const radius = Math.min(18, toNumber(schema.radius, 14, 8))
    const hasStatus = Boolean(display.statusText)

    group.findOne<Konva.Circle>('.lamp')?.setAttrs({
      x: radius + 6,
      y: height / 2,
      radius,
      fill: palette.lampFill,
      stroke: toText(schema.stroke, '#0f172a'),
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      shadowColor: palette.lampFill,
      shadowBlur: active || display.tone === 'warning' ? 12 : 4,
      shadowOpacity: 0.35,
      visible: schema.properties.visible,
    })
    group.findOne<Konva.Text>('.label')?.setAttrs({
      x: 36,
      y: hasStatus ? 9 : 0,
      width: Math.max(30, width - 42),
      height: hasStatus ? height - 18 : height,
      padding: 8,
      text: toText(schema.text, '状态灯'),
      fontSize: toNumber(schema.fontSize, 14, 1),
      fontFamily: toText(schema.fontFamily, 'Arial'),
      fontStyle: 'bold',
      fill: toText(schema.labelFill, '#0f172a'),
      verticalAlign: 'middle',
      align: 'left',
      visible: schema.properties.visible,
    })
    updateStatusText(group, schema, display.statusText, palette.statusFill, 36, Math.max(30, width - 42))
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
    const active = isActiveValue(getBindingValues(schema).value)
    const display = getDisplayState(schema)
    const tone = active ? 'success' : display.tone
    const palette = resolveTonePalette(tone, {
      offline: BUTTON_TONE_PALETTE_DEFAULTS.offline,
      error: BUTTON_TONE_PALETTE_DEFAULTS.error,
      warning: BUTTON_TONE_PALETTE_DEFAULTS.warning,
      success: {
        backgroundFill:
          toText(schema.activeFill) || BUTTON_TONE_PALETTE_DEFAULTS.success.backgroundFill,
        stroke: toText(schema.activeStroke) || BUTTON_TONE_PALETTE_DEFAULTS.success.stroke,
        textFill: toText(schema.activeTextFill) || BUTTON_TONE_PALETTE_DEFAULTS.success.textFill,
        statusFill: BUTTON_TONE_PALETTE_DEFAULTS.success.statusFill,
      },
      normal: {
        backgroundFill:
          toText(schema.backgroundFill) || BUTTON_TONE_PALETTE_DEFAULTS.normal.backgroundFill,
        stroke: toText(schema.stroke) || BUTTON_TONE_PALETTE_DEFAULTS.normal.stroke,
        textFill: toText(schema.fill) || BUTTON_TONE_PALETTE_DEFAULTS.normal.textFill,
        statusFill: BUTTON_TONE_PALETTE_DEFAULTS.normal.statusFill,
      },
    })
    const hasStatus = Boolean(display.statusText)

    group.findOne<Konva.Rect>('.background')?.setAttrs({
      width,
      height,
      fill: palette.backgroundFill,
      stroke: palette.stroke,
      strokeWidth: toNumber(schema.strokeWidth, 1, 0),
      cornerRadius: toNumber(schema.cornerRadius, 12, 0),
      listening: true,
      shadowColor: active ? palette.backgroundFill : '#000000',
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
      fill: palette.textFill,
      verticalAlign: 'middle',
      align: toText(schema.align, 'center'),
      visible: schema.properties.visible,
    })
    updateStatusText(group, schema, display.statusText, palette.statusFill)
  },
}
