import { angle, direction, height } from './sim.js'
import { boomerangHit, quarry } from './outlaw.js'
import { wounded } from './survival.js'

const { sin, cos, hypot, min, max, abs, PI } = Math
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const live = (a) => !a.dead && !a.eaten && !(a.lift > 1)
const airborne = (g) => g.jumpHeight > 0.85 || g.lift > 1
const health = {
  Hound: 2,
  Caveman: 3,
  'Rabid human': 2,
  Kangaroo: 2,
  Alligator: 4,
}

export function stranger(kind, x, z, home = { x, z }) {
  return {
    kind,
    ...(kind === 'Kangaroo' ? { stars: 0, heat: 0 } : {}),
    x,
    z,
    home,
    stranger: true,
    dealer: kind === 'Bigfoot' || kind === 'Yeti',
    hp: health[kind] ?? 1,
    dead: false,
    fall: 0,
    yaw: 0,
    walk: 0,
    speed: 0,
    attack: 0,
    cooldown: 0,
  }
}

function move(g, a, yaw, speed, dt) {
  a.yaw = g.steer(a, yaw, speed)
  const { x, z } = a
  g.move(a, sin(a.yaw) * speed * dt, -cos(a.yaw) * speed * dt)
  const moved = hypot(a.x - x, a.z - z)
  a.speed = moved / dt
  a.walk += moved * (a.kind === 'Kangaroo' ? 2.2 : 1.65)
}

function goHome(g, a, dt) {
  if (distance(a, a.home) > 0.55) move(g, a, direction(a, a.home), 3, dt)
}

function hound(g, a, dt) {
  if (g.hidden || g.human) return
  let target = g.wolf
  for (const w of g.wolves) {
    if (
      w.member &&
      live(w) &&
      !w.wound &&
      !w.pin &&
      !(g.time < w.safeStep) &&
      distance(a, w) < distance(a, target)
    )
      target = w
  }
  const d = distance(a, target)
  if (d > 60) return goHome(g, a, dt)
  a.yaw = direction(a, target)
  a.bark = max(0, (a.bark || 0) - dt)
  if (!a.bark && d < 23 && g.clear(a, target)) {
    a.bark = 5
    g.events.push('bark')
    for (const hunter of g.actors)
      if (hunter.hunter && live(hunter) && distance(hunter, a) < 52)
        g.investigate(hunter, target)
  }
  if (d > 1.2) return move(g, a, a.yaw, 8.5, dt)
  if (a.cooldown || !g.clear(a, target)) return
  a.attack = 1
  // A packmate gets one second to move after the pin wears off.
  a.cooldown = target === g.wolf ? 1.8 : 4
  if (target === g.wolf) {
    if (!airborne(g)) wounded(g, 12, 'Caught by a hound')
  } else {
    target.pin = 3
    g.woundWolf(target, 3)
  }
}

function humanoid(g, a, dt) {
  const rabid = a.kind === 'Rabid human'
  const d = distance(a, g.wolf)
  if (rabid && a.flee > 0) {
    a.flee -= dt
    return move(g, a, a.escape, 6.5, dt)
  }
  if (
    g.hidden ||
    (rabid ? g.human || g.curse || d > 24 : distance(a.home, g.wolf) > 12)
  )
    return goHome(g, a, dt)
  a.yaw = direction(a, g.wolf)
  if (d > (rabid ? 1.3 : 2.1)) return move(g, a, a.yaw, rabid ? 6.8 : 4.8, dt)
  if (a.cooldown || !g.clear(a, g.wolf)) return
  a.attack = 1
  a.cooldown = 1.8
  if (airborne(g)) return
  if (!rabid) return wounded(g, 23, 'Struck by a caveman')
  wounded(g, 9, 'Bitten by a rabid human')
  if (!g.fury && !g.end) {
    g.curse = 45
    g.events.push('biteCurse')
  }
  a.escape = a.yaw + PI
  a.flee = 8
}

function kangaroo(g, a, dt) {
  const target = quarry(g, a, dt)
  if (!target) {
    a.winding = false
    return goHome(g, a, dt)
  }
  // Commit the aim during the windup so a sidestep or bite can counter it.
  if (a.winding) {
    if (a.attack > 0.55) return
    a.winding = false
    g.events.push('boomerang')
    g.projectiles.push({
      kind: 'Boomerang',
      x: a.x,
      z: a.z,
      y: height(a.x, a.z) + 1,
      yaw: a.yaw,
      age: 0,
      owner: a,
      range: a.throwRange,
    })
    return
  }
  const d = distance(a, target)
  a.yaw = direction(a, target)
  if (d > 17 || !g.clear(a, target)) {
    move(g, a, a.yaw, 5 + 2.6 * sin(a.walk), dt)
    return
  }
  if (a.cooldown) return
  a.cooldown = 3.4
  a.attack = 1
  a.winding = true
  a.throwRange = d + 2
}

