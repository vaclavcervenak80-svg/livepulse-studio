import { audio, clip } from './sound.js'
import { foley } from './foley.js'
import { camp } from './survival.js'
import { shop } from './trade.js'
import { bearing, range } from './senses.js'
const { sin, cos, hypot, min, max, floor, random, abs, PI } = Math
const pick = (list) => list[floor(random() * list.length)]
const meleeReach = { Hound: 1.2, Caveman: 2.1, 'Rabid human': 1.3 }
const files = [
  'deer-step-1',
  'deer-step-2',
  'stag-call-1',
  'stag-call-2',
  'doe-call-1',
  'doe-call-2',
  'hare-step',
  'hare-call',
  'boot-1',
  'boot-2',
  'hunter-call-1',
  'hunter-call-2',
  'hunter-call-3',
  'hunter-aim',
  'hunter-reload',
  'bear-step',
  'bear-breath',
  'bear-roar',
  'wolf-call-1',
  'wolf-call-2',
  'shark',
  'shark-lunge',
  'helicopter',
  'ufo',
  'snowmobile',
  'fire',
  'shop',
  'bottle',
  'bone',
  'bump',
  'rock',
  'cover',
]
const creatures = {
  Stag: {
    steps: ['deer-step-1', 'deer-step-2'],
    calls: ['stag-call-1', 'stag-call-2'],
    stride: 1.5,
    rate: 0.9,
  },
  Doe: {
    steps: ['deer-step-1', 'deer-step-2'],
    calls: ['doe-call-1', 'doe-call-2'],
    stride: 1.4,
    rate: 1.12,
  },
  Hare: { steps: ['hare-step'], calls: ['hare-call'], stride: 1.5, rate: 1 },
  Hunter: {
    steps: ['boot-1', 'boot-2'],
    calls: ['hunter-call-1', 'hunter-call-2', 'hunter-call-3'],
    stride: 0.85,
    rate: 1,
  },
  Bear: { steps: ['bear-step'], calls: [], stride: 1.3, rate: 1 },
}

/** Loudness and stereo position of something at a bearing and distance. */
export function placed(rel, d) {
  const behind = max(0, -cos(rel))
  return {
    pan: sin(rel) * min(1, d / 1.5),
    gain: 10 ** (-(d * 0.5) / 20),
    // A duller, lower sound is behind you.
    cutoff: 18000 * (1 - behind) + 1500 * behind,
    rate: 1 - 0.12 * behind,
  }
}

