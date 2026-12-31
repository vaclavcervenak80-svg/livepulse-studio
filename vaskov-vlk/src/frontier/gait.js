// Procedural poses for the frontier strangers. Feet are solved onto the
// terrain and stride length follows the distance actually travelled.
import { height } from '../sim.js'
import { clamp01, lerp, ramp } from '../wildlife/sculpt.js'

const { sin, cos, PI, acos, atan2, hypot, min, max, exp, abs } = Math
const TAU = PI * 2
const arc = (t) => sin(PI * clamp01(t))
// Angle from straight down, positive toward the face.
const bearing = (y, z) => atan2(-z, -y)

const styles = {
  Caveman: { lean: 0.15, crouch: 0.018, swing: 0.62, width: 0.02, duty: 0.6 },
  'Rabid human': {
    lean: 0.4,
    crouch: 0.045,
    swing: 0.2,
    width: 0.03,
    duty: 0.58,
  },
  Bigfoot: { lean: 0.09, crouch: 0.028, swing: 0.5, width: 0.0, duty: 0.63 },
  Yeti: { lean: 0.12, crouch: 0.032, swing: 0.42, width: 0.03, duty: 0.64 },
}

// `attack` counts down from one. A quick lift, a hard strike and a slow recovery
// all start and finish in the carried pose.
export function strike(attack) {
  const p = attack > 0 ? 1 - clamp01(attack) : 1
  const done = 1 - ramp(0.66, 1, p)
  return {
    wind: ramp(0, 0.3, p) * (1 - ramp(0.32, 0.5, p)),
    hit: ramp(0.32, 0.5, p) * done,
  }
}

