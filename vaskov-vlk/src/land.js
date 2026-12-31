import { seedRandom } from './sim.js'
import { shop } from './trade.js'

import { span, cell, basin, caveWalls } from './basins.js'
export { span, cell }
import { regions, regionAt } from './climate.js'
export { regions, regionAt }
export { climateAt } from './climate.js'
const { sin, cos, hypot, abs } = Math

export const cellKey = (i, j) => i + ':' + j
export const tileSeed = (seed, i, j) =>
  (seed ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0

function generate(seed, i, j) {
  const { pond, cave } = basin(i, j)
  const id = tileSeed(seed, i, j),
    rand = seedRandom(id)
  const x0 = (i - 0.5) * span,
    z0 = (j - 0.5) * span,
    objects = []
  for (let n = 0; n < 50; n++) {
    const x = x0 + rand() * span,
      z = z0 + rand() * span
    const zone = regionAt(seed, x, z)
    const rock = rand() < [0.15, 0.07, 0.26, 0.89][zone]
    const r = rock
      ? 0.45 + rand() * (zone === 3 ? 1.85 : 1.26)
      : 0.16 + rand() * 0.31
    const h = rock
      ? r * (0.62 + rand() * (zone === 3 ? 2.6 : 0.95))
      : 8 + rand() * 13
    if (rand() > [0.86, 0.74, 0.46, 0.52][zone]) continue
    if (
      (pond && hypot(x - pond.x, z - pond.z) < pond.radius + 2 + r) ||
      (cave && hypot(x - cave.x, z - cave.z + 3) < 9 + r) ||
      (abs(x) < (z < -16 ? 7 : 4) + r && z < 6 && z > -32) ||
      hypot(x + 12, z + 16) < 5 + r ||
      hypot(x - shop.x, z - shop.z) < 5 + r ||
      hypot(x + 34, z + 4) < 4 + r ||
      hypot(x - 37, z - 36) < 4 + r ||
      hypot(x + 6, z + 6) < 2 + r
    )
      continue
    if (objects.some((o) => hypot(x - o.x, z - o.z) < r + o.r + 1)) continue
    // Leave half the minimum separation along tile seams.
    if (Math.min(x - x0, z - z0, x0 + span - x, z0 + span - z) < r + 0.45)
      continue
    objects.push({ x, z, r, h, rock, zone })
  }
  return { i, j, id, seed, objects, pond, cave }
}
const stall = [-1.1, 0, 1.1].map((dx) => ({
  x: shop.x + dx,
  z: shop.z - 1.6,
  h: 3,
  r: 1.07,
  rock: true,
  stall: true,
}))
export function stream(g) {
  const w = g.wolf,
    x = cell(w.x),
    z = cell(w.z)
  const extent = hypot(w.x, w.z) * 1.18 + 42
  g.extent = Math.max(g.extent || 145, Math.ceil(extent / 24) * 24)
  const zone = regionAt(g.seed, w.x, w.z)
  if (zone !== g.zone) {
    if (g.zone != null) g.say(regions[zone])
    g.zone = zone
  }
  if (g.tileX === x && g.tileZ === z) return
  g.tileX = x
  g.tileZ = z
  const active = new Map(),
    objects = []
  for (let i = x - 3; i <= x + 3; i++)
    for (let j = z - 3; j <= z + 3; j++) {
      const key = cellKey(i, j)
      const tile = g.tiles?.get(key) ?? generate(g.seed, i, j)
      active.set(key, tile)
      objects.push(...tile.objects)
      if (tile.cave) objects.push(...caveWalls(tile.cave))
    }
  if (active.has('0:0')) objects.push(...stall)
  g.tiles = active
  g.objects = objects
}

// Keep wildlife local to the travelling simulation. Reuse actor slots
// instead of accumulating actors and GPU rigs on every border crossing.
export function migrate(g) {
  const w = g.wolf
  const ahead = () => w.yaw + (g.random() - 0.5) * 3.8
  for (let i = 0; i < g.actors.length; i++) {
    const a = g.actors[i]
    if (hypot(w.x - a.x, w.z - a.z) < 141 || a.lift || a === g.ufo?.target)
      continue
    const angle = ahead(),
      d = 64 + g.random() * 54
    const x = w.x + sin(angle) * d,
      z = w.z - cos(angle) * d
    if (
      a.hunter &&
      a.dead &&
      g.actors.filter((b) => b.hunter && !b.dead && !b.eaten).length >= 6
    ) {
      a.eaten = true
      continue
    }
    const b = g.spawn(a.kind, x, z, angle + Math.PI, i)
    if (a.hunter && a.sled && g.stars === 5) b.sled = true
  }
  for (const a of g.wolves)
    if (!a.member && hypot(w.x - a.x, w.z - a.z) > 130) {
      const angle = ahead(),
        d = 48 + g.random() * 51
      a.x = w.x + sin(angle) * d
      a.z = w.z - cos(angle) * d
      g.move(a, 0, 0)
      a.home = { x: a.x, z: a.z }
      a.wait = 0
      a.hunt = null
    }
}
