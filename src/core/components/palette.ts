import type { BoardNode } from '../types.ts'
import { builtInComponents } from './registry.ts'
import type { PaletteElement } from './types.ts'

/** 素材面板的内置条目，顺序与定义顺序一致。 */
export const getBuiltInElements = (): PaletteElement[] =>
  builtInComponents.flatMap(({ component, elements = [] }) =>
    elements.map((element) => ({ ...element, component })),
  )

/** 图片清单中的一条，由 scripts/generate-elements.js 生成。 */
export interface ImageManifestItem {
  id: string
  name: string
  category: string
  component: string
  url: string
  width: number
  height: number
}

export const toImageElement = ({
  id,
  name,
  category,
  component,
  url,
  width,
  height,
}: ImageManifestItem): PaletteElement => ({
  id,
  name,
  category,
  component,
  icon: url,
  props: { url, width, height },
})

/** 用素材新建图元。分类、图标等只供素材面板使用，不带到图元上。 */
export const createNodeFromElement = (
  { name, component, props }: PaletteElement,
  id: string,
): BoardNode => ({
  ...structuredClone(props),
  id,
  name,
  component,
  x: 0,
  y: 0,
  rotation: 0,
  opacity: 1,
  scaleX: 1,
  scaleY: 1,
  locked: false,
  properties: { visible: true },
})
