import { angle, direction, clamp } from './sim.js'
import { wounded } from './survival.js'
const { hypot, sin, cos, PI, max, min } = Math
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export function dropBottle(g, a) {
  const yaw = direction(a, g.wolf) + 0.96
  const item = { x: a.x, z: a.z, time: g.time, fromX: a.x, fromZ: a.z }
  g.move(item, sin(yaw) * 0.77, -cos(yaw) * 0.77)
  g.bottles.push(item)
  a.flask = false
}
export function whiskeyTick(g, dt) {
  g.fury = max(0, g.fury - dt)
  g.goggles = max(0, g.goggles - dt)
  g.bottles = g.bottles.filter((b) => g.time - b.time < 85)
  if (g.hidden || g.lift || g.dig) return
  const i = g.bottles.findIndex(
    (b) =>
      distance(g.wolf, b) < (g.time - b.time < 0.55 ? 1.1 : 1.9) &&
      g.clear(g.wolf, b),
  )
  if (i < 0) return
  g.bottles.splice(i, 1)
  if (g.time - g.lastDrink < 45) g.goggles = 18
  g.lastDrink = g.time
  g.fury = 15
  g.hurt = 0
  g.cooldown = 0
  g.say('Whiskey  ·  Invincible  ·  Double damage')
  g.events.push('whiskey')
  return true
}
// A new takedown can turn even a committed breach away. Keep the
// scent separate from loot so picking up a bone never removes the lure.
export function distractSharks(g, hunter) {
  g.bait = { x: hunter.x, z: hunter.z, until: g.time + 12 }
}
export function sharksTick(g, dt) {
  if (g.bait && g.time >= g.bait.until) g.bait = null
  // Recent scent builds faster with an open wound or sustained movement.
  if (!g.limp) {
    g.sharks.length = 0
    g.bleed = 0
    return
  }
  const w = g.wolf
  g.bleed = clamp(
    g.bleed +
      dt * (g.hidden ? -14 : (w.hp < 40 ? 9 : 5) + (g.speed > 3 ? 3 : 0)),
    0,
    100,
  )
  if (g.hidden || !g.bleed) {
    g.sharks.length = 0
    return
  }
  const count = g.bleed >= 97 ? 2 : g.bleed >= 72 ? 1 : 0
  if (count > g.sharks.length) {
    const side = g.sharks.length ? 1 : -1
    let bearing = w.yaw + side * 0.63
    const s = {
      x: w.x + sin(bearing) * 17,
      z: w.z - cos(bearing) * 17,
      side,
      phase: 'track',
      age: 0,
    }
    s.yaw = direction(s, w)
    g.sharks.push(s)
    g.events.push('fin')
  }
  for (const s of g.sharks) {
    s.age += dt
    const target = g.bait || w
    if (s.bait !== g.bait) {
      s.bait = g.bait
      s.phase = 'track'
      s.age = 0
      s.yaw = direction(s, target)
    }
    const d = distance(target, s)
    let speed = 0
    if (s.phase === 'track') {
      // Follow the latest blood sample, then commit to a straight lunge.
      const trail = g.bait || g.blood.at(-1) || w
      s.yaw += clamp(
        angle(direction(s, trail) + 0.22 * sin(g.time * 3) * s.side - s.yaw),
        -4 * dt,
        4 * dt,
      )
      speed = 8.5
      if (d < (g.bait ? 3.6 : 6.2)) {
        s.phase = 'circle'
        s.age = 0
      }
    } else if (s.phase === 'circle') {
      s.yaw = direction(s, target) + s.side * 1.37
      speed = 4
      if (s.age > (g.bait && s.side > 0 ? 1.45 : 0.95)) {
        s.phase = 'breach'
        s.age = 0
        s.yaw = direction(s, target)
        s.hit = false
        g.events.push('fin')
      }
    } else if (s.phase === 'breach') {
      // Feed in short passes over the hunter. A full-speed lunge would
      // carry the shark back through the escaping wolf.
      speed = g.bait ? 6.1 : 13
      if (!s.hit && d < 1.95) {
        s.hit = true
        if (!g.bait) wounded(g, 24, 'Taken by a snow shark')
      }
      if (s.age > 0.84) {
        s.phase = 'dive'
        s.age = 0
      }
    } else {
      s.yaw += s.side * dt * (g.bait ? 2.6 : 1.45)
      speed = g.bait ? 2 : 6.3
      if (s.age > 1.25) {
        s.phase = 'track'
        s.age = 0
        s.yaw = direction(s, target)
      }
    }
    s.x += sin(s.yaw) * speed * dt
    s.z -= cos(s.yaw) * speed * dt
  }
}
