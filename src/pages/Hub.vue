<script setup>
import { inject, computed } from 'vue'
import { showToast } from 'vant'
import { copyText } from '../store.js'
import DrawResult from './DrawResult.vue'

const g = inject('group')
const link = computed(() => `${location.origin}${location.pathname}#/?code=${g.group.code}`)
const giftCount = computed(() => g.gifts.length)
const menu = computed(() => [
  { path: 'scores', text: '점수판', icon: 'medal-o', tone: 'b4' },
  { path: 'buzzer', text: '퀴즈 버저', icon: 'bell', tone: '', dot: g.buzzerOpen },
  { path: 'poll', text: '투표', icon: 'bar-chart-o', tone: 'b2', dot: g.pollOpen },
  { path: 'games', text: '게임', icon: 'fire-o', tone: 'b5', dot: gameOn.value },
  { path: 'draw', text: '랜덤 뽑기', icon: 'aim', tone: 'b3' },
  { path: 'gift', text: '선물', icon: 'gift-o', tone: 'b6', count: giftCount.value },
])
const gameOn = computed(() => mafiaOn.value || g.liarOn || g.photoOn || g.quizOn || g.songOn)
const top = computed(() => g.members.map(m => ({ ...m, total: g.score(m.id) })).filter(m => m.total !== 0).sort((a, b) => b.total - a.total).slice(0, 3))
const mafiaOn = computed(() => !!g.mafia && g.mafia.status !== 'ended')
async function share() {
  // 주소만 넘긴다. 붙여 넣었을 때 다른 글자가 섞이지 않게.
  if (navigator.share) { try { await navigator.share({ url: link.value }); return } catch {} }
  showToast((await copyText(link.value)) ? '초대 링크를 복사했어요' : '복사하지 못했어요')
}
</script>

<template>
  <main class="page">
    <p class="sub">{{ g.me.name }}, 어서 와</p>
    <h1 class="hero">{{ g.event.name }}</h1>
    <p class="lead">{{ g.members.length }}명이 들어와 있어요.</p>

    <div v-if="g.event.ended_at && top.length" class="banner pop-in" style="margin-bottom: 12px">우승 {{ top[0].name }} {{ top[0].total }}점</div>

    <div class="box">
      <div class="people">
        <div v-for="m in g.members" :key="m.id" class="person" :class="{ me: m.id === g.me.id }">
          <div class="avatar" aria-hidden="true">{{ m.name.slice(0, 1) }}</div>
          <div class="nm">{{ m.name }}</div>
          <div class="mark">{{ m.id === g.group.host_member_id ? '방장' : '' }}</div>
        </div>
      </div>
      <van-button plain type="primary" block icon="share-o" style="margin-top: 8px" @click="share">친구 초대 링크 보내기</van-button>
    </div>

    <section class="section">
      <nav class="tiles" aria-label="메뉴">
        <RouterLink v-for="x in menu" :key="x.path" :to="`/g/${g.id}/${x.path}`" class="tile">
          <span class="bubble" :class="x.tone" aria-hidden="true"><van-icon :name="x.icon" /></span>
          {{ x.text }}
          <span v-if="x.dot" class="dot" role="status" aria-label="진행 중"></span>
          <span v-if="x.count" class="count num">{{ x.count }}</span>
        </RouterLink>
      </nav>
    </section>

    <section v-if="top.length" class="section">
      <h2 class="section-title">지금 순위</h2>
      <van-cell-group inset>
        <van-cell v-for="(m, i) in top" :key="m.id" :title="`${i + 1}위 ${m.name}`" :value="`${m.total}점`" :to="`/g/${g.id}/scores`" />
      </van-cell-group>
    </section>

    <section v-if="g.draws.length" class="section">
      <h2 class="section-title">방금 뽑은 것</h2>
      <div class="box">
        <div class="row"><strong class="grow">{{ g.draws[0].title }}</strong><span class="sub">{{ g.name(g.draws[0].member_id) }}</span></div>
        <DrawResult :result="g.draws[0].result" />
      </div>
    </section>

    <section v-if="g.me.is_host" class="section">
      <van-cell-group inset>
        <van-cell title="방장 도구" label="점수 권한, 멤버 넣기, 모임 끝내기, 다음 모임" icon="setting-o" is-link :to="`/g/${g.id}/host`" />
      </van-cell-group>
    </section>
  </main>
</template>
