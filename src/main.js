import { createApp } from 'vue'
import App from './App.vue'
import { applyPlanFromUrl, syncPlanToUrl } from './state/shareUrl.js'
import './style.css'

// План из ссылки применяется до отрисовки: так все блоки сразу стартуют с ним
applyPlanFromUrl()
syncPlanToUrl()

createApp(App).mount('#app')
