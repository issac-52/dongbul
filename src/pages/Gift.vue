<script setup>
import { inject, reactive, ref, computed, watch, onMounted } from 'vue'
import { showToast } from 'vant'
import { rpc } from '../api.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { burst, party } from '../lib/fx.js'

const g = inject('group')
const form = reactive({ title: g.myGift?.title || '', hint: g.myGift?.hint || '', photo: '' })
const photoDirty = ref(false), fileInput = ref(null)
const busy = ref(false), error = ref(''), saved = ref(false)
const count = computed(() => g.members.filter(m => m.has_gift).length)
watch(() => g.myGift, v => { if (v && !form.title) { form.title = v.title; form.hint = v.hint || '' } })

// 사진: 폰에서 긴 변 900px 이하의 JPEG로 줄여서 올린다
async function pickPhoto(ev) {
  const file = ev.target.files?.[0]
  ev.target.value = ''
  if (!file) return
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file) })
    const scale = Math.min(1, 900 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    URL.revokeObjectURL(img.src)
    let url = c.toDataURL('image/jpeg', 0.82)
    if (url.length > 600000) url = c.toDataURL('image/jpeg', 0.6)
    if (url.length > 690000) throw new Error('big')
    form.photo = url; photoDirty.value = true
  } catch { showToast('이 사진은 쓸 수 없어요. 다른 사진을 골라 주세요.') }
}
function removePhoto() { form.photo = ''; photoDirty.value = true }

// 사진은 목록에 실려 오지 않아서, 필요할 때 한 장씩 읽어 둔다
const photos = reactive({})
async function loadPhoto(id) {
  if (photos[id] === undefined) {
    photos[id] = ''
    try { photos[id] = (await rpc('get_gift_photo', { p_group: g.id, p_member: id })) || '' } catch { delete photos[id] }
  }
  return photos[id]
}
const viewer = ref(null)            // 크게 띄운 사진
onMounted(async () => {
  if (g.myGift?.has_photo) form.photo = await loadPhoto(g.me.id)
  for (const x of g.gifts ?? []) if (x.has_photo && opened.has(x.member_id)) loadPhoto(x.member_id)
})

// 어떤 상자를 열었는지는 이 폰에서만 기억한다(모임 회차별)
const openKey = () => `dongbul-opened-${g.event.id}`
const opened = reactive(new Set((() => { try { return JSON.parse(sessionStorage.getItem(openKey())) || [] } catch { return [] } })()))
const remember = () => { try { sessionStorage.setItem(openKey(), JSON.stringify([...opened])) } catch {} }
async function openBox(x, ev) {
  sfx.open(); buzzPhone(50); burst(ev.currentTarget, 45)
  opened.add(x.member_id); remember()
  if (!x.has_photo) return
  const src = await loadPhoto(x.member_id)
  if (!src) return
  // 사진이 있으면 화면 가득 탕 하고 튀어나온다
  viewer.value = { src, title: x.title, name: g.name(x.member_id) }
  sfx.bang(); buzzPhone([60, 40, 120]); party()
}
function openAll() {
  const rest = g.gifts.filter(x => !opened.has(x.member_id))
  rest.forEach((x, i) => setTimeout(() => { sfx.pop(); opened.add(x.member_id); remember(); if (x.has_photo) loadPhoto(x.member_id) }, i * 160))
  setTimeout(() => { sfx.tada(); party() }, rest.length * 160)
}

async function save() {
  error.value = ''; busy.value = true
  try {
    await rpc('set_gift', { p_group: g.id, p_title: form.title, p_hint: form.hint })
    if (form.title.trim() && photoDirty.value) {
      await rpc('set_gift_photo', { p_group: g.id, p_photo: form.photo || null })
      photos[g.me.id] = form.photo; photoDirty.value = false
    }
    if (!form.title.trim()) { form.photo = ''; photoDirty.value = false }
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
        <van-cell title="사진 (선택)" :label="form.photo ? '상자를 열면 사진이 크게 튀어나와요.' : '올리면 상자를 열 때 사진이 튀어나와요.'" center>
          <template #value>
            <div class="row" style="justify-content: flex-end">
              <img v-if="form.photo" :src="form.photo" alt="내 선물 사진 미리 보기" class="thumb" />
              <van-button v-if="form.photo" size="small" plain native-type="button" @click="removePhoto">빼기</van-button>
              <van-button size="small" plain type="primary" icon="photograph" native-type="button" @click="fileInput.click()">{{ form.photo ? '바꾸기' : '사진 고르기' }}</van-button>
            </div>
          </template>
        </van-cell>
      </van-cell-group>
      <input ref="fileInput" type="file" accept="image/*" hidden aria-hidden="true" tabindex="-1" @change="pickPhoto" />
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
            <div v-if="opened.has(x.member_id)" class="gift-card pop-in" :class="{ 'has-photo': photos[x.member_id] }"
              :role="photos[x.member_id] ? 'button' : undefined" :tabindex="photos[x.member_id] ? 0 : undefined"
              @click="photos[x.member_id] && (viewer = { src: photos[x.member_id], title: x.title, name: g.name(x.member_id) })"
              @keydown.enter="photos[x.member_id] && (viewer = { src: photos[x.member_id], title: x.title, name: g.name(x.member_id) })">
              <img v-if="photos[x.member_id]" :src="photos[x.member_id]" :alt="`${x.title} 사진`" class="gift-photo" />
              <strong>{{ x.title }}</strong>
              <span v-if="x.hint" class="sub" style="font-size: 12.5px">{{ x.hint }}</span>
              <van-tag type="primary" round style="margin-top: 6px">{{ g.name(x.member_id) }}</van-tag>
            </div>
            <button v-else type="button" class="gift-box" :style="{ animationDelay: `${(i % 5) * 0.7}s`, '--hue': `${(i * 47) % 360}deg` }"
              :aria-label="`${i + 1}번 선물 상자 열기`" @click="openBox(x, $event)">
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
