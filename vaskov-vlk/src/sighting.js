import { angle, direction } from './sim.js'

const { hypot, abs } = Math
const gap = (a, b) => hypot(a.x - b.x, a.z - b.z)
const point = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  z: a.z + (b.z - a.z) * t,
})

// Traverse a clear patch between two trees at the edge of sight. A rare
// roll can fail if the camera faces open ground, a ridge or dense forest.
function crossing(g) {
  const w = g.wolf
  const trees = []
  for (const o of g.objects) {
    if (o.rock || o.r < 0.23) continue
    const d = gap(w, o)
    const bearing = angle(direction(w, o) - w.yaw)
    if (d < 23 || d > 37 || abs(bearing) > 0.63) continue
    const scale = 1 + (o.r + 0.7) / d
    trees.push({ ...point(w, o, scale), bearing })
  }
  for (const a of trees)
    for (const b of trees) {
      if (
        a.bearing > -0.12 ||
        b.bearing < 0.12 ||
        gap(a, b) > 22 ||
        gap(a, b) < 12
      )
        continue
      if (!g.clear(w, point(a, b, 0.5))) continue
      const length = gap(a, b)
      let open = true
      for (let i = 0; i <= length; i += 0.5) {
        const p = point(a, b, i / length)
        if (g.nearby(p).some((o) => gap(p, o) < o.r + 0.41)) {
          open = false
          break
        }
      }
      if (!open) continue
      const [from, to] = g.random() < 0.5 ? [a, b] : [b, a]
      return {
        ...from,
        from,
        to,
        length,
        yaw: direction(from, to),
        walk: 0,
        fade: 0,
      }
    }
  return null
}

export function sightingTick(g, dt) {
  const s = g.bigfoot
  if (!s) {
    if (g.time < g.nextSighting || g.storm > 0.3 || g.hidden || g.lift || g.dig)
      return
    g.nextSighting = g.time + 45
    if (g.random() < 0.02) g.bigfoot = crossing(g)
    return
  }
  s.walk += dt * 1.94
  const t = s.walk / s.length
  Object.assign(s, point(s.from, s.to, t))
  const distance = gap(s, g.wolf)
  // Slip back into cover if the player gives chase.
  if (distance < 15) s.leaving = true
  s.fade = s.leaving
    ? Math.max(0, s.fade - dt * 1.9)
    : Math.min(1, s.walk / 1.4, (s.length - s.walk) / 1.4)
  s.glance =
    Math.max(0, 1 - abs(t - 0.55) * 5) * angle(direction(s, g.wolf) - s.yaw)
  if (s.fade <= 0 || distance > 58) g.bigfoot = null
}
