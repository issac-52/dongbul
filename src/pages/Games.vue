<script setup>
import { inject, computed } from 'vue'
const g = inject('group')
// 모임 화면을 떠나지 않게 새 창으로 연다
const openSeotda = () => window.open('https://seotda-psi.vercel.app/', '_blank', 'noopener')
const mafiaOn = computed(() => !!g.mafia && g.mafia.status !== 'ended')
</script>

<template>
  <main class="page">
    <h1 class="page-title">게임</h1>
    <p class="lead">방장이 시작하면 각자 폰에 자기 화면이 떠요.</p>
    <van-cell-group inset>
      <van-cell title="마피아" label="사회자 없이 밤, 낮, 투표가 자동으로 넘어가요." icon="fire-o" is-link :to="`/g/${g.id}/mafia`" center>
        <template #value><van-tag v-if="mafiaOn" type="danger" round>진행 중</van-tag></template>
      </van-cell>
      <van-cell title="라이어 게임" label="한 명만 제시어를 몰라요. 말로 설명하고 라이어를 찾아요." icon="question-o" is-link :to="`/g/${g.id}/liar`" center>
        <template #value><van-tag v-if="g.liarOn" type="danger" round>진행 중</van-tag></template>
      </van-cell>
      <van-cell title="사진 퀴즈" label="사회자가 넣은 인물·캐릭터 사진이 한 장씩 떠요. 돌아가며 맞혀요." icon="photo-o" is-link :to="`/g/${g.id}/photo`" center>
        <template #value><van-tag v-if="g.photoOn" type="danger" round>열림</van-tag></template>
      </van-cell>
      <van-cell title="동시 퀴즈" label="모두 자기 폰에 답을 적고, 사회자가 공개하면 한 번에 열려요." icon="edit" is-link :to="`/g/${g.id}/quiz`" center>
        <template #value><van-tag v-if="g.quizOn" type="danger" round>열림</van-tag></template>
      </van-cell>
      <van-cell title="노래 퀴즈" label="사회자 폰에서 노래를 몇 초만 틀어요. 아는 사람이 먼저 버저를 눌러요." icon="music-o" is-link :to="`/g/${g.id}/song`" center>
        <template #value><van-tag v-if="g.songOn" type="danger" round>열림</van-tag></template>
      </van-cell>
    </van-cell-group>
    <p class="sub" style="margin: 10px 4px 0">한 명만 먼저 맞히는 퀴즈는 아래 탭의 "버저"를 쓰면 돼요.</p>

    <section class="section">
      <h2 class="section-title">혼자 하는 미니게임</h2>
      <van-cell-group inset>
        <van-cell title="섯다" label="방장이 만들고 있는 게임의 체험판이에요. 끝까지 깨면 선물이 있을지도?" icon="gem-o" is-link center role="link" @click="openSeotda">
          <template #value><van-tag plain type="primary" round>체험판</van-tag></template>
        </van-cell>
      </van-cell-group>
      <p class="sub" style="margin: 8px 4px 0">새 창으로 열려요. 모임 화면은 그대로 남아 있어요.</p>
    </section>
  </main>
</template>
