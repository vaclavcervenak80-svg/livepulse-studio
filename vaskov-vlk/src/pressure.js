import { stranger } from './encounter-ai.js'
import { wounded } from './survival.js'
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function pressure(g) {
  let power = 0
  for (const a of g.wolves)
    if (a.member) power += a.guardian ? 3 : a.pup ? 0.5 : 1
  return Math.min(
    10,
    g.stars +
      Math.min(4, Math.floor(g.time / 180)) +
      Math.min(4, Math.floor(power / 3)),
  )
}
export function escort(g, h, index) {
  if (g.stars < 2) return
  const count = Math.min(3, 1 + Math.floor(g.pressure / 4))
  if (
    index < count &&
    g.strangers.filter((a) => a.kind === 'Hound' && !a.dead).length < count + 1
  ) {
    const dog = stranger('Hound', h.x, h.z)
    dog.yaw = h.yaw
    g.move(dog, Math.sin(h.yaw) * 4, -Math.cos(h.yaw) * 4)
    g.strangers.push(dog)
  }
  // Leave a rear trap at the arrival point. The rest carry theirs
  // until they have closed on the pack, before they stop to aim.
  if (g.stars >= 3) h.trapReady = index === 0 ? 46 : 21
}
export function layTrap(g, h) {
  if (!h.trapReady || h.dead || h.eaten || h.lift || g.stars < 3) return
  const d = dist(h, g.wolf)
  if (
    d < 8 ||
    d > h.trapReady ||
    g.traps.filter((t) => t.armed).length >= Math.min(8, 2 + g.pressure)
  )
    return
  if (
    g.traps.some((t) => dist(t, h) < 5) ||
    g.wolves.some((w) => dist(w, h) < 3)
  )
    return
  h.trapReady = false
  g.traps.push({
    x: h.x,
    z: h.z,
    armed: true,
    triggered: false,
    until: g.time + 100,
    label: 'Hunter trap',
  })
}
export function protect(g, a) {
  if (!a?.pup || g.rageWait || g.human) return
  g.rage = 9
  g.rageWait = 32
  g.events.push('rage')
  g.say('Protect the pups  ·  Double bite and armor')
}
export function trapTick(g, dt, input) {
  const w = g.wolf
  g.nearTrap = null
  g.traps = g.traps.filter((t) => !(g.time >= t.until) && dist(t, w) < 135)
  for (const t of g.traps) {
    if (!t.armed) continue
    const d = dist(w, t)
    const close = d < 2.8 && !g.hidden && !g.jumpHeight && g.clear(w, t)
    if (close && d < 0.88 && !g.fury && !g.pinned && !(g.time < g.safeStep)) {
      wounded(g, 16, 'Caught in a trap')
      g.pinned = 1.45
      g.safeStep = g.time + 4
      g.limp = Math.max(g.limp, 10)
      g.say('Caught in a trap')
    } else {
      const a = g.wolves.find(
        (a) => a.member && !a.pin && !(g.time < a.safeStep) && dist(t, a) < 0.9,
      )
      if (!a) {
        if (close) g.nearTrap = t
        continue
      }
      g.woundWolf(a, 7)
      a.pin = a.guardian ? 3 : 6
      a.safeStep = g.time + a.pin + 2
      g.say(a.name + ' trapped')
    }
    t.armed = false
    t.triggered = true
    t.until = g.time + 4
    g.events.push('trap')
  }
  if (!g.nearTrap || !input.use || g.speed > 0.25 || g.disarming !== g.nearTrap)
    g.disarmTime = 0
  g.disarming = g.nearTrap
  if (g.nearTrap && input.use && g.speed <= 0.25 && (g.disarmTime += dt) >= 1) {
    g.nearTrap.armed = false
    g.nearTrap.until = g.time + 0.2
    g.disarmed++
    g.nearTrap = null
    g.events.push('disarm')
    g.say('Trap disarmed')
  }
}
