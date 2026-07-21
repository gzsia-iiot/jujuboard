// import "echarts";
// import ECharts from "vue-echarts";

import ArcoVue from '@arco-design/web-vue'
import ArcoVueIcon from '@arco-design/web-vue/es/icon'

import VueKonva from 'vue-konva'
import ArcImage from '@/elements/ArcImage.vue'
import ArcSvg from '@/elements/ArcSvg.vue'
import ArcLine from '@/elements/ArcLine.vue'
import ArcArrow from '@/elements/ArcArrow.vue'
import ArcPolyline from '@/elements/ArcPolyline.vue'
import ArcTags from '@/elements/ArcTags.vue'
import ArcStatusLight from '@/elements/ArcStatusLight.vue'
import ArcButton from '@/elements/ArcButton.vue'
import ArcNumericInput from '@/elements/ArcNumericInput.vue'
import ArcIframe from '@/elements/ArcIframe.vue'
import ArcModalIframe from '@/elements/ArcModalIframe.vue'
import ArcTime from '@/elements/ArcTime.vue'
import ArcText from '@/elements/ArcText.vue'
import ArcPipeline from '@/elements/ArcPipeline.vue'
import ArcCustomImage from '@/elements/ArcCustomImage.vue'

export const setupGlobalComponents = (app) => {
  app.use(ArcoVue, {
    componentPrefix: 'ar',
  })
  app.use(ArcoVueIcon)
  app.use(VueKonva, {
    prefix: 'Konva',
  })
  app.component('ArcImage', ArcImage)
  app.component('ArcSvg', ArcSvg)
  app.component('ArcLine', ArcLine)
  app.component('ArcArrow', ArcArrow)
  app.component('ArcPolyline', ArcPolyline)
  app.component('ArcTags', ArcTags)
  app.component('ArcStatusLight', ArcStatusLight)
  app.component('ArcButton', ArcButton)
  app.component('ArcNumericInput', ArcNumericInput)
  app.component('ArcIframe', ArcIframe)
  app.component('ArcModalIframe', ArcModalIframe)
  app.component('ArcTime', ArcTime)
  app.component('ArcText', ArcText)
  app.component('ArcPipeline', ArcPipeline)
  app.component('ArcCustomImage', ArcCustomImage)
}
