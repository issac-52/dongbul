<script setup>
// TV에 연결한 노트북에서 여는 큰 화면. 입장 코드만으로 관전용으로 들어온다.
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { rpc } from '../api.js'
import TVBoard from './TVBoard.vue'

const route = useRoute(), router = useRouter()
const code = ref(String(route.query.code ?? '')), groupId = ref(''), error = ref(''), busy = ref(false)
async function join() {
  error.value = ''; busy.value = true
  try {
    const r = await rpc('tv_join', { p_code: code.value })
    groupId.value = r.group_id
    router.replace({ path: '/tv', query: { code: code.value.trim() } })
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
onMounted(() => { if (code.value) join() })
</script>

<template>
  <TVBoard v-if="groupId" :id="groupId" />
  <main v-else class="page">
    <h1 class="hero">TV 화면</h1>
    <p class="lead">TV에 연결한 기기에서 여는 화면이에요. 입장 코드만 넣으면 돼요.</p>
    <form @submit.prevent="join">
      <van-cell-group inset>
        <van-field v-model="code" label="입장 코드" type="digit" maxlength="5" placeholder="숫자 5자리" />
      </van-cell-group>
      <p v-if="error" class="err" role="alert" style="margin: 8px 4px 0">{{ error }}</p>
      <van-button type="primary" size="large" native-type="submit" :loading="busy" :disabled="code.trim().length < 5" style="margin-top: 14px">TV 화면 열기</van-button>
    </form>
  </main>
</template>
