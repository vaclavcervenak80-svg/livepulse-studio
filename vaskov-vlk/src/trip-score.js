import { tripDuration } from './forage.js'

// Sixteen bars in 4/4. The bass cycles in four, while a seven-note glass
// figure rolls across bar lines. In the middle it splits into stereo echoes.
const step = 0.1875
const roots = [0, 0, 5, -2, 0, 3, 5, 7, 8, 5, 3, -2, 0, 5, -2, 0]
const glass = [12, 19, 26, 15, 21, 30, 19]
export function tripScore(ac, output) {
  const voices = new Set()
  let next = 0,
    owner,
    previous,
    rate

  function stop() {
    for (const { osc, gain } of voices) {
      gain.gain.cancelAndHoldAtTime?.(ac.currentTime)
      gain.gain.setTargetAtTime(0, ac.currentTime, 0.006)
      osc.stop(ac.currentTime + 0.03)
    }
    voices.clear()
    owner = null
  }
  function tone(at, hz, bend, duration, level, side, wave = 'sine') {
    const osc = ac.createOscillator(),
      gain = ac.createGain(),
      pan = ac.createStereoPanner()
    osc.type = wave
    osc.frequency.setValueAtTime(hz, at)
    osc.frequency.exponentialRampToValueAtTime(hz * bend, at + duration * 0.45)
    osc.frequency.exponentialRampToValueAtTime(hz * 0.992, at + duration)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    pan.pan.value = side
    osc.connect(gain).connect(pan).connect(output)
    const voice = { osc, gain }
    voices.add(voice)
    osc.onended = () => voices.delete(voice)
    osc.start(at)
    osc.stop(at + duration)
  }
  function play(game) {
    if (
      !game?.trip ||
      game.end ||
      game.aboard ||
      game.courtship ||
      game.shopping
    ) {
      if (owner) stop()
      return
    }
    const elapsed = Math.max(0, tripDuration - game.trip)
    const speed = game.vision ? 0.35 : 1
    if (owner !== game || rate !== speed || elapsed < previous) {
      stop()
      owner = game
      rate = speed
      next = Math.floor(elapsed / step)
    }
    previous = elapsed
    // Skip missed notes after a hitch. Look ahead only a fraction of a beat.
    next = Math.max(next, Math.floor(elapsed / step))
    while (next * step < tripDuration && next * step < elapsed + 0.12 * rate) {
      const i = next++,
        bar = Math.floor(i / 8)
      const at = ac.currentTime + Math.max(0, (i * step - elapsed) / rate)
      const root = 73.416 * 2 ** (roots[bar] / 12)
      const swell = Math.sin((Math.PI * i) / 128)
      const pan = Math.sin(i * 1.17) * 0.8
      if (i % 4 === 0 || i % 8 === 5) {
        tone(
          at,
          root * (i % 8 === 5 ? 1.5 : 1),
          0.96,
          0.64,
          0.105,
          0,
          'triangle',
        )
        tone(at, 164, 0.28, 0.18, 0.09, 0)
      }
      if (i % 2 === 0 || (bar >= 4 && bar < 13)) {
        const hz = root * 2 ** (glass[i % 7] / 12)
        tone(at, hz, 1 + 0.15 * swell, 0.77, 0.067, pan)
        if (swell > 0.48) tone(at + 0.085, hz * 2.012, 0.78, 0.47, 0.032, -pan)
      }
      if (i % 8 === 0) {
        tone(at, root * 3, 1.03, 1.47, 0.052, -0.42)
        tone(at, root * 3.03, 0.96, 1.47, 0.052, 0.42)
      }
    }
  }
  return { play, stop }
}
