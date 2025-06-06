import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { setupGlobalComponents } from './components'

const app = createApp(App)

app.use(router)
setupGlobalComponents(app)

app.mount('#app')
