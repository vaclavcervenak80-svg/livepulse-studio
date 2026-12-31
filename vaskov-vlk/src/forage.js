import { height, cell, span } from './basins.js'
import { seedRandom } from './sim.js'

export const tripDuration = 24
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const patch = (m) => cell(m.x) + ':' + cell(m.z)

// One mushroom per eligible woodland tile, independent of the hunt's combat RNG.
// Only consumed tile keys survive unloading, never the terrain itself.
function scatter(g) {
  g.mushrooms ??= []
  if (!g.tiles || g.forageTiles === g.tiles) return
  g.forageTiles = g.tiles
  g.mushrooms = []
  for (const [key, tile] of g.tiles) {
    if (tile.pond || tile.cave || g.pickedCaps?.has(key)) continue
    const rand = seedRandom(tile.id ^ 0xd8724e36)
    const glade = key === '0:0'
    if (!glade && rand() > 0.44) continue
    for (let i = 0; i < 5; i++) {
      const m = glade
        ? { x: -2.4, z: -8 }
        : {
            x: (tile.i + (rand() - 0.5) * 0.75) * span,
            z: (tile.j + (rand() - 0.5) * 0.75) * span,
          }
      if (tile.objects.some((o) => distance(m, o) < o.r + 1.2)) continue
      g.mushrooms.push(m)
      break
    }
  }
}

export function forage(g, dt, input) {
  scatter(g)
  g.ammo ??= 0
  g.recoil = Math.max(0, (g.recoil || 0) - dt)
  g.trip = Math.max(0, (g.trip || 0) - dt)
  const use = input.use && !g.forageHeld
  g.forageHeld = input.use
  g.nearMushroom = null
  g.nearRifle = false
  if (
    g.hidden ||
    g.lift ||
    g.dig ||
    g.jumpHeight ||
    g.aboard ||
    g.end ||
    g.shopping ||
    g.courtship
  )
    return
  const w = g.wolf
  if (g.human) {
    let rounds = 0
    for (const a of g.actors) {
      if (!a.hunter || !a.dead || a.eaten || a.rifleTaken) continue
      const d = distance(w, a)
      if (d > 6 || !g.clear(w, a)) continue
      if (d > 2.5) {
        g.nearRifle = true
        continue
      }
      a.rifleTaken = true
      rounds += 5
    }
    if (rounds) {
      g.ammo += rounds
      g.events.push('reload')
      g.say('Hunter rifle  ·  +' + rounds + ' rounds')
    }
  }
  if (g.nearTrap || g.dealer || g.atCamp || g.pinned) return
  for (const m of g.mushrooms) {
    if (distance(m, w) > 2.5 || !g.clear(w, m)) continue
    // trapTick and barter run later in this frame. Check new overlaps too,
    // otherwise the same press can both spend bones and consume a cap.
    if (
      g.traps.some((t) => t.armed && distance(w, t) < 2.8 && g.clear(w, t)) ||
      g.strangers.some((a) => a.dealer && distance(w, a) < 3.7 && g.clear(w, a))
    )
      return
    if (use) {
      g.pickedCaps ??= new Set()
      g.pickedCaps.add(patch(m))
      g.mushrooms = g.mushrooms.filter((other) => other !== m)
      g.trip = tripDuration
      w.energy = 100
      g.events.push('feed')
      g.say(
        'Wild mushroom  ·  Speed and double damage for ' + tripDuration + 's',
      )
    } else g.nearMushroom = m
    break
  }
}

export function forageHint(g, touch) {
  if (g.nearMushroom) return (touch ? 'Use' : 'E') + '  ·  Eat wild mushroom'
  return g.human && g.nearRifle ? 'Walk over the rifle to collect it' : ''
}

// Clip missed tracers to the ground and cover along the actual aim line.
// nearby() returns padded grid buckets, so inspect each bucket only once.
function missPoint(g, dx, dz, y, range) {
  const w = g.wolf,
    slope = Math.tan(w.pitch)
  const point = { x: w.x, z: w.z }
  let last
  for (let d = 0.5; d < range; d += 0.5) {
    point.x = w.x + d * dx
    point.z = w.z + d * dz
    if (height(point.x, point.z) >= y + d * slope) return point
    const objects = g.nearby(point)
    if (last === objects) continue
    last = objects
    for (const o of objects) {
      const x = o.x - w.x,
        z = o.z - w.z
      const along = x * dx + z * dz,
        side = Math.abs(x * dz - z * dx)
      if (along <= 0 || along >= range || side >= o.r) continue
      if (height(o.x, o.z) + o.h > y + along * slope) range = along
    }
  }
  return { x: w.x + dx * range, z: w.z + dz * range }
}

export function shoot(g) {
  if (
    !g.human ||
    !g.ammo ||
    g.cooldown ||
    g.end ||
    g.hidden ||
    g.dig ||
    g.shopping ||
    g.courtship ||
    g.aboard ||
    g.lift > 1
  )
    return
  g.ammo--
  g.cooldown = 0.52
  g.recoil = 0.18
  g.events.push('rifle')
  const w = g.wolf,
    dx = Math.sin(w.yaw),
    dz = -Math.cos(w.yaw)
  const range = 75
  const muzzle = { x: w.x, z: w.z, hunter: true }
  const y = height(w.x, w.z) + 1.45 + (g.jumpHeight || 0)
  let target,
    targetHeight,
    nearest = Infinity
  for (const a of [...g.actors, ...g.strangers]) {
    if (a.dead || a.eaten || a.dealer || a.lift > 1) continue
    const x = a.x - w.x,
      z = a.z - w.z
    const along = x * dx + z * dz
    if (along <= 0 || along >= nearest || x * x + z * z > range * range)
      continue
    // A narrow assist cone plus the animal's width, forgiving at close range.
    const radius = a.hare ? 0.32 : a.bear ? 1 : 0.62
    if (Math.abs(x * dz - z * dx) > radius + along * 0.045) continue
    const h = a.hare ? 0.3 : a.hunter ? 1.25 : 0.95
    const pitch = Math.atan2(height(a.x, a.z) + h - y, along)
    // Third-person aim looks down from a raised camera when pitch is neutral.
    if (
      Math.abs(pitch - w.pitch) > 0.24 + Math.atan2(1.3, along) ||
      !g.clear(muzzle, a)
    )
      continue
    nearest = along
    target = a
    targetHeight = h
  }
  const end = target ?? missPoint(g, dx, dz, y, range)
  g.shots.push({
    x: w.x + dx * 0.7,
    z: w.z + dz * 0.7,
    y,
    tx: end.x,
    tz: end.z,
    targetHeight,
    hit: !!target,
    time: g.time,
  })
  if (target) {
    // connect applies the second unit of damage and owns all kill rewards.
    target.hp = Math.max(1, target.hp - g.attackPower)
    g.connect(target, true)
  }
  for (const a of g.actors) {
    if (a.dead || a.eaten || a === target || a.hunter || distance(a, w) > 46)
      continue
    a.panic = 4
    a.fleeFrom = { x: w.x, z: w.z }
  }
}
