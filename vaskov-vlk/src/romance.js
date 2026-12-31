// Two bars of original 100 bpm lounge funk. Render once, then seek into
// the same take when the player resumes a paused scene.
export const cueStart = 1.8
export const beat = 0.6
export function renderRomance(rate) {
  const { sin, exp, PI, min } = Math
  const mix = new Float32Array(Math.round(8 * beat * rate))
  const tau = 2 * PI
  let seed = 417
  function note(start, length, key, gain, voice) {
    const from = Math.round(start * beat * rate)
    const n = min(mix.length - from, Math.round(length * beat * rate))
    const omega = tau * 440 * 2 ** ((key - 69) / 12)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const fade = min(1, t * 420, ((n - i) / rate) * 28)
      mix[from + i] += gain * fade * voice(omega * t, t)
    }
  }
  // The low string bends down into the beat while the wah pedal opens.
  // Drive a resonant state-variable filter with a clipped, detuned guitar.
  function wah(at, len, frets, sweep, muted = false) {
    let low = 0,
      band = 0,
      phase = 0
    const ratios = frets.map((n) => 2 ** (n / 12))
    note(at, len, 40, muted ? 0.16 : 0.26, (_, t) => {
      const u = t / (len * beat)
      phase +=
        ((tau * 82.407) / rate) *
        (1 + 0.16 * exp(-28 * t) - 0.048 * u + 0.007 * sin(t * 32))
      let strings = 0
      for (const ratio of ratios) {
        const x = phase * ratio
        strings +=
          sin(x) +
          0.57 * sin(2 * x) +
          0.34 * sin(3 * x) +
          0.23 * sin(4 * x) +
          0.15 * sin(6 * x)
      }
      const drive = Math.tanh(strings * 1.23 + sin(phase * 1.011) * 0.24)
      const open = sweep > 0 ? sin(PI * Math.pow(u, 0.7)) ** 2 : exp(-6 * u)
      const hz = muted ? 1300 - 650 * u : 315 + Math.abs(sweep) * open
      const f = 2 * sin((PI * hz) / rate)
      low += f * band
      band += f * (drive - low - 0.24 * band)
      return (
        exp(-(muted ? 3.1 : 0.91) * u) * Math.tanh(0.85 * band + 0.19 * low)
      )
    })
  }
  const ninth = [5, 12, 15, 22],
    answer = [10, 17, 20, 27]
  for (const [at, n, len] of [
    [0, 33, 0.91],
    [1.03, 45, 0.27],
    [1.6, 40, 0.34],
    [2, 33, 0.78],
    [2.94, 36, 0.36],
    [3.53, 40, 0.38],
    [4, 38, 0.84],
    [5.1, 50, 0.22],
    [5.56, 36, 0.29],
    [6, 40, 0.71],
    [6.8, 32, 0.19],
    [7, 33, 0.96],
  ]) {
    note(
      at,
      len,
      n,
      0.34,
      (p, t) =>
        exp(-2.25 * t) *
        Math.tanh(
          1.48 * sin(p + 0.46 * exp(-11 * t) * sin(p)) +
            0.24 * sin(2 * p) +
            0.15 * sin(3 * p),
        ),
    )
  }
  wah(0, 0.94, [5, 12], -1350)
  wah(1.07, 0.21, ninth, 0, true)
  wah(1.38, 0.69, ninth, 1520)
  wah(2.07, 1.14, [5, 12, 19], 1240)
  wah(3.41, 0.2, ninth, 0, true)
  wah(3.74, 0.18, ninth, 0, true)
  wah(4, 0.88, [10, 17], -1610)
  wah(5.03, 0.23, answer, 0, true)
  wah(5.39, 0.63, answer, 1370)
  wah(6.04, 0.76, [7, 14, 17, 23], 1730)
  wah(7, 0.98, ninth, 1180)
  const hiss = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  for (const at of [0, 1.78, 2.54, 4, 5.78, 6, 7])
    note(
      at,
      0.44,
      35,
      0.36,
      (p, t) => exp(-15 * t) * sin(p + 10 * (1 - exp(-50 * t))),
    )
  for (const at of [1, 3, 5, 7])
    note(at, 0.33, 51, 0.15, (p, t) => exp(-19 * t) * (sin(p) + hiss()))
  let prev = 0
  for (let i = 0; i < 16; i++)
    note(i * 0.5 + (i % 2) * 0.045, 0.19, 0, i % 2 ? 0.076 : 0.045, (_, t) => {
      const next = hiss(),
        sample = next - prev
      prev = next
      return sample * exp(-40 * t)
    })
  // Short slapback and a soft release under the fade to black.
  const delay = Math.round(0.127 * rate)
  for (let i = 0; i < mix.length; i++) {
    mix[i] =
      Math.tanh(mix[i] + (i >= delay ? 0.15 * mix[i - delay] : 0)) *
      min(1, (mix.length - i) / (0.25 * rate))
  }
  return mix
}
