<script setup>
import { configured } from './api.js'
</script>

<template>
  <main v-if="!configured" class="page">
    <h1 class="hero">동불</h1>
    <div class="box">
      <h2>Supabase 연결이 필요해요</h2>
      <p class="sub">프로젝트 폴더에 <code>.env</code> 파일을 만들고 <code>VITE_SUPABASE_URL</code>과 <code>VITE_SUPABASE_ANON_KEY</code>를 넣은 뒤 다시 빌드해 주세요. 자세한 순서는 README에 있어요.</p>
    </div>
  </main>
  <router-view v-else />
</template>
