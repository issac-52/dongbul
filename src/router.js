import { createRouter, createWebHashHistory } from 'vue-router'
import Home from './pages/Home.vue'
import Group from './pages/Group.vue'
import Hub from './pages/Hub.vue'

// 주소에 #을 쓰는 방식이라 어떤 정적 호스팅에서도 새로고침이 깨지지 않는다.
export default createRouter({
  history: createWebHashHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', component: Home },
    { path: '/tv', component: () => import('./pages/TV.vue') },
    {
      path: '/g/:id', component: Group, props: true,
      children: [
        { path: '', component: Hub },
        { path: 'scores', component: () => import('./pages/Scores.vue') },
        { path: 'buzzer', component: () => import('./pages/Buzzer.vue') },
        { path: 'poll', component: () => import('./pages/Poll.vue') },
        { path: 'gift', component: () => import('./pages/Gift.vue') },
        { path: 'draw', component: () => import('./pages/Draw.vue') },
        { path: 'games', component: () => import('./pages/Games.vue') },
        { path: 'mafia', component: () => import('./pages/Mafia.vue') },
        { path: 'liar', component: () => import('./pages/Liar.vue') },
        { path: 'photo', component: () => import('./pages/PhotoQuiz.vue') },
        { path: 'quiz', component: () => import('./pages/Quiz.vue') },
        { path: 'song', component: () => import('./pages/Song.vue') },
        { path: 'host', component: () => import('./pages/Host.vue') },
      ],
    },
  ],
})
