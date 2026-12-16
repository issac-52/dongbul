<script setup>
defineProps({ result: Object })
</script>

<template>
  <div style="margin-top: 8px">
    <p v-if="result.type === 'names' || result.type === 'items'" style="font-size: 22px; font-weight: 800">{{ (result.names || result.items).join(', ') }}</p>
    <p v-else-if="result.type === 'number'" class="num" style="font-size: 30px; font-weight: 800">{{ result.value }}</p>
    <ol v-else-if="result.type === 'order'" style="margin: 0; padding-left: 22px; font-weight: 700">
      <li v-for="n in result.names" :key="n">{{ n }}</li>
    </ol>
    <div v-else-if="result.type === 'teams'" class="stack">
      <p v-for="(t, i) in result.teams" :key="i"><van-tag type="primary" round>{{ i + 1 }}팀</van-tag> <strong>{{ t.join(', ') }}</strong></p>
    </div>
    <ul v-else-if="result.type === 'gift'" class="plain">
      <li v-for="p in result.pairs" :key="p.from"><strong>{{ p.to }}</strong> ← {{ p.from }}의 선물</li>
    </ul>
  </div>
</template>
