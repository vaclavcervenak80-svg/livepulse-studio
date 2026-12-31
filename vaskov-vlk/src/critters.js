import { angle, clamp, direction, seedRandom } from './sim.js'
import { stranger } from './encounter-ai.js'
import { regionAt, span, tileSeed } from './land.js'
import { protect } from './pressure.js'
import { yieldOf } from './feeding.js'
import { wounded } from './survival.js'

// Small dangerous animals. They live in g.strangers with critter: true, so
// bites, rocks and the radar treat them like any other stranger.
//   state  idle > warn > strike > recover
//   aim    where the strike will land. It follows the wolf, then locks.
//   lift   height above the ground. Above 1 nothing can bite them.
const { sin, cos, hypot, min, max, floor, abs, PI } = Math
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)

// range: starts a warning. leash: how far from home the wolf is bothered.
// lock: final part of the warning with a fixed aim. over: follow-through.
const specs = {
  Squirrel: {
    hp: 1,
    damage: 4,
    warn: 0.75,
    lock: 0.3,
    speed: 11,
    range: 7.5,
    leash: 11,
    reach: 0.75,
    over: 0.7,
    rest: 2.6,
    lift: 2.7,
    tree: true,
    pace: 5.5,
    reason: 'Bitten by a squirrel',
  },
  Monkey: {
    hp: 2,
    damage: 9,
    warn: 0.95,
    lock: 0.35,
    speed: 11,
    range: 10,
    leash: 14,
    reach: 0.95,
    over: 0.8,
    rest: 3.4,
    lift: 3.6,
    tree: true,
    pace: 5,
    reason: 'Mobbed by a monkey',
  },
  Bees: {
    hp: 1,
    damage: 4,
    warn: 0.6,
    lock: 0.3,
    speed: 8.5,
    range: 2.6,
    leash: 12,
    reach: 0.85,
    over: 1,
    rest: 1.5,
    lift: 0,
    pace: 5.6,
    reason: 'Stung by bees',
  },
  Crow: {
    hp: 1,
    damage: 5,
    warn: 0.8,
    lock: 0.35,
    speed: 14,
    range: 15,
    leash: 24,
    reach: 0.85,
    over: 9,
    rest: 3.2,
    lift: 4.6,
    fly: true,
    pace: 6,
    orbit: 7,
    reason: 'Pecked by a crow',
  },
  Eagle: {
    hp: 2,
    damage: 16,
    warn: 1.25,
    lock: 0.4,
    speed: 19,
    range: 25,
    leash: 40,
    reach: 1.1,
    over: 16,
    rest: 6,
    lift: 10,
    fly: true,
    pace: 9,
    orbit: 14,
    reason: 'Seized by an eagle',
  },
  'Honey badger': {
    hp: 3,
    damage: 12,
    warn: 0.6,
    lock: 0.25,
    speed: 9,
    range: 2.9,
    leash: 15,
    reach: 0.95,
    over: 0.5,
    rest: 1.7,
    lift: 0,
    pace: 6.6,
    reason: 'Mauled by a honey badger',
  },
}
export const critterKinds = Object.keys(specs)
// At most one per 2 x 2 block of the 7 x 7 loaded tiles.
export const critterCap = 16
export const critterReach = (kind) => specs[kind].reach
const residents = [
  ['Squirrel', 'Honey badger', 'Crow', 'Eagle', 'Squirrel'],
  ['Bees', 'Monkey', 'Honey badger', 'Squirrel', 'Bees'],
  ['Monkey', 'Honey badger', 'Bees', 'Eagle', 'Crow'],
  ['Honey badger', 'Eagle', 'Crow', 'Honey badger'],
]

export function critter(kind, x, z, home = { x, z }) {
  const s = specs[kind]
  return Object.assign(stranger(kind, x, z, home), {
    critter: true,
    hp: s.hp,
    lift: s.lift,
    state: 'idle',
    timer: 0,
    aim: null,
    locked: false,
    victim: null,
    flee: 0,
    orbit: x + z,
  })
}