export function poser(kind, spec, bones, tilt, frame) {
  const style = styles[kind],
    at = spec.at,
    { scale } = spec
  const l1 = hypot(at.thigh[1] - at.shin[1], at.thigh[2] - at.shin[2]),
    l2 = hypot(at.shin[1] - at.foot[1], at.shin[2] - at.foot[2]),
    d1 = bearing(at.shin[1] - at.thigh[1], at.shin[2] - at.thigh[2]),
    d2 = bearing(at.foot[1] - at.shin[1], at.foot[2] - at.shin[2])
  const leg = l1 + l2
  let pace = leg * 0.24,
    speed = 0,
    last
  const legs = [
    { n: 'L', s: -1 },
    { n: 'R', s: 1 },
  ]
  const pose = (a, t, dt, seed) => {
    const walk = a.walk || 0
    const fresh = !last
    if (fresh) last = { x: a.x, z: a.z, walk }
    const turned = abs(walk - last.walk),
      moved = hypot(a.x - last.x, a.z - last.z) / scale
    // Ignore teleports and restarts when learning the stride.
    if (turned > 1e-4 && turned < 1.5 && moved < 1)
      pace += (moved / turned - pace) * (1 - exp(-dt * 5))
    last.x = a.x
    last.z = a.z
    last.walk = walk
    const want = abs(a.speed || 0) / scale
    speed = fresh ? want : speed + (want - speed) * (1 - exp(-dt * 9))

    const fall = clamp01(a.dead ? (a.fall ?? 1) : a.fall || 0)
    const alive = 1 - ramp(0, 0.3, fall)
    const go = ramp(0.03, 0.45, speed) * alive,
      run = ramp(2.4, 4.8, speed)
    const still = (1 - go) * alive
    const duty = lerp(style.duty, 0.4, run)
    const sweep = min(max(pace, 0.03) * TAU * duty * 0.5, leg * 0.43)
    const { wind, hit } = strike(alive ? a.attack || 0 : 0)
    const blow = max(wind, hit) * alive
    const beat = sin(walk),
      breath = sin(t * 1.7 + seed * 9)
    const twist = 0.12 * go * beat

    // Terrain below the actor in its own frame.
    const sy = sin(a.yaw || 0),
      cy = cos(a.yaw || 0),
      ground = height(a.x, a.z)
    const under = (x, z) =>
      (height(
        a.x + (x * cy - z * sy) * scale,
        a.z + (x * sy + z * cy) * scale,
      ) -
        ground) /
      scale
    const down = clamp01((fall - 0.12) / 0.76) ** 1.8
    const bounce = 0.035 * arc((fall - 0.86) / 0.14)
    const lie = down - bounce
    const dir = spec.fall
    // Keep the corpse centred on the actor and laid along the slope.
    const span = spec.tall * 0.42
    const rise = atan2(under(0, -span) - under(0, span), span * 2),
      roll = atan2(under(0.35, 0) - under(-0.35, 0), 0.7)
    tilt.rotation.set(rise * down, 0, roll * down)
    frame.rotation.x = (dir * PI * lie) / 2
    frame.position.set(
      0,
      spec.rest * ramp(0, 1, down),
      -dir * spec.tall * 0.47 * down,
    )
    const buckle = arc(fall / 0.85) * (1 - down * 0.65)

    let foothold = 0
    for (const l of legs) {
      const u = ((((walk + (l.s > 0 ? PI : 0)) / TAU) % 1) + 1) % 1
      const air = u > duty ? (u - duty) / (1 - duty) : 0
      const stride = air
        ? sweep * cos(PI * air)
        : -sweep + (2 * sweep * u) / duty
      // Brace before a blow and step through as it lands.
      const brace = l.s < 0 ? -0.055 - 0.13 * blow : 0.065 + 0.12 * blow
      l.air = arc(air) * (air ? go : 0)
      l.z = go * stride + (still + 0.4 * go * blow) * brace
      l.y = l.air * (0.085 + 0.14 * run) * leg
      l.slope = clamp(under(l.s * at.foot[0], l.z), -0.34, 0.34) * (1 - down)
      foothold = min(foothold, l.slope)
      l.roll =
        go *
        (air
          ? -0.5 * (1 + run * 0.5) * arc(air * 1.15) + 0.22 * ramp(0.65, 1, air)
          : 0.22 * ramp(0.12, 0, u / duty))
    }
    const crouch = (style.crouch + 0.03 * run + 0.07 * hit) * alive * leg
    const bob = go * 0.022 * leg * cos(walk * 2 + PI)
    const hip =
      at.pelvis[1] -
      crouch +
      bob +
      foothold * 0.9 +
      still * breath * 0.004 -
      buckle * leg * 0.24
    bones.pelvis.position.set(
      go * 0.018 * leg * beat + still * 0.012 * sin(t * 0.7 + seed),
      hip,
      at.pelvis[2],
    )
    bones.pelvis.rotation.set(0, twist, go * 0.035 * beat)

    for (const l of legs) {
      const thigh = bones['thigh' + l.n],
        shin = bones['shin' + l.n],
        foot = bones['foot' + l.n]
      const y0 = at.thigh[1] - at.pelvis[1] + hip,
        z0 = at.thigh[2]
      const y = at.foot[1] + l.y + l.slope,
        z = at.foot[2] + l.z
      const far = min(
        max(hypot(y - y0, z - z0), abs(l1 - l2) + 0.01),
        leg * 0.998,
      )
      const line = bearing(y - y0, z - z0)
      const f1 =
        line + acos(min(1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far)))
      const f2 = bearing(
        -far * cos(line) + l1 * cos(f1),
        -far * sin(line) + l1 * sin(f1),
      )
      const r1 = f1 - d1,
        r2 = f2 - d2
      // Limbs relax once the body leaves its feet.
      const limp = ramp(0.1, 0.8, down)
      thigh.rotation.set(
        lerp(r1, dir > 0 ? 0.1 : 0.02, limp),
        -twist,
        l.s * (style.width + 0.13 * limp) - go * 0.035 * beat,
      )
      shin.rotation.x = lerp(r2 - r1, l.s > 0 ? -0.12 : -0.04, limp)
      const pitch =
        (1 - down) *
        atan2(
          under(l.s * at.foot[0], l.z - 0.12) -
            under(l.s * at.foot[0], l.z + 0.12),
          0.24,
        )
      foot.rotation.set(
        lerp(l.roll - r2 + pitch, dir > 0 ? -0.35 : -1.25, limp),
        -l.s * 0.14 * still,
        0,
      )
    }

    const chest = bones.chest.rotation,
      head = bones.head.rotation
    const glance =
      still *
      0.5 *
      sin(t * 0.43 + seed * 11) *
      ramp(0.1, 0.6, abs(sin(t * 0.21 + seed * 5)))
    const lean = -(style.lean + 0.16 * run * go) * alive
    chest.set(lean + 0.012 * breath * alive, -twist * 1.9, go * -0.045 * beat)
    head.set(-lean * 0.82, twist * 0.9 + glance, 0)
    bones.jaw.rotation.x = -0.02 - 0.02 * breath * alive

    for (const l of legs) {
      const arm = bones['arm' + l.n].rotation,
        fore = bones['fore' + l.n].rotation,
        hand = bones['hand' + l.n].rotation
      // Arms counter the opposite leg.
      const swing = style.swing * go * (1 + 0.4 * run) * beat * l.s
      arm.set(0.06 + swing, 0, l.s * 0.02)
      fore.set(0.24 + go * (0.18 + 0.7 * run) + max(0, swing) * 0.4, 0, 0)
      hand.set(0, 0, 0)
    }
    acts[kind](bones, {
      a,
      t,
      seed,
      wind,
      hit,
      blow,
      still,
      alive,
      go,
      breath,
      chest,
      head,
    })

    // Collapse: arms fly out, then settle wherever the ground stops them.
    if (fall) {
      const slack = ramp(0.05, 0.85, fall)
      chest.x = lerp(chest.x, dir > 0 ? 0.02 : -0.01, slack) - 0.35 * buckle
      chest.y = lerp(chest.y, 0.05, slack)
      chest.z = lerp(chest.z, 0, slack)
      head.x = lerp(head.x, dir > 0 ? -0.06 : 0.1, slack) - 0.3 * buckle
      head.y = lerp(head.y, 0.5, slack)
      head.z = lerp(head.z, 0.06, slack)
      bones.jaw.rotation.x = lerp(bones.jaw.rotation.x, -0.16, slack)
      for (const l of legs) {
        const arm = bones['arm' + l.n].rotation,
          fore = bones['fore' + l.n].rotation,
          hand = bones['hand' + l.n].rotation
        arm.x = lerp(arm.x, dir > 0 ? -0.08 : 0.1, slack) + 0.9 * buckle * -dir
        arm.y = lerp(arm.y, 0, slack)
        arm.z = lerp(arm.z, l.s * (l.s > 0 ? 0.5 : 0.85), slack)
        fore.x = lerp(fore.x, dir > 0 ? 0.06 : 0.1, slack)
        fore.y = lerp(fore.y, 0, slack)
        fore.z = lerp(fore.z, l.s * 0.3, slack)
        // The club drops flat beside its owner.
        const flat = kind === 'Caveman' && l.s > 0 ? -1.42 : 0
        hand.x = lerp(hand.x, flat, slack)
        hand.y = lerp(hand.y, 0, slack)
        hand.z = lerp(hand.z, 0, slack)
      }
    }
  }
  return pose
}
const clamp = (v, a, b) => min(b, max(a, v))

