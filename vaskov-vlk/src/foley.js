// Short mono takes. Spatialization belongs to the playback bus so a sound
// lesson and a distant, muffled warning use the same source.
const rate = 24000
const { sin, min, max, PI, random } = Math
const between = (a, b) => a + (b - a) * random()

function render(name) {
  let mix
  const pitch = between(0.94, 1.06)
  let used = 0
  // Exponential pitch glide. Air uses the same trajectory for a band of
  // filtered noise. Rough voices add moving harmonics and glottal flutter.
  function layer(
    start,
    duration,
    from,
    to,
    level,
    { air, rough, rise = 0.004 } = {},
  ) {
    mix ??= new Float32Array(rate * 2)
    const offset = Math.round(start * rate)
    const n = Math.round(duration * rate)
    const step = (to / from) ** (1 / n)
    let hz = from * pitch,
      phase = 0,
      low = 0,
      high = 0
    used = max(used, offset + n)
    for (let i = 0; i < n; i++, hz *= step) {
      const t = i / rate
      const env =
        t < rise ? t / rise : ((duration - t) / (duration - rise)) ** 3
      let value
      if (air) {
        const k = min(0.92, (2 * PI * hz) / rate)
        high += k * (random() * 2 - 1 - high)
        low += k * 0.23 * (high - low)
        value = (high - low) * 1.5
      } else {
        phase += ((2 * PI * hz) / rate) * (rough ? 1 + 0.046 * sin(201 * t) : 1)
        value = sin(phase)
        if (rough) {
          value +=
            0.52 * sin(2 * phase) +
            0.46 * sin(3 * phase) +
            0.26 * sin(5 * phase)
          value *= 0.7 + 0.25 * sin(148 * t) + 0.18 * random()
        }
      }
      mix[offset + i] += value * level * env
    }
  }
  const air = (t, len, a, b, gain, rise) =>
    layer(t, len, a, b, gain, { air: true, rise })
  const voice = (t, len, a, b, gain, rise) => {
    layer(t, len, a, b, gain, { rough: true, rise })
    air(t, len, a * 6, b * 5, gain * 0.9, rise)
  }
  function thud(t, hz, gain) {
    layer(t, 0.21, hz, hz * 0.36, gain)
    air(t, 0.19, hz * 9, hz * 2, gain * 1.4)
  }
  function ring(t, hz, gain) {
    layer(t, 0.36, hz, hz * 0.99, gain)
    layer(t, 0.14, hz * 2.37, hz * 2.36, gain * 0.54)
    air(t, 0.046, 5100, 2400, gain * 1.3)
  }
  function bubbles(t, count) {
    for (let i = 0; i < count; i++) {
      const hz = between(300, 1400)
      layer(
        t + between(0, 0.32),
        between(0.035, 0.11),
        hz,
        hz * 2.5,
        between(0.04, 0.12),
      )
    }
  }
  function bark(t, hz) {
    voice(t, 0.27, hz, hz * 0.42, 0.32, 0.025)
    air(t, 0.13, 2300, 760, 0.21)
  }

  switch (name) {
    case 'jump':
      thud(0, 145, 0.13)
      air(0.03, 0.34, 520, 3300, 0.32, 0.085)
      break
    case 'land':
      thud(0, 116, 0.34)
      thud(between(0.05, 0.09), 93, 0.23)
      air(0.03, 0.36, 3400, 380, 0.21)
      break
    case 'trap':
      air(0, 0.1, 1700, 5000, 0.25, 0.055)
      thud(0.06, 167, 0.44)
      ring(0.06, 1380, 0.2)
      ring(0.09, 905, 0.14)
      break
    case 'disarm':
      ring(0, 1720, 0.12)
      air(0.05, 0.33, 2750, 420, 0.16, 0.1)
      thud(0.26, 255, 0.18)
      break
    case 'bark':
      bark(0, 275)
      voice(0.28, 0.35, 225, 98, 0.08)
      break
    case 'boomerang':
      for (let i = 0; i < 8; i++) {
        const pass = sin((PI * i) / 7)
        air(i * 0.085, 0.15, 2400 - pass * 1700, 360, 0.3 - pass * 0.19, 0.035)
      }
      break
    case 'throw':
      air(0, 0.28, 4200, 470, 0.35, 0.06)
      layer(0.04, 0.25, 490, 155, 0.1)
      break
    case 'robot':
      for (let i = 0; i < 4; i++) {
        const hz = between(480, 940)
        layer(i * 0.105, 0.094, hz, hz * 1.15, 0.14)
        layer(i * 0.105, 0.094, hz * 1.04, hz * 1.2, 0.09)
      }
      thud(0.41, 162, 0.21)
      break
    case 'rage':
      voice(0, 0.95, 80, 212, 0.33, 0.32)
      voice(0.36, 0.68, 152, 51, 0.23)
      break
    case 'abduct':
    case 'release': {
      const up = name === 'abduct'
      for (const ratio of [1, 1.035, 2.1])
        layer(
          0,
          1.23,
          (up ? 82 : 1080) * ratio,
          (up ? 1460 : 76) * ratio,
          0.13 / ratio,
          { rise: 0.56 },
        )
      air(0, 1.33, up ? 220 : 3800, up ? 3800 : 220, 0.19, 0.54)
      if (!up) thud(0.82, 121, 0.23)
      break
    }
    case 'biteCurse':
      thud(0, 185, 0.24)
      air(0, 0.22, 4200, 630, 0.31)
      voice(0.09, 0.8, 260, 49, 0.21, 0.14)
      break
    case 'achievement':
      air(0, 0.35, 700, 5200, 0.13, 0.14)
      ring(0.14, 1230, 0.14)
      layer(0.15, 0.84, 2470, 2460, 0.07)
      break
    case 'trade':
      for (let i = 0; i < 3; i++) ring(i * 0.078, between(1630, 1950), 0.11)
      break
    case 'guardian':
      voice(0, 1.25, 175, 358, 0.21, 0.32)
      layer(0.28, 1.15, 312, 201, 0.12, { rise: 0.23 })
      break
    case 'splash':
      air(0, 0.48, 750, 4400, 0.48, 0.05)
      air(0.12, 0.54, 5100, 960, 0.21, 0.11)
      bubbles(0.14, 13)
      break
    case 'snap':
      air(0, 0.12, 810, 4000, 0.31, 0.065)
      thud(0.08, 165, 0.39)
      air(0.08, 0.09, 5400, 1200, 0.44)
      bubbles(0.09, 5)
      break
    case 'trapTick':
      ring(0, 1950, 0.18)
      ring(0.095, 1360, 0.16)
      break
    case 'cave':
      for (let i = 0; i < 3; i++) thud(i * 0.18, 238, 0.39 * 0.55 ** i)
      break
    case 'pond':
      bubbles(0, 7)
      air(0, 0.55, 1450, 320, 0.2, 0.12)
      break
    case 'Caveman':
      thud(0, 340, 0.22)
      voice(0.08, 0.42, 147, 93, 0.34, 0.06)
      break
    case 'Rabid human':
      for (let i = 0; i < 3; i++) voice(i * 0.13, 0.17, 215, 155, 0.24)
      break
    case 'Bigfoot':
      thud(0, 82, 0.35)
      voice(0.16, 1.05, 77, 123, 0.36, 0.21)
      break
    case 'Yeti':
      air(0, 1.06, 620, 2900, 0.18, 0.22)
      voice(0, 0.98, 344, 91, 0.28, 0.14)
      break
    case 'Hound':
      bark(0, 367)
      bark(0.22, 312)
      break
    case 'Kangaroo':
      thud(0, 178, 0.35)
      thud(0.068, 156, 0.29)
      thud(0.39, 116, 0.33)
      break
    case 'Alligator':
      voice(0, 0.66, 61, 46, 0.29)
      air(0, 0.72, 3500, 1400, 0.27, 0.15)
      bubbles(0.19, 4)
      break
    default:
      return null
  }
  for (let i = 0; i < used; i++) mix[i] = Math.tanh(mix[i])
  return mix.subarray(0, used)
}

// Generate on demand, then rotate between takes without repeating the last.
const takes = new Map()
export function foley(ac, name, output, speed = 1) {
  const bank = takes.get(name) ?? []
  if (bank.length < 3) {
    const data = render(name)
    if (!data) return
    const buffer = ac.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    bank.push(buffer)
    takes.set(name, bank)
  } else {
    bank.push(...bank.splice(random() < 0.5 ? 0 : 1, 1))
  }
  const src = ac.createBufferSource()
  src.buffer = bank.at(-1)
  src.playbackRate.value = speed * between(0.97, 1.03)
  src.connect(output)
  src.start()
}
