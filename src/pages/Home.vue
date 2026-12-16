<script setup>
import { ref, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { rpc } from '../api.js'
import { savedGroups, rememberGroup } from '../store.js'

const route = useRoute(), router = useRouter()
const groups = savedGroups()
const mode = ref(route.query.code ? 'join' : groups.length ? 'saved' : 'join')
const form = reactive({ code: String(route.query.code || ''), name: '', pin: '', groupName: '' })
const busy = ref(false), error = ref('')

async function submit() {
  error.value = ''
  busy.value = true
  try {
    let r
    if (mode.value === 'create') {
      r = await rpc('create_group', { p_name: '동불', p_event: form.groupName, p_host_name: form.name, p_pin: form.pin })
      rememberGroup({ id: r.group_id, code: r.code, name: '동불' })
    } else {
      r = await rpc('join_group', { p_code: form.code, p_name: form.name, p_pin: form.pin })
      rememberGroup({ id: r.group_id, code: form.code.trim(), name: '' })
    }
    router.push(`/g/${r.group_id}`)
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
</script>

<template>
  <main class="page">
    <h1 class="hero" style="margin-top: 24px">동불</h1>
    <p class="lead">동인천불알모임. 점수판, 퀴즈 버저, 투표, 마피아, 뽑기를 각자 폰으로.</p>

    <van-tabs v-model:active="mode" type="card" style="margin: 0 -16px 16px">
      <van-tab v-if="groups.length" title="내 모임" name="saved" />
      <van-tab title="코드로 입장" name="join" />
      <van-tab title="처음 만들기" name="create" />
    </van-tabs>

    <van-cell-group v-if="mode === 'saved'" inset>
      <van-cell v-for="g in groups" :key="g.id" :title="g.name || '동불'" :label="`입장 코드 ${g.code}`" is-link :to="`/g/${g.id}`" />
    </van-cell-group>

    <form v-else @submit.prevent="submit">
      <van-cell-group inset>
        <van-field v-if="mode === 'create'" v-model="form.groupName" label="이번 모임" placeholder="예: 송년회" maxlength="20" />
        <van-field v-else v-model="form.code" label="입장 코드" type="digit" placeholder="숫자 5자리" maxlength="5" />
        <van-field v-model="form.name" label="내 이름" placeholder="친구들이 알아볼 이름" maxlength="10" />
        <van-field v-model="form.pin" label="비밀번호" type="digit" placeholder="숫자 4자리" maxlength="4" />
      </van-cell-group>
      <p class="sub" style="margin: 8px 4px 0">{{ mode === 'create' ? '한 번만 만들면 돼요. 다음 모임은 방장 도구에서 새로 열어요. ' : '' }}비밀번호는 폰이나 브라우저를 바꿔서 다시 들어올 때 써요.</p>
      <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
      <van-button type="primary" size="large" native-type="submit" :loading="busy" style="margin-top: 16px">{{ mode === 'create' ? '동불 만들기' : '입장하기' }}</van-button>
    </form>
  </main>
</template>
