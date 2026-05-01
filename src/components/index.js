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
}
