import { forage, needs } from './feeding.js'
import { cueStart, beat } from './romance.js'
import { angle, direction, clamp, seedRandom } from './sim.js'
import { claim, wanted } from './survival.js'
import { distractSharks, dropBottle } from './deep.js'
const { sin, cos, PI, hypot, min, max } = Math
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const at = (p, yaw, d) => ({ x: p.x + sin(yaw) * d, z: p.z - cos(yaw) * d })
const names = [
  'Aspen',
  'Flint',
  'Juniper',
  'Ash',
  'Luna',
  'Cedar',
  'Rowan',
  'Vale',
]
export function initPack(g) {
  g.packRandom = seedRandom(g.seed ?? 9922)
  g.lost = g.packMeals = 0
  g.courtship = null
  g.packCount = 0
  g.pupMarks = 0
  g.wolves = []
  for (const [i, [x, z]] of [
    [-6, -6],
    [17, 8],
    [-32, -28],
    [38, -49],
    [-57, 41],
    [13, 64],
    [-85, -51],
    [83, 27],
  ].entries()) {
    const home =
      g.tiles && i ? at(g.wolf, g.packRandom() * 2 * PI, hypot(x, z)) : { x, z }
    const a = {
      ...home,
      home,
      name: names[i],
      food: 70 + i * 3,
      yaw: i * 2.4,
      steps: 0,
      speed: 0,
      wait: 0,
      cool: 0,
      bite: 0,
    }
    g.move(a, 0, 0)
    g.wolves.push(a)
  }
}
function family(g, a) {
  a.member = true
  a.joined = g.time
  a.slot = g.packCount++
  const pups = []
  for (const side of [-1, 1]) {
    const pup = {
      ...at(a, a.yaw + PI + side * 0.86, 0.93),
      yaw: a.yaw,
      alien: !!g.hybrid,
      name:
        (g.hybrid ? 'Alien · ' : '') +
        a.name +
        '’s pup ' +
        (side < 0 ? '1' : '2'),
      food: 76,
      pup: true,
      joined: g.time,
      born: g.time,
      member: true,
      slot: g.packCount++,
      steps: 0,
      speed: 0,
      wait: 0,
      cool: 0,
      bite: 0,
      mark: 0,
      patrol: side === 1 ? 15 : 7,
    }
    g.move(pup, 0, 0)
    pups.push(pup)
    g.wolves.push(pup)
  }
  return pups
}
// Stage the pair in a local coordinate system aligned with their approach.
// Keep survival time and the hunt still during this short cutaway.
function beginCourtship(g, partner) {
  const w = g.wolf,
    yaw = direction(w, partner)
  const center = at(w, yaw, 0.7)
  function clearance(side) {
    for (let i = 0.3; i < 5; i += 0.2) {
      const point = at(center, yaw + (side * PI) / 2, i)
      if (g.nearby(point).some((o) => distance(o, point) < o.r + 0.35)) return i
    }
    return 5
  }
  g.courtship = {
    partner,
    yaw,
    side: clearance(1) >= clearance(-1) ? 1 : -1,
    start: distance(w, partner),
    time: 0,
    fade: 0,
    caption: partner.name + '  ·  Courtship',
  }
  g.mate = null
  g.vx = g.vz = g.speed = g.howl = 0
  g.sprint = g.stalk = g.scent = g.vision = false
}
function smooth(value) {
  const x = clamp(value, 0, 1)
  return x * x * (3 - 2 * x)
}
function stepTo(g, a, p, dt) {
  const x = a.x,
    z = a.z
  g.move(a, p.x - x, p.z - z)
  const moved = hypot(a.x - x, a.z - z)
  a.steps += moved * 1.36
  a.speed = moved / max(dt, 0.001)
}
export const familyAt = 6.7
export const courtshipLength = familyAt + 2.45
export function courtshipTick(g, dt, input) {
  const c = g.courtship,
    { partner: a, yaw, side } = c,
    w = g.wolf
  const t = (c.time += dt)
  g.bondHeld = input.bond
  c.privacy = t < familyAt ? smooth((t - 2.25) / 0.45) : 0
  c.beat = Math.sin(((t - cueStart) * 2 * PI) / beat)
  if (t < familyAt) {
    const meet = smooth(t / 1.28)
    c.nuzzle = smooth((t - 1) / 0.45) * (1 - smooth((t - 2.2) / 0.48))
    // Turn and draw together only once the censor cutaway has filled the screen.
    const turn = smooth((t - 2.75) / 0.65)
    c.rise = smooth((t - 3.15) / 0.55) * (1 - smooth((t - 5.85) / 0.65))
    const gap =
      c.start + (1.71 - c.start) * meet - 0.097 * c.nuzzle - 0.78 * turn
    const spot = at(at(w, yaw, gap), yaw - (side * PI) / 2, c.nuzzle * 0.11)
    stepTo(g, a, spot, dt)
    a.yaw += angle(yaw + PI * (1 - turn) - a.yaw) * min(1, dt * 10)
    if (c.privacy === 1) c.caption = a.name + '  ·  Mating'
    c.fade = smooth((t - familyAt + 0.5) / 0.5)
    return
  }
  // The elapsed-time transition covers the change to the family scene.
  if (!c.pups) {
    c.nuzzle = c.rise = 0
    a.yaw = yaw
    stepTo(g, a, at(w, yaw - (side * PI) / 2, 0.82), dt)
    a.speed = 0
    c.pups = family(g, a)
    c.caption = g.hybrid
      ? 'Weeks later  ·  Two alien pups join the pack'
      : 'Weeks later  ·  Two pups join the pack'
  }
  c.fade = 1 - smooth((t - familyAt - 0.2) / 0.5)
  for (const [i, pup] of c.pups.entries()) {
    const progress = smooth((t - familyAt - 0.2 - i * 0.24) / 1.75)
    const base = i ? a : w
    const spot = at(
      at(base, yaw, -0.74 + 1.58 * progress),
      yaw + (side * PI) / 2,
      (i ? 1 : -1) * (0.2 + 0.09 * sin(progress * PI)),
    )
    stepTo(g, pup, spot, dt)
    pup.yaw = yaw + (i ? 1 : -1) * side * progress * 0.53
  }
  if (t >= courtshipLength) {
    g.courtship = null
    g.say(
      a.name +
        (g.hybrid
          ? ' joined  ·  Two alien pups born'
          : ' joined  ·  Two pups born'),
    )
    const pups = g.wolves.filter((w) => w.member && w.pup)
    if (pups.length >= 6) {
      const [leader, ...rest] = pups.slice(0, 6)
      const alien = [leader, ...rest].some((a) => a.alien)
      Object.assign(leader, {
        alien,
        pup: false,
        guardian: true,
        name: (alien ? 'Alien guardian ' : 'Guardian ') + ++g.guardians,
        food: [leader, ...rest].reduce((sum, w) => sum + w.food, 0) / 6,
        mark: 0,
        site: null,
        patrol: 0,
      })
      g.wolves = g.wolves.filter((w) => !rest.includes(w))
      g.packCount = 0
      for (const w of g.wolves) if (w.member) w.slot = g.packCount++
      g.events.push('guardian')
      g.say('Six pups became a guardian  ·  +5% defense')
    }
  }
}

