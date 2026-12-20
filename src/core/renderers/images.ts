import Konva from 'konva'
import type { NodeRenderer } from '../Node.ts'
import type { BoardNode } from '../types.ts'
import { updateAbnormalOutline } from './bindingStatus.ts'
import { getRootConfig, getSidePorts, toNumber, toText } from './utils.ts'

const PLACEHOLDER_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f5f9"/><path d="M30 35 H70 V65 H30 Z" fill="none" stroke="#94a3b8" stroke-width="4"/><path d="M35 60 L50 45 L60 55 L70 45 V65 H30 V60 Z" fill="#94a3b8"/></svg>`,
)}`

/** url 为 null 表示还没有请求过图片。 */
type ImageState = { url: string | null; destroyed: boolean }
const imageStates = new WeakMap<Konva.Image, ImageState>()

type ImageUrlReader = (schema: BoardNode) => string

const showImage = (node: Konva.Image, image: HTMLImageElement | undefined) => {
  node.image(image)
  node.clearCache()
  node.getLayer()?.batchDraw()
}

const requestImage = (node: Konva.Image, requestedUrl: string, src: string) => {
  const isCurrent = () => {
    const state = imageStates.get(node)
    return Boolean(state && !state.destroyed && state.url === requestedUrl)
  }
  const image = new Image()
  image.onload = () => {
    if (isCurrent()) showImage(node, image)
  }
  image.onerror = () => {
    if (!isCurrent()) return
    // 不能保留上一张图，它代表的是另一个状态。
    showImage(node, undefined)
    if (src !== PLACEHOLDER_URL) requestImage(node, requestedUrl, PLACEHOLDER_URL)
  }
  image.src = src
}

const loadImage = (node: Konva.Image, url: string) => {
  const state = imageStates.get(node)
  if (!state || state.url === url) return
  state.url = url

  if (typeof Image === 'undefined') {
    node.image(undefined)
    return
  }
  requestImage(node, url, url || PLACEHOLDER_URL)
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
  imageStates.set(node, { url: null, destroyed: false })
  return node
}

const updateImageNode = (node: Konva.Image, schema: BoardNode, url: string) => {
  node.size({
    width: toNumber(schema.width, 100, 1),
    height: toNumber(schema.height, 100, 1),
  })
  updateAbnormalOutline(node, schema, toText(schema.stroke), toNumber(schema.strokeWidth, 0, 0))
  loadImage(node, url)
}

const createImageRenderer = (getUrl: ImageUrlReader): NodeRenderer => ({
  create: createImageNode,
  getPorts: getSidePorts,
  mount: (node, schema) => updateImageNode(node as Konva.Image, schema, getUrl(schema)),
  update: (node, _props, schema) => updateImageNode(node as Konva.Image, schema, getUrl(schema)),
  destroy: (node) => {
    const state = imageStates.get(node as Konva.Image)
    if (state) state.destroyed = true
    imageStates.delete(node as Konva.Image)
  },
})

export const imageRenderer = createImageRenderer((schema) => toText(schema.url))
export const customImageRenderer = createImageRenderer(
  (schema) => toText(schema.imageUrl),
)
