// Loose aboard the saucer. Everything here is plain simulation in the cabin's
// own metres, with the dais at the origin; src/aboard.js draws it.
const { sin, cos, PI, min, max, hypot, abs, exp, atan2 } = Math

/** The observers: where they stand for the scan, their size and resilience. */
export const crew = [
  { x: -0.45, z: -2.75, size: 1.06, hp: 4 },
  { x: 1.35, z: -2.75, size: 0.95, hp: 3 },
  { x: -2.2, z: -1.95, size: 0.98, hp: 3 },
  { x: 2.62, z: -1.5, size: 0.66, hp: 2 },
]
/** Lecterns, as [bearing from +z, angular width]. */
export const consoles = [
  [PI + 0.16, 0.62],
  [PI - 0.46, 0.44],
  [PI + 0.85, 0.5],
]
export const scanLength = 8,
  returnLength = 2.6,
  swingLength = 0.4,
  chargeLength = 0.85
const contact = 0.13,
  reach = 2.2,
  hull = 6.05

// Each lectern collides as a short row of posts.
const posts = consoles.flatMap(([a, w]) =>
  [-0.5, 0, 0.5].map((k) => ({
    x: sin(a + k * w) * 2.1,
    z: cos(a + k * w) * 2.1,
    r: 0.24,
  })),
)
const turn = (a) => atan2(sin(a), cos(a))
const bearing = (a, b) => atan2(b.x - a.x, a.z - b.z)
const gap = (a, b) => hypot(a.x - b.x, a.z - b.z)
const fade = (v, dt) => max(0, v - dt)

function push(a, from, room) {
  let dx = a.x - from.x,
    dz = a.z - from.z,
    d = hypot(dx, dz)
  if (d >= room) return
  if (d < 1e-4) {
    dx = 0
    dz = d = 1
  }
  a.x = from.x + (dx / d) * room
  a.z = from.z + (dz / d) * room
}
function settle(a, r) {
  for (const p of posts) push(a, p, p.r + r)
  const d = hypot(a.x, a.z),
    edge = hull - r
  if (d > edge) {
    a.x *= edge / d
    a.z *= edge / d
  }
}

export function board(g) {
  const { yaw, pitch = 0 } = g.wolf
  g.aboard = {
    phase: 'scan',
    // Seconds into the current phase. The scan and return last `duration`.
    time: 0,
    duration: scanLength,
    remaining: crew.length,
    total: crew.length,
    human: !!g.human,
    from: { yaw, pitch },
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    steps: 0,
    body: 0,
    swing: 0,
    want: 0,
    struck: true,
    stagger: 0,
    shock: 0,
    shocks: 0,
    shots: 0,
    blows: 0,
    volley: 1.6,
    target: -1,
    shot: null,
    burst: null,
    aliens: crew.map(({ x, z, hp }) => ({
      x,
      z,
      hp,
      max: hp,
      yaw: bearing({ x, z }, { x: 0, z: 0 }),
      vx: 0,
      vz: 0,
      charge: 0,
      aim: 0,
      stun: 0,
      hurt: 0,
      dead: false,
      fall: 0,
    })),
  }
  g.ufo = null
  for (const a of [g.wolf, ...g.actors]) a.lift = a.pull = 0
  g.lift =
    g.jumpHeight =
    g.jumpVelocity =
    g.vx =
    g.vz =
    g.speed =
    g.strike =
    g.hit =
    g.bite =
      0
  g.sprint = g.vision = g.scent = g.gripping = false
  g.events.push('abduct')
  g.say('Inside the UFO')
}

function enter(g, phase, duration) {
  Object.assign(g.aboard, { phase, duration, time: 0 })
}
function breakLoose(g) {
  enter(g, 'fight', scanLength)
  g.wolf.yaw = g.wolf.pitch = 0
  g.events.push('growl')
  g.say('You broke loose  ·  Take down all ' + g.aboard.total + ' aliens')
}

