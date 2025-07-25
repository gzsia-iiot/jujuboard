// import "echarts";
// import ECharts from "vue-echarts";

import ArcoVue from '@arco-design/web-vue'
import ArcoVueIcon from '@arco-design/web-vue/es/icon'

import VueKonva from 'vue-konva'
import ArcImage from '@/views/editor/components/ArcImage.vue'

export const setupGlobalComponents = (app) => {
  app.use(ArcoVue, {
    componentPrefix: 'ar',
  })
  app.use(ArcoVueIcon)
  app.use(VueKonva, {
    prefix: 'Konva',
  })
  app.component('ArcImage', ArcImage)
}
