import { strideAt } from './wildlife/wolf-gait.js'
import { pawStep, pawRate } from './paws.js'
import { cueStart, renderRomance } from './romance.js'
import { foley } from './foley.js'
import { tripScore } from './trip-score.js'
let ac, master, buffer, tripMusic, audible
/** The shared audio context. Call from a click or key press first. */
export function audio() {
  if (!ac) open()
  return ac
}
const clips = new Map()
/** Fetches and decodes a recording once. Resolves to null if it is missing. */
export function clip(name) {
  if (!clips.has(name))
    clips.set(
      name,
      fetch('/audio/' + name + '.mp3')
        .then((r) => {
          if (!r.ok) throw new Error(r.status + ' for ' + name)
          return r.arrayBuffer()
        })
        .then((data) => audio().decodeAudioData(data))
        .catch((e) => {
          console.warn('Sound unavailable:', name, e)
          clips.delete(name)
          return null
        }),
    )
  return clips.get(name)
}
function noise(hz, duration, volume, delay = 0, pan = 0) {
  if (!ac) return
  const src = ac.createBufferSource(),
    filter = ac.createBiquadFilter(),
    gain = ac.createGain()
  src.buffer = buffer
  // Independent, non-looping takes. Vary both colour and timing.
  const vary = () => 0.86 + Math.random() * 0.28
  duration *= vary()
  volume *= vary()
  delay *= 0.95 + Math.random() * 0.1
  filter.frequency.value = hz * vary()
  const t = ac.currentTime + delay
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(
    volume,
    t + Math.min(duration * 0.34, duration > 2 ? 0.78 : 0.015),
  )
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
  const stereo = ac.createStereoPanner()
  stereo.pan.value = pan
  src.connect(filter).connect(gain).connect(stereo).connect(master)
  src.start(t, Math.random() * (buffer.duration - duration))
  src.stop(t + duration)
  return filter
}
function open() {
  ac = new AudioContext()
  master = ac.createGain()
  // Silent until a screen asks for sound.
  master.gain.value = 0
  master.connect(ac.destination)
  tripMusic = tripScore(ac, master)
  buffer = ac.createBuffer(1, ac.sampleRate * 8, ac.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
}
export function volume(level) {
  audio().resume()
  audible = level > 0
  if (!audible) tripMusic.stop()
  master.gain.setTargetAtTime(level, ac.currentTime, 0.035)
}
const surfaces = []
let lastStep = -1
// Pace the contacts from actual ground covered. Running against a tree
// should not keep producing a full-speed gallop.
let walker, lastX, lastZ, contactPhase
export function footfall(game) {
  const w = game.wolf
  if (walker !== w) {
    walker = w
    contactPhase = 0.2
    lastX = w.x
    lastZ = w.z
  }
  const distance = Math.hypot(w.x - lastX, w.z - lastZ)
  lastX = w.x
  lastZ = w.z
  if (
    !ac ||
    !game.speed ||
    !distance ||
    distance > 2 ||
    game.lift ||
    game.jumpHeight ||
    game.aboard ||
    game.hidden ||
    game.courtship
  )
    return
  const stride = game.human ? (2 * Math.PI) / 1.36 : strideAt(game.speed)
  const previous = Math.floor(contactPhase)
  contactPhase += (2 * distance) / stride
  if (previous === Math.floor(contactPhase)) return
  const zone = game.zone || 0,
    steps = (surfaces[zone] ??= [])
  if (!steps.length)
    for (let i = 0; i < 8; i++) {
      const samples = pawStep(zone)
      const take = ac.createBuffer(1, samples.length, pawRate)
      take.copyToChannel(samples, 0)
      steps.push(take)
    }
  const right = Math.floor(contactPhase) % 2
  function pad(delay, weight, side) {
    lastStep =
      (lastStep + 1 + Math.floor(Math.random() * (steps.length - 1))) %
      steps.length
    const src = ac.createBufferSource(),
      level = ac.createGain(),
      pan = ac.createStereoPanner()
    src.buffer = steps[lastStep]
    src.playbackRate.value =
      (game.human ? 0.82 : [1, 0.94, 1.04, 1.09][zone]) *
      (0.88 + Math.random() * 0.22)
    level.gain.value =
      weight *
      (game.stalk ? 0.16 : game.sprint ? 0.55 : 0.37) *
      (0.85 + Math.random() * 0.25)
    pan.pan.value = side
    src.connect(level).connect(pan).connect(master)
    src.start(ac.currentTime + delay)
  }
  const side = right ? 0.15 : -0.15
  const delay = game.sprint && !game.human && right ? 0.019 : 0
  pad(delay, right && game.limp ? 0.56 : right ? 0.78 : 1, side)
  if (!game.human)
    pad(
      delay +
        (game.sprint ? 0.035 : game.stalk ? 0.126 : 0.014) +
        Math.random() * 0.012,
      0.53,
      -side,
    )
}
const lastPlayed = new Map()
export function sound(event) {
  if (event === 'rifle') {
    noise(6500, 0.095, 1.12)
    noise(430, 0.54, 1.65, 0.005)
    noise(1100, 0.44, 0.27, 0.145, -0.58)
    noise(560, 0.65, 0.22, 0.24, 0.55)
    return
  }
  if (event === 'reload') {
    noise(2500, 0.064, 0.48)
    noise(790, 0.105, 0.67, 0.085)
    noise(4300, 0.046, 0.28, 0.15)
    return
  }
  if (event === 'fin') {
    noise(360, 0.75, 1.3)
    noise(3700, 0.47, 0.32, 0.12)
  }
  if (event === 'whiskey') {
    for (let i = 0; i < 3; i++) noise(530 + i * 70, 0.2, 0.55, 0.16 * i)
  }

  if (event === 'howl' || event === 'transform') howl()
  if (event === 'ufo') {
    const sweep = noise(140, 2.8, 1.3)
    if (sweep) {
      sweep.Q.value = 9
      sweep.frequency.exponentialRampToValueAtTime(1150, ac.currentTime + 2.75)
    }
  }
  if (event === 'growl') {
    for (let i = 0; i < 7; i++)
      noise(230 + 50 * Math.sin(i * 0.8), 0.19, 0.8, i * 0.072)
  }
  if (event.type === 'shot' && event.burst) {
    noise(3400, 0.14, 1.06, 0, event.pan)
    noise(410, 0.36, 1.25, 0.008, event.pan)
    noise(1400, 0.11, 0.24, 0.064, event.pan)
    return
  }
  if (event.type === 'shot') {
    noise(4900, 0.39, 1.9, 0, event.pan)
    noise(370, 1.5, 2.1, 0, event.pan)
    noise(820, 1, 0.31, 0.21)
  }
  if (event.type === 'rustle') {
    noise(1800, 0.31, 0.17, 0, event.pan)
    noise(2100, 0.22, 0.12, 0.17, event.pan)
  }
  if (event === 'feed') {
    noise(420, 0.33, 0.87)
    noise(1440, 0.18, 0.27, 0.12)
    noise(330, 0.47, 0.68, 0.26)
  }
  if (event === 'bite') {
    noise(540, 0.35, 0.95)
    noise(2100, 0.14, 0.4, 0.1)
  }
  if (event === 'impact') {
    noise(190, 0.27, 1.7)
    noise(850, 0.13, 0.48, 0.05)
  }
  if (event === 'bone') {
    noise(680, 0.21, 0.48)
    noise(2550, 0.12, 0.22, 0.07)
  }
  if (event === 'scent') {
    noise(1400, 0.36, 0.21)
    noise(1950, 0.26, 0.18, 0.23)
  }
  if (!ac || typeof event !== 'string') return
  // Several dogs can spot the wolf at once, or two goals can unlock
  // together. Keep the transient clear instead of summing identical hits.
  if (event === 'bark' || event === 'achievement') {
    if (ac.currentTime - (lastPlayed.get(event) ?? -Infinity) < 0.25) return
    lastPlayed.set(event, ac.currentTime)
  }
  foley(ac, event, master)
}
let cue, playing
function stopCue() {
  playing?.stop()
  playing = null
}
function score(scene) {
  if (!ac) return
  if (!scene || scene.pups) {
    if (playing) stopCue()
    return
  }
  const offset = scene.time - cueStart
  if (offset < 0 || playing) return
  if (!cue) {
    const samples = renderRomance(24000)
    cue = ac.createBuffer(1, samples.length, 24000)
    cue.copyToChannel(samples, 0)
  }
  if (offset >= cue.duration) return
  playing = ac.createBufferSource()
  playing.buffer = cue
  playing.connect(master)
  playing.start(0, offset)
}
let teller,
  telling = 0
/** Reads one line of the story, or falls silent without a number. */
export async function narrate(line) {
  const turn = ++telling
  teller?.stop()
  teller = null
  if (!line || !ac) return
  const take = await clip('story/' + line)
  // The film may have moved on while the first take was loading.
  if (!take || turn !== telling) return
  const gain = ac.createGain()
  gain.gain.value = 1.5
  teller = ac.createBufferSource()
  teller.buffer = take
  teller.connect(gain).connect(master)
  teller.start()
}
export function quiet() {
  audible = false
  tripMusic?.stop()
  stopCue()
  if (ac) master.gain.setTargetAtTime(0, ac.currentTime, 0.045)
}
let environment
export function pulse(game, dt) {
  if (audible) tripMusic.play(game)
  score(game.courtship)
  if (game.courtship) return
  if (!ac) return
  const now = ac.currentTime
  if (environment?.game !== game)
    environment = { game, wind: now + 2 + Math.random() * 5 }
  function due(id, min, spread) {
    if (environment[id] > now) return false
    environment[id] = now + min + Math.random() * spread
    return true
  }
  const pan = () => Math.random() * 1.5 - 0.75
  if (game.aboard) {
    // The cabin takes over from forest ambience. Short overlapping motor
    // pulses tighten toward ejection, with a scanner moving between ears.
    const phase = Math.min(1, game.aboard.time / (game.aboard.duration || 8))
    if (due('cabin', 0.52 - phase * 0.3, 0.08)) {
      const motor = noise(115 + phase * 90, 0.86, 0.32)
      motor.Q.value = 7
    }
    if (due('scan', 1.12, 0.65)) {
      const scan = noise(
        470,
        0.74,
        0.08,
        0,
        Math.sin(game.aboard.time * 2) * 0.8,
      )
      scan.Q.value = 13
      scan.frequency.exponentialRampToValueAtTime(1720, now + 0.58)
    }
    return
  }
  if (!game.hidden && !game.storm && due('wind', 6, 14)) {
    const gust = noise(
      game.zone ? 610 : 365,
      3 + Math.random() * 2,
      0.09,
      0,
      pan(),
    )
    gust.frequency.linearRampToValueAtTime(170 + Math.random() * 250, now + 2.7)
  }
  if (game.dig && due('dig', 0.14, 0.13)) noise(1600, 0.26, 0.31)
  if (game.heli && due('rotor', 0.09, 0.033))
    noise(149, 0.16, game.hidden ? 0.09 : 0.46)
  if (game.ufo && due('ship', 0.29, 0.16))
    noise(510 + 80 * Math.sin(game.time * 5), 0.52, game.hidden ? 0.03 : 0.12)
  if (game.storm && due('storm', 0.72, 0.61)) {
    const wet = game.weather === 'Rain'
    noise(
      wet ? 4900 : 510,
      2.6,
      game.storm * (game.hidden ? 0.028 : wet ? 0.084 : 0.38) + 0.002,
      0,
      pan(),
    )
  }
  if (game.atCamp && due('fire', 0.08, 0.41))
    noise(
      1500 + Math.random() * 2300,
      0.08,
      0.05 * Math.random() + 0.01,
      0,
      pan(),
    )
  if (
    game.markProgress > 0.22 &&
    game.markProgress < 0.96 &&
    due('splash', 0.035, 0.057)
  )
    noise(1200 + Math.random() * 1900, 0.18, 0.085 + Math.random() * 0.08)
  if (game.wolf.hp < 40 && due('heart', 1.35, 1.17)) {
    noise(95, 0.26, 0.98)
    noise(110, 0.2, 0.64, 0.16)
  }
  if (game.wolf.energy < 34 && due('pant', 0.87, 0.81)) {
    noise(1100, 0.47, 0.14)
    noise(570, 0.42, 0.26, 0.04)
  }
}

// A breathy vocal fold sweep with a quiet, delayed reflection off the ridge.
function howl() {
  if (!ac) return
  const pitch = 0.93 + Math.random() * 0.12
  const shape = Float32Array.from({ length: 180 }, (_, i) => {
    const t = i / 179
    return (
      pitch *
      (276 +
        182 * (1 - Math.exp(-17 * t)) -
        91 * t ** 2 +
        4 * Math.sin(34 * t) +
        1.6 * Math.sin(82 * t))
    )
  })
  for (const echo of [false, true]) {
    const start = ac.currentTime + (echo ? 0.37 : 0),
      gain = ac.createGain()
    const osc = ac.createOscillator()
    const harmonics = Float32Array.from([
      0, 1, 0.26, 0.11, 0.05, 0.03, 0.015, 0.02,
    ])
    osc.setPeriodicWave(
      ac.createPeriodicWave(new Float32Array(harmonics.length), harmonics),
    )
    osc.frequency.setValueCurveAtTime(shape, start, 1.92)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(echo ? 0.027 : 0.14, start + 0.27)
    gain.gain.linearRampToValueAtTime(echo ? 0.018 : 0.088, start + 1.28)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.94)
    osc.connect(gain).connect(master)
    osc.start(start)
    osc.stop(start + 2)
  }
  noise(880, 1.7, 0.18)
}
