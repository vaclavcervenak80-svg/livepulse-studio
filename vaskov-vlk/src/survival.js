import { board } from './frontier.js'
import { escort } from './pressure.js'
import { gearFactor } from './trade.js'
import { sightingTick } from './sighting.js'
import { whiskeyTick } from './deep.js'
import { angle, clamp, direction, height } from './sim.js'
const { hypot, sin, cos, min, max, abs, PI } = Math
export const camp = { x: -12, z: -16 }
export const dayLength = 180
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const shelter = (game, p) =>
  game.nearby(p).some((o) => !o.rock && distance(p, o) < o.r + 2.55)
const fade = (t, start, end) => clamp(min(t - start, end - t) / 5, 0, 1)
export function initWilds(g) {
  Object.assign(g, {
    cycle: 0,
    bigfoot: null,
    nextSighting: 45,
    day: 1,
    night: 0,
    full: false,
    human: false,
    shift: 0,
    weather: 'Clear',
    storm: 0,
    cold: 0,
    cover: false,
    hidden: false,
    digLatch: false,
    dig: 0,
    hole: null,
    howl: 0,
    boost: 0,
    howlWait: 0,
    stars: 0,
    heat: 0,
    backup: 0,
    heli: null,
    ufo: null,
    lift: 0,
    vision: false,
    claims: [{ x: 0, z: 0, r: 32, home: true }],
    territory: 0.32,
    inside: true,
    groundMark: null,
    markLatch: false,
    campWait: 0,
    atCamp: false,
    sharks: [],
    bait: null,
    bleed: 0,
    bottles: [],
    fury: 0,
    goggles: 0,
    lastDrink: -Infinity,
    lastInput: {},
    flightDay: 0,
    territoryCheck: 0,
    wantedPoints: 0,
  })
}
export function claim(g, point) {
  const near = g.claims.find((p) => distance(p, point) < 6)
  if (near) {
    near.r = min(44, near.r + 14)
    near.x = point.x
    near.z = point.z
    near.home = false
  } else g.claims.push({ x: point.x, z: point.z, r: 29 })
  g.territoryCheck = 0
}
function territory(g, dt) {
  for (const c of g.claims) c.r -= dt * 0.18
  g.claims = g.claims.filter((c) => c.r > 0)
  g.inside = g.claims.some((c) => distance(c, g.wolf) < c.r)
  g.territoryCheck -= dt
  if (g.territoryCheck > 0) return
  g.territoryCheck = 0.75
  // Union in two-metre cells, independent of distance from spawn.
  const cells = new Set()
  for (const c of g.claims) {
    for (let x = Math.ceil((c.x - c.r) / 2); x <= (c.x + c.r) / 2; x++) {
      const reach = Math.sqrt(Math.max(0, c.r * c.r - (2 * x - c.x) ** 2))
      for (let z = Math.ceil((c.z - reach) / 2); z <= (c.z + reach) / 2; z++)
        cells.add(x + ':' + z)
    }
  }
  g.territory = (cells.size * 4) / 10000
}
function climate(g, dt) {
  const t = (g.cycle = g.time % dayLength)
  g.day = 1 + Math.floor(g.time / dayLength)
  g.night = clamp(min(t - 77, 180 - t) / 16, 0, 1)
  g.full = g.day % 3 === 1 && g.night > 0.45
  const was = g.human
  if (!g.hybrid) g.humanHybrid = false
  const shifting =
    !g.robot && (g.hybrid ? g.humanHybrid : g.full || g.curse > 0)
  g.shift = clamp(g.shift + (dt * (shifting ? 1 : -1)) / 1.6, 0, 1)
  g.human = g.shift > 0.5
  if (was !== g.human) {
    g.say(
      g.human
        ? g.curse
          ? 'Rabid bite  ·  Were-human'
          : 'Full moon  ·  Human form'
        : 'Wolf form',
    )
    g.events.push('transform')
    if (g.human) {
      // Release even a nearly complete aim before the next shot.
      for (const a of g.actors)
        if (a.hunter && !a.aimAt?.member) {
          a.aimAt = null
          a.search = a.alert = 0
        }
      g.danger = null
      g.shots.length = 0
    }
  }
  const rain = fade(t, 26, 51),
    snow = fade(t, 55, 81),
    late = fade(t, 140, 162)
  g.storm = max(rain, snow, late)
  g.weather = !g.storm
    ? 'Clear'
    : g.zone || rain || (late && g.day % 2 === 0)
      ? 'Rain'
      : 'Blizzard'
  const protectedArea = g.hidden || g.atCamp || g.inCave
  const exposure = g.weather === 'Blizzard' ? 7 : g.weather === 'Rain' ? 3 : 0
  g.cold = clamp(
    g.cold +
      dt *
        (protectedArea
          ? -15
          : exposure
            ? exposure *
              g.storm *
              (g.cover ? 0.3 : 1) *
              gearFactor(g, 'cold') *
              (g.wrap ? 0.5 : 1)
            : -5),
    0,
    100,
  )
  if (g.cold >= 100 && !g.fury) {
    g.wolf.hp = max(0, g.wolf.hp - 2.5 * dt)
    if (!g.wolf.hp) g.end = 'Lost to the cold'
  }
}
export function wounded(g, n, reason) {
  if (g.hidden || g.end || g.fury) return
  g.wolf.hp = max(0, g.wolf.hp - n * (1 - g.defense / 100))
  if (reason === 'Mauled by a bear') g.limp = max(16, g.limp)
  g.hurt = 0.62
  g.feed = 0
  g.events.push('impact')
  if (!g.wolf.hp) g.end = reason
}
// Separate the pursuit timer from the evidence needed for each escalation.
export const wantedThresholds = [0, 1, 4, 8, 14, 21]
export function wanted(g, pack = false) {
  const previous = g.stars
  g.wantedPoints = min(
    wantedThresholds.at(-1),
    g.wantedPoints + (pack && previous ? 0.5 : 1),
  )
  if (previous < 5 && g.wantedPoints >= wantedThresholds[previous + 1])
    g.stars++
  g.heat = 55
  // A kill within the same tier never summons an extra wave.
  if (g.stars !== previous) g.backup = min(g.backup || 4, 4)
  if (g.stars === 5 && !g.heli)
    g.heli = { x: g.wolf.x - 23, z: g.wolf.z - 28, aim: 0, reload: 2 }
}
function patrol(g, dt) {
  if (!g.stars) return
  const w = g.wolf
  g.heat -= dt * (g.hidden ? 3 : 1)
  if (g.heat <= 0) {
    g.stars--
    g.wantedPoints = wantedThresholds[g.stars]
    g.heat = 34
    g.heli = null
    if (!g.stars) {
      g.backup = 0
      return
    }
  }
  g.backup -= dt
  if (g.backup <= 0) {
    const live = g.actors.filter((a) => a.hunter && !a.dead && !a.eaten).length
    const extra = min(3, Math.floor(g.pressure / 3))
    const n = min(
      min(18, 6 + 2 * g.stars + extra) - live,
      Math.ceil(g.stars / 2) + extra,
    )
    for (let j = 0; j < n; j++) {
      let yaw = w.yaw + PI + 0.68 * j + g.random() * 1.2 - 0.6
      const range = g.stars === 5 ? 30 : 44
      const a = g.spawn(
        'Hunter',
        w.x + sin(yaw) * range,
        w.z - cos(yaw) * range,
        yaw + PI,
      )
      a.sled = g.stars === 5
      a.backup = true
      g.investigate(a, w)
      a.search = 25
      escort(g, a, j)
    }
    g.backup = max(7, (30 - 4 * g.stars) * (1 - 0.035 * g.pressure))
  }
  const h = g.heli
  if (!h) return
  const a = g.time * 0.36
  h.x += (w.x + sin(a) * 12 - h.x) * dt * 0.95
  h.z += (w.z - cos(a) * 12 - h.z) * dt * 0.95
  h.y = height(w.x, w.z) + 16
  h.yaw = direction(h, w)
  h.reload = max(0, h.reload - dt)
  h.aim =
    g.human || g.cover || g.hidden || h.reload ? 0 : min(1, h.aim + dt * 0.55)
  if (h.aim >= 1) {
    const hit = g.random() < (g.sprint ? 0.34 : 0.78)
    g.shots.push({
      x: h.x,
      y: h.y,
      z: h.z,
      tx: w.x,
      tz: w.z,
      hit,
      time: g.time,
    })
    g.events.push({ type: 'shot', pan: sin(direction(w, h) - w.yaw) })
    if (hit) g.gunshot(19)
    h.aim = 0
    h.reload = 2.6
  }
}
function visitors(g, dt) {
  const w = g.wolf
  if (g.cycle >= 102 && g.cycle < 135 && g.flightDay !== g.day) {
    g.flightDay = g.day
    const firstNight = g.day === 1
    if (!firstNight && (g.day <= (g.lastVisit ?? -2) + 2 || g.random() >= 0.12))
      return
    g.lastVisit = g.day
    g.ufo = {
      x: w.x + sin(w.yaw) * 24,
      z: w.z - cos(w.yaw) * 24,
      age: 0,
      firstNight,
    }
    g.say(
      firstNight
        ? 'UFO locked on  ·  Prepare for abduction'
        : 'Lights overhead  ·  Find trees',
    )
    g.events.push('ufo')
  }
  const u = g.ufo
  if (!u) return
  u.age += dt
  // The first ship closes on the player over four seconds, then matches
  // their movement. Later ships can chase wildlife and be outrun.
  let target = w
  if (!u.firstNight && u.age < 8) {
    target =
      g.actors
        .filter(
          (a) => !a.dead && !a.eaten && !shelter(g, a) && distance(a, w) < 33,
        )
        .sort((a, b) => distance(a, u) - distance(b, u))[0] ?? w
  }
  const pace = u.firstNight
    ? min(1, dt / max(0.001, 4 - u.age + dt))
    : min(1, (dt * 6) / max(0.01, distance(target, u)))
  u.x += (target.x - u.x) * pace
  u.z += (target.z - u.z) * pace
  u.y = height(u.x, u.z) + 13 + sin(u.age * 2) * 0.45
  u.exit = max(0, u.age - 29)
  u.y += u.exit * u.exit * 4
  for (const a of [...g.actors, w]) {
    if (a.dead || a.eaten) continue
    const player = a === w
    const beam =
      u.age > 1.5 &&
      !u.exit &&
      distance(a, u) < 5.6 &&
      (player ? u.firstNight || (!g.hidden && !g.cover) : !shelter(g, a))
    if (player && beam && u.firstNight) {
      g.hidden = false
      g.dig = 0
    }
    a.pull = clamp(
      (a.pull || 0) + dt * (beam ? (player ? 0.235 : 0.56) : -1.2),
      0,
      1,
    )
    a.lift = max(0, (a.pull - 0.48) / 0.52) ** 2 * 10
    if (player) g.lift = a.lift
    if (a.pull === 1) {
      if (player) return board(g)
      else {
        a.eaten = true
        a.abducted = true
        a.lift = 0
        g.say(a.kind + ' abducted')
      }
    }
  }
  if (u.age > 32) g.ufo = null
}
export function tickWilds(g, dt, input) {
  const w = g.wolf
  g.cover = g.inCave || shelter(g, w)
  g.atCamp = distance(w, camp) < 3.4
  for (const k of ['campWait', 'boost', 'howlWait', 'howl'])
    g[k] = max(0, g[k] - dt)
  const pressed = (k) => input[k] && !g.lastInput[k]
  if (!input.dig) g.digLatch = false
  if (g.hidden) {
    if (pressed('dig') || input.x || input.z) {
      g.hidden = false
      g.digLatch = !!input.dig
      g.dig = 0
      g.say('Back above ground')
    }
  } else if (
    input.dig &&
    !g.jumpHeight &&
    !g.pinned &&
    !g.wet &&
    !g.digLatch &&
    !input.feed &&
    !input.mark &&
    !input.x &&
    !input.z &&
    !w.pull
  ) {
    g.dig += dt / 1.45
    if (g.hole && distance(g.hole, w) < 0.8) g.dig = 1
    if (g.dig >= 1) {
      g.hidden = true
      g.hole = { x: w.x, z: w.z }
      g.dig = 0
      g.vx = g.vz = 0
      g.danger = null
      for (const a of g.actors) {
        a.alert = a.search = 0
        if (a.bear) a.angry = 0
      }
    }
  } else g.dig = 0
  if (!g.hidden && pressed('howl') && !g.howlWait) {
    g.howl = 1.6
    g.boost = max(g.boost, 14)
    g.howlWait = 36
    w.energy = 100
    g.events.push('howl')
    g.say('Howl  ·  Fleet footed')
  }
  whiskeyTick(g, dt)
  if (g.atCamp && pressed('use') && !g.campWait && !g.hidden) {
    w.hp = min(100, w.hp + 35)
    w.food = 100
    g.cold = 0
    g.limp = g.bleed = 0
    g.sharks.length = 0
    g.campWait = 55
    g.events.push('feed')
    g.say('Barbecue  ·  Warm and fed')
  }
  territory(g, dt)
  climate(g, dt)
  patrol(g, dt)
  visitors(g, dt)
  sightingTick(g, dt)
  g.lastInput = { dig: input.dig, howl: input.howl, use: input.use }
}
export function predator(g, a, d, to, dt) {
  a.swipe = max(0, (a.swipe || 0) - dt)
  a.angry = max(0, (a.angry || 0) - dt)
  const sees = d < (g.stalk ? 7 : 14) && abs(angle(to - a.yaw)) < 1.28
  if (
    !g.hidden &&
    (sees || d < (g.stalk ? 1.4 : g.sprint ? 12 : 4)) &&
    g.clear(a, g.wolf)
  )
    a.angry = 7
  if (g.hidden || !a.angry) return [a.wander ?? a.yaw, a.roam ? 0.75 : 0]
  if (d < 2.55 && !a.swipe && g.clear(a, g.wolf)) {
    g.events.push('growl')
    a.swipe = 1.65
    wounded(g, 27, 'Mauled by a bear')
  }
  return [to, d < 1.72 ? 0 : 8.65]
}
