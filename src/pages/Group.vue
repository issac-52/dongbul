<script setup>
import { provide, computed, watch, onMounted, onUnmounted } from 'vue'
import { showNotify } from 'vant'
import { sfx, soundOn, toggleSound, unlock } from '../lib/sfx.js'
import { party } from '../lib/fx.js'
import { josa } from '../lib/josa.js'
import { useRoute, useRouter } from 'vue-router'
import { createGroupStore, usePoll, rememberGroup, forgetGroup } from '../store.js'

const props = defineProps({ id: String })
const route = useRoute(), router = useRouter()
const store = createGroupStore(props.id)
provide('group', store)
usePoll(async () => {
  await store.refresh()
  rememberGroup({ id: store.group.id, code: store.group.code, name: store.group.name })
}, 4000)

const base = computed(() => `/g/${props.id}`)
const TITLES = { scores: '점수판', buzzer: '퀴즈 버저', poll: '투표', gift: '선물', draw: '랜덤 뽑기', games: '게임', mafia: '마피아', liar: '라이어 게임', photo: '사진 퀴즈', quiz: '동시 퀴즈', song: '노래 퀴즈', host: '방장 도구' }
const GAMES = ['mafia', 'liar', 'photo', 'quiz', 'song']
const sub = computed(() => route.path.slice(base.value.length).replace(/^\//, ''))
const title = computed(() => TITLES[sub.value] || store.group?.name || '')
// 아래 탭에 없는 화면에서는 뒤로 가기가 홈으로 간다
const deep = computed(() => ['poll', 'gift', 'host', ...GAMES].includes(sub.value))
// 처음부터 멤버가 아니거나, 쓰는 도중에 방장이 내보낸 경우
const notMember = computed(() => /멤버가 아니/.test(store.error))
const back = () => router.push(GAMES.includes(sub.value) ? `${base.value}/games` : deep.value ? base.value : '/')
const mafiaOn = computed(() => !!store.mafia && store.mafia.status !== 'ended')

onMounted(() => document.addEventListener('pointerdown', unlock, { passive: true }))
onUnmounted(() => document.removeEventListener('pointerdown', unlock))

// 다른 화면을 보고 있어도 누가 뭘 열었는지 알려 준다. 알림을 누르면 그 화면으로 간다.
function announce(message, to, sound = 'ready') {
  if (sub.value === to) return
  sfx[sound]()
  showNotify({ type: 'primary', message, duration: 3500, onClick: () => router.push(`${base.value}/${to}`) })
}
watch(() => store.buzzerOpen, (v, old) => { if (v && old === false && seen) announce('버저가 열렸어요. 눌러서 이동', 'buzzer') })
watch(() => store.pollOpen, (v, old) => { if (v && old === false && seen) announce('새 투표가 열렸어요. 눌러서 이동', 'poll') })
watch(() => store.mafia?.id, (v, old) => { if (v && old !== v && store.loaded && seen) announce('마피아가 시작됐어요. 눌러서 이동', 'mafia', 'night') })
watch(() => store.draws[0]?.id, (v, old) => {
  if (v && seen && v !== old && store.draws[0].member_id !== store.me.id) announce(`${store.name(store.draws[0].member_id)}: ${store.draws[0].title} 결과가 나왔어요`, 'draw', 'pop')
})
watch(() => store.event?.ended_at, (v, old) => {
  if (v && !old && seen) { sfx.tada(); party(); showNotify({ type: 'primary', message: `${josa(store.event.name, '이/가')} 끝났어요. 눌러서 최종 순위 보기`, duration: 5000, onClick: () => router.push(`${base.value}/scores`) }) }
})
watch(() => store.gifts.filter(x => x.opened).length, (v, old) => { if (seen && v > old) announce('선물 상자가 열렸어요. 눌러서 보기', 'gift', 'open') })
watch(() => store.liarOn, (v, old) => { if (v && old === false && seen) announce('라이어 게임이 시작됐어요. 눌러서 이동', 'liar') })
watch(() => store.photoOn, (v, old) => { if (v && old === false && seen) announce('사진 퀴즈가 열렸어요. 눌러서 이동', 'photo') })
watch(() => store.quizOn, (v, old) => { if (v && old === false && seen) announce('동시 퀴즈가 열렸어요. 눌러서 이동', 'quiz') })
watch(() => store.songOn, (v, old) => { if (v && old === false && seen) announce('노래 퀴즈가 열렸어요. 눌러서 이동', 'song') })
let seen = false
watch(() => store.loaded, v => { if (v) setTimeout(() => (seen = true), 0) })
</script>

<template>
  <div>
    <van-nav-bar :title="title" left-arrow fixed placeholder safe-area-inset-top @click-left="back">
      <template #right>
        <span v-if="store.group" class="sub num">코드 {{ store.group.code }}</span>
        <button type="button" class="sound-btn" :class="{ off: !soundOn }" :aria-pressed="soundOn" :aria-label="soundOn ? '소리 끄기' : '소리 켜기'" @click.stop="toggleSound">
          <van-icon :name="soundOn ? 'volume' : 'volume-o'" size="20" />
        </button>
      </template>
    </van-nav-bar>

    <main v-if="notMember" class="page stack">
      <van-empty description="이 기기는 지금 이 모임의 멤버가 아니에요." />
      <van-button type="primary" size="large" to="/" @click="forgetGroup(id)">코드로 입장하기</van-button>
    </main>
    <main v-else-if="!store.loaded" class="page center">
      <p v-if="store.error" class="err" role="alert">{{ store.error }}</p>
      <van-loading v-else style="margin-top: 40px" />
    </main>
    <template v-else>
      <van-notice-bar v-if="store.event.ended_at" left-icon="flag-o" :scrollable="false" wrapable>
        {{ store.event.name }}: 끝난 모임이에요. {{ store.me.is_host ? '방장인 나만 기록을 고칠 수 있어요.' : '기록만 볼 수 있어요.' }}
      </van-notice-bar>
      <router-view />
    </template>

    <van-tabbar v-if="store.loaded && !deep && !notMember" route placeholder safe-area-inset-bottom>
      <van-tabbar-item :to="base" icon="wap-home-o" replace>홈</van-tabbar-item>
      <van-tabbar-item :to="`${base}/scores`" icon="medal-o" replace>점수</van-tabbar-item>
      <van-tabbar-item :to="`${base}/buzzer`" icon="bell" replace :dot="store.buzzerOpen">버저</van-tabbar-item>
      <van-tabbar-item :to="`${base}/games`" icon="fire-o" replace :dot="mafiaOn || store.liarOn || store.photoOn || store.quizOn || store.songOn">게임</van-tabbar-item>
      <van-tabbar-item :to="`${base}/draw`" icon="aim" replace>뽑기</van-tabbar-item>
    </van-tabbar>
  </div>
</template>
