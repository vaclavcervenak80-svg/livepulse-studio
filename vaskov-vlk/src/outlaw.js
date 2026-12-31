import { direction } from './sim.js'
import { humanInLine } from './pack.js'
import { wounded } from './survival.js'

const { sin, cos, hypot, min, max, PI } = Math
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const reach = [0, 35, 60, 95, 145, Infinity]
// Outback tiles can be streamed while the player is still in another biome.
const active = (g, roo) =>
  g.zone == null || g.zone === 3 || distance(roo, g.wolf) <= 38
const eligible = (g, roo, t) =>
  t !== roo &&
  !t.dead &&
  !t.eaten &&
  !t.dealer &&
  !t.wound &&
  !(t.lift > 1) &&
  !(g.hidden && (t === g.wolf || t.member))

// Retarget a few times a second. Use the same filter for incidental hits on
// the return flight, but never steer a released throw towards a moving victim.
export function quarry(g, roo, dt) {
  if (!active(g, roo)) return null
  roo.scan = (roo.scan || 0) - dt
  if (roo.scan > 0 && (!roo.quarry || eligible(g, roo, roo.quarry)))
    return roo.quarry
  roo.scan = 0.2
  let best = null
  let nearestSquared = 38 * 38
  if (!g.hidden && distance(roo, g.wolf) <= 38) {
    best = g.wolf
    nearestSquared = (roo.x - best.x) ** 2 + (roo.z - best.z) ** 2
  }
  for (const group of [g.actors, g.wolves, g.strangers]) {
    for (const t of group) {
      if (!eligible(g, roo, t)) continue
      const dx = t.x - roo.x,
        dz = t.z - roo.z
      const d2 = dx * dx + dz * dz
      if (d2 >= nearestSquared) continue
      nearestSquared = d2
      best = t
    }
  }
  roo.quarry = best
  return best
}

function damage(g, source, t, amount) {
  t.hp = max(0, t.hp - amount)
  t.impact = { time: g.time, angle: direction(source, t), force: 1.2 }
  if (t.hp) {
    t.stun = 0.45
    return
  }
  t.dead = true
  t.downAt = g.time
  t.fall = t.speed = t.alert = t.attack = 0
  t.winding = false
  if (t.hunter) {
    t.looted = true
    t.lootedAt = g.time - 1
    t.sled = false
    t.pursuit = t.aimAt = null
    if (g.danger === t) g.danger = null
  }
}

// This is environmental damage. Leave wildlife in the normal feeding pool
// and bypass connect(), which would assign the kill and heat to the player.
export function boomerangHit(g, shot) {
  const roo = shot.owner
  if (
    !g.hidden &&
    !(g.jumpHeight > 0.85 || g.lift > 1) &&
    distance(shot, g.wolf) < 0.85 &&
    g.clear(shot, g.wolf)
  ) {
    wounded(g, 16, 'Struck by a boomerang')
  } else {
    if (!active(g, roo)) return false
    let victim
    for (const group of [g.actors, g.wolves, g.strangers]) {
      for (const t of group) {
        if (
          Math.abs(t.x - shot.x) > 0.85 ||
          Math.abs(t.z - shot.z) > 0.85 ||
          !eligible(g, roo, t) ||
          distance(shot, t) > (t.hare ? 0.5 : 0.85) ||
          !g.clear(shot, t)
        )
          continue
        victim = t
        break
      }
      if (victim) break
    }
    if (!victim) return false
    if (g.wolves.includes(victim)) g.woundWolf(victim, 5)
    else damage(g, roo, victim, 2)
  }
  if (!roo.dead && active(g, roo)) {
    roo.stars = min(5, roo.stars + 1)
    roo.heat = 42
    roo.backup = min(roo.backup ?? 5, 5)
  }
  return true
}

