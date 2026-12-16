<script setup>
import { inject, computed } from 'vue'
import { showToast } from 'vant'
import { copyText } from '../store.js'
import DrawResult from './DrawResult.vue'

const g = inject('group')
const link = computed(() => `${location.origin}${location.pathname}#/?code=${g.group.code}`)
const giftCount = computed(() => g.gifts.length)
const gameOn = computed(() => mafiaOn.value || g.liarOn || g.photoOn || g.quizOn)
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
      <van-grid :column-num="3" :border="false" clickable style="border-radius: 16px; overflow: hidden">
        <van-grid-item icon="medal-o" text="점수판" :to="`/g/${g.id}/scores`" />
        <van-grid-item icon="bell" text="퀴즈 버저" :to="`/g/${g.id}/buzzer`" :dot="g.buzzerOpen" />
        <van-grid-item icon="bar-chart-o" text="투표" :to="`/g/${g.id}/poll`" :dot="g.pollOpen" />
        <van-grid-item icon="fire-o" text="게임" :to="`/g/${g.id}/games`" :dot="gameOn" />
        <van-grid-item icon="aim" text="랜덤 뽑기" :to="`/g/${g.id}/draw`" />
        <van-grid-item icon="gift-o" text="선물" :to="`/g/${g.id}/gift`" :badge="giftCount || ''" />
      </van-grid>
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
