import { readonly, ref } from 'vue'

/** 是否全屏以浏览器为准：按 Esc 等方式退出时不会经过页面上的按钮。 */
export const createFullscreen = (target: Document = document) => {
  const isActive = () => Boolean(target.fullscreenElement)
  const isFullscreen = ref(isActive())
  const sync = () => {
    isFullscreen.value = isActive()
  }
  target.addEventListener('fullscreenchange', sync)

  return {
    isFullscreen: readonly(isFullscreen),
    /** 浏览器不允许进入全屏时抛出错误。 */
    toggle: async () => {
      if (isActive()) await target.exitFullscreen()
      else await target.documentElement.requestFullscreen()
    },
    dispose: () => target.removeEventListener('fullscreenchange', sync),
  }
}
