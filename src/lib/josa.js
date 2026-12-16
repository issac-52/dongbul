// 받침 유무에 따라 조사를 고른다: josa('민수', '은/는') → '민수는'
export function josa(word, pair) {
  const [withFinal, without] = pair.split('/')
  const code = word.charCodeAt(word.length - 1)
  const hasFinal = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 !== 0 : false
  return word + (hasFinal ? withFinal : without)
}