const dealer = (bones, s) => {
  const { a, t, seed, still, alive, wind, hit, chest, head } = s
  // Steady the pack strap with one hand. When stopped, hail the wolf with
  // the other, then rest while the greeting comes round again.
  const { armL, foreL, handL, armR, foreR, handR } = bones
  const strap = alive * (1 - hit)
  armL.rotation.x = lerp(armL.rotation.x, 0.42, strap * 0.85)
  armL.rotation.z = -0.05
  foreL.rotation.x = lerp(foreL.rotation.x, 1.72, strap)
  foreL.rotation.z = 0.5 * strap
  handL.rotation.x = 0.3 * strap
  const turn = (t * 0.13 + seed) % 1
  const wave =
    still *
    ramp(0.05, 0.13, turn) *
    (1 - ramp(0.4, 0.5, turn)) *
    (a.attack > 0 ? 0 : 1)
  armR.rotation.x = lerp(armR.rotation.x, 0.55, wave)
  armR.rotation.z = lerp(armR.rotation.z, 1.05, wave)
  foreR.rotation.x = lerp(foreR.rotation.x, 0.7, wave)
  foreR.rotation.z = wave * (1.15 + 0.28 * sin(t * 7))
  handR.rotation.z = wave * 0.24 * sin(t * 7 - 0.7)
  head.x += 0.07 * wave * sin(t * 3.4)
  head.z += 0.09 * wave
  // A broad warding shove, if the simulation ever asks for one.
  armR.rotation.x += 1.7 * wind + 1.25 * hit
  foreR.rotation.x += 0.9 * wind - 0.15 * hit
  armL.rotation.x += 0.75 * hit
  foreL.rotation.x -= 1.2 * hit
  chest.y += 0.35 * wind - 0.2 * hit
  chest.x += 0.08 * wind - 0.24 * hit
  bones.jaw.rotation.x -= 0.16 * hit + 0.07 * wave * (0.5 + 0.5 * sin(t * 9))
}
const acts = {
  Caveman(bones, { t, seed, wind, hit, blow, still, go, chest, head }) {
    const { armL, foreL, armR, foreR, handR, jaw } = bones
    // Club carried low, lifted over the shoulder and brought down hard.
    armR.rotation.x = armR.rotation.x * (1 - 0.45 * go) + 0.1
    foreR.rotation.x += 0.22
    handR.rotation.x = 0.08 * sin(t * 1.3 + seed) * still
    armR.rotation.x += 2.35 * wind + 0.75 * hit
    armR.rotation.z += 0.34 * wind - 0.16 * hit
    foreR.rotation.x += 0.75 * wind - 0.3 * hit
    handR.rotation.x += 0.2 * wind - 0.95 * hit
    armL.rotation.x += 0.75 * wind - 0.7 * hit
    armL.rotation.z -= 0.3 * blow
    foreL.rotation.x += 0.5 * blow
    chest.x += 0.26 * wind - 0.5 * hit
    chest.y += -0.42 * wind + 0.4 * hit
    head.x += -0.1 * wind + 0.36 * hit
    head.y += 0.3 * wind - 0.26 * hit
    jaw.rotation.x -= 0.28 * blow
  },
  'Rabid human'(
    bones,
    { t, seed, wind, hit, blow, still, alive, go, chest, head },
  ) {
    // Sporadic tics and a loose, uneven reach.
    const burst = ramp(
      0.55,
      0.9,
      sin(t * 1.9 + seed * 20) * sin(t * 0.73 + seed * 8),
    )
    const tic = burst * sin(t * 31) * alive * (1 - blow)
    for (const [n, s] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const arm = bones['arm' + n].rotation,
        fore = bones['fore' + n].rotation,
        hand = bones['hand' + n].rotation
      const loose = 0.09 * sin(t * 2.3 + s * 1.7 + seed)
      arm.x += (0.62 + (s < 0 ? 0.24 : 0) + 0.25 * go + loose) * alive
      arm.z += s * 0.14 * alive + 0.04 * tic
      fore.x += (0.5 - (s < 0 ? 0.2 : 0)) * alive
      hand.x += (-0.48 + 0.14 * sin(t * 4.1 + s)) * alive
      arm.x += 1.35 * wind + 0.42 * hit
      arm.z += s * (0.48 * wind - 0.3 * hit)
      fore.x += 0.35 * wind - 0.55 * hit
      hand.x += 0.6 * wind - 0.3 * hit
    }
    chest.x += 0.22 * wind - 0.32 * hit
    chest.z += 0.07 * alive * sin(t * 1.1 + seed)
    head.x += 0.12 * wind + 0.12 * hit
    head.y += 0.1 * tic
    head.z += (0.2 + 0.05 * sin(t * 1.3)) * still + 0.12 * tic
    bones.jaw.rotation.x +=
      -0.05 * alive - 0.34 * wind + 0.14 * hit + 0.05 * tic
  },
  Bigfoot: dealer,
  Yeti: dealer,
}
