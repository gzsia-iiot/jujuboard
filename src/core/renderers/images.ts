import Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { getRootConfig, toNumber, toText } from './utils.ts'

const PLACEHOLDER_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f5f9"/><path d="M30 35 H70 V65 H30 Z" fill="none" stroke="#94a3b8" stroke-width="4"/><path d="M35 60 L50 45 L60 55 L70 45 V65 H30 V60 Z" fill="#94a3b8"/></svg>`,
)}`

type ImageState = { url: string; destroyed: boolean }
const imageStates = new WeakMap<Konva.Image, ImageState>()

const getImageUrl = (schema: BoardNode) => {
  if (schema.component === 'arc-custom-image') return toText(schema.imageUrl) || PLACEHOLDER_URL
  if (schema.component === 'arc-svg') return toText(schema.svgUrl) || toText(schema.url)
  return toText(schema.url)
}

const loadImage = (node: Konva.Image, url: string) => {
  const state = imageStates.get(node)
  if (!state || state.url === url) return
  state.url = url

  if (!url || typeof Image === 'undefined') {
    node.image(undefined)
    return
  }

  const image = new Image()
  image.onload = () => {
    const current = imageStates.get(node)
    if (!current || current.destroyed || current.url !== url) return
    node.image(image)
    node.clearCache()
    node.getLayer()?.batchDraw()
  }
  image.src = url
}

const createImageNode = (schema: BoardNode) => {
  const node = new Konva.Image({
    image: undefined,
    ...getRootConfig(
      schema,
      toNumber(schema.width, 100, 1),
      toNumber(schema.height, 100, 1),
    ),
  })
  imageStates.set(node, { url: '', destroyed: false })
  return node
}

const updateImageNode = (node: Konva.Image, schema: BoardNode) => {
  node.size({
    width: toNumber(schema.width, 100, 1),
    height: toNumber(schema.height, 100, 1),
  })
  loadImage(node, getImageUrl(schema))
}

export const imageRenderer: NodeRenderer = {
  create: createImageNode,
  mount: (node, schema) => updateImageNode(node as Konva.Image, schema),
  update: (node, _props, schema) => updateImageNode(node as Konva.Image, schema),
  destroy: (node) => {
    const state = imageStates.get(node as Konva.Image)
    if (state) state.destroyed = true
    imageStates.delete(node as Konva.Image)
  },
}
