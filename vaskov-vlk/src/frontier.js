import { stranger } from './encounter-ai.js'
import { regionAt, span } from './land.js'
import { pressure } from './pressure.js'

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function initFrontier(g) {
  Object.assign(g, {
    caves: [],
    ponds: [],
    cores: [],
    strangers: [],
    traps: [],
    projectiles: [],
    jumpHeight: 0,
    jumpVelocity: 0,
    throwTime: 0,
    hybrid: 0,
    humanHybrid: false,
    mushrooms: [],
    ammo: 0,
    trip: 0,
    recoil: 0,
    robot: 0,
    rage: 0,
    rageWait: 0,
    curse: 0,
    pinned: 0,
    pressure: 0,
    guardians: 0,
    armor: false,
    wrap: false,
    aboard: null,
    disarmed: 0,
    completed: [],
    visited: new Set(),
    award: '',
    awardUntil: 0,
  })
}
// Attach residents to the same streaming tiles as trees. Retain actor identity
// on overlaps, including dead guards and spent cores.
export function populate(g) {
  if (!g.tiles || g.residentTiles === g.tiles) return
  const previous = g.residentTiles
  g.residentTiles = g.tiles
  const active = new Set(g.tiles.values())
  g.ponds = []
  g.caves = []
  g.strangers = g.strangers.filter((a) =>
    a.tile ? active.has(a.tile) : dist(g.wolf, a) < 110,
  )
  g.cores = g.cores.filter((c) => active.has(c.tile))
  for (const [key, tile] of g.tiles) {
    const { pond, cave, i, j, id } = tile
    if (pond) g.ponds.push(pond)
    if (cave) g.caves.push(cave)
    if (previous?.get(key) === tile) continue
    const add = (kind, x, z, home) => {
      const a = stranger(kind, x, z, home)
      a.tile = tile
      g.move(a, 0, 0)
      g.strangers.push(a)
    }
    if (pond) add('Alligator', pond.x, pond.z, pond)
    if (cave) {
      add('Caveman', cave.x, cave.z + 1, cave)
      g.cores.push({ x: cave.x, z: cave.z - 4, tile, label: 'Robot core' })
    }
    const x = i * span,
      z = j * span
    if (key === '0:1') add('Rabid human', -7, 36)
    if (key === '-1:0') add('Yeti', -34, -4)
    if (key === '1:1') add('Bigfoot', 37, 36)
    if ((!i && !j) || cave || pond || Math.max(Math.abs(i), Math.abs(j)) <= 1)
      continue
    const zone = regionAt(g.seed, x, z)
    if (zone === 3 && id % 3 !== 0) add('Kangaroo', x, z)
    else if (id % 19 === 3) add('Rabid human', x, z)
    else if (id % 23 === 1) add(zone === 0 ? 'Yeti' : 'Bigfoot', x, z)
  }
}
const inCave = (c, w) => Math.abs(c.x - w.x) < 3 && w.z < c.z && w.z >= c.z - 6
export function travel(g, dt, input) {
  const w = g.wolf
  populate(g)
  for (let i = g.strangers.length - 1; i >= 0; i--) {
    const a = g.strangers[i]
    if (
      a.kind === 'Hound' &&
      ((a.dead && g.time - a.downAt > 25) || dist(a, w) > 110)
    )
      g.strangers.splice(i, 1)
  }
  g.inCave = g.caves.some((c) => inCave(c, w))
  g.pressure = pressure(g)
  for (const key of ['robot', 'hybrid', 'curse', 'pinned', 'rage', 'rageWait'])
    g[key] = Math.max(0, g[key] - dt)
  if (
    input.jump &&
    !g.jumpHeld &&
    !g.jumpHeight &&
    !g.hidden &&
    !g.dig &&
    !g.pinned &&
    !g.lift &&
    w.energy >= 10
  ) {
    g.jumpVelocity = 7.8
    w.energy -= 10
    g.events.push('jump')
  }
  g.jumpHeld = input.jump
  if (g.jumpVelocity || g.jumpHeight) {
    g.jumpHeight = Math.max(0, g.jumpHeight + dt * (g.jumpVelocity - 11 * dt))
    g.jumpVelocity -= 22 * dt
    if (!g.jumpHeight) {
      g.jumpVelocity = 0
      g.events.push('land')
    }
  }
  const wet = !g.jumpHeight && g.ponds.some((p) => dist(w, p) < p.radius)
  if (wet && !g.wet) g.events.push('splash')
  g.wet = wet
  if (!g.hidden && !g.lift) {
    const i = g.cores.findIndex((c) => dist(c, w) < 1.8 && g.clear(w, c))
    if (i >= 0) {
      g.cores.splice(i, 1)
      g.robot = 25
      g.hybrid = 0
      g.humanHybrid = false
      g.human = false
      g.shift = 0
      g.events.push('robot')
      g.say('Robot wolf  ·  Armored for 25 seconds')
    }
  }
}
export { board, aboardTick } from './boarding.js'
const deals = {
  Bigfoot: {
    name: 'Bark armor',
    key: 'armor',
    cost: 3,
    benefit: '15% defense',
  },
  Yeti: {
    name: 'Glacier wrap',
    key: 'wrap',
    cost: 2,
    benefit: 'Half cold & 5% defense',
  },
}
export function barter(g, input) {
  const dealer =
    !g.hidden &&
    g.strangers.find(
      (a) => a.dealer && dist(a, g.wolf) < 3.7 && g.clear(a, g.wolf),
    )
  g.dealer = dealer
  const press = input.use && !g.tradeHeld
  g.tradeHeld = input.use
  if (!dealer || !press || g.nearTrap) return
  const { name, key, cost } = deals[dealer.kind]
  if (g[key]) return
  if (g.account.bones < cost)
    return g.say('Need ' + cost + ' bones for ' + name)
  g.account.bones -= cost
  g[key] = true
  g.events.push('trade')
  g.say(name + ' equipped for this hunt')
}
export function frontierHint(g, touch) {
  const key = touch ? 'Use' : 'E'
  if (g.pinned) return 'Trapped  ·  ' + g.pinned.toFixed(1) + ' s'
  if (g.nearTrap)
    return (
      'Hold ' + key + ' to disarm  ·  ' + Math.floor(g.disarmTime * 100) + '%'
    )
  if (g.dealer) {
    const { name, cost, benefit, key: perk } = deals[g.dealer.kind]
    return (
      g.dealer.kind +
      '  ·  ' +
      name +
      '  ·  ' +
      (g[perk] ? 'Equipped' : key + ' · ' + cost + ' bones · ' + benefit)
    )
  }
  if (g.wet) return 'Alligator water  ·  Jump to dodge'
  if (g.inCave) return 'Cave shelter'
  return ''
}
