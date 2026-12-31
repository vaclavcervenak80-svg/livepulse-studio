import { terrainPixels } from './contours.js'
import { shop } from './trade.js'
import { camp } from './survival.js'
const { PI, sin, cos, hypot } = Math
export const mapRange = (g) =>
  g.scent ? g.extent || 145 : 36 + Math.sqrt(g.territory) * 18
const near = (g, list, reach) =>
  (list || [])
    .map((p) => ({ p, d: hypot(p.x - g.wolf.x, p.z - g.wolf.z) }))
    .filter((a) => !a.p.dead && a.d < reach)
    .sort((a, b) => a.d - b.d)

/** World labels for the wilds: strangers first, then one of each place. */
export function sights(g) {
  const found = near(g, g.strangers, g.scent ? 40 : 18)
    .slice(0, 3)
    .map(({ p, d }) => ({
      p,
      d,
      label: p.dealer
        ? 'Dealer'
        : p.kind + (p.stars ? ' ' + '★'.repeat(p.stars) : ''),
      tone: p.dealer ? 'dealer' : 'stranger',
      lift: p.critter
        ? 1
        : { Alligator: 1.1, Hound: 1.5, Bigfoot: 3.1, Yeti: 3.1 }[p.kind] ||
          2.2,
    }))
  if (!g.scent) return found
  const armed = (g.traps || []).filter((t) => t.armed)
  for (const [list, reach, label, tone, lift] of [
    [armed, 22, 'Trap', 'danger', 0.6],
    [g.mushrooms, 50, 'Wild mushroom', 'core', 0.7],
    [g.cores, 60, 'Robot core', 'core', 1.2],
    [g.caves, 60, 'Cave', 'cave', 3],
    [g.ponds, 45, 'Pond', 'pond', 0.7],
  ]) {
    const [a] = near(g, list, reach)
    if (a) found.push({ ...a, label, tone, lift })
  }
  return found
}
// Only the static contour layer is asynchronous. Contacts, headings and
// territory stay live while a worker paints the next overlapping map.
const maps = new Map(),
  pending = new Map()
