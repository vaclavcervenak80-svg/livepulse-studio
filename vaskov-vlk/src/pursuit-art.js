// Draws the wolf's pursuers: hounds, traps, boomerang-throwing kangaroos and
// everything in flight. Reads game state only and never changes it.
import * as T from 'three'
import { heatVision } from './field.js'
import { prepareModels } from './pursuit-models.js'
import { creature } from './pursuit-rig.js'
import { projectile, trap } from './pursuit-props.js'

const VIEW = 82

// Keeps one model per live game object and recycles models between owners.
function pool(parent, make) {
  const live = new Map(),
    spare = new Map()
  return {
    live,
    sync(list, kindOf, pose) {
      const seen = new Set()
      for (const item of list) {
        const kind = kindOf(item)
        if (!kind) continue
        seen.add(item)
        let entry = live.get(item)
        if (entry && entry.kind !== kind) {
          retire(item, entry)
          entry = undefined
        }
        if (!entry) {
          const root = spare.get(kind)?.pop() ?? make(kind)
          // The sculptor may still be working. Try again next frame.
          if (!root) continue
          if (!root.parent) parent.add(root)
          root.begin?.(item)
          root.visible = true
          live.set(item, (entry = { kind, root }))
        }
        pose(item, entry.root)
      }
      for (const [item, entry] of live) if (!seen.has(item)) retire(item, entry)
    },
  }
  function retire(item, { kind, root }) {
    root.visible = false
    live.delete(item)
    if (!spare.has(kind)) spare.set(kind, [])
    spare.get(kind).push(root)
  }
}

export function pursuitArt(scene) {
  prepareModels()
  const group = new T.Group()
  group.name = 'pursuit'
  scene.add(group)
  const beasts = pool(group, creature),
    traps = pool(group, trap),
    shots = pool(group, projectile)
  // Boomerangs in flight, each credited to the kangaroo that let it go.
  const throwers = new Map()
  const thermal = heatVision()
  let time = 0
  return (g, dt) => {
    dt = Math.min(0.1, Math.max(0, dt || 0))
    time += dt
    const { strangers = [], traps: snares = [], projectiles = [], wolf } = g
    const near = (o, r = VIEW) =>
      !wolf || Math.hypot(o.x - wolf.x, o.z - wolf.z) < r
    for (const p of throwers.keys())
      if (!projectiles.includes(p)) throwers.delete(p)
    for (const p of projectiles) {
      if (p.kind !== 'Boomerang' || throwers.has(p)) continue
      let owner = null,
        best = 5
      for (const a of strangers) {
        const d = Math.hypot(a.x - p.x, a.z - p.z)
        if (a.kind === 'Kangaroo' && !a.dead && d < best) {
          owner = a
          best = d
        }
      }
      throwers.set(p, owner)
    }
    const empty = new Set(throwers.values())
    beasts.sync(
      strangers,
      (a) => (a.kind === 'Hound' || a.kind === 'Kangaroo') && near(a) && a.kind,
      (a, root) => {
        thermal(root, !!g.vision && !a.dead)
        root.pose(a, dt, empty.has(a))
      },
    )
    traps.sync(
      snares,
      (t) => near(t, g.scent ? 120 : 55) && 'trap',
      (t, root) => root.pose(t, dt, g, time),
    )
    shots.sync(
      projectiles,
      (p) => (p.kind === 'Boomerang' || p.kind === 'Rock') && near(p) && p.kind,
      (p, root) => root.pose(p),
    )
  }
}