// One tile of each block, chosen from the seed, may have a resident. This
// bounds the population without depending on the route taken to get there.
function settle(g, tile) {
  const { i, j, pond, cave, objects } = tile
  if (pond || cave || max(abs(i), abs(j)) <= 1) return
  const u = floor(i / 2),
    v = floor(j / 2)
  const random = seedRandom(tileSeed(g.seed ^ 0x51c7, u, v))
  random()
  random()
  const pick = floor(random() * 4)
  if (i !== u * 2 + (pick & 1) || j !== v * 2 + (pick >> 1)) return
  if (random() > 0.75) return
  const spot = {
    x: (i + (random() - 0.5) * 0.5) * span,
    z: (j + (random() - 0.5) * 0.5) * span,
  }
  const list = residents[regionAt(g.seed, spot.x, spot.z)]
  let kind = list[floor(random() * list.length)],
    home = spot
  if (specs[kind].tree || kind === 'Bees') {
    let tree
    for (const o of objects)
      if (!o.rock && (!tree || distance(o, spot) < distance(tree, spot)))
        tree = o
    if (tree) home = { x: tree.x, z: tree.z, r: tree.r }
    else kind = 'Honey badger'
  }
  const a = critter(kind, home.x, home.z, home)
  a.tile = tile
  if (home.r) cling(g, a, 1)
  else g.move(a, 0, 0)
  g.strangers.push(a)
}
function spawn(g) {
  if (!g.tiles || g.critterTiles === g.tiles) return
  const previous = g.critterTiles
  g.critterTiles = g.tiles
  for (const [key, tile] of g.tiles)
    if (previous?.get(key) !== tile) settle(g, tile)
}

const airborne = (g) => g.jumpHeight > 0.85 || g.lift > 1
const turn = (a, yaw, rate) => {
  a.yaw += clamp(angle(yaw - a.yaw), -rate, rate)
}
function walk(g, a, yaw, speed, dt) {
  turn(a, a.lift > 2 ? yaw : g.steer(a, yaw, speed), dt * 9)
  shift(g, a, speed * dt)
  a.speed = speed
}
function shift(g, a, step) {
  const x = sin(a.yaw) * step,
    z = -cos(a.yaw) * step
  if (a.lift > 2) {
    a.x += x
    a.z += z
  } else g.move(a, x, z)
  a.walk += step * 2.4
}
// Stay on the side of the trunk that faces the wolf.
function cling(g, a, dt) {
  const { home } = a
  turn(a, direction(home, g.wolf), dt * 4)
  const r = (home.r || 0) + 0.2
  a.x = home.x + sin(a.yaw) * r
  a.z = home.z - cos(a.yaw) * r
}

function warn(g, a, s, victim) {
  a.state = 'warn'
  a.timer = s.warn
  a.attack = 1
  a.locked = false
  a.victim = victim === g.wolf ? null : victim
  a.aim = { x: victim.x, z: victim.z }
  if (a.kind === 'Honey badger') g.events.push('growl')
  else
    g.events.push({
      type: 'rustle',
      pan: sin(direction(g.wolf, a) - g.wolf.yaw),
    })
}
function rest(a, s) {
  a.state = 'recover'
  a.timer = 0.65
  a.cooldown = s.rest
  a.attack = 0
  a.aim = a.victim = null
  a.locked = false
}

function warning(g, a, s, dt) {
  const t = a.victim || g.wolf
  if (g.hidden || (a.victim && !g.wolves.includes(t))) return rest(a, s)
  a.timer -= dt
  a.attack = max(0.35, a.timer / s.warn)
  if (!a.locked) {
    a.aim.x = t.x
    a.aim.z = t.z
    if (a.timer <= s.lock) {
      a.locked = true
      // Lead a steady run, so a dodge needs a turn, a stop or a jump.
      if (!a.victim) {
        const time = max(0, a.timer) + distance(a, t) / s.speed
        const lead = min(time, 6 / max(0.01, hypot(g.vx, g.vz)))
        a.aim.x += g.vx * lead
        a.aim.z += g.vz * lead
      }
    }
  }
  if (s.tree) cling(g, a, 0)
  turn(a, direction(a, a.aim), dt * 12)
  if (a.timer > 0) return
  a.state = 'strike'
  a.yaw = direction(a, a.aim)
  a.from = a.lift
  a.path = max(0.1, distance(a, a.aim))
  a.gone = 0
  a.struck = false
}

