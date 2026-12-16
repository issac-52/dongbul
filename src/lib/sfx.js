// 효과음. 음원 파일 없이 브라우저의 Web Audio로 그때그때 만들어 낸다.
// 모바일 브라우저는 화면을 한 번 건드린 뒤에야 소리를 낼 수 있어서, 첫 터치 때 unlock()을 부른다.
import { ref } from 'vue'

const KEY = 'dongbul-sound'
export const soundOn = ref((() => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } })())
export function toggleSound() {
  soundOn.value = !soundOn.value
  try { localStorage.setItem(KEY, soundOn.value ? 'on' : 'off') } catch {}
  if (soundOn.value) sfx.pop()
}

let ctx = null
function audio() {
  if (!soundOn.value) return null
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C() }
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  } catch { return null }
}
export const unlock = () => { audio() }

// 음 하나: type 파형, f 시작 주파수, f2 끝 주파수(미끄러짐), t 시작 시각(초), d 길이, g 크기
function tone({ type = 'sine', f = 440, f2, t = 0, d = 0.15, g = 0.2 }) {
  const a = audio(); if (!a) return
  const t0 = a.currentTime + t, osc = a.createOscillator(), gain = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(f, t0)
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t0 + d)
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(g, t0 + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d)
  osc.connect(gain).connect(a.destination)
  osc.start(t0); osc.stop(t0 + d + 0.02)
}
// 잡음: 바람 소리, 북 소리에 쓴다
function noise({ t = 0, d = 0.2, g = 0.2, freq = 1200 }) {
  const a = audio(); if (!a) return
  const t0 = a.currentTime + t, n = Math.floor(a.sampleRate * d), buf = a.createBuffer(1, n, a.sampleRate), data = buf.getChannelData(0)
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n)
  const src = a.createBufferSource(), filter = a.createBiquadFilter(), gain = a.createGain()
  src.buffer = buf; filter.type = 'bandpass'; filter.frequency.value = freq; gain.gain.value = g
  src.connect(filter).connect(gain).connect(a.destination)
  src.start(t0)
}
const notes = (list, type, step, d, g) => list.forEach((f, i) => tone({ type, f, t: i * step, d, g }))

export const sfx = {
  // 퀴즈 버저: 거친 두 음을 겹쳐서 "삐익"
  buzz() { tone({ type: 'sawtooth', f: 150, d: 0.55, g: 0.22 }); tone({ type: 'square', f: 155, d: 0.55, g: 0.12 }); tone({ type: 'square', f: 301, d: 0.55, g: 0.06 }) },
  // 퐁: 위로 튀는 짧은 음
  pop() { tone({ f: 320, f2: 880, d: 0.09, g: 0.3 }); noise({ d: 0.03, g: 0.08, freq: 2500 }) },
  // 선물 상자 열기: 퐁 + 반짝
  open() { tone({ f: 260, f2: 980, d: 0.11, g: 0.32 }); noise({ d: 0.04, g: 0.1, freq: 3000 }); notes([1568, 2093, 2637], 'sine', 0.06, 0.25, 0.09) },
  // 탕: 짧고 센 잡음 + 낮게 떨어지는 울림
  bang() { noise({ d: 0.22, g: 0.55, freq: 900 }); noise({ d: 0.08, g: 0.4, freq: 3200 }); tone({ f: 170, f2: 40, d: 0.32, g: 0.5 }) },
  ding() { tone({ f: 1318, d: 0.7, g: 0.22 }); tone({ f: 1976, d: 0.5, g: 0.1 }) },
  wrong() { tone({ type: 'sawtooth', f: 170, f2: 100, d: 0.4, g: 0.22 }) },
  tick() { tone({ type: 'square', f: 1100, d: 0.03, g: 0.08 }) },
  coin() { tone({ type: 'square', f: 988, d: 0.07, g: 0.1 }); tone({ type: 'square', f: 1319, t: 0.07, d: 0.28, g: 0.1 }) },
  tada() { notes([523, 659, 784, 1047], 'triangle', 0.09, 0.22, 0.2); tone({ type: 'triangle', f: 1047, t: 0.36, d: 0.6, g: 0.2 }); tone({ type: 'triangle', f: 784, t: 0.36, d: 0.6, g: 0.12 }) },
  lose() { notes([392, 370, 349, 330], 'triangle', 0.22, 0.3, 0.16) },
  flip() { noise({ d: 0.12, g: 0.12, freq: 1800 }) },
  ready() { tone({ type: 'triangle', f: 660, d: 0.1, g: 0.18 }); tone({ type: 'triangle', f: 990, t: 0.1, d: 0.18, g: 0.18 }) },
  night() { tone({ f: 220, f2: 110, d: 1.1, g: 0.2 }); tone({ f: 330, f2: 165, d: 1.1, g: 0.08 }) },
  day() { notes([392, 494, 587, 784], 'triangle', 0.11, 0.25, 0.16) },
  vote() { [0, 0.18, 0.36].forEach(t => { tone({ f: 130, f2: 60, t, d: 0.16, g: 0.3 }); noise({ t, d: 0.08, g: 0.12, freq: 300 }) }) },
  thud() { tone({ f: 120, f2: 45, d: 0.35, g: 0.35 }); noise({ d: 0.1, g: 0.15, freq: 200 }) },
}
export const buzzPhone = ms => { try { navigator.vibrate?.(ms) } catch {} }
