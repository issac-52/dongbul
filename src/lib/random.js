// 뽑기용 무작위. 브라우저의 암호학적 난수를 쓴다.
export function randInt(n) {
  const buf = new Uint32Array(1), limit = Math.floor(0x100000000 / n) * n
  do { crypto.getRandomValues(buf) } while (buf[0] >= limit)
  return buf[0] % n
}
export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
export const pickN = (list, n) => shuffle(list).slice(0, n)
export function teams(list, count) {
  const out = Array.from({ length: count }, () => [])
  shuffle(list).forEach((x, i) => out[i % count].push(x))
  return out
}
// 아무도 자기 것을 받지 않는 배정. 2명 이상일 때만.
export function derangement(list) {
  if (list.length < 2) return null
  for (;;) {
    const s = shuffle(list)
    if (s.every((x, i) => x !== list[i])) return list.map((from, i) => ({ from, to: s[i] }))
  }
}