function strike(g, a, s, dt) {
  const t = a.victim || g.wolf
  const x = a.x,
    z = a.z
  a.gone = min(a.path + s.over, a.gone + s.speed * dt)
  const u = a.gone / a.path
  if (s.fly)
    a.lift =
      u < 1
        ? a.from * (1 - u) ** 1.4
        : s.lift * 0.6 * ((a.gone - a.path) / s.over) ** 1.5
  else a.lift = u < 1 ? a.from * (1 - u * u) + a.from * u * (1 - u) : 0
  shift(g, a, s.speed * dt)
  a.speed = s.speed
  a.attack = 0.3
  if (!a.struck && a.lift < 1.2 && !g.hidden) {
    // Sweep the step, so a slow frame cannot carry the strike past its target.
    const dx = a.x - x,
      dz = a.z - z
    const f = clamp(
      ((t.x - x) * dx + (t.z - z) * dz) / (dx * dx + dz * dz || 1),
      0,
      1,
    )
    if (
      hypot(x + dx * f - t.x, z + dz * f - t.z) < s.reach &&
      (a.victim || !airborne(g)) &&
      g.clear(a, t)
    ) {
      a.struck = true
      if (a.victim) maul(g, a, t)
      else wounded(g, s.damage, s.reason)
      if (!s.fly) return rest(a, s)
    }
  }
  if (a.gone >= a.path + s.over) rest(a, s)
}

function maul(g, a, cub) {
  if (guarded(g, cub)) return
  // The first bite only wounds. It leaves time to reach the cub.
  if (!(cub.wound > 0)) {
    g.woundWolf(cub, 6)
    g.say(cub.name + ' bitten by a honey badger')
    return
  }
  cub.dead = true
  g.wolves = g.wolves.filter((w) => w !== cub)
  g.packCount = max(0, g.packCount - 1)
  g.lost = (g.lost || 0) + 1
  let slot = 0
  for (const w of g.wolves) if (w.member) w.slot = slot++
  a.sated = 30
  g.events.push('impact')
  g.say(cub.name + ' killed by a honey badger')
}
// A mother in her protective rage or a healthy guardian beside the cub.
const guarded = (g, cub) =>
  (g.rage > 0 && !g.lift && distance(g.wolf, cub) < 7) ||
  g.wolves.some((w) => w.guardian && !w.wound && distance(w, cub) < 6)

function scent(g, a) {
  a.sniff = 0.4
  a.prey = a.food = null
  if (g.hidden || a.sated > 0) {
    if (a.sated > 0) return
  } else {
    let near = 26
    for (const w of g.wolves) {
      const d = w.pup && w.member ? distance(a, w) : near
      if (d < near) {
        near = d
        a.prey = w
      }
    }
    if (a.prey) return
  }
  let near = 75
  for (const b of g.actors) {
    if (!b.dead || b.eaten || b.hunter || b.lift) continue
    const d = distance(a, b)
    if (d < near) {
      near = d
      a.food = b
    }
  }
}
function badger(g, a, s, dt, busy) {
  a.sated = max(0, (a.sated || 0) - dt)
  if (a.flee > 0) {
    a.flee = max(0, a.flee - dt)
    return walk(g, a, direction(a.scare, a), 7.5, dt)
  }
  a.sniff = (a.sniff || 0) - dt
  if (a.sniff <= 0) scent(g, a)
  const d = distance(a, g.wolf)
  const { prey, food } = a
  if (prey && !g.hidden && g.wolves.includes(prey)) {
    const reach = distance(a, prey)
    if (reach < 7) protect(g, prey)
    if (reach < 9 && guarded(g, prey)) {
      a.flee = 5
      a.sated = 14
      a.prey = null
      a.scare = { x: prey.x, z: prey.z }
      return
    }
    if (reach > s.range * 0.8) return walk(g, a, direction(a, prey), s.pace, dt)
    turn(a, direction(a, prey), dt * 9)
    if (!a.cooldown && g.clear(a, prey)) warn(g, a, s, prey)
    return
  }
  const bold = !g.hidden && !airborne(g)
  const eating = food && !food.eaten
  if (bold && !a.cooldown && !busy && d < s.range && g.clear(a, g.wolf))
    return warn(g, a, s, g.wolf)
  if (eating) {
    const gap = distance(a, food)
    if (gap > 1.15) return walk(g, a, direction(a, food), s.pace, dt)
    turn(a, direction(a, food), dt * 9)
    a.feeding = true
    if (a.stole !== food) {
      a.stole = food
      if (d < 60) g.say('Honey badger stealing a kill')
    }
    food.meat = (food.meat ?? yieldOf(food)) - 14 * dt
    if (food.meat <= 0) {
      food.meat = 0
      food.eaten = true
      a.food = null
      a.sated = 40
    }
    return
  }
  if (bold && distance(a.home, g.wolf) < s.leash) {
    if (d > s.range * 0.8) walk(g, a, direction(a, g.wolf), s.pace, dt)
    else turn(a, direction(a, g.wolf), dt * 9)
  } else homeward(g, a, 4, dt)
}
function homeward(g, a, pace, dt) {
  if (distance(a, a.home) < 1) return true
  walk(g, a, direction(a, a.home), pace, dt)
}