function reinforce(g, roo) {
  const stars = roo.stars
  let live = 0,
    slots = 0
  for (const h of g.actors) {
    if (!h.hunter) continue
    if (!h.eaten && !h.dead) live++
    if (
      !h.eaten &&
      !(h.dead && g.time - h.downAt > 80 && distance(h, g.wolf) > 25)
    )
      slots++
  }
  // Share the live population ceiling with player patrols. Reserve space
  // for recent bodies without accumulating unbounded actor slots.
  const count = min(
    Math.ceil(stars / 2),
    min(18, 8 + 2 * stars) - live,
    26 - slots,
  )
  for (let i = 0; i < count; i++) {
    const yaw = g.time * 1.4 + i * 2.4
    const r = 36 - 2 * stars
    const h = g.spawn(
      'Hunter',
      roo.x + sin(yaw) * r,
      roo.z - cos(yaw) * r,
      yaw + PI,
    )
    h.pursuit = roo
    h.sled = stars === 5
  }
  roo.backup = 29 - 4 * stars
}

export function outlawTick(g, dt) {
  if (dt <= 0 || g.end) return
  const wanted = (g.outlaws ??= [])
  wanted.length = 0
  g.outlaw = null
  for (const roo of g.strangers) {
    if (roo.kind !== 'Kangaroo' || roo.dead || roo.eaten || !roo.stars) continue
    roo.heat -= dt
    if (roo.heat <= 0) {
      roo.stars--
      roo.heat = roo.stars ? 24 : 0
      if (!roo.stars) continue
    }
    if (!active(g, roo)) continue
    wanted.push(roo)
    if (!g.outlaw || roo.stars > g.outlaw.stars) g.outlaw = roo
    roo.backup = (roo.backup ?? 5) - dt
    if (roo.backup <= 0) reinforce(g, roo)
  }
}

function shoot(g, h, roo, d) {
  const burst = h.automatic
  h.rounds = burst ? (h.rounds || 3) - 1 : 0
  h.reload = h.rounds ? 0.135 : burst ? 3.25 : 4.5
  h.alert = h.rounds ? 1 : 0
  const hit = g.random() < max(0.25, 1 - d * 0.02 - roo.speed * 0.03)
  g.shots.push({
    x: h.x,
    z: h.z,
    tx: roo.x,
    tz: roo.z,
    time: g.time,
    targetHeight: 1,
    hit,
  })
  g.events.push({
    type: 'shot',
    burst,
    pan: sin(direction(g.wolf, h) - g.wolf.yaw),
  })
  if (hit) damage(g, h, roo, 1)
}

// Called before the normal hunter branch. Return a heading and speed for
// shared collision and movement, or null to resume the normal patrol.
export function huntOutlaw(g, h, dt) {
  let target = null,
    d = Infinity
  if (g.outlaw) {
    for (const roo of g.outlaws) {
      if (roo.dead || roo.eaten || (target && roo.stars < target.stars))
        continue
      const gap = distance(h, roo)
      if (gap > reach[roo.stars] || (target?.stars === roo.stars && gap >= d))
        continue
      target = roo
      d = gap
    }
  }
  if (target !== (h.pursuit ?? null)) {
    if (h.rounds) h.reload = 2.7
    h.rounds = h.alert = h.search = h.sip = 0
    h.aimAt = h.pursuit = target
    if (!target) h.sled = false
  }
  if (!target) return null
  h.aimAt = target
  h.automatic = target.stars >= 3
  h.reload = max(0, h.reload - dt)
  if (d < 8) h.sled = false
  const canFire =
    d < 21 + target.stars && g.clear(h, target) && !humanInLine(g, h, target)
  if (!canFire || !h.automatic) {
    if (h.rounds) h.reload = 2.7
    h.rounds = 0
  }
  h.alert = !canFire
    ? 0
    : h.rounds
      ? 1
      : h.reload
        ? 0
        : min(1, h.alert + dt * (0.36 + target.stars * 0.06))
  if (h.alert >= 1 && !h.reload) shoot(g, h, target, d)
  const speed = canFire && d < 16 ? 0 : h.sled ? 10 : 2.4 + target.stars * 0.55
  return [direction(h, target), speed]
}
