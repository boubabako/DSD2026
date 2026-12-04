import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { reveal, tilt } from './directives'
import './assets/main.css'

createApp(App).directive('reveal', reveal).directive('tilt', tilt).use(router).mount('#app')
