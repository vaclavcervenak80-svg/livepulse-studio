import { direction } from './sim.js'
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const young = (g, w) => w.pup && g.time - w.born < 60
export const yieldOf = (prey) =>
  prey.hare ? 57 : prey.bear ? 310 : prey.kind === 'Stag' ? 218 : 161

// One serving per diner. Reserve a portion for the player long enough
// to reach a pack kill and finish the three-second feeding action.
function available(g, prey, wolf) {
  if (prey.eaten || !prey.dead || prey.hunter || prey.diners?.has(wolf))
    return 0
  const held =
    !prey.playerFed &&
    (g.time - prey.downAt < 20 || (g.meal === prey && g.feed))
      ? 40
      : 0
  return Math.max(0, (prey.meat ?? yieldOf(prey)) - held)
}
export function servePlayer(g, prey) {
  const portion = Math.min(40, prey.meat ?? yieldOf(prey))
  prey.meat = (prey.meat ?? yieldOf(prey)) - portion
  prey.playerFed = true
  prey.eaten = !g.packCount || !prey.meat
  return portion
}
export function needs(g, dt) {
  for (const a of g.wolves) {
    a.food = Math.max(
      0,
      (a.food ?? 78) -
        dt * ((young(g, a) ? 0.46 : 0.33) + Math.min(13, a.speed) * 0.025),
    )
    a.starving = a.food > 0 ? 0 : (a.starving || 0) + dt
    if (a.starving >= 20) {
      a.dead = true
      if (a.member) {
        g.say(a.name + ' starved')
        g.packCount--
        g.lost++
      }
    }
  }
  if (g.wolves.some((a) => a.dead)) {
    g.wolves = g.wolves.filter((a) => !a.dead)
    let slot = 0
    for (const a of g.wolves) if (a.member) a.slot = slot++
  }
  // Remove leftovers once all surviving packmates have shared the meal.
  for (const a of g.actors)
    if (a.dead && !a.hunter && !a.eaten) {
      if (
        g.time - a.downAt > 90 ||
        (a.playerFed && g.wolves.every((w) => !w.member || a.diners?.has(w)))
      )
        a.eaten = true
    }
}
function meal(g, w) {
  if (w.food > 96) return null
  let best,
    range = w.member ? 34 : 15
  for (const a of g.actors) {
    if (!available(g, a, w)) continue
    const d = distance(a, w)
    if (d < range && (!w.member || distance(g.wolf, a) < 42)) {
      range = d
      best = a
    }
  }
  return best
}
// Reserve approach angles on either side of the player's feeding lane.
// Pick an open spot once, so turning the camera cannot move the diners.
function seat(g, w, food) {
  if (w.place?.food === food) return w.place
  const r =
    (young(g, w) ? 0.65 : 1.02) + (food.bear ? 0.21 : food.hare ? -0.16 : 0)
  const base = direction(food, g.wolf)
  for (const offset of [
    1.1,
    -1.1,
    2.18,
    -2.18,
    Math.PI,
    0.57,
    -0.57,
    1.64,
    -1.64,
  ]) {
    const yaw = base + offset
    const point = {
      food,
      x: food.x + Math.sin(yaw) * r,
      z: food.z - Math.cos(yaw) * r,
    }
    if (
      g.wolves.some(
        (a) =>
          a !== w && a.place?.food === food && distance(point, a.place) < 0.53,
      )
    )
      continue
    if (g.nearby(point).some((o) => distance(o, point) < o.r + 0.31)) continue
    w.place = point
    return point
  }
  return null
}
function eat(g, w, a, dt) {
  if (w.meal !== a) {
    w.meal = a
    w.chew = 0
  }
  w.feeding = true
  w.yaw = direction(w, a)
  w.chew += dt
  if (w.chew >= 1.9) {
    const serving = Math.min(
      young(g, w) ? 25 : 40,
      available(g, a, w),
      100 - w.food,
    )
    w.food += serving
    a.meat = (a.meat ?? yieldOf(a)) - serving
    ;(a.diners ??= new Set()).add(w)
    if (a.meat <= 0) a.eaten = true
    w.chew = 0
    w.meal = null
    if (w.member) g.packMeals++
  }
}
// Hungry families split into small hunting groups. A nearby carcass
// takes priority, so wolves finish eating before another chase.
export function forage(g, w, dt, assigned, needFood) {
  const food = meal(g, w)
  if (w.place?.food !== food) w.place = null
  if (food) {
    w.hunt = null
    const spot = seat(g, w, food)
    if (!spot) return { target: w, pace: 0 }
    const d = distance(w, spot)
    if (d < 0.22 && g.clear(w, food)) {
      eat(g, w, food, dt)
      return { target: w, pace: 0 }
    }
    return { target: spot, pace: Math.min(8, d * 3.8), approach: true }
  }
  if (w.member ? !needFood && w.food > 62 : w.food > 43) {
    w.hunt = null
    return null
  }
  let best,
    score = Infinity
  for (const prey of g.actors) {
    if (prey.dead || prey.eaten || prey.hunter || prey.lift) continue
    const gap = distance(w, prey)
    const wild = !w.member
    if (gap > (wild ? 34 : 48) || (!wild && distance(g.wolf, prey) > 52))
      continue
    if (wild && distance(g.wolf, prey) < 20) continue
    if (prey.bear && (wild || g.packCount < 3) && !prey.angry) continue
    const helpers = assigned.get(prey) || 0
    const group = prey.bear ? 6 : prey.hare ? 1 : 4
    const cost =
      gap +
      (prey.bear ? 9 : 0) +
      (helpers >= group ? 50 : helpers ? -8 : 0) -
      (w.hunt === prey ? 12 : 0)
    if (cost < score) {
      score = cost
      best = prey
    }
  }
  w.hunt = best
  if (best) assigned.set(best, (assigned.get(best) || 0) + 1)
  return best
    ? { target: best, pace: young(g, w) ? 8.6 : 10.5, chase: true }
    : null
}
