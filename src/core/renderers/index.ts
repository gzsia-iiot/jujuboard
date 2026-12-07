import { registerNodeRenderer } from '../Node.ts'
import { circleRenderer, rectRenderer, starRenderer, textRenderer } from './basic.ts'
import { arrowRenderer, lineRenderer, polylineRenderer } from './connectors.ts'
import { buttonRenderer, statusLightRenderer, tagsRenderer } from './data.ts'
import { imageRenderer } from './images.ts'
import { pipelineRenderer } from './pipeline.ts'
import { timeRenderer } from './time.ts'

let unregisterBuiltIns: (() => void) | null = null

export const registerBuiltInNodeRenderers = () => {
  if (unregisterBuiltIns) return unregisterBuiltIns

  const registrations = [
    ['konva-rect', rectRenderer],
    ['konva-circle', circleRenderer],
    ['konva-star', starRenderer],
    ['arc-text', textRenderer],
    ['arc-line', lineRenderer],
    ['arc-polyline', polylineRenderer],
    ['arc-arrow', arrowRenderer],
    ['arc-custom-image', imageRenderer],
    ['arc-image', imageRenderer],
    ['arc-svg', imageRenderer],
    ['arc-tags', tagsRenderer],
    ['arc-status-light', statusLightRenderer],
    ['arc-button', buttonRenderer],
    ['arc-time', timeRenderer],
    ['arc-pipeline', pipelineRenderer],
  ] as const
  const unregister = registrations.map(([component, renderer]) =>
    registerNodeRenderer(component, renderer),
  )

  unregisterBuiltIns = () => {
    unregister.reverse().forEach((dispose) => dispose())
    unregisterBuiltIns = null
  }
  return unregisterBuiltIns
}
