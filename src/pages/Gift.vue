<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { rpc } from '../api.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { burst, party } from '../lib/fx.js'

const g = inject('group')
const form = reactive({ title: g.myGift?.title || '', hint: g.myGift?.hint || '' })
const busy = ref(false), error = ref(''), saved = ref(false)
const count = computed(() => g.members.filter(m => m.has_gift).length)
watch(() => g.myGift, v => { if (v && !form.title) { form.title = v.title; form.hint = v.hint || '' } })

// 어떤 상자를 열었는지는 이 폰에서만 기억한다(모임 회차별)
const openKey = () => `dongbul-opened-${g.event.id}`
const opened = reactive(new Set((() => { try { return JSON.parse(sessionStorage.getItem(openKey())) || [] } catch { return [] } })()))
const remember = () => { try { sessionStorage.setItem(openKey(), JSON.stringify([...opened])) } catch {} }
function openBox(id, ev) {
  sfx.open(); buzzPhone(50); burst(ev.currentTarget, 45)
  opened.add(id); remember()
}
function openAll() {
  const rest = g.gifts.filter(x => !opened.has(x.member_id))
  rest.forEach((x, i) => setTimeout(() => { sfx.pop(); opened.add(x.member_id); remember() }, i * 160))
  setTimeout(() => { sfx.tada(); party() }, rest.length * 160)
}

async function save() {
  error.value = ''; busy.value = true
  try {
    await rpc('set_gift', { p_group: g.id, p_title: form.title, p_hint: form.hint })
    await g.refresh()
    saved.value = true; sfx.pop(); setTimeout(() => (saved.value = false), 2000)
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
</script>

<template>
  <main class="page">
    <p class="lead" style="margin-top: 0">{{ g.event.gifts_revealed ? '선물이 공개됐어요.' : '가져올 선물을 적어 두세요. 방장이 공개하기 전까지는 나만 볼 수 있어요.' }}</p>

    <h2 class="section-title">내 선물</h2>
    <form @submit.prevent="save">
      <van-cell-group inset>
        <van-field v-model="form.title" label="선물" placeholder="예: 충전식 손난로" maxlength="40" />
        <van-field v-model="form.hint" label="힌트 (선택)" placeholder="예: 겨울에 주머니에 넣는 것" maxlength="60" />
      </van-cell-group>
      <p class="sub" style="margin: 8px 4px 0">선물 칸을 비우고 저장하면 등록이 지워져요.</p>
      <p v-if="error" class="err" role="alert" style="margin: 8px 4px 0">{{ error }}</p>
      <van-button type="primary" size="large" native-type="submit" :loading="busy" style="margin-top: 14px">{{ saved ? '저장했어요' : g.myGift ? '고쳐서 저장' : '선물 등록' }}</van-button>
    </form>

    <section class="section">
      <h2 class="section-title">모두의 선물 <span style="font-weight: 400">{{ count }}/{{ g.members.length }}명 등록</span></h2>
      <template v-if="g.gifts && g.gifts.length">
        <p class="sub" style="margin: 0 4px 10px">상자를 눌러서 열어 보세요.</p>
        <div class="gift-grid">
          <div v-for="(x, i) in g.gifts" :key="x.member_id" class="gift-slot">
            <div v-if="opened.has(x.member_id)" class="gift-card pop-in">
              <strong>{{ x.title }}</strong>
              <span v-if="x.hint" class="sub" style="font-size: 12.5px">{{ x.hint }}</span>
              <van-tag type="primary" round style="margin-top: 6px">{{ g.name(x.member_id) }}</van-tag>
            </div>
            <button v-else type="button" class="gift-box" :style="{ animationDelay: `${(i % 5) * 0.7}s`, '--hue': `${(i * 47) % 360}deg` }"
              :aria-label="`${i + 1}번 선물 상자 열기`" @click="openBox(x.member_id, $event)">
              <span class="lid"></span><span class="num">{{ i + 1 }}</span>
            </button>
          </div>
        </div>
        <van-button v-if="opened.size < g.gifts.length" block plain type="primary" style="margin-top: 14px" @click="openAll">모두 열기</van-button>
      </template>
      <div v-else-if="g.gifts" class="box"><p class="sub">등록된 선물이 없어요.</p></div>
      <div v-else class="box">
        <p>공개 전이에요. 누가 등록했는지만 보여요.</p>
        <p class="sub" style="margin-top: 6px">{{ g.members.filter(m => m.has_gift).map(m => m.name).join(', ') || '아직 아무도 등록하지 않았어요.' }}</p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.gift-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.gift-slot { aspect-ratio: 1; display: flex; }
.gift-box {
  position: relative; flex: 1; border: 0; border-radius: 14px; cursor: pointer; color: #fff; font-size: 22px; font-weight: 800;
  background: var(--brand); filter: hue-rotate(var(--hue)); animation: wiggle 3.5s ease-in-out infinite; transform-origin: 50% 90%;
  box-shadow: inset 0 -8px 0 rgba(0, 0, 0, 0.12);
}
/* 리본 */
.gift-box::before, .gift-box::after { content: ''; position: absolute; background: rgba(255, 255, 255, 0.55); }
.gift-box::before { left: 50%; top: 0; bottom: 0; width: 14px; margin-left: -7px; }
.gift-box::after { top: 34%; left: 0; right: 0; height: 14px; }
.gift-box .lid { position: absolute; left: -4px; right: -4px; top: -4px; height: 26%; border-radius: 10px; background: inherit; box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.14); }
.gift-box .num { position: relative; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; background: #fff; color: var(--brand); font-size: 16px; }
.gift-box:active { transform: scale(0.94); }
.gift-box:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
.gift-card { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 8px; text-align: center; border-radius: 14px; background: var(--surface); box-shadow: inset 0 0 0 2px var(--brand); font-size: 14.5px; line-height: 1.3; }
</style>
