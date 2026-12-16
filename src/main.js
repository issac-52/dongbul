import { createApp } from 'vue'
import Vant, { Locale } from 'vant'
import koKR from 'vant/es/locale/lang/ko-KR'
import 'vant/lib/index.css'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import App from './App.vue'
import router from './router.js'
import './style.css'

Locale.use('ko-KR', koKR)
createApp(App).use(Vant).use(router).mount('#app')