function ambush(g, a, dt) {
  const inPond = (t) =>
    live(t) &&
    distance(a.home, t) < a.home.radius + 1.6 &&
    !(g.hidden && (t === g.wolf || t.member))
  // Lock the warning to a single victim. Stepping back onto land,
  // jumping or breaking line of sight during the windup beats the snap.
  if (a.victim) {
    if (a.attack > 0.5) return
    const t = a.victim
    a.victim = null
    a.cooldown = 2.6
    g.events.push('snap')
    if (!inPond(t) || distance(a, t) > 2.7 || !g.clear(a, t)) return
    if (t === g.wolf) {
      if (!airborne(g)) wounded(g, 32, 'Caught by an alligator')
    } else if (g.wolves.includes(t)) g.woundWolf(t, 6)
    else if (g.actors.includes(t)) {
      // An environmental kill must never call connect, wanted or drop loot.
      t.dead = true
      t.hp = t.fall = t.speed = t.alert = 0
      t.downAt = g.time
      t.impact = { time: g.time, angle: direction(a, t), force: 1.2 }
      if (t.hunter) {
        t.looted = true
        t.lootedAt = g.time - 1
        t.sled = false
        if (g.danger === t) g.danger = null
      }
    }
    return
  }
  if (a.cooldown) return goHome(g, a, dt)
  let target,
    nearest = Infinity
  for (const t of [g.wolf, ...g.wolves, ...g.actors]) {
    if (!inPond(t) || t.wound) continue
    const d = distance(a, t)
    if (d < nearest && g.clear(a, t)) {
      nearest = d
      target = t
    }
  }
  if (!target) return goHome(g, a, dt)
  a.yaw = direction(a, target)
  if (nearest > 2.3) return move(g, a, a.yaw, 6.4, dt)
  a.attack = 1
  a.victim = target
}

const rockSpeed = 26
export function throwRock(g) {
  if (
    !g.human ||
    g.hidden ||
    g.end ||
    g.cooldown ||
    g.dig ||
    g.shopping ||
    g.courtship ||
    g.aboard ||
    g.lift > 1
  )
    return
  const p = g.wolf
  let target,
    best = Infinity
  for (const t of [...g.actors, ...g.strangers]) {
    if (!live(t) || t.dealer) continue
    const gap = distance(p, t)
    const offset = abs(angle(direction(p, t) - p.yaw))
    const score = offset * 18 + gap
    if (gap > 24 || offset > 0.35 || score >= best || !g.clear(p, t)) continue
    best = score
    target = t
  }
  const y = height(p.x, p.z) + 1.45 + (g.jumpHeight || 0)
  let yaw = p.yaw,
    vy = 2.7
  if (target) {
    // Lead running prey at release. The trajectory stays fixed after that.
    const aim = { x: target.x, z: target.z }
    for (let i = 0; target.speed && i < 4; i++) {
      const lead = (distance(p, aim) / rockSpeed) * target.speed
      aim.x = target.x + sin(target.yaw) * lead
      aim.z = target.z - cos(target.yaw) * lead
    }
    yaw = direction(p, aim)
    const flight = max(0.03, distance(p, aim) / rockSpeed)
    vy =
      (height(aim.x, aim.z) + (target.hare ? 0.3 : 0.85) - y) / flight +
      4.9 * flight
  }
  g.throwTime = 0.45
  g.cooldown = 0.72
  g.events.push('throw')
  g.projectiles.push({ kind: 'Rock', x: p.x, z: p.z, y, yaw, vy, age: 0 })
}

function flightStep(g, s, dt) {
  const rock = s.kind === 'Rock'
  const step = (rock ? rockSpeed : 17) * dt
  if (!rock && s.age * 17 >= s.range) {
    if (distance(s, s.owner) <= step + 0.2) return false
    s.yaw = direction(s, s.owner)
  }
  // clear() ignores obstacles centered on segment endpoints. Overlap samples.
  const before = { x: s.x - sin(s.yaw) * 0.04, z: s.z + cos(s.yaw) * 0.04 }
  s.age += dt
  s.x += sin(s.yaw) * step
  s.z -= cos(s.yaw) * step
  if (!g.clear(before, s) || s.age > (rock ? 1.25 : 3.2)) return false
  const ground = height(s.x, s.z)
  if (rock) {
    s.y += (s.vy - 4.9 * dt) * dt
    s.vy -= 9.8 * dt
    if (s.y < ground) return false
    for (const t of [...g.actors, ...g.strangers]) {
      if (!live(t) || t.dealer || distance(s, t) > (t.hare ? 0.5 : 0.8))
        continue
      if (s.y > height(t.x, t.z) + (t.hare ? 0.72 : 1.9) || !g.clear(s, t))
        continue
      g.connect(t, true)
      return false
    }
  } else {
    s.y = ground + 0.77 + 0.15 * sin(s.age * 6)
    if (!s.hit) s.hit = boomerangHit(g, s)
  }
  return true
}

export function encountersTick(g, dt) {
  if (dt <= 0 || g.end) return
  g.throwTime = max(0, (g.throwTime || 0) - dt)
  for (const a of g.strangers) {
    if (a.critter) continue
    a.speed = 0
    a.cooldown = max(0, (a.cooldown || 0) - dt)
    a.attack = max(0, a.attack - dt * (a.kind === 'Alligator' ? 1 : 2.5))
    if (a.dead) {
      a.fall = min(1, a.fall + dt * 3)
      continue
    }
    if (a.stun > 0) {
      a.stun = max(0, a.stun - dt)
      a.victim = null
      a.winding = false
      continue
    }
    if (a.dealer) a.yaw = direction(a, g.wolf)
    else if (a.kind === 'Hound') hound(g, a, dt)
    else if (a.kind === 'Kangaroo') kangaroo(g, a, dt)
    else if (a.kind === 'Alligator') ambush(g, a, dt)
    else humanoid(g, a, dt)
    if (g.end) return
  }
  // Keep each collision sample shorter than the smallest target radius.
  for (let i = g.projectiles.length - 1; i >= 0; i--) {
    const n = Math.ceil(dt * 60)
    for (let j = 0; j < n; j++) {
      if (!flightStep(g, g.projectiles[i], dt / n)) {
        g.projectiles.splice(i, 1)
        break
      }
      if (g.end) return
    }
  }
}
