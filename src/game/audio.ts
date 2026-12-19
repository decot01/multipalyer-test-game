// Небольшой синтезатор звуков на WebAudio — без внешних файлов.
let ctx: AudioContext | null = null
let master: GainNode | null = null

let volume = 0.3
export function setVolume(percent: number) {
  volume = percent / 100
  if (master) master.gain.value = volume
}

function ac(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = volume
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number) {
  const a = ac()
  if (!a || !master) return
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, a.currentTime)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a.currentTime + dur)
  g.gain.setValueAtTime(vol, a.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur)
  o.connect(g).connect(master)
  o.start()
  o.stop(a.currentTime + dur)
}

function noise(dur: number, vol: number, freq: number, q = 0.8) {
  const a = ac()
  if (!a || !master) return
  const n = Math.floor(a.sampleRate * dur)
  const buf = a.createBuffer(1, n, a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n)
  const s = a.createBufferSource()
  s.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = a.createGain()
  g.gain.value = vol
  s.connect(f).connect(g).connect(master)
  s.start()
}

export const sfx = {
  unlock: () => void ac(),
  shot(i: number) {
    if (i === 0) { noise(0.09, 0.9, 1800); tone(320, 90, 0.08, 'square', 0.25) }
    else if (i === 1) { noise(0.28, 1.2, 700, 0.4); tone(160, 40, 0.2, 'sawtooth', 0.4) }
    else {
      noise(0.12, 0.65, 2000, 0.45)
      tone(920, 120, 0.18, 'triangle', 0.5)
      tone(160, 45, 0.24, 'sine', 0.55)
    }
  },
  enemy: (vol: number) => { noise(0.07, 0.5 * vol, 1100); tone(220, 80, 0.07, 'square', 0.12 * vol) },
  hit: () => tone(900, 700, 0.05, 'square', 0.18),
  head: () => { tone(1500, 1200, 0.07, 'square', 0.22); tone(2200, 1800, 0.09, 'sine', 0.2) },
  kill: () => { tone(660, 660, 0.08, 'triangle', 0.35); setTimeout(() => tone(990, 990, 0.14, 'triangle', 0.35), 70) },
  jump: () => tone(260, 520, 0.12, 'sine', 0.22),
  dash: () => noise(0.22, 0.7, 900, 0.3),
  pad: () => tone(200, 900, 0.3, 'sine', 0.3),
  hurt: () => { tone(180, 70, 0.18, 'sawtooth', 0.35); noise(0.1, 0.5, 400) },
  reload: () => { tone(500, 400, 0.04, 'square', 0.15); setTimeout(() => tone(700, 600, 0.05, 'square', 0.15), 160) },
  pickup: () => { tone(520, 780, 0.1, 'sine', 0.3); setTimeout(() => tone(780, 1040, 0.12, 'sine', 0.3), 90) },
  level: () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.16, 'triangle', 0.3), i * 90)),
  over: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, f * 0.97, 0.22, 'sawtooth', 0.25), i * 140)),
}
