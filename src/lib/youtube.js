// 유튜브 주소 읽기와, 정해진 구간만 틀고 멈추는 플레이어

// 주소에서 영상 ID와 시작 시각(t=83, t=1m23s)을 꺼낸다. 알아볼 수 없으면 null.
export function parseYouTube(input) {
  const text = String(input ?? '').trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return { id: text, start: null }
  let url
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`) } catch { return null }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let id = null
  if (host === 'youtu.be') id = url.pathname.split('/')[1]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, kind, rest] = url.pathname.split('/')
    if (kind === 'watch') id = url.searchParams.get('v')
    else if (['shorts', 'embed', 'live', 'v'].includes(kind)) id = rest
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null
  const t = url.searchParams.get('t') ?? url.searchParams.get('start')
  return { id, start: t ? parseTime(t) : null }
}

// "83", "1:23", "1:02:03", "1m23s" → 초. 알아볼 수 없으면 null.
export function parseTime(input) {
  const text = String(input ?? '').trim().toLowerCase()
  if (!text) return null
  if (/^\d+(\.\d+)?s?$/.test(text)) return Math.floor(parseFloat(text))
  if (/^\d+(:\d{1,2}){1,2}$/.test(text)) return text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  const m = text.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (m && (m[1] || m[2] || m[3])) return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
  return null
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

let api = null
function loadApi() {
  return (api ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT) }
    const tag = document.createElement('script')
    tag.src = 'https://www.youtube.com/iframe_api'
    tag.onerror = () => { api = null; tag.remove(); reject(new Error('유튜브에 연결하지 못했어요. 인터넷을 확인해 주세요.')) }
    document.head.appendChild(tag)
    setTimeout(() => { if (!window.YT?.Player) { api = null; reject(new Error('유튜브에 연결하지 못했어요. 인터넷을 확인해 주세요.')) } }, 12000)
  }))
}

const ERRORS = {
  2: '영상 주소가 올바르지 않아요.', 5: '이 기기에서 재생할 수 없는 영상이에요.',
  100: '삭제됐거나 비공개인 영상이에요.',
  101: '유튜브 밖에서 재생이 막혀 있는 영상이에요. 같은 노래의 다른 영상(가사 영상 등)으로 바꿔 주세요.',
  150: '유튜브 밖에서 재생이 막혀 있는 영상이에요. 같은 노래의 다른 영상(가사 영상 등)으로 바꿔 주세요.',
}

// box 안에 플레이어를 만든다. play(영상, 시작, 길이)를 부르면 그 구간만 틀고 멈춘다.
// onChange('playing' | 'stopped'), onError(메시지)
export async function createClipPlayer(box, { onChange, onError } = {}) {
  const YT = await loadApi()
  const holder = document.createElement('div')
  box.replaceChildren(holder)
  let clip = null, timer = null, playing = false
  const stopWatch = () => { clearInterval(timer); timer = null }
  const set = v => { if (playing !== v) { playing = v; onChange?.(v ? 'playing' : 'stopped') } }
  const player = await new Promise(resolve => {
    const p = new YT.Player(holder, {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, fs: 0 },
      events: {
        onReady: () => resolve(p),
        onError: e => { stopWatch(); set(false); onError?.(ERRORS[e.data] ?? '영상을 재생하지 못했어요.') },
        onStateChange: e => {
          if (e.data === YT.PlayerState.PLAYING) {
            set(true); stopWatch()
            // 끝 시각을 지나면 멈춘다. 플레이어 화면을 직접 눌러 재생한 경우에도 똑같이 멈춘다.
            timer = setInterval(() => {
              if (clip && p.getCurrentTime() >= clip.start + clip.dur) { p.pauseVideo(); stopWatch(); set(false) }
            }, 50)
          } else if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) { stopWatch(); set(false) }
        },
      },
    })
  })
  return {
    // 영상을 불러만 두고 재생하지는 않는다
    cue(videoId, start, dur) {
      stopWatch(); set(false)
      clip = { videoId, start, dur }
      player.cueVideoById({ videoId, startSeconds: start })
    },
    play(videoId, start, dur) {
      if (!clip || clip.videoId !== videoId) player.loadVideoById({ videoId, startSeconds: start })
      else { player.seekTo(start, true); player.playVideo() }
      clip = { videoId, start, dur }
    },
    stop() { stopWatch(); try { player.pauseVideo() } catch {} set(false) },
    destroy() { stopWatch(); try { player.destroy() } catch {} },
  }
}
