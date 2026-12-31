// Movement for the timber wolf. Paws lock to the snow in world space and stay
// there until they lift, whatever the controller does with the body above them.
import * as T from 'three'
import { clamp01, lerp, ramp } from './sculpt.js'

const {
  sin,
  cos,
  PI,
  atan2,
  acos,
  asin,
  hypot,
  min,
  max,
  exp,
  abs,
  sign,
  floor,
} = Math
const clamp = (x, a, b) => min(b, max(a, x))
const wrapped = (a) => atan2(sin(a), cos(a))
const frac = (x) => x - floor(x)
// Sagittal angle measured from straight down, positive toward the head.
const bearing = (y, z) => atan2(-z, -y)
// Piecewise curves over speed in m/s.
const curve = (points) => (v) => {
  for (let i = 1; i < points.length; i++)
    if (v <= points[i][0]) {
      const [a, p] = points[i - 1],
        [b, q] = points[i]
      return lerp(p, q, clamp01((v - a) / (b - a)))
    }
  return points.at(-1)[1]
}
export const strideAt = curve([
  [0, 0.62],
  [1, 0.86],
  [2.1, 1.12],
  [3.5, 1.42],
  [4.9, 1.72],
  [7, 2.4],
  [9, 3.05],
  [11.25, 3.6],
  [13.3, 4.05],
])
const dutyAt = curve([
  [0, 0.66],
  [1, 0.62],
  [2.1, 0.56],
  [3.5, 0.44],
  [4.9, 0.35],
  [7, 0.25],
  [9, 0.2],
  [11.25, 0.168],
  [13.3, 0.15],
])

const UP = new T.Vector3(0, 1, 0),
  X = new T.Vector3(1, 0, 0),
  Z = new T.Vector3(0, 0, 1)

