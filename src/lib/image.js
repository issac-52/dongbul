// 폰에서 고른 사진을 긴 변 900px 이하의 JPEG data URL로 줄인다. 못 쓰는 파일이면 예외를 던진다.
export async function shrinkImage(file, max = 900) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file) })
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(img.src)
  let url = c.toDataURL('image/jpeg', 0.82)
  if (url.length > 600000) url = c.toDataURL('image/jpeg', 0.6)
  if (url.length > 690000) throw new Error('too big')
  return url
}
