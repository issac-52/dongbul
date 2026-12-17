<script setup>
import { inject, reactive, ref, computed, watch, onMounted } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { burst, party } from '../lib/fx.js'
import { shrinkImage } from '../lib/image.js'

const g = inject('group')
usePoll(() => g.refresh(), 1500)        // 방장이 상자를 열면 바로 보이도록 이 화면에서는 자주 읽는다

const form = reactive({ title: '', hint: '', photo: '' })
const busy = ref(false), error = ref(''), fileInput = ref(null)
const mine = computed(() => g.gifts.filter(x => x.mine))
const closedCount = computed(() => g.gifts.filter(x => !x.opened).length)
// 상자 번호는 등록 순서를 숨기려고 서버가 섞어 준 순서대로 매긴다
const boxes = computed(() => g.gifts.map((x, i) => ({ ...x, no: i + 1 })))

async function pickPhoto(ev) {
  const file = ev.target.files?.[0]
  ev.target.value = ''
  if (!file) return
  try { form.photo = await shrinkImage(file) } catch { showToast('이 사진은 쓸 수 없어요. 다른 사진을 골라 주세요.') }
}
async function add() {
  error.value = ''; busy.value = true
  try {
    await rpc('gift_add', { p_group: g.id, p_title: form.title, p_hint: form.hint, p_photo: form.photo || null })
    form.title = ''; form.hint = ''; form.photo = ''
    await g.refresh(); sfx.pop(); showToast('선물을 넣었어요')
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
async function remove(x) {
  try { await showConfirmDialog({ title: '선물 빼기', message: `"${x.title}"을(를) 뺄까요?`, confirmButtonText: '빼기', cancelButtonText: '취소' }) } catch { return }
  try { await rpc('gift_delete', { p_gift: x.id }); await g.refresh() } catch (e) { showToast(e.message) }
}

// 사진은 목록에 실려 오지 않아서 필요할 때 한 장씩 읽어 둔다
const photos = reactive({})
async function loadPhoto(id) {
  if (photos[id] === undefined) {
    photos[id] = ''
    try { photos[id] = (await rpc('gift_photo', { p_gift: id })) || '' } catch { delete photos[id] }
  }
  return photos[id]
}
const viewer = ref(null)
const boxEls = {}
const show = async x => { const src = await loadPhoto(x.id); if (src) viewer.value = { src, title: x.title, name: g.name(x.member_id) } }

// 방장이 누르면 서버에서 열리고, 모두의 폰에서 같은 순간에 상자가 터진다
async function tapBox(x) {
  if (!g.me.is_host) return showToast('선물 상자는 방장이 열어요')
  try { await rpc('gift_open', { p_gift: x.id }); await g.refresh() } catch (e) { showToast(e.message) }
}
let known = null
watch(() => g.gifts.filter(x => x.opened).map(x => x.id).join(), async () => {
  const opened = g.gifts.filter(x => x.opened)
  const fresh = known ? opened.filter(x => !known.has(x.id)) : []
  known = new Set(opened.map(x => x.id))
  for (const x of opened) if (x.has_photo) loadPhoto(x.id)
  for (const x of fresh) {
    sfx.open(); buzzPhone(50); burst(boxEls[x.id], 45)
    if (x.has_photo) { const src = await loadPhoto(x.id); if (src) { viewer.value = { src, title: x.title, name: g.name(x.member_id) }; sfx.bang(); buzzPhone([60, 40, 120]); party() } }
  }
}, { immediate: true })
onMounted(() => { for (const x of mine.value) if (x.has_photo) loadPhoto(x.id) })
</script>

<template>
  <main class="page">
    <p class="lead" style="margin-top: 0">선물을 넣어 두면 상자로 보여요. 방장이 상자를 누르면 그 선물만 모두에게 공개돼요.</p>

    <h2 class="section-title">선물 넣기</h2>
    <form @submit.prevent="add">
      <van-cell-group inset>
        <van-field v-model="form.title" label="선물" placeholder="예: 충전식 손난로" maxlength="40" />
        <van-field v-model="form.hint" label="힌트 (선택)" placeholder="닫힌 상자에 보이는 한 줄" maxlength="60" />
        <van-cell title="사진 (선택)" label="올리면 상자가 열릴 때 사진이 튀어나와요." center>
          <template #value>
            <div class="row" style="justify-content: flex-end">
              <img v-if="form.photo" :src="form.photo" alt="고른 사진 미리 보기" class="thumb" />
              <van-button v-if="form.photo" size="small" plain native-type="button" @click="form.photo = ''">빼기</van-button>
              <van-button size="small" plain type="primary" icon="photograph" native-type="button" @click="fileInput.click()">{{ form.photo ? '바꾸기' : '사진 고르기' }}</van-button>
            </div>
          </template>
        </van-cell>
      </van-cell-group>
      <input ref="fileInput" type="file" accept="image/*" hidden aria-hidden="true" tabindex="-1" @change="pickPhoto" />
      <p v-if="error" class="err" role="alert" style="margin: 8px 4px 0">{{ error }}</p>
      <van-button type="primary" size="large" native-type="submit" :loading="busy" :disabled="!form.title.trim()" style="margin-top: 14px">선물 넣기</van-button>
    </form>

    <section v-if="mine.length" class="section">
      <h2 class="section-title">내가 넣은 선물 <span style="font-weight: 400">{{ mine.length }}개</span></h2>
      <van-cell-group inset>
        <van-cell v-for="x in mine" :key="x.id" :title="x.title" :label="x.hint" center>
          <template #value>
            <van-tag v-if="x.opened" type="success" plain round>열림</van-tag>
            <van-button v-else size="mini" plain @click="remove(x)">빼기</van-button>
          </template>
        </van-cell>
      </van-cell-group>
    </section>

    <section class="section">
      <h2 class="section-title">선물 상자 <span style="font-weight: 400">{{ g.gifts.length }}개 중 {{ closedCount }}개 남음</span></h2>
      <p v-if="g.gifts.length" class="sub" style="margin: 0 4px 10px">{{ g.me.is_host ? '상자를 누르면 그 선물이 모두에게 공개돼요.' : '방장이 상자를 열면 여기서 같이 열려요.' }}</p>
      <div v-if="g.gifts.length" class="gift-grid">
        <div v-for="(x, i) in boxes" :key="x.id" :ref="el => (boxEls[x.id] = el)" class="gift-slot">
          <div v-if="x.opened" class="gift-card pop-in" :class="{ 'has-photo': photos[x.id] }"
            :role="photos[x.id] ? 'button' : undefined" :tabindex="photos[x.id] ? 0 : undefined" @click="photos[x.id] && show(x)" @keydown.enter="photos[x.id] && show(x)">
            <img v-if="photos[x.id]" :src="photos[x.id]" :alt="`${x.title} 사진`" class="gift-photo" />
            <strong>{{ x.title }}</strong>
            <van-tag type="primary" round style="margin-top: 4px">{{ g.name(x.member_id) }}</van-tag>
          </div>
          <button v-else type="button" class="gift-box" :style="{ animationDelay: `${(i % 5) * 0.7}s`, '--hue': `${(x.id * 47) % 360}deg` }"
            :aria-label="`${g.name(x.member_id)}의 선물상자${x.hint ? ', 힌트: ' + x.hint : ''}`" @click="tapBox(x)">
            <span class="lid"></span><span class="num">{{ x.no }}</span>
            <span v-if="x.hint" class="hint">{{ x.hint }}</span>
          </button>
          <p v-if="!x.opened" class="owner"><strong>{{ g.name(x.member_id) }}</strong>의 선물상자</p>
        </div>
      </div>
      <div v-else class="box"><p class="sub">아직 들어온 선물이 없어요.</p></div>
    </section>

    <van-overlay :show="!!viewer" z-index="3000" @click="viewer = null">
      <div v-if="viewer" class="viewer" role="dialog" :aria-label="`${viewer.title} 사진`">
        <img :key="viewer.src" :src="viewer.src" :alt="`${viewer.title} 사진`" class="bang-in" />
        <p class="viewer-title pop-in">{{ viewer.title }}</p>
        <p class="viewer-sub">{{ viewer.name }}의 선물. 화면을 누르면 닫혀요.</p>
      </div>
    </van-overlay>
  </main>
</template>

<style scoped>
.gift-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.gift-slot { display: flex; flex-direction: column; min-width: 0; }
.gift-slot > .gift-box, .gift-slot > .gift-card { aspect-ratio: 1; flex: none; width: 100%; }
.owner { margin-top: 6px; text-align: center; font-size: 12.5px; line-height: 1.3; color: var(--sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.owner strong { color: var(--text); }
.gift-box {
  position: relative; flex: 1; border: 0; border-radius: 22px; cursor: pointer; color: #fff; font-size: 22px; font-weight: 800;
  background: var(--brand); filter: hue-rotate(var(--hue)); animation: wiggle 3.5s ease-in-out infinite; transform-origin: 50% 90%;
  box-shadow: inset 0 -8px 0 rgba(0, 0, 0, 0.12); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 6px;
}
.gift-box::before, .gift-box::after { content: ''; position: absolute; background: rgba(255, 255, 255, 0.55); }
.gift-box::before { left: 50%; top: 0; bottom: 0; width: 14px; margin-left: -7px; }
.gift-box::after { top: 34%; left: 0; right: 0; height: 14px; }
.gift-box .lid { position: absolute; left: -4px; right: -4px; top: -4px; height: 26%; border-radius: 16px; background: inherit; box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.14); }
.gift-box .num { position: relative; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; background: #fff; color: var(--brand); font-size: 16px; }
.gift-box .hint { position: relative; z-index: 1; max-width: 100%; padding: 1px 6px; border-radius: 6px; background: rgba(0, 0, 0, 0.45); font-size: 11.5px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gift-box:active { transform: scale(0.94); }
.gift-box:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
.gift-card { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 8px; text-align: center; border-radius: 22px; background: var(--surface); box-shadow: inset 0 0 0 2px var(--brand); font-size: 14.5px; line-height: 1.3; }
.thumb { width: 36px; height: 36px; border-radius: 8px; object-fit: cover; }
.gift-card.has-photo { padding: 0 0 6px; overflow: hidden; cursor: pointer; justify-content: flex-start; }
.gift-photo { width: 100%; flex: 1; min-height: 0; object-fit: cover; margin-bottom: 2px; }
.gift-card.has-photo .van-tag { margin-top: 2px !important; }
.viewer { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; }
.viewer img { max-width: 100%; max-height: 62vh; border-radius: 18px; border: 6px solid #fff; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45); }
.viewer-title { margin-top: 18px; color: #fff; font-size: 26px; font-weight: 800; letter-spacing: -0.5px; text-align: center; }
.viewer-sub { margin-top: 4px; color: rgba(255, 255, 255, 0.75); font-size: 14px; }
@keyframes bang-in { 0% { transform: scale(0.05) rotate(-25deg); opacity: 0; } 55% { transform: scale(1.18) rotate(4deg); opacity: 1; } 75% { transform: scale(0.95) rotate(-2deg); } 100% { transform: scale(1) rotate(0); } }
.bang-in { animation: bang-in 0.55s cubic-bezier(0.2, 0.9, 0.3, 1.2) both; }
@media (prefers-reduced-motion: reduce) { .bang-in { animation: none; } }
</style>
