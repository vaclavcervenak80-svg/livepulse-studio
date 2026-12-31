import { regions } from './land.js'
import { angle, direction, canSmellWolf } from './sim.js'
import { mapRange } from './radar.js'
import { camp } from './survival.js'
import { shop } from './trade.js'
const { hypot, PI, round } = Math

// Everything blind mode can say about a hunt. Pure reads, no audio or DOM.
export const range = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const bearing = (w, p) => angle(direction(w, p) - w.yaw)
const sides = [
  'ahead',
  'ahead right',
  'right',
  'behind right',
  'behind',
  'behind left',
  'left',
  'ahead left',
]
const points = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
]
const eighth = (a) => ((round(a / (PI / 4)) % 8) + 8) % 8
export const side = (rel) => sides[eighth(rel)]
export const compass = (yaw) => points[eighth(yaw)]
const meters = (d) => round(d) + (round(d) === 1 ? ' meter' : ' meters')
export const where = (w, p) => meters(range(w, p)) + ' ' + side(bearing(w, p))

/** Turns on-screen wording into something a voice can read. */
export const spoken = (text) =>
  text
    .replace(/\s*·\s*\d+%/, '')
    .replace(/^([A-Z])\s+·\s+/, 'Press $1: ')
    .replace(/\s+·\s+/g, '. ')
    .replace(/×(\S+)/g, 'times $1')
    .trim()

export const categories = {
  1: ['prey', 'No prey in range'],
  2: ['threats', 'No threats in range'],
  3: ['lone wolves', 'No lone wolves in range'],
  4: ['barbecue', ''],
  5: ['wolf shop', ''],
  6: ['loot and carcasses', 'No loot or carcasses in range'],
  7: ['tree cover', 'No trees nearby'],
  9: ['wilderness landmarks', 'No landmarks nearby'],
  8: ['territory', 'You have no territory left. Hold M to mark some'],
}
const grill = { ...camp, label: 'Barbecue' }
const store = { ...shop, label: 'Wolf shop' }

/** Candidates in one category, nearest first. */
export function find(g, category, reach = mapRange(g)) {
  const w = g.wolf
  const live = (a) => !a.dead && !a.eaten
  const list =
    {
      1: () => g.actors.filter((a) => live(a) && !a.hunter && !a.bear),
      2: () => [
        ...g.actors.filter((a) => live(a) && (a.hunter || a.bear)),
        ...g.sharks,
        ...g.strangers.filter((a) => live(a) && !a.dealer),
        ...g.traps.filter((a) => a.armed),
        ...[g.heli, g.ufo].filter(Boolean),
      ],
      3: () => g.wolves.filter((a) => !a.member),
      4: () => [grill],
      5: () => [store],
      6: () => [
        ...g.bottles,
        ...(g.mushrooms || []),
        ...g.actors.filter(
          (a) =>
            a.dead &&
            !a.eaten &&
            (a.hunter ? !a.looted || (g.human && !a.rifleTaken) : !a.playerFed),
        ),
      ],
      7: () => g.objects.filter((o) => !o.rock),
      8: () => g.claims,
      9: () => [
        ...g.cores,
        ...g.ponds,
        ...g.caves,
        ...g.strangers.filter((a) => a.dealer),
      ],
    }[category]?.() ?? []
  const far = category > 3 && category !== 6 ? Infinity : reach
  return list
    .map((a) => [range(w, a), a])
    .filter(([d]) => d <= far)
    .sort((a, b) => a[0] - b[0])
    .map(([, a]) => a)
}

export function name(g, a) {
  if (g.caves.includes(a)) return 'Cave'
  if (g.ponds.includes(a)) return 'Alligator pond'
  if (g.mushrooms?.includes(a)) return 'Wild mushroom'
  if (a.hunter && a.dead && g.human && !a.rifleTaken)
    return a.looted ? 'Rifle' : 'Rifle and bone'
  if (a.label) return a.label
  if (a === g.heli) return 'Helicopter'
  if (a === g.ufo) return 'UFO'
  if (g.sharks.includes(a)) return 'Snow shark'
  if (g.bottles.includes(a)) return 'Whiskey bottle'
  if (g.claims.includes(a)) return 'Territory'
  if (g.wolves.includes(a))
    return a.member ? a.name + ' of your pack' : 'Lone wolf ' + a.name
  if (a.dead) return a.hunter ? 'Bone on a fallen hunter' : a.kind + ' carcass'
  return a.kind || (a.rock ? 'Rock' : 'Tree')
}

function mood(g, a) {
  if (a.dead || !a.kind) return ''
  if (a.stranger)
    return a.dealer ? 'defense dealer' : a.attack ? 'attacking' : 'nearby'
  if (a.hunter && a.pursuit) return 'pursuing the kangaroo'
  if (a.hunter && a.rounds) return 'firing a burst'
  if (a.hunter)
    return a.reload
      ? 'reloading'
      : a.alert
        ? a.aimAt?.member
          ? 'aiming at ' + a.aimAt.name
          : 'aiming at you'
        : a.search > 0
          ? 'searching'
          : 'on patrol'
  if (a.bear)
    return a.angry ? 'attacking' : g.stalk ? 'unaware' : 'has not noticed you'
  return a.panic > 0 ? 'fleeing' : a.watch > 0 ? 'watching you' : 'calm'
}

