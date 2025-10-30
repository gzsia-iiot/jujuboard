import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { setupGlobalComponents } from './components'
import { setupStore } from './store'

const app = createApp(App)

app.use(router)
setupStore(app)
setupGlobalComponents(app)

app.mount('#app')
