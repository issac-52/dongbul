<script setup>
import { inject, computed } from 'vue'
const g = inject('group')
// 모임 화면을 떠나지 않게 새 창으로 연다
const open = url => window.open(url, '_blank', 'noopener')
// 방장이 만든 게임 체험판과 사이트. 늘리려면 여기에 한 줄 추가하면 된다.
const minis = [
  { title: '섯다', desc: '방장이 만들고 있는 게임이에요. 끝까지 깨면 선물이 있을지도?', icon: 'gem-o', tone: 'b6', tag: '체험판', url: 'https://seotda-psi.vercel.app/' },
  { title: '강화디펜스', desc: '무기를 강화해서 몰려오는 적을 막아요. 방장이 만든 또 다른 게임이에요.', icon: 'shield-o', tone: 'b4', tag: '체험판', url: 'https://smith-and-hold.vercel.app/' },
  { title: '오늘의 가챠', desc: '게임은 아니고, 오늘의 뽑기 운을 알려 줘요. 뽑기 전에 한 번 보고 가요.', icon: 'star-o', tone: 'b5', tag: '운세', url: 'https://today-gatch.vercel.app/' },
]
const mafiaOn = computed(() => !!g.mafia && g.mafia.status !== 'ended')
const games = computed(() => [
  { path: 'mafia', title: '마피아', desc: '사회자 없이 밤, 낮, 투표가 자동으로 넘어가요.', icon: 'fire-o', tone: '', on: mafiaOn.value, tag: '진행 중' },
  { path: 'liar', title: '라이어 게임', desc: '한 명만 제시어를 몰라요. 말로 설명하고 라이어를 찾아요.', icon: 'question-o', tone: 'b5', on: g.liarOn, tag: '진행 중' },
  { path: 'photo', title: '사진 퀴즈', desc: '인물·캐릭터 사진이 한 장씩 떠요. 돌아가며 맞혀요.', icon: 'photo-o', tone: 'b2', on: g.photoOn, tag: '열림' },
  { path: 'quiz', title: '동시 퀴즈', desc: '모두 답을 적고, 사회자가 누르면 한 번에 공개돼요.', icon: 'edit', tone: 'b3', on: g.quizOn, tag: '열림' },
  { path: 'song', title: '노래 퀴즈', desc: '노래를 몇 초만 틀어요. 아는 사람이 먼저 버저를 눌러요.', icon: 'music-o', tone: 'b4', on: g.songOn, tag: '열림' },
])
</script>

<template>
  <main class="page">
    <h1 class="page-title">게임</h1>
    <p class="lead">방장이 시작하면 각자 폰에 자기 화면이 떠요.</p>
    <RouterLink v-for="x in games" :key="x.path" :to="`/g/${g.id}/${x.path}`" class="tile">
      <span class="bubble" :class="x.tone" aria-hidden="true"><van-icon :name="x.icon" /></span>
      <span class="t-body">
        <span class="t-title">{{ x.title }}<van-tag v-if="x.on" type="danger" round>{{ x.tag }}</van-tag></span>
        <span class="t-desc" style="display: block">{{ x.desc }}</span>
      </span>
      <van-icon name="arrow" class="t-arrow" aria-hidden="true" />
    </RouterLink>
    <p class="sub" style="margin: 12px 4px 0">한 명만 먼저 맞히는 퀴즈는 아래 탭의 "버저"를 쓰면 돼요.</p>

    <section class="section">
      <h2 class="section-title">방장이 만든 것들</h2>
      <button v-for="x in minis" :key="x.url" type="button" class="tile" role="link" @click="open(x.url)">
        <span class="bubble" :class="x.tone" aria-hidden="true"><van-icon :name="x.icon" /></span>
        <span class="t-body">
          <span class="t-title">{{ x.title }}<van-tag plain type="primary" round>{{ x.tag }}</van-tag></span>
          <span class="t-desc" style="display: block">{{ x.desc }}</span>
        </span>
        <van-icon name="arrow" class="t-arrow" aria-hidden="true" />
      </button>
      <p class="sub" style="margin: 8px 4px 0">새 창으로 열려요. 모임 화면은 그대로 남아 있어요.</p>
    </section>
  </main>
</template>
