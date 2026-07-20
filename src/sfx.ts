/**
 * 効果音 — WebAudioで合成（音源ファイルなし＝アセット追加ゼロ）。
 * AudioContextは初回再生時に遅延生成する（自動再生制限対策。射撃時点で
 * ユーザー操作は済んでいるので確実に鳴る）。空間音響は使わず距離減衰だけ
 * 手で掛ける＝プラットフォームのカメラ/リスナーに手を出さない。
 */

let ctx: AudioContext | null = null

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    try {
      ctx = new AudioContext()
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** 距離減衰（m）。0mで1.0・4mで約0.5・10mで約0.3 */
const distGain = (d: number) => Math.min(1, 1.5 / (1.5 + d * 0.35))

/** 光線銃の発射音: ノコギリ波の急降下スイープ＝「ピュン」 */
export function playPew(distance = 0): void {
  const c = ac()
  if (!c) return
  const t = c.currentTime
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(950, t)
  osc.frequency.exponentialRampToValueAtTime(170, t + 0.13)
  const g = 0.14 * distGain(distance)
  gain.gain.setValueAtTime(g, t)
  gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.16)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(t)
  osc.stop(t + 0.18)
}

/** 命中音: 矩形波2音のコイン風。得点ティアが高いほど2音目が高い */
export function playHit(pts: number, distance = 0): void {
  const c = ac()
  if (!c) return
  const t = c.currentTime
  const base = pts >= 20 ? 1046.5 : pts >= 10 ? 987.8 : 880 // C6 / B5 / A5
  const second = pts >= 20 ? 1568 : pts >= 10 ? 1318.5 : 1046.5 // G6 / E6 / C6
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'square'
  osc.frequency.setValueAtTime(base, t)
  osc.frequency.setValueAtTime(second, t + 0.08)
  const g = 0.1 * distGain(distance)
  gain.gain.setValueAtTime(g, t)
  gain.gain.setValueAtTime(g * 0.9, t + 0.08)
  gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(t)
  osc.stop(t + 0.45)
}
