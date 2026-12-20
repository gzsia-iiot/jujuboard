import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { setupStore } from './store'
import { createRemoteScreenRepository } from './runtime/remoteScreenRepository'
import { setScreenRepository } from './runtime/screenRepository'

// 没有配置时保存在当前浏览器中。配置后即使请求失败也不改用浏览器，否则用户会以为已经保存到后端。
const screensUrl = import.meta.env.VITE_SCREENS_URL?.trim()
if (screensUrl) setScreenRepository(createRemoteScreenRepository({ url: screensUrl }))

const app = createApp(App)

app.use(router)
setupStore(app)

app.mount('#app')