// The nearest alien ahead, or any that is already within arm's length.
function pick(s, yaw) {
  let best = -1,
    score = Infinity
  s.aliens.forEach((a, i) => {
    if (a.dead) return
    const d = gap(s, a),
      off = abs(turn(bearing(s, a) - yaw))
    if (d > reach + 0.6 || (off > 1.2 && d > 1.35)) return
    const rank = d + off * 0.8
    if (rank < score) {
      score = rank
      best = i
    }
  })
  return best
}
function strike(g, s) {
  s.struck = true
  const a = s.aliens[s.target]
  if (!a || gap(s, a) > reach) return
  const to = bearing(s, a)
  a.hp = max(0, a.hp - (g.attackPower || 1))
  a.hurt = 1
  a.stun = 0.45
  a.charge = 0
  a.vx = sin(to) * 3.4
  a.vz = -cos(to) * 3.4
  s.blows++
  s.burst = { x: a.x, z: a.z, y: 1.15, age: 0, big: !a.hp }
  g.events.push('impact')
  if (a.hp) return
  a.dead = true
  s.remaining--
  g.events.push('disarm')
  g.say(
    s.remaining
      ? s.remaining + (s.remaining > 1 ? ' aliens' : ' alien') + ' left'
      : 'Ship cleared  ·  Returning',
  )
}
function move(g, s, dt, input) {
  const { yaw } = g.wolf
  let x = input.x || 0,
    z = input.z || 0
  const l = max(1, hypot(x, z)),
    pace = s.stagger ? 0 : input.run ? 4.6 : 2.9
  x /= l
  z /= l
  const k = 1 - exp(-dt * (s.stagger ? 5 : 13))
  s.vx += ((sin(yaw) * z + cos(yaw) * x) * pace - s.vx) * k
  s.vz += ((sin(yaw) * x - cos(yaw) * z) * pace - s.vz) * k
  const { x: ox, z: oz } = s
  s.x += s.vx * dt
  s.z += s.vz * dt
  for (const a of s.aliens) if (!a.dead) push(s, a, 0.78)
  settle(s, 0.42)
  s.speed = min(hypot(s.x - ox, s.z - oz) / max(dt, 1e-4), 6)
  s.steps += s.speed * dt * 1.36
  // Swing at the target; otherwise face the way you run.
  const a = s.aliens[s.target],
    face =
      s.swing && a
        ? bearing(s, a)
        : s.speed > 0.4 && !s.stagger
          ? atan2(s.vx, -s.vz)
          : yaw
  s.body += turn(face - s.body) * (1 - exp(-dt * 16))
}
function attack(g, s, dt, input) {
  // A tap during the last blow still earns the next one.
  s.want = input.feed ? 0.22 : fade(s.want, dt)
  s.swing = fade(s.swing, dt)
  if (!s.swing) {
    s.target = pick(s, g.wolf.yaw)
    if (s.want && !s.stagger) {
      s.swing = swingLength
      s.want = 0
      s.struck = false
      g.events.push('bite')
      const a = s.aliens[s.target]
      if (a && gap(s, a) > 1.2) {
        const to = bearing(s, a)
        s.vx += sin(to) * 4.5
        s.vz -= cos(to) * 4.5
      }
    }
  }
  if (!s.struck && s.swing <= swingLength - contact) strike(g, s)
}
function fire(g, s, a) {
  const range = gap(a, s),
    off = turn(bearing(a, s) - a.aim),
    // The bolt is narrow: a step to the side after the warning avoids it.
    hit = abs(off) < PI / 2 && abs(sin(off) * range) < 0.5
  let long = 0.5
  while (
    long < 12 &&
    hypot(a.x + sin(a.aim) * long, a.z - cos(a.aim) * long) < hull + 0.5
  )
    long += 0.25
  s.shot = { x: a.x, z: a.z, yaw: a.aim, range: hit ? range : long, age: 0 }
  g.events.push('throw')
  if (!hit) return
  s.stagger = 0.32
  s.shock = 1
  s.shocks++
  s.vx = sin(a.aim) * 4.5
  s.vz = -cos(a.aim) * 4.5
}
function observe(g, s, a, i, dt) {
  a.hurt = fade(a.hurt, dt * 3.2)
  if (a.dead) {
    a.fall = min(1, a.fall + dt / 1.1)
    return
  }
  const d = gap(a, s),
    to = bearing(a, s)
  let vx = 0,
    vz = 0
  if (a.stun) a.stun = fade(a.stun, dt)
  else if (a.charge) {
    a.charge += dt
    // The aim follows at first, then locks so that there is time to dodge.
    if (a.charge < chargeLength * 0.55) a.aim = to
    a.yaw = a.aim
    if (a.charge >= chargeLength) {
      a.charge = 0
      s.volley = 1.1 + 0.25 * s.remaining
      fire(g, s, a)
    }
  } else {
    // Back away when crowded, otherwise circle at a scholarly distance.
    const away = d < 2.6 ? 1 : d > 4 ? -1 : 0,
      side = (i % 2 ? 1 : -1) * 0.65,
      pace = 1.35
    vx = (-sin(to) * away + cos(to) * side) * pace
    vz = (cos(to) * away + sin(to) * side) * pace
    a.yaw += turn(to - a.yaw) * (1 - exp(-dt * 7))
  }
  const k = 1 - exp(-dt * 6)
  a.vx += (vx - a.vx) * k
  a.vz += (vz - a.vz) * k
  a.x += a.vx * dt
  a.z += a.vz * dt
  for (const b of s.aliens) if (b !== a && !b.dead) push(a, b, 0.8)
  settle(a, 0.34)
}
function volley(g, s, dt) {
  if (s.aliens.some((a) => a.charge)) return
  s.volley = fade(s.volley, dt)
  if (s.volley) return
  const ready = s.aliens.filter((a) => !a.dead && !a.stun)
  if (!ready.length) return
  // Take turns, so the threat keeps coming from a new side.
  const a = ready[s.shots++ % ready.length]
  a.charge = 1e-3
  a.aim = bearing(a, s)
  g.events.push('trapTick')
}

