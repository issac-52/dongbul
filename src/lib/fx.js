// 색종이. 움직임 줄이기를 켠 기기에서는 쏘지 않는다.
import confetti from 'canvas-confetti'

const COLORS = ['#ff5a6e', '#ffc94d', '#4dabf7', '#51cf66', '#ffffff']
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// 화면의 한 지점(요소 가운데)에서 터진다
export function burst(el, count = 40) {
  if (calm()) return
  const r = el?.getBoundingClientRect?.()
  const origin = r ? { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight } : { x: 0.5, y: 0.5 }
  confetti({ particleCount: count, spread: 70, startVelocity: 28, origin, colors: COLORS, scalar: 0.9, ticks: 120 })
}
// 양쪽에서 크게 쏟아진다(우승, 정답)
export function party() {
  if (calm()) return
  const shot = x => confetti({ particleCount: 70, angle: x < 0.5 ? 60 : 120, spread: 65, origin: { x, y: 0.75 }, colors: COLORS })
  shot(0.05); shot(0.95)
  setTimeout(() => { shot(0.05); shot(0.95) }, 350)
}
