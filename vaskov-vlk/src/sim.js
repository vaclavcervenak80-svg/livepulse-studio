import { forage, forageHint, shoot } from './forage.js'
import { crittersTick } from './critters.js'
import { outlawTick, huntOutlaw } from './outlaw.js'
import { boardingHint } from './boarding.js'
import { thinkStep } from './performance.js'
import { height } from './basins.js'
import {
  initFrontier,
  populate,
  travel,
  aboardTick,
  barter,
  frontierHint,
} from './frontier.js'
import { encountersTick, throwRock } from './encounter-ai.js'
import { recordGoals } from './expedition.js'
import { protect, layTrap, trapTick } from './pressure.js'
import { servePlayer } from './feeding.js'
import { stream, migrate } from './land.js'
import { gearFactor, wallet, tradeTick, shop } from './trade.js'
import {
  initPack,
  packTick,
  courtshipTick,
  hunterTarget,
  humanInLine,
  wolfSize,
} from './pack.js'
import { distractSharks, dropBottle, sharksTick } from './deep.js'
import { initWilds, tickWilds, wanted, claim, predator } from './survival.js'
const { PI, sin, cos, atan2, hypot, abs, min, max } = Math
export const clamp = (x, a, b) => min(b, max(a, x))
export function seedRandom(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export { height }
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const direction = (a, b) => atan2(b.x - a.x, a.z - b.z)
// The spoken scent warning and prey AI must agree at the edge of detection.
export const canSmellWolf = (
  game,
  prey,
  d = dist(game.wolf, prey),
  to = direction(prey, game.wolf),
) => !game.hidden && d < 16 && cos(game.wind - to) < -0.86
export const angle = (a) => atan2(sin(a), cos(a))
export function terrain() {
  const random = seedRandom(310),
    objects = []
  for (let i = 0; i < 1900; i++) {
    const x = random() * 340 - 170,
      z = random() * 340 - 170
    if ((abs(x) < 4 && z < 5 && z > -22) || hypot(x, z) > 168) continue
    const rock = random() < 0.16,
      r = rock ? 0.54 + random() * 1.35 : 0.15 + random() * 0.31
    if (objects.some((o) => hypot(o.x - x, o.z - z) < r + o.r + 1)) continue
    objects.push({
      x,
      z,
      r,
      rock,
      h: rock ? r * (0.7 + random() * 0.65) : 8 + random() * 13,
    })
  }
  return objects.filter((o) => hypot(o.x - shop.x, o.z - shop.z) > 4.1 + o.r)
}
export class Hunt {
  constructor(objects = null, random = Math.random, account = wallet()) {
    this.account = account
    this.shopping = false
    this.objects = objects
    this.random = random
    this.grid = new Map()
    this.speed = this.vx = this.vz = 0
    this.wolf = { x: 0, z: 0, yaw: 0, pitch: 0, hp: 100, energy: 100, food: 76 }
    this.actors = []
    if (!objects) {
      this.seed = Math.floor(random() * 4294967296)
      stream(this)
    }
    this.time =
      this.count =
      this.cooldown =
      this.hurt =
      this.feedback =
      this.bite =
      this.steps =
        0
    this.events = []
    this.messages = []
    this.tracks = []
    this.wind = 1.14
    this.feed = 0
    this.takedowns = 0
    this.hunterSerial = 0
    this.limp = 0
    this.blood = []
    this.nextPrey = 55
    this.lastBlood = 0
    this.survived = 0
    this.marks = 0
    this.markSpot = null
    this.markProgress = 0
    this.brake = this.strike = this.hit = 0
    this.shots = []
    this.wolfTracks = []
    initFrontier(this)
    populate(this)
    initWilds(this)
    initPack(this)
    this.spawn(
      'Stag',
      objects ? 1 : (random() - 0.5) * 3,
      objects ? -13 : -9 - random() * 2,
      -1.22,
    )
    this.spawn('Hare', -22, 19, 1)
    this.spawn('Doe', -29, -38, 0.7)
    // The nearest patrol can hear the first meal and close in, but
    // usually needs to move before it has a clear shot into the glade.
    this.spawn('Hunter', 42, -35, -0.9)
    this.spawn('Hunter', -44, 9, 1.5)
    for (let i = 0; i < 29; i++) {
      const a = random() * 6.28,
        d = !objects && i < 4 ? 73 + random() * 52 : 52 + random() * 73
      this.spawn(
        i < 4 ? 'Hunter' : ['Hare', 'Doe', 'Stag'][i % 3],
        sin(a) * d,
        cos(a) * d,
        a,
      )
    }
    this.spawn('Bear', -33, -18, -1.22)
    this.spawn('Bear', 57, 39, 2.1)
    this.spawn('Bear', -18, 73, 0.3)
  }
  get attackPower() {
    return (
      (this.robot ? 3 : this.rage || this.hybrid ? 2 : 1) *
      (this.fury ? 2 : 1) *
      (this.trip ? 2 : 1)
    )
  }
  get weaponDamage() {
    return this.attackPower * (this.human && this.ammo && !this.aboard ? 2 : 1)
  }
  get defense() {
    return Math.min(
      75,
      (this.robot ? 55 : this.hybrid ? 25 : 0) +
        (this.rage ? 30 : 0) +
        (this.armor ? 15 : 0) +
        (this.wrap ? 5 : 0) +
        this.wolves.filter((a) => a.guardian).length * 5,
    )
  }
  woundWolf(a, seconds) {
    protect(this, a)
    const factor = a.guardian ? 0.5 : a.alien ? 0.65 : 1
    a.wound = Math.max(a.wound || 0, seconds * factor)
    if (a.pin) {
      a.pin *= factor
      a.safeStep = this.time + a.pin + 2
    }
    a.bite = 0
  }
  spawn(kind, x, z, yaw, slot) {
    const hunter = kind === 'Hunter',
      hare = kind === 'Hare'
    // One carrier per group of four, including backup patrols. A new group
    // cannot start with a second consecutive carrier.
    if (hunter && this.hunterSerial % 4 === 0) {
      const first = this.flaskSlot === 3 ? 1 : 0
      this.flaskSlot = first + Math.floor(this.random() * (4 - first))
    }
    const a = {
      x,
      z,
      yaw,
      kind,
      hunter,
      hare,
      bear: kind === 'Bear',
      flask: hunter && this.hunterSerial++ % 4 === this.flaskSlot,
      sip: 0,
      hp:
        kind === 'Bear'
          ? 4
          : hunter
            ? 2 + Math.floor(this.pressure / 4)
            : kind === 'Stag'
              ? 2
              : 1,
      walk: 0,
      speed: 0,
      change: 3 + this.random() * 4,
      alert: 0,
      reload: 0,
      panic: 0,
      track: 0,
      fatigue: 0,
      watch: 0,
      search: 0,
    }
    this.move(a, 0, 0)
    // Keep the population bounded on long runs. Leave recent kills available
    // to mark, even when another patrol arrives immediately.
    const reuse =
      slot ??
      (hunter
        ? this.actors.findIndex(
            (old) =>
              old.hunter &&
              (old.eaten ||
                (old.dead &&
                  this.time - old.downAt > 80 &&
                  dist(old, this.wolf) > 25)),
          )
        : -1)
    if (reuse < 0) this.actors.push(a)
    else this.actors[reuse] = a
    return a
  }
  nearby(a) {
    // Padded cells include every obstacle within the avoidance look-ahead.
    if (
      this.indexed !== this.objects ||
      this.indexSize !== this.objects.length
    ) {
      this.grid.clear()
      this.indexed = this.objects
      this.indexSize = this.objects.length
      for (const o of this.objects) {
        for (
          let x = Math.floor((o.x - 5) / 8);
          x <= Math.floor((o.x + 5) / 8);
          x++
        ) {
          for (
            let z = Math.floor((o.z - 5) / 8);
            z <= Math.floor((o.z + 5) / 8);
            z++
          ) {
            const key = x + ':' + z
            if (!this.grid.has(key)) this.grid.set(key, [])
            this.grid.get(key).push(o)
          }
        }
      }
    }
    return this.grid.get(Math.floor(a.x / 8) + ':' + Math.floor(a.z / 8)) || []
  }
  move(a, x, z) {
    a.x += x
    a.z += z
    for (const o of this.nearby(a)) {
      if (abs(a.x - o.x) > 3 || abs(a.z - o.z) > 3) continue
      const d = dist(a, o),
        r = o.r + (a.hare ? 0.14 : 0.3)
      if (a === this.wolf && o.rock && this.jumpHeight > o.h) continue
      if (d < r) {
        const t = direction(o, a)
        a.x = o.x + sin(t) * r
        a.z = o.z - cos(t) * r
      }
    }
  }
  clear(a, b) {
    const x = b.x - a.x,
      z = b.z - a.z,
      l = x * x + z * z
    if (l < 0.0001) return true
    const eye = (v) =>
      height(v.x, v.z) +
      (v.hunter
        ? v.dead
          ? 0.35
          : 1.45
        : v.hare
          ? 0.3
          : v === this.wolf
            ? this.stalk
              ? 0.46
              : 0.81
            : v.member
              ? wolfSize(this, v) * 0.81
              : v.dead
                ? 0.26
                : 1.18)
    const y = eye(a),
      dy = eye(b) - y
    const steps = Math.ceil(Math.sqrt(l) / 0.85)
    let last
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        sx = a.x + u * x,
        sz = a.z + u * z
      if (height(sx, sz) > y + u * dy) return false
      const nearby = this.nearby({ x: sx, z: sz })
      if (last === nearby) continue
      last = nearby
      for (const o of nearby) {
        const t = ((o.x - a.x) * x + (o.z - a.z) * z) / l
        if (t <= 0 || t >= 1) continue
        const delta = (o.x - a.x - t * x) ** 2 + (o.z - a.z - t * z) ** 2
        if (delta >= o.r * o.r) continue
        if (
          !o.rock ||
          height(o.x, o.z) - 0.19 + o.h * Math.sqrt(1 - delta / (o.r * o.r)) >
            y + t * dy
        )
          return false
      }
    }
    return true
  }
  say(text) {
    this.note = text
    this.messages.push(text)
    this.feedback = 1.55
  }
  assist(dt) {
    const p = this.wolf
    let score = Infinity,
      turn = 0
    for (const a of [...this.actors, ...this.strangers]) {
      if (a.dealer || (a.stranger && a.dead)) continue
      if (a.eaten || a.dead || a.lift > 1) continue
      const d = dist(a, p)
      if (d > 19) continue
      const offset = angle(direction(p, a) - p.yaw)
      if (
        abs(offset) > 0.52 ||
        d + abs(offset) * 12 > score ||
        !this.clear(p, a)
      )
        continue
      score = d + abs(offset) * 12
      turn = offset
    }
    p.yaw += clamp(turn * dt * 8, -dt * 1.5, dt * 1.5)
  }
  target(includeFood = true) {
    const p = this.wolf
    let best,
      score = Infinity
    for (const a of [...this.actors, ...this.strangers]) {
      if (a.dealer || (a.stranger && a.dead)) continue
      if (
        a.eaten ||
        a.lift > 1 ||
        (a.dead && (!includeFood || a.hunter || a.playerFed))
      )
        continue
      const d = dist(a, p)
      if (d > (a.dead ? 3 : 2.75)) continue
      const offset = abs(angle(direction(p, a) - p.yaw))
      // Aim at the torso, with a wider bite arc at point-blank range.
      if (d > 1.3 && offset > (d < 2.2 ? 1.32 : 0.94)) continue
      const priority = d + offset * 0.8 + (a.dead ? 5 : 0)
      if (priority < score && this.clear(p, a)) {
        best = a
        score = priority
      }
    }
    return best
  }
  attack() {
    if (this.shopping || this.courtship || this.aboard) return
    if (
      this.cooldown > 0 ||
      this.end ||
      this.hidden ||
      this.dig ||
      this.lift > 1
    )
      return
    const p = this.wolf
    const a = this.target()
    if (a?.dead) return
    if (this.human) return this.ammo ? shoot(this) : throwRock(this)
    this.cooldown = 0.4
    this.bite = 0.35
    this.strike = 0.23
    this.events.push('bite')
    if (a) return this.connect(a)
    // Each substep tests the bite volume, including both ends of the leap.
    if (!this.pinned && this.sprint && p.energy >= 4) {
      p.energy -= 4
      for (let i = 0; i < 6; i++) {
        this.move(p, sin(p.yaw) * 0.2, -cos(p.yaw) * 0.2)
        const contact = this.target(false)
        if (contact) return this.connect(contact)
      }
    }
  }
  connect(a, ranged = false) {
    if (a.dead || a.dealer || a.eaten) return
    this.strike = 0
    this.hit = 0.21
    this.contact = a
    this.burst = { x: a.x, z: a.z, time: this.time }
    this.events.push('impact')
    // Arrest the charge so a follow-up bite stays within reach.
    if (
      a.bear &&
      !a.angry &&
      this.stalk &&
      Math.abs(angle(direction(a, this.wolf) - a.yaw)) > 1.55
    )
      a.hp = 1
    a.hp = Math.max(0, a.hp - this.attackPower)
    a.impact = {
      angle: direction(this.wolf, a),
      force: (this.fury ? 1.65 : 1) + Math.min(0.4, this.speed * 0.036),
      time: this.time,
    }
    a.sip = 0
    if (ranged) this.hit = 0
    else {
      this.brake = !a.hp ? 0.88 : 0.75
      this.gripping = !a.hunter && !a.stranger && !a.hp
      this.vx = this.vz = 0
    }
    a.alert = a.search = a.speed = 0
    if (this.danger === a) this.danger = null
    if (!a.hp) {
      a.dead = true
      a.downAt = this.time
      a.fall = 0
      if (a.hunter) {
        distractSharks(this, a)
        this.takedowns++
        if (a.flask) dropBottle(this, a)
        a.sled = false
        wanted(this)
      }
      this.say(
        a.stranger ? a.kind + ' down' : a.hunter ? 'Hunter down' : 'Prey down',
      )
    } else {
      if (a.bear) {
        a.angry = 10
        this.say('Bear fighting back')
        return
      }
      a.stun = 1.3
      a.panic = 6
      this.say(
        ranged
          ? this.recoil
            ? 'Fire again to finish'
            : 'Throw again to finish'
          : 'Hold bite to finish',
      )
    }
  }
  separate(a) {
    const p = this.wolf
    const gap = a.bear ? 1.26 : a.hare ? 0.57 : a.hunter ? 0.82 : 1.03
    const d = dist(p, a)
    if (d >= gap) return
    const bearing = d < 0.0001 ? p.yaw : direction(p, a)
    const x = sin(bearing),
      z = -cos(bearing)
    this.move(p, -x * (gap - d), -z * (gap - d))
    const closing = max(0, this.vx * x + this.vz * z)
    this.vx -= x * closing
    this.vz -= z * closing
    const left = gap - dist(p, a)
    if (left > 0) this.move(a, x * left, z * left)
  }
  updateMark(dt, input) {
    if (!input.mark) this.markLatch = false
    // Prefer the nearest visible fallen hunter. Otherwise scent the ground.
    let next = null,
      nearest = 2.2
    for (const a of this.actors) {
      if (!a.hunter || !a.dead || a.fall < 1 || a.marked || a.eaten) continue
      const d = dist(this.wolf, a)
      if (d <= nearest && this.clear(this.wolf, a)) {
        next = a
        nearest = d
      }
    }
    if (next !== this.markSpot) this.markProgress = 0
    this.markSpot = next
    if (
      this.markLatch ||
      this.hidden ||
      this.dig ||
      this.lift > 0 ||
      !input.mark ||
      input.feed ||
      this.speed > 0.1 ||
      this.bite ||
      this.hurt ||
      this.end
    ) {
      this.markProgress = 0
      return
    }
    if (!this.markProgress) {
      const w = this.wolf
      this.groundMark = { x: w.x, z: w.z }
      const aim = w.yaw + 1.34
      this.move(this.groundMark, sin(aim) * 0.96, -cos(aim) * 0.96)
      if (!this.clear(w, this.groundMark)) this.groundMark = { x: w.x, z: w.z }
    }
    this.markProgress += dt / 1.8
    if (this.markProgress >= 1) {
      if (next) {
        next.marked = true
        this.marks++
      }
      claim(this, next || this.groundMark)
      this.markLatch = true
      this.markProgress = 0
      this.markSpot = null
      this.say('Territory marked')
      this.events.push('scent')
    }
  }
  feedOn(a, dt) {
    const p = this.wolf
    if (
      !a?.dead ||
      a.eaten ||
      a.playerFed ||
      a.hunter ||
      this.speed > 0.1 ||
      this.hurt
    ) {
      this.feed = 0
      return
    }
    if (this.meal !== a) this.feed = 0
    this.meal = a
    this.feed += dt
    if (this.feed >= 3) {
      this.feed = 0
      this.count++
      p.food = min(100, p.food + servePlayer(this, a))
      p.hp = min(100, p.hp + 24)
      this.say('Fed on ' + a.kind + '  ·  Health restored')
      this.limp = this.bleed = 0
      this.sharks.length = 0
      this.events.push('feed')
    }
  }
  investigate(a, point) {
    a.last = { x: point.x, z: point.z }
    a.search = 11
  }
  gunshot(damage) {
    if (this.human || this.hidden || this.end || this.fury) return
    damage *= gearFactor(this, 'bullet') * (1 - this.defense / 100)
    this.hurt = 0.65
    this.feed = 0
    this.wolf.hp = max(0, this.wolf.hp - damage)
    this.limp = this.wolf.hp < 40 ? 32 : 22
    this.lastBlood = 0
    if (!this.wolf.hp) this.end = 'Taken down'
  }
  fire(a, d, target = this.wolf) {
    const p = this.wolf
    if (humanInLine(this, a, target)) return
    const companion = target !== p
    a.firedAt = this.time
    const burst = this.stars >= 3
    a.rounds = burst ? (a.rounds || 3) - 1 : 0
    a.reload = a.rounds ? 0.135 : burst ? 3.25 : 4.5
    a.alert = a.rounds ? 1 : 0
    const chance = clamp(
      1.19 -
        d * 0.018 -
        (companion ? target.speed : this.speed) * 0.043 -
        (!companion && this.stalk ? 0.15 : 0),
      0.16,
      0.97,
    )
    const hit = this.random() < chance * (burst ? 0.84 : 1)
    this.shots.push({
      x: a.x,
      z: a.z,
      tx: target.x,
      tz: target.z,
      hit,
      time: this.time,
      targetHeight: companion ? wolfSize(this, target) * 0.62 : 0.62,
    })
    if (hit && companion) {
      this.woundWolf(target, 5)
    } else if (hit) this.gunshot(burst ? 17 : 34)
    this.say(
      companion
        ? hit
          ? target.name + ' hit  ·  Pack defending'
          : 'Pack under fire'
        : hit
          ? this.fury
            ? 'Whiskey  ·  Shot blocked'
            : 'Hit  ·  Find cover'
          : 'Shot missed',
    )
    this.events.push({ type: 'shot', burst, pan: sin(direction(p, a) - p.yaw) })
    for (const other of this.actors) {
      if (other.dead || other.eaten) continue
      if (!other.hunter && dist(a, other) < 46) {
        other.panic = 4
        other.fleeFrom = { x: a.x, z: a.z }
      }
      if (other.hunter && other !== a && dist(a, other) < 55 && !other.alert)
        this.investigate(other, a)
    }
  }
  steer(a, heading, speed) {
    if (!speed) return heading
    // Skirt the first trunk or boulder in the animal's path.
    const x = sin(heading),
      z = -cos(heading)
    for (const o of this.nearby(a)) {
      const dx = o.x - a.x,
        dz = o.z - a.z
      if (abs(dx) > 5 || abs(dz) > 5) continue
      const forward = x * dx + z * dz,
        side = x * dz - z * dx
      if (
        forward > 0 &&
        forward < o.r + 1.1 + speed * 0.17 &&
        abs(side) < o.r + 0.45
      ) {
        return heading + (side > 0 ? -1 : 1) * 1.1
      }
    }
    return heading
  }
  tick(dt, input) {
    if (this.end || this.shopping) return
    if (this.aboard) return aboardTick(this, dt, input)
    if (this.courtship) {
      courtshipTick(this, dt, input)
      return
    }
    const p = this.wolf
    this.survived += dt
    this.vision = !!input.vision
    if (this.vision) dt *= 0.35
    this.time += dt
    if (this.tiles) {
      stream(this)
      if (this.time >= (this.migrateAt || 0)) {
        migrate(this)
        this.migrateAt = this.time + 2
      }
    }
    travel(this, dt, input)
    tickWilds(this, dt, input)
    if (this.end || this.aboard) return
    forage(this, dt, input)
    if (this.hidden) input = { x: 0, z: 0, scent: input.scent }
    this.backwards = input.z < 0
    this.limp = max(0, this.limp - dt)
    this.lastBlood -= dt
    if (this.limp && !this.hidden && this.lastBlood <= 0) {
      // Offset the drops to one flank so they remain visible beside footprints.
      const flank = 0.17 + 0.075 * sin(this.steps * 1.4)
      this.blood.push({
        x: p.x + cos(p.yaw) * flank,
        z: p.z + sin(p.yaw) * flank,
        time: this.time,
      })
      this.lastBlood = this.speed > 0.3 ? 0.14 : 0.69
    }
    while (this.blood.length && this.time - this.blood[0].time > 24)
      this.blood.shift()
    sharksTick(this, dt)
    if (this.end) return
    if (this.time >= this.nextPrey) {
      this.nextPrey = this.time + max(4, 25 / (1 + this.packCount * 0.3))
      for (const a of this.actors) {
        if (
          a.hunter ||
          (!a.eaten &&
            !(a.dead && this.time - a.downAt > 90 && dist(p, a) > 28))
        )
          continue
        const yaw = this.random() * PI * 2
        const r = this.random() * 70 + 44
        const b = this.spawn(
          a.kind,
          p.x + r * sin(yaw),
          p.z + r * cos(yaw),
          yaw,
        )
        this.actors.pop()
        if (dist(p, b) > 35) {
          this.actors[this.actors.indexOf(a)] = b
          break
        }
      }
    }
    this.wind = 1.14 + sin(this.time * 0.049) * 1.36
    while (this.shots.length && this.time - this.shots[0].time > 0.32)
      this.shots.shift()
    while (this.wolfTracks.length && this.time - this.wolfTracks[0].time > 16)
      this.wolfTracks.shift()
    for (const k of [
      'hurt',
      'bite',
      'feedback',
      'cooldown',
      'strike',
      'hit',
      'brake',
    ])
      this[k] = max(0, this[k] - dt)
    this.stalk = input.stalk
    this.scent = input.scent
    // A player already holding forward and bite should not run through
    // the kill as the feeding action starts. Releasing either input frees it.
    if (
      this.gripping &&
      (!input.feed ||
        input.z <= 0 ||
        abs(input.x) > 0.2 ||
        this.contact.eaten ||
        this.hurt ||
        this.target() !== this.contact)
    )
      this.gripping = false
    let x = input.x,
      z = this.brake > 0 || this.gripping ? min(0, input.z) : input.z,
      n = max(1, hypot(x, z))
    if (p.energy > 22) this.exhausted = false
    this.sprint =
      input.run && !this.stalk && !this.exhausted && hypot(x, z) > 0.1
    if (
      this.sprint &&
      input.feed &&
      input.assist !== false &&
      z > 0.5 &&
      abs(x) < 0.2
    )
      this.assist(dt)
    const speed =
      (this.stalk ? 2.1 : this.sprint ? 11.25 : 4.92) *
      (this.boost ? 1.18 : 1) *
      (this.pinned ? 0 : this.wet ? 0.65 : 1) *
      (this.trip ? 1.3 : 1) *
      (this.hybrid ? 1.23 : this.human ? 0.9 : this.rage ? 1.14 : 1) *
      (this.limp ? (p.hp < 40 ? 0.72 : 0.84) + 0.11 * sin(this.steps * 2) : 1)

    this.speed = (speed * hypot(x, z)) / n
    p.energy = clamp(
      p.energy +
        dt *
          (this.sprint
            ? this.boost
              ? -6
              : -14
            : (this.inside ? 15 : 10) * gearFactor(this, 'recovery')),
      0,
      100,
    )
    if (!p.energy) this.exhausted = true
    p.food = max(
      0,
      p.food -
        dt *
          gearFactor(this, 'hunger') *
          (this.hidden ? 0.08 : this.sprint ? 0.96 : this.inside ? 0.27 : 0.42),
    )
    if (!p.food && !this.fury) p.hp = max(0, p.hp - 4 * dt)
    const ease = 1 - Math.exp(-dt * (this.speed ? 13 : 21))
    this.vx +=
      (((x * cos(p.yaw) + z * sin(p.yaw)) * speed) / n - this.vx) * ease
    this.vz +=
      (((x * sin(p.yaw) - z * cos(p.yaw)) * speed) / n - this.vz) * ease
    // Finish a successful lunge just outside the body, without teleporting
    // through it. Lateral movement or backing up always releases the bite.
    if (!this.pinned && this.hit > 0 && z >= 0 && abs(x) < 0.2) {
      const a = this.contact,
        d = dist(p, a),
        reach = a.hare ? 1.06 : a.hunter ? 1.15 : 1.46
      if (d > reach && this.clear(p, a)) {
        const f = min(d - reach, dt * 8) / d
        this.move(p, (a.x - p.x) * f, (a.z - p.z) * f)
      }
    }
    if (this.pinned) this.vx = this.vz = 0
    this.move(p, this.vx * dt, this.vz * dt)
    // A tap has a short active window. A held bite waits for contact and
    // repeats only on a live target, without spending stamina on empty air.
    if (!this.hidden && (this.strike || (input.feed && !this.cooldown))) {
      const a = this.target(false)
      if (this.human) this.attack()
      else if (a) {
        if (this.strike) this.connect(a)
        else this.attack()
      }
    }
    this.steps += dt * this.speed * 1.36
    if (p.hp <= 0) {
      this.end = 'Starved'
      return
    }
    if (
      !this.stalk &&
      this.speed &&
      (!this.wolfTracks.length || dist(p, this.wolfTracks.at(-1)) > 1.4)
    ) {
      this.wolfTracks.push({
        x: p.x,
        z: p.z,
        time: this.time,
        yaw: p.yaw,
        wolf: !this.human,
        hunter: this.human,
        player: true,
      })
    }
    this.danger = null
    outlawTick(this, dt)
    const frameStep = dt
    for (const [slot, a] of this.actors.entries()) {
      if (a.eaten) continue
      const dt = a.dead
        ? frameStep
        : thinkStep(
            a,
            a.hunter && this.outlaw ? 0 : dist(a, p),
            frameStep,
            slot,
          )
      if (!dt) continue
      if (a.dead) {
        a.fall = min(1, a.fall + dt * 3)
        continue
      }
      if (a.pull > 0.14) {
        a.speed = a.alert = 0
        continue
      }
      if (!this.hidden) this.separate(a)
      if (a.stun > 0) {
        if (a.rounds) {
          a.rounds = a.alert = 0
          a.reload = 2.7
        }
        a.stun = max(0, a.stun - dt)
        a.speed = 0
        continue
      }
      let d = dist(a, p),
        to = direction(a, p)
      const facing = abs(angle(to - a.yaw)) < 1.25
      a.change -= dt
      if (a.change <= 0) {
        a.change = 2 + this.random() * 4
        a.wander = this.random() * 6.28
        a.roam = this.random() < 0.6
      }
      let heading = a.wander ?? a.yaw,
        speed = a.roam ? 0.68 : 0
      if (a.bear) {
        ;[heading, speed] = predator(this, a, d, to, dt)
      } else if (a.hunter) {
        const pursuit = huntOutlaw(this, a, dt)
        if (pursuit) {
          ;[heading, speed] = pursuit
        } else {
          layTrap(this, a)
          a.automatic = this.stars >= 3
          a.reload = max(0, a.reload - dt)
          const range =
            (this.stalk ? 11 : this.sprint ? 32 : 24) *
            (1 - this.storm * 0.4 - this.night * 0.12) *
            gearFactor(this, 'detection')
          const seesPlayer =
            !this.human &&
            !this.hidden &&
            d < range &&
            (facing || d < 7 || (a.alert > 0 && a.aimAt === p)) &&
            this.clear(p, a)
          const target = hunterTarget(this, a, seesPlayer, d, range)
          if (a.rounds && (!a.automatic || !target || a.aimAt !== target)) {
            a.rounds = a.alert = 0
            a.reload = 2.7
          }
          if (target) {
            if (a.aimAt && a.aimAt !== target) a.alert = 0
            a.aimAt = target
            protect(this, target)
            const rangeToTarget = dist(a, target)
            heading = direction(a, target)
            speed = rangeToTarget > 17 ? 1.65 : 0
            a.alert = a.rounds
              ? 1
              : a.reload
                ? 0
                : min(1, a.alert + dt * (0.45 + 0.035 * this.pressure))
            a.last = { x: target.x, z: target.z }
            a.search = 8
            if (!a.reload && a.alert >= 1) this.fire(a, rangeToTarget, target)
            if (!this.danger || a.alert > this.danger.alert) this.danger = a
          } else {
            a.alert = max(0, a.alert - dt * 1.2)
            if (
              !this.hidden &&
              !this.human &&
              ((this.sprint && d < 39) || (this.feed && d < 43))
            )
              this.investigate(a, p)
            else if (!this.human && !this.hidden && a.search < 4) {
              const track =
                this.blood.findLast(
                  (t) => t.time > (a.readTrack ?? -1) && dist(a, t) < 14,
                ) ||
                this.wolfTracks.findLast(
                  (t) => t.time > (a.readTrack ?? -1) && dist(a, t) < 7,
                )
              if (track) {
                a.readTrack = track.time
                this.investigate(a, track)
              }
            }
            if (a.search > 0) {
              a.search -= dt
              heading = direction(a, a.last)
              speed = dist(a, a.last) > 2 ? 2.4 : 0
            } else {
              if (!a.patrol || dist(a, a.patrol) < 3) {
                const bearing = this.random() * PI * 2,
                  range = this.random() * 106
                a.patrol = {
                  x: a.x + sin(bearing) * range,
                  z: a.z + cos(bearing) * range,
                }
              }
              heading = direction(a, a.patrol)
              speed = 1.24
            }
          }
          // Bottle carriers take a drink while on patrol and put it away on alert.
          const phase = (this.time + 1.2) % 12
          a.sip =
            a.flask && !a.sled && !a.alert && !a.search && !a.reload
              ? clamp(Math.min(phase, 3.5 - phase) * 1.6, 0, 1)
              : 0
          if (a.sip) speed *= 1 - a.sip
          if (a.sled) {
            if (d < 8) {
              a.sled = false
            } else if (speed) speed = 10
          }
        }
      } else {
        const range = this.stalk ? 4.5 : this.sprint ? 16 : 9
        const smells = canSmellWolf(this, a, d, to)
        const aware =
          !this.hidden &&
          (smells || (d < range * (facing ? 1.28 : 0.83) && this.clear(p, a)))
        if (aware) {
          a.fleeFrom = null
          if (!a.watch && !a.panic)
            this.events.push({
              type: 'rustle',
              pan: sin(direction(p, a) - p.yaw),
            })
          a.watch += dt
          if (a.watch > 0.48 || d < 3.5 || this.sprint) {
            if (!a.panic && !a.hare) {
              for (const herd of this.actors)
                if (herd.kind === 'Doe' && dist(herd, a) < 13) herd.panic = 3
            }
            a.panic = 3.6
          } else {
            heading = to
            speed = 0
          }
        } else a.watch = max(0, a.watch - dt)
        if (a.panic > 0) {
          a.panic -= dt
          a.fatigue = min(1, a.fatigue + dt * 0.09)
          heading =
            (a.fleeFrom ? direction(a, a.fleeFrom) : to) +
            Math.PI +
            0.44 * sin(this.time * (a.hare ? 5 : 1.8))
          speed =
            (a.hare ? 7.4 : a.kind === 'Stag' ? 8.65 : 8.4) - a.fatigue * 2.55
        } else a.fatigue = max(0, a.fatigue - dt * 0.06)
      }
      heading = this.steer(a, heading, speed)
      a.yaw += clamp(angle(heading - a.yaw), -dt * 5, dt * 5)
      a.speed = speed
      a.walk += speed * dt * (a.hare ? 3.4 : 1.65)
      if (speed) {
        this.move(a, sin(a.yaw) * dt * speed, -cos(a.yaw) * dt * speed)
        if (!this.hidden) this.separate(a)
        a.track -= dt * speed
        if (a.track <= 0 && d < 55) {
          this.tracks.push({
            x: a.x,
            z: a.z,
            yaw: a.yaw,
            time: this.time,
            hunter: a.hunter,
            bear: a.bear,
            hare: a.hare,
          })
          a.track = a.hare ? 0.72 : 1.15
        }
      }
    }
    if (dt > 0 && !this.end) {
      trapTick(this, dt, input)
      encountersTick(this, dt)
      if (!this.end) crittersTick(this, dt)
      if (this.end) return
      packTick(this, dt, input)
      barter(this, input)
      recordGoals(this)
    }
    while (this.tracks.length > 360 || this.time - this.tracks[0]?.time > 28)
      this.tracks.shift()
    if (p.hp <= 0) this.end ||= 'Taken down'
    else this.feedOn(input.feed ? this.target() : null, dt)
    this.updateMark(dt, input)
    if (!this.end) tradeTick(this, input)
  }
  hint(touch = false) {
    if (this.courtship) return this.courtship.caption
    if (this.aboard) return boardingHint(this, touch)
    if (this.hidden) return 'Sheltered  ·  Move to emerge'
    const extra = frontierHint(this, touch) || forageHint(this, touch)
    if (extra && !this.feedback) return extra
    if (this.dig) return 'Digging  ·  ' + Math.floor(this.dig * 100) + '%'
    if (
      this.mate &&
      !this.markProgress &&
      !this.feed &&
      !this.target() &&
      !this.feedback
    )
      return (touch ? 'Tap Mate' : 'G') + '  ·  Mate with ' + this.mate.name
    if (this.atCamp && !this.markProgress && !this.feed && !this.target())
      return this.campWait
        ? 'Grill ready in ' + Math.ceil(this.campWait) + 's'
        : touch
          ? 'Tap grill to eat'
          : 'E  ·  Eat at barbecue'

    if (this.markProgress)
      return (
        'Marking territory  ·  ' + Math.floor(this.markProgress * 100) + '%'
      )
    const a = this.target()
    if (this.markSpot && !this.hurt && !a) {
      if (this.speed > 0.1) return 'Stop to mark territory'
      return touch ? 'Hold drop to mark territory' : 'Hold M to mark territory'
    }
    if (
      this.brake > 0 &&
      this.contact?.dead &&
      !this.contact.hunter &&
      !this.contact.stranger &&
      !this.feed
    )
      return 'Prey down  ·  Hold to feed'
    if (this.feed)
      return 'Feeding  ·  ' + Math.floor((this.feed / 3) * 100) + '%'
    if (a?.dead)
      return this.speed > 0.1
        ? 'Stop to feed'
        : 'Hold bite to feed  ·  ' + a.kind
    if (this.human && !this.feedback)
      return (
        (this.ammo ? 'Fire rifle  ·  ' : 'Throw rock  ·  ') +
        (touch ? 'Paw' : 'Click / Z')
      )
    if (a?.bear)
      return !a.angry &&
        this.stalk &&
        abs(angle(direction(a, this.wolf) - a.yaw)) > 1.55
        ? 'Ambush  ·  Bite'
        : 'Bear  ·  ' + a.hp + ' hits left'
    if (a)
      return a.hp === 1 && (a.hunter || a.kind === 'Stag')
        ? 'Hold bite to finish'
        : 'Bite  ·  ' + a.kind
    if (this.feedback) return this.note
    if (this.exhausted) return 'Rest to regain stamina'
    if (this.stalk) return 'Stalking'
    if (this.scent)
      return this.extent
        ? 'Scent vision  ·  ' +
            Math.round(hypot(this.wolf.x, this.wolf.z)) +
            ' m from glade'
        : 'Scent vision'
    return ''
  }
}