function finish(g) {
  const { from, human } = g.aboard
  g.aboard = null
  g.hybrid = 75
  g.humanHybrid = human
  g.human = human
  g.shift = human ? 1 : 0
  g.robot = g.curse = 0
  Object.assign(g.wolf, from, { energy: 100 })
  g.events.push('release')
  g.say(
    (human ? 'Human-alien hybrid' : 'Alien hybrid') +
      '  ·  Faster, stronger, tougher for 75 seconds',
  )
}

export function aboardTick(g, dt, input) {
  const s = g.aboard
  s.time += dt
  if (s.phase === 'scan') {
    if (input.skip || s.time >= s.duration) breakLoose(g)
    return
  }
  for (const key of ['shot', 'burst'])
    if (s[key] && (s[key].age += dt) > 0.7) s[key] = null
  s.shock = fade(s.shock, dt * 2)
  s.stagger = fade(s.stagger, dt)
  if (s.phase === 'return') {
    s.swing = fade(s.swing, dt)
    // The beam gathers you back to the dais before it lets you down.
    const k = 1 - exp(-dt * 4)
    s.x -= s.x * k
    s.z -= s.z * k
    s.speed = 0
    for (const a of s.aliens) a.fall = min(1, a.fall + dt / 1.1)
    if (s.time >= s.duration) finish(g)
    return
  }
  move(g, s, dt, input)
  attack(g, s, dt, input)
  for (let i = 0; i < s.aliens.length; i++) observe(g, s, s.aliens[i], i, dt)
  volley(g, s, dt)
  if (!s.remaining) enter(g, 'return', returnLength)
}

/** One line for the HUD; empty when not aboard. */
export function boardingHint(g, touch) {
  const s = g.aboard
  if (!s) return ''
  if (s.phase === 'scan') return (touch ? 'Tap' : 'Enter') + ' to break loose'
  if (s.phase === 'return') return 'Ship cleared  ·  Returning to the ridge'
  return (
    (touch
      ? 'Stick to move  ·  Bite to attack'
      : 'WASD to move  ·  Click or Z to attack') +
    '  ·  ' +
    s.remaining +
    ' left'
  )
}