function idle(g, a, s, dt, busy) {
  if (a.kind === 'Honey badger') return badger(g, a, s, dt, busy)
  const d = distance(a, g.wolf)
  const roused = !g.hidden && distance(a.home, g.wolf) < s.leash
  const ready = roused && !busy && !a.cooldown && !airborne(g) && d < s.range
  if (s.tree) {
    a.lift = min(s.lift, a.lift + 4 * dt)
    cling(g, a, dt)
    if (ready && a.lift === s.lift && g.clear(a, g.wolf)) warn(g, a, s, g.wolf)
  } else if (s.fly) {
    a.lift += clamp(s.lift - a.lift, -4 * dt, 5 * dt)
    if (ready && d > s.orbit * 0.5 && s.lift - a.lift < 0.1)
      return warn(g, a, s, g.wolf)
    const center = roused ? g.wolf : a.home
    a.orbit += (s.pace / s.orbit) * dt
    const next = {
      x: center.x + sin(a.orbit) * s.orbit,
      z: center.z - cos(a.orbit) * s.orbit,
    }
    const lag = distance(a, next)
    walk(g, a, direction(a, next), s.pace * clamp(lag / 2, 0.6, 1.4), dt)
  } else if (ready && g.clear(a, g.wolf)) warn(g, a, s, g.wolf)
  else if (roused && d > 2) walk(g, a, direction(a, g.wolf), s.pace, dt)
  else if (!roused) homeward(g, a, 4, dt)
}

function recover(g, a, s, dt) {
  if (s.fly) {
    a.state = 'idle'
    return
  }
  // Grounded and slow to turn away: the opening to bite back.
  a.lift = max(0, a.lift - 9 * dt)
  if (a.timer > 0) {
    a.timer = max(0, a.timer - dt)
    return
  }
  if (!s.tree) a.state = 'idle'
  else if (distance(a, a.home) < (a.home.r || 0) + 0.5) a.state = 'idle'
  else walk(g, a, direction(a, a.home), s.pace, dt)
}

export function crittersTick(g, dt) {
  if (!g.strangers || !(dt > 0)) return
  if (g.end || g.shopping || g.aboard || g.courtship) return
  spawn(g)
  let attackers = 0
  for (const a of g.strangers)
    if (a.critter && !a.dead && (a.state === 'warn' || a.state === 'strike'))
      attackers++
  for (let i = g.strangers.length - 1; i >= 0; i--) {
    const a = g.strangers[i]
    if (!a.critter) continue
    const s = specs[a.kind]
    a.speed = 0
    a.feeding = false
    if (a.dead) {
      a.attack = 0
      a.aim = a.victim = null
      a.state = 'dead'
      a.drop = (a.drop || 0) + 16 * dt
      a.lift = max(0, a.lift - a.drop * dt)
      a.fall = min(1, a.fall + dt * 3)
      if (g.time - a.downAt > 25) g.strangers.splice(i, 1)
      continue
    }
    a.cooldown = max(0, a.cooldown - dt)
    if (a.stun > 0) {
      a.stun = max(0, a.stun - dt)
      if (a.state !== 'recover') rest(a, s)
      a.lift = max(0, a.lift - 9 * dt)
      continue
    }
    if (a.state === 'warn') warning(g, a, s, dt)
    else if (a.state === 'strike') strike(g, a, s, dt)
    else if (a.state === 'recover') recover(g, a, s, dt)
    // Distant residents wait. Badgers still smell kills and cubs.
    else if (a.kind === 'Honey badger' || distance(a, g.wolf) < 75) {
      idle(g, a, s, dt, attackers >= 2)
      if (a.state === 'warn') attackers++
    }
    a.yaw = a.yaw > PI || a.yaw < -PI ? angle(a.yaw) : a.yaw
    if (g.end) return
  }
}
