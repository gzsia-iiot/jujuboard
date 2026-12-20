import { getBindableProps, getComponentDefinition } from '../../../../core/components/registry.ts'
import { EDITOR_TYPES } from '../../../../core/components/propertyGroups.ts'
import { TEMPLATE_COMPONENT } from '../../../../core/templates/templateComponent.ts'

export { EDITOR_TYPES }

const backgroundImageFitOptions = [
  { label: '覆盖', value: 'cover' },
  { label: '包含', value: 'contain' },
  { label: '平铺', value: 'repeat' },
  { label: '原图', value: 'none' },
]

const PROPERTY_SECTIONS = {
  BASIC: 'basic',
  DATA: 'data',
}

const createItemSignature = (item = {}) => `${item.key}::${item.type}`

const withSection = (groups, section) => {
  return groups.map((group) => ({
    ...group,
    section,
  }))
}

const createDataBindingGroup = () => ({
  title: '变量绑定',
  section: PROPERTY_SECTIONS.DATA,
  items: [],
})

const hasBindableContent = (node) => {
  return getBindableProps(node).length > 0 || Boolean(node.component && node.dataBinding?.length)
}

// 画布属性配置
export const getCanvasConfig = () =>
  withSection(
    [
      {
        title: '画面信息',
        items: [
          { label: '画面标题', key: 'documentMeta.title', type: EDITOR_TYPES.TEXT },
          { label: '画面标识', key: 'documentMeta.screenId', type: EDITOR_TYPES.TEXT, readonly: true },
        ],
      },
      {
        title: '画布尺寸',
        items: [
          { label: '宽度', key: 'canvasState.width', type: EDITOR_TYPES.NUMBER, min: 100 },
          { label: '高度', key: 'canvasState.height', type: EDITOR_TYPES.NUMBER, min: 100 },
        ],
      },
      {
        title: '全局样式',
        items: [
          {
            label: '背景颜色',
            key: 'themeSettings.canvasBackground',
            type: EDITOR_TYPES.COLOR,
          },
          {
            label: '背景图片',
            key: 'themeSettings.canvasBackgroundImage',
            type: EDITOR_TYPES.IMAGE,
          },
          {
            label: '背景填充',
            key: 'themeSettings.canvasBackgroundImageFit',
            type: EDITOR_TYPES.SELECT,
            options: backgroundImageFitOptions,
          },
          { label: '默认填充', key: 'themeSettings.defaultFill', type: EDITOR_TYPES.COLOR },
          { label: '默认边框', key: 'themeSettings.defaultStroke', type: EDITOR_TYPES.COLOR },
          {
            label: '默认边框宽度',
            key: 'themeSettings.defaultStrokeWidth',
            type: EDITOR_TYPES.NUMBER,
            min: 0,
          },
          { label: '显示网格', key: 'canvasState.showGrid', type: EDITOR_TYPES.SWITCH },
          { label: '显示标尺', key: 'canvasState.showRulers', type: EDITOR_TYPES.SWITCH },
        ],
      },
    ],
    PROPERTY_SECTIONS.BASIC,
  )

// 节点通用属性
const commonProps = [
  {
    title: '布局',
    items: [
      { label: 'X 坐标', key: 'x', type: EDITOR_TYPES.NUMBER },
      { label: 'Y 坐标', key: 'y', type: EDITOR_TYPES.NUMBER },
      { label: '旋转', key: 'rotation', type: EDITOR_TYPES.NUMBER },
    ],
  },
  {
    title: '基础外观',
    items: [
      { label: '不透明度', key: 'opacity', type: EDITOR_TYPES.SLIDER, min: 0, max: 1, step: 0.01, defaultValue: 1 },
      { label: '可见性', key: 'properties.visible', type: EDITOR_TYPES.SWITCH },
      { label: '锁定', key: 'locked', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

// 引用模板的设备不能旋转。
const withoutRotation = (group) => ({
  ...group,
  items: group.items.filter(({ key }) => key !== 'rotation'),
})

const groupProps = [
  {
    title: '布局',
    items: [
      { label: 'X 坐标', key: 'x', type: EDITOR_TYPES.NUMBER },
      { label: 'Y 坐标', key: 'y', type: EDITOR_TYPES.NUMBER },
    ],
  },
  {
    title: '基础状态',
    items: [
      { label: '不透明度', key: 'opacity', type: EDITOR_TYPES.SLIDER, min: 0, max: 1, step: 0.01, defaultValue: 1 },
      { label: '可见性', key: 'properties.visible', type: EDITOR_TYPES.SWITCH },
      { label: '锁定', key: 'locked', type: EDITOR_TYPES.SWITCH },
    ],
  },
  {
    title: '填充与描边',
    items: [
      { label: '填充颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

export const getNodeConfig = (node) => {
  if (!node) return []

  const { properties = [] } = getComponentDefinition(node.component) ?? {}
  const componentProps = typeof properties === 'function' ? properties(node) : properties
  const layoutProps = node.component === TEMPLATE_COMPONENT ? commonProps.map(withoutRotation) : commonProps
  const config = withSection([...layoutProps, ...componentProps], PROPERTY_SECTIONS.BASIC)
  return hasBindableContent(node) ? [...config, createDataBindingGroup()] : config
}

export const getMultiNodeConfig = (nodes = []) => {
  const validNodes = nodes.filter(Boolean)
  if (!validNodes.length) return []

  const configs = validNodes.map((node) =>
    getNodeConfig(node).filter((group) => group.section === PROPERTY_SECTIONS.BASIC),
  )

  const commonItemSignatures = configs.reduce((signatureSet, groups, index) => {
    const groupSignatures = new Set(
      groups.flatMap((group) => group.items.map((item) => createItemSignature(item))),
    )

    if (index === 0) {
      return groupSignatures
    }

    return new Set([...signatureSet].filter((signature) => groupSignatures.has(signature)))
  }, new Set())

  return configs[0]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => commonItemSignatures.has(createItemSignature(item))),
    }))
    .filter((group) => group.items.length > 0)
}

export const getGroupConfig = () => {
  return withSection(groupProps, PROPERTY_SECTIONS.BASIC)
}