/** The positional sound world of blind mode. */
export function createEars() {
  let ac, bus, duck
  const buffers = new Map(),
    loops = new Map()
  let memory = new WeakMap(),
    last = null,
    level = 0
  function start() {
    if (ac) return
    ac = audio()
    bus = ac.createGain()
    duck = ac.createGain()
    const limit = ac.createDynamicsCompressor()
    limit.threshold.value = -14
    limit.ratio.value = 12
    bus.gain.value = level
    bus.connect(duck).connect(limit).connect(ac.destination)
    for (const name of files)
      clip('sfx/' + name).then((b) => b && buffers.set(name, b))
  }
  function chain(at, gain) {
    const filter = ac.createBiquadFilter(),
      volume = ac.createGain(),
      pan = ac.createStereoPanner()
    filter.frequency.value = at.cutoff
    volume.gain.value = gain * at.gain
    pan.pan.value = at.pan
    filter.connect(volume).connect(pan).connect(bus)
    return { filter, volume, pan }
  }
  const centre = { pan: 0, gain: 1, cutoff: 18000, rate: 1 }
  function hit(name, gain = 1, at = centre, rate = 1) {
    const buffer = buffers.get(name)
    if (!buffer) return
    const src = ac.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate * at.rate * (0.95 + random() * 0.1)
    src.connect(chain(at, gain).filter)
    src.start()
  }
  function tone(hz, length, gain, at = centre, delay = 0, type = 'triangle') {
    if (!ac) return
    const osc = ac.createOscillator(),
      env = ac.createGain(),
      t = ac.currentTime + delay
    osc.type = type
    osc.frequency.value = hz
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(1, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.001, t + length)
    osc.connect(env).connect(chain(at, gain).filter)
    osc.start(t)
    osc.stop(t + length)
  }
  function signal(name, at = centre, gain = 1) {
    if (ac) foley(ac, name, chain(at, gain).filter, at.rate)
  }
  const beacon = {}
  let round = 0
  function loop(id, name, gain, at, rate = 1) {
    let l = loops.get(id)
    if (!l) {
      const buffer = buffers.get(name)
      if (!buffer) return
      const src = ac.createBufferSource()
      src.buffer = buffer
      src.loop = true
      l = { src, ...chain(at, 0) }
      src.connect(l.filter)
      src.start(0, random() * buffer.duration)
      loops.set(id, l)
    }
    l.round = round
    const t = ac.currentTime
    l.volume.gain.setTargetAtTime(gain * at.gain, t, 0.06)
    l.pan.pan.setTargetAtTime(at.pan, t, 0.04)
    l.filter.frequency.setTargetAtTime(at.cutoff, t, 0.05)
    l.src.playbackRate.setTargetAtTime(rate * at.rate, t, 0.08)
  }
  function sweep(all) {
    for (const [id, l] of loops) {
      if (!all && l.round === round) continue
      l.volume.gain.setTargetAtTime(0, ac.currentTime, 0.05)
      l.src.stop(ac.currentTime + 0.3)
      loops.delete(id)
    }
  }
  // Short cues without a recording. Exact pitch and timing carry the meaning.
  const cues = {
    trap: (at) => signal('trapTick', at),
    cave: (at) => signal('cave', at, 0.84),
    pond: (at) => signal('pond', at),
    stranger: (kind, at) => signal(kind, at),
    reach: () => {
      tone(1250, 0.07, 0.3)
      tone(1650, 0.09, 0.3, centre, 0.06)
    },
    aim: (at = centre, alert = 0.5) =>
      tone(
        620 + 700 * alert,
        0.07,
        0.42,
        { ...at, gain: max(0.4, at.gain) },
        0,
        'square',
      ),
    ping: (at = centre, rel = 0) => {
      const loud = { ...at, gain: max(0.35, at.gain) }
      tone(abs(rel) < 0.17 ? 1050 : 700, 0.12, 0.26, loud)
      if (abs(rel) < 0.17) tone(1570, 0.12, 0.18, loud, 0.05)
    },
    faced: () => tone(1050, 0.1, 0.2),
    tick: (north) => tone(north ? 1400 : 480, 0.04, north ? 0.16 : 0.11),
    trunk: (at = centre) => tone(210, 0.07, 0.3, at),
    home: () => {
      tone(392, 0.16, 0.14)
      tone(587, 0.2, 0.14, centre, 0.12)
    },
    away: () => {
      tone(587, 0.16, 0.14)
      tone(392, 0.2, 0.14, centre, 0.12)
    },
    meal: (at = centre) => {
      tone(330, 0.12, 0.3, at)
      tone(440, 0.16, 0.3, at, 0.11)
    },
    pull: () => {
      for (let i = 0; i < 4; i++)
        tone(500 + i * 220, 0.1, 0.3, centre, i * 0.07)
    },
    dodge: (at = centre) => {
      for (let i = 0; i < 3; i++)
        tone(
          900 - i * 180,
          0.09,
          0.42,
          { ...at, gain: max(0.5, at.gain) },
          i * 0.09,
          'square',
        )
    },
    on: () => {
      tone(523, 0.12, 0.25)
      tone(784, 0.18, 0.25, centre, 0.1)
    },
    off: () => {
      tone(784, 0.12, 0.25)
      tone(523, 0.18, 0.25, centre, 0.1)
    },
  }
  const recall = (a) => {
    if (!memory.has(a))
      memory.set(a, { step: 0, call: random() * 2.5, every: 0 })
    return memory.get(a)
  }
  // Runs `fn` every `gap` seconds for one thing in the world.
  function every(a, dt, gap, fn) {
    const m = recall(a)
    m.every -= dt
    if (m.every > 0) return
    m.every = gap
    fn()
  }
  function creature(g, a, d, dt) {
    const w = g.wolf,
      m = recall(a),
      kind = creatures[a.kind]
    if (!kind) return
    const rel = bearing(w, a),
      at = placed(rel, d)
    if (a.sled) loop(a, 'snowmobile', 0.8, at, a.speed ? 1.15 : 0.85)
    else {
      m.step += a.speed * dt
      if (m.step > kind.stride) {
        m.step = 0
        hit(pick(kind.steps), a.hunter || a.bear ? 0.85 : 0.6, at, kind.rate)
      }
    }
    m.call -= dt
    if (m.call <= 0) {
      m.call = 2.5 + random() * 2.5
      if (kind.calls.length && !a.alert && !(a.panic > 0))
        hit(pick(kind.calls), 0.7, at)
    }
    if (a.bear) {
      loop(a, 'bear-breath', a.angry ? 1 : 0.7, at, a.angry ? 1.35 : 1)
      if (a.angry && !m.angry) hit('bear-roar', 1, at)
      m.angry = !!a.angry
    }
    if (a.hunter) {
      const aiming = a.alert > 0 && !a.aimAt?.member && !g.human
      if (aiming && !m.aiming) {
        hit('hunter-aim', 1, { ...at, gain: max(0.4, at.gain) })
        m.every = 0.25
      }
      m.aiming = aiming
      if (aiming)
        every(a, dt, 0.5 - 0.41 * a.alert, () => cues.aim(at, a.alert))
      const reloading = a.reload > 0 && !a.rounds
      if (reloading && !m.reload) m.bolt = 0.9
      m.reload = reloading
      if (m.bolt > 0 && (m.bolt -= dt) <= 0) hit('hunter-reload', 0.9, at)
    }
  }
  function encounters(g, dt, near) {
    const w = g.wolf
    const place = (a, d) => placed(bearing(w, a), d)
    const strangers = near(
      (g.strangers ?? []).filter((a) => !a.dead),
      36,
    )
    // The nearest attack gets the dodge signal immediately, even when
    // the attacker is outside the two ordinary calling voices.
    let warned = false
    for (const [i, [d, a]] of strangers.entries()) {
      const m = recall(a)
      // These bites and club strikes do damage on the first attack frame.
      // Warn half a second earlier when closing directly on the player.
      const reach = meleeReach[a.kind]
      const closing =
        reach &&
        !g.hidden &&
        a.cooldown < 0.5 &&
        d < reach + a.speed * 0.55 &&
        cos(bearing(a, w)) > 0.7
      const attacking = a.attack > 0 || closing
      if (
        attacking &&
        !m.attacking &&
        !warned &&
        (!a.victim || a.victim === w)
      ) {
        cues.dodge(place(a, d))
        warned = true
        m.every = 1.2
      }
      m.attacking = attacking
      if (i < 2 && !m.attacking) {
        if (i && !m.every) m.every = 0.65
        every(a, dt, 3 + random() * 2, () => cues.stranger(a.kind, place(a, d)))
      }
    }
    for (const [d, a] of near(
      (g.traps ?? []).filter((a) => a.armed),
      14,
    ).slice(0, 1)) {
      const m = recall(a)
      // Compare elapsed time to the current distance, so sprinting in
      // doesn't leave us waiting on a distant trap's long interval.
      m.elapsed = (m.elapsed ?? Infinity) + dt
      if (m.elapsed >= 0.24 + d * 0.105) {
        cues.trap(place(a, d))
        m.elapsed = 0
      }
    }
    for (const [d, a] of near(g.caves ?? [], 24).slice(0, 1))
      every(a, dt, 3.8 + random(), () => cues.cave(place(a, d)))
    // A large pond can have its centre well out of earshot.
    for (const [d, a] of near(g.ponds ?? [], 16, (a) =>
      max(0, range(w, a) - a.radius),
    ).slice(0, 1))
      every(a, dt, 2.5 + random(), () => cues.pond(place(a, d)))
  }
  function body(g, dt, s) {
    const w = g.wolf
    // Feel for trunks and rocks: a knock on contact, a low tick just before.
    const wanted = hypot(g.vx, g.vz) * dt,
      moved = hypot(w.x - s.x, w.z - s.z)
    s.knock -= dt
    if (
      !g.jumpHeight &&
      wanted > 0.015 &&
      moved < wanted * 0.6 &&
      s.knock <= 0 &&
      !g.hit
    ) {
      const block = g.nearby(w).find((o) => range(w, o) < o.r + 0.42)
      if (block) {
        s.knock = 0.55
        hit(block.rock ? 'rock' : 'bump', 0.8, placed(bearing(w, block), 1))
      }
    }
    if (g.speed > 1 && !g.backwards && !g.jumpHeight) {
      const reach = 1.1 + g.speed * 0.32
      let ahead,
        near = reach
      for (const o of g.nearby(w)) {
        const d = range(w, o),
          rel = bearing(w, o)
        if (d < near && cos(rel) > 0 && abs(sin(rel) * d) < o.r + 0.4) {
          near = d
          ahead = o
        }
      }
      if (ahead && ahead !== s.ahead) cues.trunk(placed(bearing(w, ahead), 2))
      s.ahead = ahead
    }
    const eighth = Math.round(w.yaw / (PI / 4))
    if (eighth !== s.eighth) cues.tick(((eighth % 8) + 8) % 8 === 0)
    const ready = g.target(false)
    if (ready && ready !== s.ready) cues.reach()
    if (g.cover !== s.cover)
      hit('cover', g.cover ? 0.55 : 0.25, centre, g.cover ? 1 : 0.7)
    if (g.inside !== s.inside) cues[g.inside ? 'home' : 'away']()
    Object.assign(s, {
      x: w.x,
      z: w.z,
      eighth,
      ready,
      cover: g.cover,
      inside: g.inside,
    })
  }
  return {
    start,
    cues,
    hit,
    get running() {
      return loops.size
    },
    level(value) {
      level = value
      if (bus) bus.gain.setTargetAtTime(value, ac.currentTime, 0.03)
    },
    talking(on) {
      if (duck) duck.gain.setTargetAtTime(on ? 0.6 : 1, ac.currentTime, 0.08)
    },
    /** Silences the world while a menu is open. */
    still() {
      if (loops.size) sweep(true)
    },
    world(g, dt, tracked) {
      if (!ac || dt <= 0) return
      const w = g.wolf
      if (!last || last.g !== g) {
        memory = new WeakMap()
        last = {
          g,
          x: w.x,
          z: w.z,
          knock: 0,
          eighth: Math.round(w.yaw / (PI / 4)),
          cover: g.cover,
          inside: g.inside,
        }
      }
      if (g.courtship || g.aboard) return this.still()
      if (g.vision) dt *= 0.35
      round++
      const near = (list, reach, distance = (a) => range(w, a)) =>
        list
          .map((a) => [distance(a), a])
          .filter(([d]) => d < reach)
          .sort((a, b) => a[0] - b[0])
      const at = (a) => placed(bearing(w, a), range(w, a))
      encounters(g, dt, near)
      const live = g.actors.filter((a) => !a.dead && !a.eaten)
      const threat = (a) => a.hunter || a.bear
      // Few voices at once, threats first, so the scene stays readable.
      for (const [d, a] of [
        ...near(live.filter(threat), 48).slice(0, 5),
        ...near(
          live.filter((a) => !threat(a)),
          42,
        ).slice(0, 4),
      ])
        creature(g, a, d, dt)
      for (const [d, a] of near(
        g.wolves.filter((a) => !a.member),
        40,
      ).slice(0, 2)) {
        const m = recall(a)
        m.call -= dt
        if (m.call > 0) continue
        m.call = 4 + random() * 3
        hit(d < 14 ? 'wolf-call-1' : 'wolf-call-2', 0.75, at(a))
      }
      for (const s of g.sharks) {
        const m = recall(s)
        loop(s, 'shark', g.bait ? 0.4 : 1, at(s))
        if (!g.bait && s.phase !== m.phase) {
          if (s.phase === 'circle') cues.dodge(at(s))
          if (s.phase === 'breach') hit('shark-lunge', 1, at(s))
        }
        m.phase = s.phase
      }
      if (g.heli) {
        loop('heli', 'helicopter', 0.7, at(g.heli))
        if (g.heli.aim)
          every(g.heli, dt, 0.5 - 0.41 * g.heli.aim, () =>
            cues.aim(at(g.heli), g.heli.aim),
          )
      }
      if (g.ufo) {
        loop('ufo', 'ufo', 0.8, at(g.ufo))
        if (w.pull > 0) every(g.ufo, dt, 0.45, cues.pull)
      }
      for (const [, b] of near(g.bottles, 20).slice(0, 1))
        every(b, dt, 1.6, () => hit('bottle', 0.7, at(b)))
      for (const [d, a] of near(
        g.actors.filter((a) => a.dead && !a.eaten && !a.looted && !a.playerFed),
        18,
      ).slice(0, 2))
        if (a !== tracked && !(g.feed && d < 3))
          every(a, dt, 1.7, () =>
            a.hunter ? hit('bone', 0.7, at(a)) : cues.meal(at(a)),
          )
      if (range(w, camp) < 36) loop('fire', 'fire', 0.75, at(camp))
      if (range(w, shop) < 36) loop('shop', 'shop', 0.55, at(shop))
      if (tracked) {
        const d = range(w, tracked),
          rel = bearing(w, tracked)
        every(beacon, dt, min(1.6, 0.35 + d * 0.035), () =>
          cues.ping(placed(rel, d), rel),
        )
      }
      if (!g.hidden && !g.lift) body(g, dt, last)
      else Object.assign(last, { x: w.x, z: w.z })
      sweep()
    },
  }
}