let painter
function finish(spec, pixels, n) {
  const image = document.createElement('canvas')
  image.width = image.height = n
  image.getContext('2d').putImageData(new ImageData(pixels, n, n), 0, 0)
  return { ...spec, image }
}
function paint(spec) {
  if (painter === undefined) {
    try {
      painter = new Worker(new URL('./contours.worker.js', import.meta.url), {
        type: 'module',
      })
      painter.onmessage = ({ data: { spec, pixels } }) => {
        if (pending.get(spec.wide) !== spec.key) return
        pending.delete(spec.wide)
        maps.set(spec.wide, finish(spec, pixels, 320))
      }
      painter.onerror = () => {
        painter.terminate()
        painter = null
        pending.clear()
      }
    } catch {
      painter = null
    }
  }
  if (!painter || pending.get(spec.wide) === spec.key) return
  pending.set(spec.wide, spec.key)
  painter.postMessage(spec)
}
function atlas(g, base, r) {
  const wide = !!g.scent
  const size = wide ? r : Math.max(96, Math.ceil((r + 36) / 32) * 32)
  const x = Math.round(base.x / 32) * 32,
    z = Math.round(base.z / 32) * 32
  const key = [g.seed, x, z, size].join(':')
  const cache = maps.get(wide)
  if (cache?.key === key) return cache
  const spec = { x, z, size, seed: g.seed, wide, key }
  paint(spec)
  if (
    painter &&
    cache &&
    cache.seed === g.seed &&
    Math.abs(x - cache.x) + Math.abs(z - cache.z) <= 32 &&
    cache.size >= r + 16
  )
    return cache
  // A small immediate map keeps markers grounded on first load and teleports.
  const n = painter ? 64 : 160
  const quick = finish(spec, terrainPixels(spec, n), n)
  maps.set(wide, quick)
  return quick
}
export function radar(canvas, g) {
  const ctx = canvas.getContext('2d'),
    w = g.wolf,
    wide = g.scent,
    base = wide ? { x: 0, z: 0 } : w
  const yaw = wide ? 0 : w.yaw,
    r = mapRange(g),
    scale = 170 / r
  ctx.resetTransform()
  ctx.clearRect(0, 0, 360, 360)
  ctx.save()
  ctx.translate(180, 180)
  function circle(x, y, size) {
    ctx.moveTo(x + size, y)
    ctx.arc(x, y, size, 0, 2 * PI)
  }
  ctx.beginPath()
  circle(0, 0, 172)
  ctx.fillStyle = '#07161cef'
  ctx.fill()
  ctx.strokeStyle = '#041419'
  ctx.lineWidth = 10
  ctx.stroke()
  ctx.clip()
  ctx.save()
  ctx.rotate(-yaw)
  ctx.scale(scale, scale)
  ctx.translate(-base.x, -base.z)
  const a = atlas(g, base, r)
  ctx.drawImage(a.image, a.x - a.size, a.z - a.size, 2 * a.size, 2 * a.size)
  if (!wide) {
    ctx.fillStyle = '#07192196'
    ctx.beginPath()
    for (const o of g.objects)
      if (Math.abs(o.x - w.x) < r && Math.abs(o.z - w.z) < r)
        circle(o.x, o.z, o.rock ? o.r : 1.1)
    ctx.fill()
  }
  ctx.beginPath()
  for (const p of g.ponds || [])
    if (hypot(p.x - base.x, p.z - base.z) < r + p.radius)
      circle(p.x, p.z, Math.max(p.radius, 4 / scale))
  ctx.fillStyle = '#2f7fb0'
  ctx.fill()
  ctx.strokeStyle = '#a5dcf5'
  ctx.lineWidth = 1.6 / scale
  ctx.stroke()
  ctx.beginPath()
  for (const a of g.claims) circle(a.x, a.z, a.r)
  ctx.strokeStyle = '#7fe4ffcc'
  ctx.lineWidth = 2.7 / scale
  ctx.stroke()
  ctx.fillStyle = '#319cec6b'
  ctx.fill()
  ctx.restore()
  function blip(p, color, size = 6, shape = 'dot', outline = '#071218') {
    const x = (p.x - base.x) * scale,
      z = (p.z - base.z) * scale
    if (hypot(x, z) > 169) return
    // Keep distant actors legible without hiding the player's heading.
    if (wide && (shape === 'dot' || shape === 'diamond'))
      size *= Math.max(0.48, Math.min(1, 200 / r))
    ctx.save()
    ctx.translate(x * cos(yaw) + z * sin(yaw), z * cos(yaw) - x * sin(yaw))
    ctx.fillStyle = color
    ctx.strokeStyle = outline
    ctx.lineWidth = 2.4
    ctx.beginPath()
    if (shape === 'dot') circle(0, 0, size)
    else if (shape === 'player') {
      ctx.rotate(w.yaw - yaw)
      ctx.moveTo(0, -17)
      ctx.lineTo(-12, 12)
      ctx.lineTo(0, 7)
      ctx.lineTo(12, 12)
      ctx.closePath()
    } else if (shape === 'triangle') {
      ctx.moveTo(0, -size * 1.2)
      ctx.lineTo(size * 1.1, size * 0.8)
      ctx.lineTo(-size * 1.1, size * 0.8)
      ctx.closePath()
    } else if (shape === 'diamond') {
      ctx.rotate(0.785)
      ctx.rect(-size, -size, size * 2, size * 2)
    } else {
      circle(0, 0, size)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = outline
      ctx.font = 'bold ' + Math.round(size * 1.35) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(shape, 0, 1)
      ctx.restore()
      return
    }
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  for (const a of g.caves || []) blip(a, '#c9b8a4', wide ? 9 : 11, 'C')
  if (wide)
    for (const a of g.traps || [])
      blip(a, a.armed ? '#ff8b6b' : '#8b979b', 8, '×')
  for (const a of g.cores || []) blip(a, '#8dffb0', wide ? 9 : 11, 'R')
  if (wide) for (const m of g.mushrooms || []) blip(m, '#e8a9ff', 9, 'M')
  for (const a of g.actors) {
    if (a.hunter && a.dead && g.human && !a.rifleTaken && !a.eaten)
      blip(a, '#bbeaff', 9, 'R')
    else if (a.hunter && a.dead && !a.looted && !a.eaten)
      blip(a, '#fff4cf', 6, 'diamond')
    if (a.dead && !a.hunter && !a.eaten && !a.playerFed)
      blip(a, '#ffcd7a', 9, 'F')
    if (a.eaten || a.dead) continue
    if (a.hunter || a.bear) blip(a, '#ff755c', wide ? 5 : 7, 'diamond')
    else if (wide || g.vision) blip(a, '#ffcf8d', 4)
  }
  for (const a of g.wolves)
    blip(
      a,
      a.alien ? '#8bd9ff' : a.member ? '#70ffc0' : '#e0c3ff',
      a.member ? 5 : 7,
      a.member ? 'dot' : 'diamond',
    )
  for (const a of g.strangers || [])
    if (a.dead) continue
    else if (a.stars) blip(a, '#ffbc44', 11, '★')
    else if (a.dealer) blip(a, '#ffd76a', 11, '$')
    else blip(a, '#ff7ad1', wide ? 7 : 9, 'triangle')
  for (const a of g.bottles) blip(a, '#ef9b41', 10, 'W')
  for (const s of g.sharks)
    blip(s, g.bait ? '#89c8ed' : '#fc5142', 11, g.bait ? '≈' : '!')
  if (g.heli) blip(g.heli, '#ff755c', 13, 'H')
  if (g.ufo) blip(g.ufo, '#80f7ff', 11, 'U')
  if (g.hole) blip(g.hole, '#071820', 6, 'dot', '#fff')
  if (wide && r > 145) {
    // Keep the glade labels side by side as their coordinates converge.
    const gap = 17 / scale
    blip({ x: -gap, z: -gap }, '#ffcf86', 13, 'G')
    blip({ x: gap, z: -gap }, '#9df8ff', 13, 'S')
  } else {
    blip(camp, '#ffcf86', 14, 'G')
    blip(shop, '#9df8ff', 14, 'S')
  }
  ctx.restore()
  ctx.beginPath()
  circle(180, 180, 171)
  ctx.strokeStyle = '#dfecdda8'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.font = 'bold 22px sans-serif'
  ctx.textAlign = 'center'
  const x = 180 - 154 * sin(yaw),
    y = 187 - 154 * cos(yaw)
  ctx.strokeStyle = '#0d1c25'
  ctx.lineWidth = 6
  ctx.strokeText('N', x, y)
  ctx.fillStyle = '#fff'
  ctx.fillText('N', x, y)
  ctx.save()
  ctx.translate(180, 180)
  blip(w, '#ffffff', 11, 'player')
  ctx.restore()
}