export function wolfSize(g, a) {
  return a.pup ? 0.425 + 0.51 * clamp((g.time - a.born) / 60, 0, 1) : 0.94
}

// Hold fire if the transformed player is between a hunter and a wolf.
export function humanInLine(g, hunter, target) {
  if (!g.human) return false
  const p = g.wolf
  if (target === p) return true
  const dx = target.x - hunter.x,
    dz = target.z - hunter.z
  const t = clamp(
    ((p.x - hunter.x) * dx + (p.z - hunter.z) * dz) / (dx * dx + dz * dz || 1),
    0,
    1,
  )
  return hypot(p.x - hunter.x - t * dx, p.z - hunter.z - t * dz) < 0.65
}

// Keep a sighted target while aiming. A nearer wolf can draw fire when
// the player is screened, but stalking and den cover protect the pack too.
export function hunterTarget(g, hunter, seesPlayer, d, range) {
  if (g.hidden) return null
  let best = seesPlayer && !g.human ? g.wolf : null
  if (!g.packCount || d > 65) return best
  if (best && hunter.aimAt === best && hunter.alert) return best
  let nearest = best ? d * 0.83 : Infinity
  for (const a of g.wolves) {
    if (!a.member || a.wound > 0) continue
    const lock = hunter.aimAt === a && hunter.alert > 0
    const gap = distance(hunter, a)
    if (gap > min(24, range) || (!lock && gap >= nearest)) continue
    if (
      !lock &&
      gap >= 7 &&
      Math.abs(angle(direction(hunter, a) - hunter.yaw)) > 1.25
    )
      continue
    if (humanInLine(g, hunter, a) || !g.clear(a, hunter)) continue
    if (lock) return a
    nearest = gap
    best = a
  }
  return best
}