export function report(g, a) {
  const w = g.wolf
  const parts = [name(g, a) + ', ' + where(w, a), mood(g, a)]
  const prey = !a.stranger && a.kind && !a.dead && !a.hunter && !a.bear
  if (prey && canSmellWolf(g, a)) parts.push('it can smell you from here')
  return parts.filter(Boolean).join(', ')
}

/** The five things that matter most right now, threats before food. */
export function surroundings(g) {
  const near = (category, n, reach) => find(g, category, reach).slice(0, n)
  const all = [
    ...near(2, 2, 45),
    ...near(6, 1, 20),
    ...near(1, 2, 45),
    ...near(3, 1, 30),
    ...[grill, store].filter((p) => range(p, g.wolf) < 20),
  ]
  const list = all.slice(0, 5).map((a) => report(g, a))
  if (g.inCave) list.push('Cave shelter')
  else if (g.cover) list.push('You are under tree cover')
  return list.length ? list.join('. ') : 'Nothing close by'
}

export function hungriest(g) {
  let low
  for (const a of g.wolves) if (a.member && (!low || a.food < low.food)) low = a
  return low
}

export function foodReport(wolf) {
  return (
    wolf.name +
    (wolf.food <= 0
      ? ' is starving'
      : ' food ' + Math.ceil(wolf.food) + ' percent') +
    (wolf.feeding ? ', eating' : '')
  )
}

export function packReport(g) {
  return (
    g.wolves
      .filter((a) => a.member)
      .map(foodReport)
      .join('. ') || 'No pack yet'
  )
}

export function vitals(g) {
  const w = g.wolf
  const list = [
    'Health ' + Math.ceil(w.hp),
    'stamina ' + round(w.energy),
    'food ' + round(w.food),
  ]
  const low = hungriest(g)
  if (low) list.push('Lowest pack food. ' + foodReport(low))
  if (g.cold > 6) list.push('cold ' + round(g.cold))
  if (g.limp) list.push('limping')
  if (g.bleed) list.push('blood scent ' + round(g.bleed))
  if (g.fury) list.push('invincible for ' + Math.ceil(g.fury) + ' seconds')
  if (g.boost) list.push('swift for ' + Math.ceil(g.boost) + ' seconds')
  list.push(
    g.howlWait ? 'howl in ' + Math.ceil(g.howlWait) + ' seconds' : 'howl ready',
  )
  if (g.human) list.push('human form')
  if (g.human && g.ammo) list.push('rifle, ' + g.ammo + ' rounds')
  if (g.outlaw) list.push('Kangaroo wanted level ' + g.outlaw.stars)
  for (const [k, label] of [
    ['trip', 'mushroom power'],
    ['robot', 'robot wolf'],
    ['hybrid', 'alien hybrid'],
    ['rage', 'protective rage'],
    ['curse', 'rabid bite'],
    ['pinned', 'pinned'],
  ])
    if (g[k]) list.push(label + ' for ' + Math.ceil(g[k]) + ' seconds')
  return list.join(', ')
}

export function position(g) {
  const w = g.wolf
  const d = hypot(w.x, w.z)
  return [
    'Facing ' + compass(w.yaw),
    regions[g.zone ?? 0],
    d < 3
      ? 'at the starting glade'
      : meters(d) +
        ' ' +
        compass(direction({ x: 0, z: 0 }, w)) +
        ' of the starting glade',
    g.inside ? 'inside your territory' : 'outside your territory',
    'your scent drifts ' + side(angle(g.wind - w.yaw)),
    g.inCave ? 'in cave shelter' : g.cover ? 'under trees' : 'in the open',
  ].join(', ')
}

export function progress(g, clock, period, best) {
  const n = (count, one) => count + ' ' + one + (count === 1 ? '' : 's')
  return [
    'Survived ' + clock(g.survived),
    best ? 'best ' + clock(best) : '',
    spoken(period),
    g.stars ? 'wanted level ' + g.stars + ' of 5' : 'not wanted',
    'pressure ' + g.pressure + ' of 10',
    'attack ' +
      (g.weaponDamage ?? g.attackPower) +
      ', defense ' +
      g.defense +
      ' percent',
    g.goal ? 'Goal. ' + g.goal.title : '',
    n(g.count, 'meal'),
    n(g.takedowns, 'hunter') + ' down',
    n(g.account.bones, 'bone'),
    g.territory.toFixed(2) + ' hectares of territory',
    g.packCount ? 'pack of ' + (g.packCount + 1) : 'no pack yet',
  ]
    .filter(Boolean)
    .join(', ')
}