export function mover(root, bones, at, ground) {
  const vec = (n) => new T.Vector3(...at[n])
  const legs = []
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ])
    for (const hind of [true, false]) {
      const names = hind
          ? [null, 'thigh', 'gaskin', 'shank', 'foot']
          : ['blade', 'arm', 'fore', 'cannon', 'toe'],
        [blade, upper, lower, meta, paw] = names.map((b) => b && b + n),
        top = vec(blade || upper),
        parent = hind ? 'pelvis' : 'chest'
      const p = [upper, lower, meta, paw].map((b) => at[b])
      const len = (a, b) => hypot(b[1] - a[1], b[2] - a[2]),
        dir = (a, b) => bearing(b[1] - a[1], b[2] - a[2])
      const b = (name) => {
        const o = bones[name]
        o.rotation.order = 'ZYX'
        return o
      }
      legs.push({
        s,
        hind,
        parent,
        blade: blade && b(blade),
        upper: b(upper),
        lower: b(lower),
        meta: b(meta),
        paw: bones[paw],
        pivot: top.clone().sub(vec(parent)),
        home: new T.Vector3(p[3][0], 0, p[3][2]),
        joint: p[3][1],
        offX: p[3][0] - top.x,
        reach: [p[0][1] - top.y, p[0][2] - top.z], // blade, in its own plane
        shin: [p[2][1] - p[3][1], p[2][2] - p[3][2]], // paw joint up to wrist
        l1: len(p[0], p[1]),
        l2: len(p[1], p[2]),
        d1: dir(p[0], p[1]),
        d2: dir(p[1], p[2]),
        rest: dir([0, top.y, top.z], p[2]),
        bend: hind ? 1 : -1,
        walk: hind ? (s < 0 ? 0 : 0.5) : s < 0 ? 0.25 : 0.75,
        trot: hind ? (s < 0 ? 0 : 0.5) : s < 0 ? 0.5 : 1,
        run: hind ? (s < 0 ? 0 : 0.11) : s < 0 ? 0.49 : 0.61,
        mode: 'plant',
        lock: null,
        cur: new T.Vector3(p[3][0], 0, p[3][2]),
        from: new T.Vector3(),
        span: 1,
        s0: 0,
        air: 0,
        swing: 0,
        slip: 0,
        tuck: 0,
      })
    }

  const trunk = ['pelvis', 'loin', 'back', 'chest'],
    M = Object.fromEntries(trunk.map((b) => [b, new T.Matrix4()])),
    base = vec('pelvis'),
    ribs = vec('chest')
  const world = new T.Matrix4(),
    inverse = new T.Matrix4(),
    turnTo = new T.Quaternion(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    origin = new T.Vector3(),
    was = new T.Vector3(),
    parentInverse = new T.Matrix4(),
    qGround = new T.Quaternion(),
    qPaw = new T.Quaternion(),
    qSum = new T.Quaternion(),
    qTurn = new T.Quaternion()
  let phase = 0.1,
    v = 0,
    steps,
    clock = 0,
    hang = 0,
    offset = 0,
    spin = 0,
    slopeX = 0,
    slopeZ = 0,
    rise = 0,
    effort = 0,
    rest = 0,
    quick = 1,
    began = false
  const ease = {
    stalk: 0,
    bite: 0,
    howl: 0,
    dig: 0,
    mark: 0,
    burrow: 0,
    feed: 0,
    limp: 0,
  }
  const tail = [1, 2, 3, 4, 5].map((i) => ({
    bone: bones['tail' + i],
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
  }))

  // Height of the snow under a point given in the wolf's own space.
  const snow = (x, z) => {
    a.set(x, 0, z).applyMatrix4(world)
    a.y = ground ? ground(a.x, a.z) + offset : origin.y + offset
    return a.applyMatrix4(inverse).y
  }
  const plant = (l) => {
    l.lock ||= new T.Vector3()
    l.lock.copy(l.cur).setY(0).applyMatrix4(world)
    l.mode = 'plant'
    l.air = 0
  }
  const release = (l, mode, span) => {
    l.from.copy(l.cur)
    l.s0 = l.air
    l.span = max(0.02, span)
    l.mode = mode
    l.clock = 0
  }

  function solve(l, t, pitch, meta, normal) {
    const P = M[l.parent]
    parentInverse.copy(P).invert()
    // Roll the paw about its toes, then find the joint above it.
    qPaw.setFromAxisAngle(X, pitch).premultiply(normal)
    b.set(0, l.joint, 0.045).applyQuaternion(qPaw)
    c.set(0, 0, -0.045).applyQuaternion(normal).add(t).add(b)
    c.applyMatrix4(parentInverse).sub(l.pivot)
    const e = P.elements,
      tilt = atan2(-e[9], e[10])
    const wide = max(abs(l.offX) + 0.004, hypot(c.x, c.y)),
      roll = clamp(
        atan2(c.x, -c.y) - asin(clamp(l.offX / wide, -1, 1)),
        -1.25,
        1.25,
      )
    const y0 = c.y * cos(roll) - c.x * sin(roll),
      z0 = c.z
    let m = meta - tilt,
      slide = 0,
      sy = 0,
      sz = 0,
      far,
      line,
      f1
    const bendTo = (slope) => {
      m = slope
      // Wrist or hock, from the chosen slope of the bone below it.
      const wy = y0 + l.shin[0] * cos(m) - l.shin[1] * sin(m),
        wz = z0 + l.shin[0] * sin(m) + l.shin[1] * cos(m)
      if (l.blade) {
        slide = clamp(wrapped(bearing(wy, wz) - l.rest) * 0.42, -0.42, 0.5)
        sy = l.reach[0] * cos(slide) - l.reach[1] * sin(slide)
        sz = l.reach[0] * sin(slide) + l.reach[1] * cos(slide)
      }
      const want = hypot(wy - sy, wz - sz)
      far = clamp(want, abs(l.l1 - l.l2) + 0.004, (l.l1 + l.l2) * 0.998)
      line = bearing(wy - sy, wz - sz)
      l.slip = want - far
      f1 =
        line +
        l.bend *
          acos(
            clamp((l.l1 ** 2 + far ** 2 - l.l2 ** 2) / (2 * l.l1 * far), -1, 1),
          )
      return f1
    }
    bendTo(m)
    if (l.hind) {
      // Fold the hock before the stifle rides up over the flank.
      const most = lerp(
          1.05,
          1.4,
          max(ease.mark, ease.burrow, ease.stalk * 0.6),
        ),
        limit = l.mode === 'plant' ? 0.3 : 0.9,
        start = m
      let was = f1,
        need = was > most ? limit : 0
      for (let i = 1; i < 7 && was > most; i++) {
        const next = bendTo(start + (i * limit) / 6)
        if (next <= most) {
          need = ((i - (most - next) / max(1e-4, was - next)) * limit) / 6
          break
        }
        was = next
      }
      l.tuck += (need - l.tuck) * quick
      bendTo(start + l.tuck)
    }
    if (l.blade) l.blade.rotation.set(slide, 0, roll)
    const f2 = bearing(
      sy - far * cos(line) - (sy - l.l1 * cos(f1)),
      sz - far * sin(line) - (sz - l.l1 * sin(f1)),
    )
    const r1 = wrapped(f1 - l.d1),
      r2 = wrapped(f2 - l.d2)
    if (l.blade) l.upper.rotation.set(wrapped(r1 - slide), 0, 0)
    else l.upper.rotation.set(r1, 0, roll)
    l.lower.rotation.x = wrapped(r2 - r1)
    l.meta.rotation.x = wrapped(m - r2)
    qSum
      .setFromRotationMatrix(P)
      .multiply(qTurn.setFromAxisAngle(Z, roll))
      .multiply(qTurn.setFromAxisAngle(X, m))
    l.paw.quaternion.copy(qSum.invert()).multiply(qPaw)
  }

  return function pose(state, dt) {
    dt = clamp(+dt || 0, 0, 0.1)
    const t = +state.time || 0,
      speed = clamp(+state.speed || 0, 0, 16),
      heading = state.backward ? -1 : 1
    clock += dt
    root.updateWorldMatrix(true, false)
    world.copy(root.matrixWorld)
    inverse.copy(world).invert()
    origin.setFromMatrixPosition(world)
    const fresh = !began || origin.distanceTo(was) > 2.5
    was.copy(origin)
    const soft = (r) => (began ? 1 - exp(-dt * r) : 1)
    quick = soft(22)
    v += (speed - v) * soft(speed > v ? 9 : 11)
    if (speed < 0.05 && v < 0.05) v = 0

    // Distance covered since the last frame drives the stride directly.
    let moved = speed * dt
    if (Number.isFinite(state.steps)) {
      const d = (state.steps - steps) / 1.36
      if (d >= 0 && d < 2) moved = d
      steps = state.steps
    }
    const turn = clamp(+state.turn || 0, -5, 5)
    spin += (turn - spin) * soft(7)
    const toward = (k, x, r) => (ease[k] += (x - ease[k]) * soft(r))
    const stalk = toward('stalk', state.stalk ? 1 : 0, 6),
      burrow = toward('burrow', state.burrow ? 1 : 0, 7),
      dig = toward('dig', state.dig > 0 ? 1 : 0, 6),
      mark = toward('mark', state.mark > 0 ? 1 : 0, 5),
      feed = toward('feed', state.feed ? 1 : 0, 5),
      limp = toward('limp', state.limp || 0, 24),
      biting = clamp01(+state.bite || 0),
      calling = clamp01(+state.howl || 0),
      howl = toward('howl', ramp(0, 0.14, calling) * ramp(1, 0.84, calling), 14)
    const go = ramp(0.06, 0.7, v),
      still = 1 - go,
      trot = ramp(2.2, 3.5, v),
      g = ramp(5.7, 8.8, v),
      walk = go * (1 - trot)
    effort += ((v > 7 ? 1 : 0) - effort) * soft(v > 7 ? 0.3 : 0.12)
    rest = v > 0.2 || dig > 0.1 || calling || biting ? 0 : rest + dt

    // Off the ground (lifted by the controller): paws trail and paddle.
    const gap = origin.y - (ground ? ground(origin.x, origin.z) : origin.y)
    offset = ground ? sign(gap) * max(0, abs(gap) - 0.09) : 0
    if (state.burrow) offset = min(0, offset)
    hang += (ramp(0.03, 0.3, offset) - hang) * soft(8)

    const stride = strideAt(v),
      duty = dutyAt(v),
      half = (stride * duty) / 2
    phase += (heading * moved) / stride
    const beat = PI * 2,
      wave = (at) => cos((phase - at) * beat)
    const breath = sin(clock * lerp(1.7, 6.5, effort)) * (0.6 + effort * 0.5)

    // Feet first: each paw is planted, swinging, or taking a settling step.
    const moving = v > 0.16 && hang < 0.5
    let stepping = 0
    for (const l of legs) if (l.mode === 'step') stepping++
    for (const l of legs) {
      const shift = lerp(lerp(l.walk, l.trot, trot), l.run, g),
        p = frac(phase - shift),
        inside = lerp(lerp(l.home.x, l.s * 0.058, go), l.s * 0.05, g)
      const homeZ =
        l.home.z +
        (l.hind ? -0.02 * go - 0.035 * g : -0.035 * go - 0.045 * g) +
        still * (l.hind ? l.s * 0.028 : -l.s * 0.02) +
        burrow * (l.hind ? -0.05 : -0.07)
      const tx = inside + (l.hind ? 0.02 : -0.045) * spin * go * 0.4 * (v / 6),
        tz = homeZ - heading * half * go
      if (fresh) {
        l.cur.set(l.home.x, 0, homeZ)
        plant(l)
      }
      if (l.mode === 'plant') l.cur.copy(l.lock).applyMatrix4(inverse).setY(0)
      const busy = l.hind ? mark > 0.15 && l.s > 0 : dig > 0.15
      if (moving) {
        const left = heading > 0 ? 1 - p : p < duty ? p + 1 - duty : p - duty,
          behind = (l.cur.z - homeZ) * heading
        if (l.mode === 'plant') {
          if (p >= duty) release(l, 'swing', left)
          else if (behind > half + 0.13 || abs(l.cur.x - inside) > 0.26) {
            release(l, 'swing', left)
            l.early = true
          }
        } else if (l.mode === 'step') {
          release(l, 'swing', left)
          l.early = p < duty
        }
        if (l.mode === 'swing') {
          if (p >= duty) l.early = false
          if (p < duty && !l.early) {
            l.cur.set(
              tx,
              0,
              tz + heading * (heading > 0 ? p : duty - p) * stride,
            )
            plant(l)
          } else {
            const s = clamp01(1 - left / l.span),
              q = s * s * (3 - 2 * s)
            // The paw is already sweeping back as it meets the snow.
            const sweep = heading * 0.16 * half * s * s * (1 - s) * 6.75
            l.cur.z = lerp(l.from.z, tz, q) - sweep
            l.cur.x = lerp(l.from.x, tx, q)
            l.swing = s
            l.air = sin(PI * s ** 0.82)
          }
        }
      } else if (hang >= 0.5) {
        l.mode = 'step'
        l.clock = 0.9
        l.air *= 1 - soft(6)
        l.cur.x += (l.home.x - l.cur.x) * soft(5)
        l.cur.z += (homeZ - l.cur.z) * soft(5)
        l.from.copy(l.cur)
      } else {
        if (l.mode === 'swing') {
          release(l, 'step', 1)
          l.early = false
        }
        if (l.mode === 'plant' && !busy) {
          const off = hypot(l.cur.x - l.home.x, l.cur.z - homeZ)
          if (
            off > (rest > 0.5 ? 0.05 : 0.12) &&
            stepping < (off > 0.2 ? 3 : 1)
          ) {
            release(l, 'step', 1)
            stepping++
          }
        }
        if (l.mode === 'step') {
          l.clock += dt / 0.24
          const s = clamp01(l.clock),
            q = s * s * (3 - 2 * s)
          l.cur.x = lerp(l.from.x, l.home.x, q)
          l.cur.z = lerp(l.from.z, homeZ, q)
          l.air = l.s0 * (1 - q) + 0.55 * sin(PI * s) * (1 - l.s0)
          l.swing = s
          if (s >= 1) plant(l)
        }
      }
    }

    // Read the slope from the snow under the shoulders and hips.
    const probe = (x, z) => snow(x, z)
    const nose = probe(0, -0.34),
      seat = probe(0, 0.42),
      left = probe(-0.16, 0.05),
      right = probe(0.16, 0.05),
      firm = 1 - hang
    slopeX += (atan2(nose - seat, 0.76) * firm - slopeX) * soft(12)
    slopeZ += (atan2(right - left, 0.32) * firm - slopeZ) * soft(12)
    rise += (((nose + seat) / 2) * firm - rise) * soft(16)

    // Trunk. In a gallop the back coils under in one suspension and
    // stretches out in the other; a trot springs, a walk rolls.
    const coil =
        g * go * (0.185 * wave(0.9) + 0.02) + burrow * 0.12 - hang * 0.06,
      lunge = sin(PI * biting),
      snap = ramp(0, 0.42, biting) * ramp(0.62, 0.46, biting)
    const rock =
      g * 0.085 * wave(0.2) +
      slopeX * 0.92 +
      0.1 * howl -
      0.09 * lunge -
      0.3 * dig -
      0.21 * feed -
      0.05 * stalk -
      0.11 * limp +
      0.13 * hang +
      trot * (1 - g) * 0.012 * cos((phase - 0.2) * beat * 2)
    const lift =
      rise -
      0.012 * walk -
      0.03 * trot * (1 - g) -
      0.062 * g +
      walk * 0.007 * cos((phase - 0.08) * beat * 2) +
      trot * (1 - g) * 0.017 * cos((phase - 0.43) * beat * 2) +
      g * 0.034 * cos((phase - 0.92) * beat * 2) +
      g * 0.016 * wave(0.4) -
      0.165 * stalk -
      0.2 * burrow -
      0.05 * dig -
      0.085 * feed -
      0.04 * lunge -
      0.02 * limp +
      still * 0.0022 * breath
    const sway =
        walk * 0.05 * sin(phase * beat) +
        0.02 * trot * (1 - g) * sin(phase * beat),
      lean = clamp(-spin * v * 0.0125, -0.3, 0.3) - slopeZ * -0.35,
      bend = clamp(-spin * (0.07 + 0.02 * go), -0.34, 0.34)
    const tuck = [
      coil + rock,
      -0.78 * coil,
      -0.78 * coil,
      -0.44 * coil + 0.004 * breath,
    ]
    const roll = lean + walk * 0.028 * sin(phase * beat + 0.6) + 0.17 * mark
    trunk.forEach((name, i) => {
      const o = bones[name]
      o.rotation.set(
        tuck[i],
        (i
          ? bend * [0, 0.34, 0.34, 0.3][i] - sway * 0.62
          : -bend * 0.42 + sway) + (i === 3 ? 0.04 * g * sin(phase * beat) : 0),
        i ? -roll * [0, 0.12, 0.12, 0.1][i] - 0.12 * mark * 0.4 : roll,
      )
      if (!i) o.position.set(0, base.y, base.z)
      o.updateMatrix()
      M[name].copy(o.matrix)
      if (i) M[name].premultiply(M[trunk[i - 1]])
    })
    // Keep the middle of the body over the feet however the spine is bent.
    a.setFromMatrixPosition(M.chest).sub(ribs).multiplyScalar(-0.5)
    a.x += -sin(lean) * 0.55 - 0.045 * mark
    a.y += lift
    a.z += 0.045 * dig - 0.17 * lunge * (1 - go) - 0.07 * feed + 0.02 * howl
    bones.pelvis.position.add(a)
    for (const name of trunk) {
      const e = M[name].elements
      e[12] += a.x
      e[13] += a.y
      e[14] += a.z
    }

    for (const l of legs) {
      const paddle = hang * sin(clock * 5 + l.walk * beat)
      const { hind } = l
      const amp = hind
        ? lerp(lerp(0.05, 0.08, trot), 0.13, g)
        : lerp(lerp(0.065, 0.12, trot), 0.23, g)
      let { x, z } = l.cur,
        y = l.air * amp * (l.mode === 'step' ? 0.8 : 1)
      const relative = l.mode === 'plant' ? (z - l.home.z) / max(0.2, half) : 0,
        r = clamp(relative * heading, -1.2, 1.25),
        press = lerp(0.35, 1, go)
      // Slope of the pastern, and how far the paw has rolled onto its toes.
      const landing = hind ? 0.2 : 0.34,
        push = hind ? 0.62 : 0.52,
        fold = hind ? lerp(0.22, 0.3, g) : lerp(0.65, 1.0, g)
      let meta, pitch
      if (l.mode === 'plant') {
        meta =
          press *
          (r < 0
            ? 0.08 - r * (landing - 0.08)
            : 0.08 - (0.08 + push) * r ** 1.6)
        pitch = -0.72 * press * ramp(0.4, 1.15, r)
      } else {
        const s = l.swing,
          q = s * s * (3 - 2 * s),
          curl = sin(PI * s ** 0.72),
          k = l.mode === 'step' ? 0.35 : 1
        meta =
          k *
          (lerp(-push, landing, q) -
            fold * curl +
            (hind ? 0.42 * sin(PI * s ** 1.7) : 0))
        pitch = k * (lerp(-0.72, 0.16, q) - (hind ? 0.6 : 1) * curl)
      }
      if (hang > 0.001) {
        y += hang * (0.1 + 0.05 * paddle)
        z += hang * (hind ? 0.14 : 0.02) + paddle * 0.07
        meta = lerp(meta, (hind ? -0.75 : -0.5) + 0.2 * paddle, hang)
        pitch = lerp(pitch, -1.15, hang)
      }
      if (!hind && dig > 0.01) {
        // Alternate forepaws reach, bite into the snow and fling it back.
        const q = frac(clock * 2.9 + (l.s > 0 ? 0.5 : 0)),
          pull = ramp(0.28, 0.72, q),
          back = ramp(0.72, 1, q),
          draw = pull * (1 - back)
        z = lerp(z, -0.55 + 0.32 * draw, dig)
        y = lerp(
          y,
          0.13 * sin(PI * ramp(0.7, 1.28, q < 0.28 ? q + 1 : q)) -
            0.035 * sin(PI * pull),
          dig,
        )
        x = lerp(x, l.s * 0.066, dig)
        meta = lerp(meta, 0.25 - 0.95 * draw, dig)
        pitch = lerp(pitch, -0.15 - 0.95 * draw, dig)
      }
      if (hind && l.s > 0 && mark > 0.01) {
        x = lerp(x, 0.33, mark)
        y = lerp(y, 0.29 + 0.006 * sin(clock * 9), mark)
        z = lerp(z, 0.47, mark)
        meta = lerp(meta, -0.5, mark)
        pitch = lerp(pitch, -0.75, mark)
      }
      if (!hind && l.s < 0 && limp > 0.01) y += 0.02 * limp * l.air
      const under = snow(x, z) * firm
      // Tilt the pad to the snow it stands on.
      if (ground) {
        const d = 0.06,
          fz = (snow(x, z - d) - snow(x, z + d)) / (2 * d),
          fx = (snow(x + d, z) - snow(x - d, z)) / (2 * d)
        b.set(-fx, 1, fz).normalize()
        qGround.setFromUnitVectors(UP, b)
        qGround.slerp(turnTo.identity(), clamp01(max(l.air * 0.8, hang)))
      } else qGround.identity()
      c.set(x, under + y, z)
      solve(l, a.copy(c), pitch, meta, qGround)
    }

    // The head rides level while the body works beneath it.
    const carried = tuck[0] + tuck[1] + tuck[2] + tuck[3]
    const glance = sin(clock * 0.43) * 0.6 + sin(clock * 0.27 + 2) * 0.5,
      quiet = still * (1 - max(howl, dig, mark, feed, burrow, lunge)),
      gaze = quiet * sign(glance) * ramp(0.12, 0.55, abs(glance)),
      nod =
        walk * 0.035 * cos((phase + 0.06) * beat * 2) + g * 0.075 * wave(0.02)
    const drop =
      -0.09 * quiet * (0.5 + 0.5 * sin(clock * 0.31 + 1)) -
      0.24 * walk -
      0.3 * trot * (1 - g) -
      0.44 * g -
      0.52 * stalk -
      0.45 * burrow -
      0.55 * dig -
      1.02 * feed -
      0.32 * lunge -
      0.12 * mark -
      0.14 * limp +
      0.52 * howl +
      nod
    const tear = feed * (0.09 * sin(clock * 5.2) + 0.05 * sin(clock * 11))
    const neck = drop * 0.6 - carried * 0.5 + 0.25 * slopeX,
      nape = drop * 0.4 - carried * 0.2
    const chin =
      -0.05 * walk +
      0.02 * trot +
      0.03 * g +
      0.1 * stalk -
      0.5 * dig -
      0.62 * feed +
      0.8 * howl +
      0.012 * howl * sin(clock * 17) +
      0.2 * snap -
      0.12 * lunge
    bones.neck.rotation.set(neck, gaze * 0.24 + bend * 0.5 + 0.12 * mark, 0)
    bones.nape.rotation.set(
      nape + tear * 0.4,
      gaze * 0.3 + bend * 0.42 + 0.2 * mark,
      0,
    )
    bones.head.rotation.set(
      chin -
        (carried + neck + nape) * lerp(0.92, 0.45, howl) +
        slopeX * 0.6 +
        howl * 0.12 +
        tear,
      gaze * 0.34 + bend * 0.3 + 0.2 * mark,
      -lean * 0.7 + gaze * 0.05 + feed * 0.22 * sin(clock * 2.6) + 0.1 * snap,
    )
    const pant = effort * (1 - howl) * (1 - lunge) * (1 - stalk)
    bones.jaw.rotation.x =
      -0.5 * snap -
      howl * (0.24 + 0.03 * sin(clock * 7)) -
      pant * (0.2 + 0.045 * sin(clock * 21)) -
      feed * 0.14 * (1 + sin(clock * 9))
    bones.tongue.rotation.x = -0.2 * pant - 0.02 * pant * sin(clock * 21)
    bones.tongue.position.z = at.tongue[2] - at.jaw[2] - 0.04 * pant

    // Ears listen at rest, lie back with effort and close to the skull at speed.
    const flick = (k) =>
      max(0, sin(clock * 0.83 + k) - 0.93) * 14 * sin(clock * 31)
    for (const [n, s] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const back = clamp01(
        0.62 * g +
          0.2 * trot +
          0.9 * lunge +
          0.75 * howl +
          0.6 * burrow +
          0.5 * dig +
          0.8 * hang,
      )
      bones['ear' + n].rotation.set(
        back * 0.85 - 0.12 * stalk - 0.05 * quiet,
        -s * back * 0.55 + quiet * (flick(s * 2.1) * 0.2 - s * 0.16 * gaze),
        -s * back * 0.16,
      )
      const blink = max(
        ramp(0.965, 0.985, sin(clock * 1.21) * sin(clock * 0.37 + 1)),
        howl * 0.95,
      )
      bones['lid' + n].rotation.x = lerp(0.4 - 0.12 * stalk, -0.42, blink)
    }

    // The brush hangs when calm, streams at speed and swings wide in turns.
    const carry =
      0.06 * quiet -
      0.12 * walk -
      0.34 * trot * (1 - g) -
      0.72 * g +
      0.1 * stalk +
      0.4 * burrow -
      0.55 * dig -
      0.95 * mark -
      0.25 * lunge +
      0.12 * howl +
      0.3 * hang -
      rock * 0.75
    const n = max(1, Math.ceil(dt / 0.017)),
      h = dt / n
    tail.forEach((q, i) => {
      const lag = i * 0.085,
        wag =
          quiet * 0.05 * sin(clock * 1.1 - i * 0.6) +
          dig * 0.13 * sin(clock * 9 - i * 0.7)
      const goalX =
        (i ? 0 : carry) +
        [0, -0.1, -0.13, -0.12, -0.09][i] * (1 - 0.6 * g) +
        i * -0.03 * mark +
        g * (0.09 + 0.028 * i) * cos((phase - 0.2 - lag) * beat) +
        trot * (1 - g) * 0.035 * cos((phase - 0.1 - lag) * beat * 2)
      const goalY =
        clamp(spin * 0.06, -0.2, 0.2) * (i ? 0.75 : 1) +
        walk * 0.06 * sin((phase - lag) * beat) +
        trot * (1 - g) * 0.035 * sin((phase - lag) * beat) +
        wag
      if (fresh) Object.assign(q, { x: goalX, y: goalY, vx: 0, vy: 0 })
      const stiff = 150 - i * 20,
        damp = 15 - i * 1.4
      for (let k = 0; k < n; k++) {
        q.vx += ((goalX - q.x) * stiff - q.vx * damp) * h
        q.vy += ((goalY - q.y) * stiff - q.vy * damp) * h
        q.x += q.vx * h
        q.y += q.vy * h
      }
      q.bone.rotation.set(q.x, q.y, 0)
    })
    began = true
    // Diagnostics for tests and for the controller's footstep effects.
    pose.legs = legs
    pose.effort = effort
    pose.speed = v
    return pose
  }
}