function threats(g) {
  if (!g.packCount || g.hidden) return []
  return [...g.actors, ...g.strangers].filter((a) => {
    if (a.eaten || a.dead || a.lift) return false
    const gap = distance(g.wolf, a)
    if (a.stranger)
      return (
        !a.dealer &&
        gap < (a.kind === 'Hound' ? 30 : a.kind === 'Alligator' ? 5 : 13)
      )
    if (
      a.hunter &&
      !a.pursuit &&
      gap < 52 &&
      (a.alert > 0.1 || g.time - a.firedAt < 8)
    )
      return true
    return gap < 19 && ((a.bear && a.angry) || g.time - a.impact?.time < 4)
  })
}

function intercept(wolf, dangers, assigned) {
  let best,
    score = Infinity
  for (const a of dangers) {
    if (a.dead) continue
    const guards = assigned.get(a) || 0
    if (guards >= 2) continue
    // Cover simultaneous shooters before piling onto the same target.
    const cost =
      distance(a, wolf) +
      guards * 14 +
      (a.hunter ? 0 : 35) -
      (wolf.intercept === a ? 4 : 0)
    if (cost < score) {
      best = a
      score = cost
    }
  }
  if (best) assigned.set(best, (assigned.get(best) || 0) + 1)
  wolf.intercept = best
  return best
}
function help(g, a, target) {
  a.bite = 0.35
  a.cool = a.pup && g.time - a.born < 60 ? 1.8 : 1.26
  target.impact = { time: g.time, angle: direction(a, target), force: 0.95 }
  if (target.hunter && (g.stars >= 3 || g.pressure >= 5)) {
    if (!(target.poiseUntil > g.time)) {
      target.alert = Math.max(0, target.alert - 0.35)
      target.stun = 0.18
      target.poiseUntil = g.time + 1.7
    }
  } else {
    target.alert = target.sip = 0
    target.stun = 0.43
  }
  if (distance(a, g.wolf) < 18) g.events.push('impact')
  target.hp = Math.max(0, target.hp - (a.guardian ? 2 : 1) - (a.alien ? 1 : 0))
  if (target.hp > 0) {
    if (target.bear) target.angry = 6
    return
  }
  target.dead = true
  target.downAt = g.time
  target.fall = 0
  target.speed = 0
  if (target.hunter) {
    target.sled = false
    if (target.flask) dropBottle(g, target)
    distractSharks(g, target)
    wanted(g, true)
    if (g.danger === target) g.danger = null
    g.takedowns++
  }
  if (a.member) g.say('Pack takedown  ·  ' + target.kind)
}
function patrol(g, a, dt) {
  a.patrol -= dt
  if (a.patrol > 0) return null
  if (!a.site) {
    // Prefer the least-covered point in reach of the family.
    let best = -Infinity
    for (let i = 0; i < 9; i++) {
      const p = at(g.wolf, g.packRandom() * 2 * PI, 13 + g.packRandom() * 11)
      g.move(p, 0, 0)
      const space = min(100, ...g.claims.map((c) => distance(c, p) - c.r))
      if (space > best) {
        a.site = p
        best = space
      }
    }
    a.returnAt = g.time + 8
  }
  if (g.time > a.returnAt || distance(g.wolf, a) > 31) {
    a.patrol = 6
    a.site = null
    a.mark = 0
    return null
  }
  if (distance(a, a.site) < 1.1 || a.mark) {
    a.mark += dt / 1.6
    if (a.mark >= 1) {
      claim(g, a)
      g.pupMarks++
      a.mark = 0
      a.site = null
      a.patrol = 25 + g.packRandom() * 23
      g.say('Pup marked territory')
    }
    return a
  }
  return a.site
}
export function packTick(g, dt, input) {
  const w = g.wolf
  needs(g, dt)
  g.mate = null
  if (!g.hidden && !g.human && !g.lift && !g.dig && !g.jumpHeight) {
    for (const a of g.wolves)
      if (
        !a.member &&
        distance(a, w) < 3.7 &&
        (!g.mate || distance(a, w) < distance(g.mate, w)) &&
        g.clear(a, w)
      )
        g.mate = a
    if (g.mate && input.bond && !g.bondHeld && !input.feed && !input.mark) {
      g.bondHeld = true
      beginCourtship(g, g.mate)
      return
    }
  }
  g.bondHeld = input.bond
  const dangers = threats(g),
    assigned = new Map(),
    hunts = new Map()
  const needFood =
    (w.food < 45 &&
      !g.actors.some(
        (a) =>
          a.dead &&
          !a.eaten &&
          !a.hunter &&
          !a.playerFed &&
          distance(a, w) < 42,
      )) ||
    g.wolves.some((a) => a.member && a.food < 55)
  for (const a of g.wolves) {
    a.bite = max(0, a.bite - dt)
    a.cool = max(0, a.cool - dt)
    const d = distance(a, w)
    let target,
      pace = 1.8
    const adult = !a.pup || g.time - a.born >= 60
    a.wound = max(0, (a.wound || 0) - dt)
    a.feeding = false
    if (a.pin > 0) {
      a.pin = Math.max(0, a.pin - dt)
      a.speed = a.bite = a.chew = 0
      a.intercept = null
      continue
    }
    const danger = a.member && !a.wound && intercept(a, dangers, assigned)
    const plan =
      !danger &&
      !a.wound &&
      !(a.member && g.hidden) &&
      !(!a.member && d < 4) &&
      forage(g, a, dt, hunts, needFood)
    if (!a.feeding) a.chew = 0
    if (!plan) a.place = null
    if (danger || plan) {
      target = danger || plan.target
      pace = danger ? (adult ? 10.8 : 8.6) : plan.pace
      a.site = null
      a.mark = 0
      if (danger || plan.chase) {
        const gap = distance(a, target)
        if (!target.bear && !target.hunter && gap < 8) {
          target.panic = 2
          target.fleeFrom = { x: a.x, z: a.z }
        }
        if (gap < (adult ? 1.52 : 1.12) && g.clear(a, target)) {
          a.yaw = direction(a, target)
          if (!a.cool && !target.dead) help(g, a, target)
          target = a
        }
      }
    } else if (!a.member) {
      a.wait -= dt
      if (d < 5) {
        a.yaw += clamp(angle(direction(a, w) - a.yaw), -2 * dt, 2 * dt)
        target = a
      } else {
        if (a.wait <= 0) {
          a.goal = at(a.home, g.packRandom() * 2 * PI, 4 + g.packRandom() * 7)
          a.wait = 5 + g.packRandom() * 7
        }
        target = a.goal
      }
    } else {
      if (!a.wound && g.time - a.joined < 2.25 && d < 5) {
        target = a
        a.yaw += clamp(angle(direction(a, w) - a.yaw), -3 * dt, 3 * dt)
      } else {
        if (a.pup && !g.hidden && !dangers.length && !a.wound)
          target = patrol(g, a, dt)
        else if (a.pup) {
          a.site = null
          a.mark = 0
        }
        if (!target) {
          const row = Math.floor(a.slot / 2)
          target = at(
            w,
            w.yaw + PI + (a.slot % 2 ? 1 : -1) * (0.89 - row * 0.04),
            2.7 + row * 1.14,
          )
        }
        pace = a.wound
          ? 3.1
          : a.site
            ? 6.4
            : min(13.2, 2.8 + distance(a, target) * 1.9)
      }
    }
    const speed =
      distance(a, target) > (plan?.approach ? 0.12 : 0.85) ? pace : 0
    const yaw = speed ? g.steer(a, direction(a, target), speed) : a.yaw
    const turnRate = plan?.approach ? 12 : 6
    const turn = clamp(angle(yaw - a.yaw), -dt * turnRate, dt * turnRate)
    a.yaw += turn
    a.turn = turn / dt
    const x = a.x,
      z = a.z
    if (speed) g.move(a, sin(a.yaw) * dt * speed, -cos(a.yaw) * dt * speed)
    a.speed = hypot(a.x - x, a.z - z) / dt
    a.steps += dt * a.speed * 1.36
  }
}
