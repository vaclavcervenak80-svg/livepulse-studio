// Skeletons and procedural gaits for the hounds and kangaroos. Legs are solved
// in the sagittal plane; angles are measured from straight down, positive
// toward the head, matching a bone's rotation.x.
import * as T from 'three'
import { height } from './sim.js'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'
import { model } from './pursuit-models.js'
import { boomerang } from './pursuit-props.js'

const { sin, cos, PI, atan, atan2, acos, hypot, min, max, exp, abs, floor } =
  Math
const TAU = PI * 2
const coarse = globalThis.matchMedia?.('(pointer:coarse)').matches
const eyeAt = new T.Vector3()
const bearing = (y, z) => atan2(-z, -y)
const wrapped = (a) => atan2(sin(a), cos(a))
const fract = (x) => x - floor(x)
// Where a child joint lands once its parent frame has moved and turned.
const joint = (p, a, b, turn = 0) => {
  const y = b[1] - a[1],
    z = b[2] - a[2],
    c = cos(p.a),
    s = sin(p.a)
  return { y: p.y + y * c - z * s, z: p.z + y * s + z * c, a: p.a + turn }
}
// Two-bone solve. `bend` is 1 when the middle joint points toward the head.
function solve(root, y, z, l1, l2, bend) {
  const far = min(
      max(hypot(y - root.y, z - root.z), abs(l1 - l2) + 0.002),
      (l1 + l2) * 0.9995,
    ),
    line = bearing(y - root.y, z - root.z)
  const upper =
    line +
    bend *
      acos(min(1, max(-1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far))))
  const lower = bearing(
    l1 * cos(upper) - far * cos(line),
    l1 * sin(upper) - far * sin(line),
  )
  return [upper, lower]
}
function limb(at, names) {
  const p = names.map((n) => at[n]),
    len = (a, b) => hypot(b[1] - a[1], b[2] - a[2]),
    dir = (a, b) => bearing(b[1] - a[1], b[2] - a[2])
  return {
    names,
    p,
    l1: len(p[1], p[2]),
    l2: len(p[2], p[3]),
    d1: dir(p[1], p[2]),
    d2: dir(p[2], p[3]),
    whole: dir(p[0], p[3]),
  }
}
function step(phase, duty, sweep, lift) {
  const p = fract(phase),
    h = sweep / 2
  if (p < duty) return { z: lerp(-h, h, p / duty), y: 0, air: 0 }
  const q = (p - duty) / (1 - duty)
  return {
    z: lerp(h, -h, q * q * (3 - 2 * q)),
    y: lift * sin(PI * q ** 0.8),
    air: sin(PI * q),
  }
}
// Accelerating topple with one small bounce as the weight lands.
export const topple = (f) =>
  f < 0.72 ? (f / 0.72) ** 2 : 1 - 0.07 * sin((PI * (f - 0.72)) / 0.28)

function houndPose(m, bones, frame, seed) {
  const at = m.at,
    legs = [],
    tilt = seed > 0.5 ? 1 : -1
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    legs.push({
      ...limb(
        at,
        ['thigh', 'gaskin', 'shank', 'foot'].map((b) => b + n),
      ),
      hind: true,
      trot: s < 0 ? 0 : 0.5,
      run: s < 0 ? 0 : 0.11,
    })
    legs.push({
      ...limb(
        at,
        ['arm', 'fore', 'cannon', 'toe'].map((b) => b + n),
      ),
      trot: s < 0 ? 0.5 : 0,
      run: s < 0 ? 0.47 : 0.59,
    })
  }
  let phase = seed
  return ({ v, t, cycles, dead, attack }) => {
    const live = 1 - dead,
      go = ramp(0.05, 0.6, v) * live,
      g = ramp(3, 6.5, v),
      still = (1 - go) * live
    const stride = lerp(lerp(0.62, 1.05, ramp(0.6, 3, v)), 2.5, g),
      sweep = min(0.56, stride * lerp(0.52, 0.22, g)),
      duty = sweep / stride
    phase += cycles / stride
    const wave = (o) => cos((phase - o) * TAU)
    const p = 1 - attack,
      leap = attack > 0 ? sin(PI * clamp01(p)) * live : 0,
      gape =
        attack > 0
          ? (p < 0.52 ? ramp(0, 0.3, p) : 1 - ramp(0.52, 0.6, p)) * live
          : 0
    const breath = sin(t * 6.5 + seed * 6)
    const coil = go * g * (0.2 * wave(0.94) + 0.05)
    const pitch = coil + go * g * 0.12 * wave(0.22) + leap * 0.24,
      spine = -coil * 1.4 + breath * 0.004 * live,
      chest = -coil * 0.35 + leap * 0.1
    const lift =
      go * (g * (0.045 * wave(0.9) - 0.03) + (1 - g) * 0.011 * wave(0.1) ** 2) -
      0.006
    bones.pelvis.position.set(0, at.pelvis[1] + lift, at.pelvis[2])
    bones.pelvis.rotation.set(pitch, 0, go * (1 - g) * 0.03 * wave(0))
    bones.spine.rotation.x = spine
    bones.chest.rotation.x = chest
    const hips = { y: at.pelvis[1] + lift, z: at.pelvis[2], a: pitch },
      ribs = joint(
        joint(hips, at.pelvis, at.spine, spine),
        at.spine,
        at.chest,
        chest,
      )
    // Standing hounds cast for scent, then lift their heads and bay.
    const cast =
        still * (1 - leap) * ramp(-0.1, 0.55, sin(t * 0.47 + seed * 11)),
      bay = still * (1 - leap) * ramp(0.86, 0.95, sin(t * 0.61 + seed * 5)),
      sniff = cast * (1 - bay)
    const level = -(pitch + spine + chest)
    bones.neck.rotation.set(
      level * 0.5 -
        go * (0.2 + 0.3 * g) -
        sniff * 1.12 +
        bay * 0.26 -
        leap * 0.42 -
        dead * 0.3,
      sniff * 0.42 * sin(t * 1.15 + seed * 7) + dead * 0.12 * tilt,
      0,
    )
    bones.head.rotation.set(
      level * 0.5 +
        go * (0.14 + 0.26 * g) +
        sniff * (0.42 + 0.03 * sin(t * 15)) +
        bay * 0.5 +
        leap * 0.36 +
        go * (1 - g) * 0.03 * wave(0.3) -
        dead * 0.12,
      sniff * 0.3 * sin(t * 1.15 + seed * 7 - 0.4),
      still * 0.06 * sin(t * 0.7 + seed * 3),
    )
    const pant =
      (go * 0.6 + still * (1 - sniff) * 0.45) * (0.75 + 0.25 * breath)
    bones.jaw.rotation.x = -max(
      pant * 0.26,
      gape * 0.66,
      bay * (0.42 + 0.06 * sin(t * 9)),
      dead * 0.1,
    )
    // Heavy ears trail the head's bounce; the stern beats side to side.
    const flap = go * (0.16 + 0.3 * g) * wave(0.62) + leap * 0.5
    for (const [n, s] of [
      ['L', -1],
      ['R', 1],
    ])
      bones['ear' + n].rotation.set(
        -go * g * 0.42 - flap * 0.5 + sniff * 0.55 + dead * 0.3,
        0,
        s * (0.06 + max(0, flap) * 0.9 + go * g * 0.22),
      )
    const wag = live * sin(t * lerp(8, 11, go) + seed * 9) * lerp(0.3, 0.16, g)
    bones.tail.rotation.set(go * g * 0.45 + dead * 0.75, wag, 0)
    bones.tail2.rotation.set(go * g * 0.3 + dead * 0.3, wag * 0.9, 0)
    bones.tail3.rotation.set(
      go * g * 0.25 + dead * 0.25,
      live * sin(t * 9 + seed * 9 - 0.7) * 0.25,
      0,
    )
    for (const l of legs) {
      const w = step(
        phase - lerp(l.trot, l.run, g),
        duty,
        sweep,
        lerp(0.075, l.hind ? 0.17 : 0.2, g),
      )
      const [a, b, c, d] = l.p,
        [A, B, C, D] = l.names
      // In the leap forelegs reach and hind legs drive out behind.
      const y = d[1] + go * w.y + leap * (l.hind ? 0.03 : 0.17) + dead * 0.035,
        z =
          d[2] +
          go * w.z +
          leap * (l.hind ? 0.12 : -0.2) +
          dead * (l.hind ? 0.1 : -0.12) * (l.names[0].endsWith('L') ? 1 : 0.35),
        toe = -go * w.air * 1.15 - leap * 0.5 - dead * 0.45
      const root = joint(l.hind ? hips : ribs, l.hind ? at.pelvis : at.chest, a)
      const upper =
        wrapped(bearing(y - root.y, z - root.z) - l.whole) *
        (l.hind ? 0.5 : 0.45)
      bones[A].rotation.x = upper - root.a
      const [f1, f2] = solve(
        joint({ ...root, a: upper }, a, b),
        y,
        z,
        l.l1,
        l.l2,
        l.hind ? -1 : 1,
      )
      const r1 = wrapped(f1 - l.d1),
        r2 = wrapped(f2 - l.d2)
      bones[B].rotation.x = wrapped(r1 - upper)
      bones[C].rotation.x = wrapped(r2 - r1)
      bones[D].rotation.x = wrapped(toe - r2)
    }
    const e = topple(dead)
    frame.rotation.set(0, 0, (tilt * e * PI) / 2)
    frame.position.set(
      tilt * e * 0.45,
      e * 0.108 + sin(PI * min(1, dead / 0.72)) * 0.05 + leap * 0.13,
      -leap * 0.2,
    )
  }
}

// t, upper arm swing, arm spread, elbow bend, torso twist, torso lean
const throwing = [
  [0, 0, 0, 0, 0, 0],
  [0.3, 3.5, 0.42, 0.85, -0.68, 0.17],
  [0.36, 3.55, 0.42, 0.95, -0.7, 0.18],
  [0.47, 2, 0.24, -0.25, 0.32, -0.2],
  [0.64, 0.75, -0.25, 0.05, 0.62, -0.3],
  [1, 0, 0, 0, 0, 0],
]
export const RELEASE = 0.45
function throwAt(p) {
  let i = 1
  while (i < throwing.length - 1 && p > throwing[i][0]) i++
  const a = throwing[i - 1],
    b = throwing[i],
    u = ramp(a[0], b[0], p)
  return a.map((v, j) => lerp(v, b[j], u))
}

function kangarooPose(m, bones, frame, seed) {
  const at = m.at,
    tilt = seed > 0.5 ? 1 : -1
  const legs = ['L', 'R'].map((n) => {
    const [hip, knee, ankle, toe] = ['thigh', 'shin', 'foot', 'toe'].map(
      (b) => at[b + n],
    )
    const len = (a, b) => hypot(b[1] - a[1], b[2] - a[2]),
      dir = (a, b) => bearing(b[1] - a[1], b[2] - a[2])
    return {
      n,
      hip,
      ankle,
      toe,
      l1: len(hip, knee),
      l2: len(knee, ankle),
      d1: dir(hip, knee),
      d2: dir(knee, ankle),
    }
  })
  let phase = seed,
    swing
  const windup = { value: 0 }
  return ({ v, t, dt, cycles, dead, attack, thrown }) => {
    const live = 1 - dead,
      go = ramp(0.05, 0.7, v) * live,
      g = ramp(1.5, 7, v),
      still = (1 - go) * live
    const stride = lerp(0.72, 3.1, g),
      sweep = min(0.68, stride * lerp(0.5, 0.24, g)),
      duty = sweep / stride
    phase += cycles / stride
    const p = fract(phase),
      down = p < duty,
      s = down ? p / duty : 1,
      q = down ? 0 : (p - duty) / (1 - duty)
    const arc = 4 * q * (1 - q)
    const hop =
      go * (lerp(0.1, 0.42, g) * arc - 0.09 * sin(PI * s) * (down ? 1 : 0))
    const breath = sin(t * 2.1 + seed * 6)
    // A throw that is already in the air skips straight to the follow-through.
    const want = attack > 0 ? 1 - attack : 1
    windup.value = thrown ? max(RELEASE + 0.04, want) : want
    const target = throwAt(live ? clamp01(windup.value) : 1)
    swing = swing
      ? swing.map((x, i) => x + (target[i] - x) * (1 - exp(-dt * 30)))
      : target
    const [, arm, spread, elbow, twist, back] = swing
    const lean =
      -go * (0.26 + 0.34 * g) + go * 0.1 * cos(phase * TAU) + back * 0.5
    const spine = -go * 0.1 * g + back * 0.3 + breath * 0.006 * live,
      chest = go * 0.06 + back * 0.4 - dead * 0.18
    const y0 = at.pelvis[1] + hop + go * 0.05 + breath * 0.002 * live
    bones.pelvis.position.set(0, y0, at.pelvis[2])
    bones.pelvis.rotation.set(lean, twist * 0.12, 0)
    bones.spine.rotation.set(spine, twist * 0.38, 0)
    bones.chest.rotation.set(chest, twist * 0.5, 0)
    // Alert stance: ears and gaze sweep the plain between long pauses.
    const scan =
      still *
      0.65 *
      sin(t * 0.43 + seed * 9) *
      ramp(0.25, 0.75, abs(sin(t * 0.21 + seed * 4)))
    const level = -(lean + spine + chest) * live
    bones.neck.rotation.set(
      level * 0.42 - dead * 0.42,
      scan * 0.45 - twist * 0.45,
      dead * tilt * 0.22,
    )
    bones.head.rotation.set(
      level * 0.5 + go * 0.05 * cos(phase * TAU + 1) - dead * 0.2,
      scan * 0.55 - twist * 0.5,
      scan * 0.08,
    )
    bones.jaw.rotation.x =
      -still *
        0.045 *
        max(0, sin(t * 5.5)) *
        ramp(0.2, 0.6, sin(t * 0.3 + seed)) -
      dead * 0.12
    for (const [n, side] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const flick = max(0, sin(t * 0.83 + seed * 17 + side * 2) - 0.88) * 8
      bones['ear' + n].rotation.set(
        go * (0.3 + 0.3 * g) + go * 0.1 * cos(phase * TAU + 1.5) + dead * 0.4,
        -side * still * 0.5 * ramp(-0.2, 0.9, sin(t * 0.7 + side + seed * 8)) +
          flick * 0.25 * sin(t * 27),
        side * dead * 0.35,
      )
    }
    // The tail props the body at rest and counter-swings through every bound.
    const beat = go * (0.07 + 0.08 * g),
      lash = still * 0.05 * sin(t * 0.8 + seed * 5)
    bones.tail.rotation.set(
      go * (0.02 + 0.1 * g) + beat * cos(phase * TAU + 0.4) - lean * still,
      lash - twist * 0.2,
      0,
    )
    bones.tail2.rotation.set(
      go * -0.02 + beat * cos(phase * TAU - 0.3),
      lash,
      0,
    )
    bones.tail3.rotation.set(
      go * 0.01 + beat * 1.1 * cos(phase * TAU - 0.9),
      lash * 2 - dead * tilt * 0.13,
      0,
    )
    bones.tail4.rotation.set(
      -go * 0.02 + beat * 1.2 * cos(phase * TAU - 1.5),
      lash * 3 - dead * tilt * 0.13,
      0,
    )
    const hips = { y: y0, z: at.pelvis[2], a: lean }
    for (const l of legs) {
      const pull = q * q * (3 - 2 * q)
      const z =
          l.toe[2] +
          go * (down ? lerp(-0.5, 0.5, s) : lerp(0.5, -0.5, pull)) * sweep,
        y =
          l.toe[1] +
          go *
            (down ? 0 : max(0, hop) * 0.78 + lerp(0.05, 0.07, g) * sin(PI * q))
      // Heel rises through the push-off, trails, then swings level to land.
      const heel =
        go *
          (down
            ? lerp(0.05, 1.05, ramp(0.25, 1, s))
            : lerp(1.05, 0.05, ramp(0.02, 0.8, q))) +
        dead * 0.5
      const root = joint(hips, at.pelvis, l.hip),
        ankle = joint({ y, z, a: -heel }, l.toe, l.ankle)
      const [f1, f2] = solve(root, ankle.y, ankle.z, l.l1, l.l2, 1)
      const r1 = wrapped(f1 - l.d1),
        r2 = wrapped(f2 - l.d2)
      bones['thigh' + l.n].rotation.x = wrapped(r1 - root.a)
      bones['shin' + l.n].rotation.x = wrapped(r2 - r1)
      bones['foot' + l.n].rotation.x = wrapped(-heel - r2)
      // Toes stay flat on the ground until the foot leaves it.
      bones['toe' + l.n].rotation.x =
        go * (down ? heel : heel * (1 - ramp(0, 0.4, q)) - 0.25 * sin(PI * q))
    }
    const tuck = go * (0.35 + 0.25 * g),
      bob = go * 0.14 * cos(phase * TAU + 0.8),
      groom = still * 0.12 * sin(t * 0.9 + seed * 3)
    bones.armL.rotation.set(
      -lean * 0.5 * go + bob + groom + abs(twist) * 0.7 + dead * 0.5,
      0,
      -0.06 - abs(twist) * 0.35,
    )
    bones.foreL.rotation.x = 0.2 * live + tuck + groom * 0.6 + abs(twist) * 0.35
    bones.handL.rotation.x = -0.3 * live - tuck * 0.5 - dead * 0.3
    bones.armR.rotation.set(
      -lean * 0.5 * go + bob - groom * 0.6 + arm + dead * 0.8,
      0,
      0.06 + spread,
    )
    bones.foreR.rotation.x = 0.2 * live + tuck + elbow
    bones.handR.rotation.x =
      -0.25 * live - tuck * 0.4 + elbow * 0.4 - dead * 0.3
    const e = topple(dead)
    frame.rotation.set(0, 0, (tilt * e * PI) / 2)
    frame.position.set(
      tilt * e * 0.7,
      e * 0.215 + sin(PI * min(1, dead / 0.72)) * 0.08,
      0,
    )
  }
}

// One pooled, reusable creature. `begin` clears motion left by its last owner.
export function creature(kind) {
  const m = model(kind)
  if (!m) return
  const root = new T.Group(),
    frame = new T.Group(),
    bones = {}
  root.name = kind
  root.add(frame)
  const list = m.bones.map((b) => {
    const o = (bones[b.name] = new T.Bone()),
      p = b.parent ? m.at[b.parent] : [0, 0, 0]
    o.name = b.name
    o.position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2])
    if (b.parent) bones[b.parent].add(o)
    return o
  })
  frame.add(list[0])
  const skeleton = new T.Skeleton(list, m.inverses),
    bounds = new T.Sphere(new T.Vector3(0, m.tall, 0), m.reach),
    still = new T.Matrix4()
  const skinned = (geometry, material, shadow) => {
    const o = new T.SkinnedMesh(geometry, material)
    o.bind(skeleton, still)
    o.boundingSphere = bounds
    o.castShadow = shadow
    o.receiveShadow = true
    return o
  }
  const close = new T.Group(),
    fur = skinned(m.shells, m.fur, false),
    distant = skinned(m.distant, m.skin, true)
  distant.userData.distant = true
  fur.onBeforeRender = (_r, _s, camera) => {
    const d = eyeAt
      .setFromMatrixPosition(camera.matrixWorld)
      .distanceTo(root.position)
    m.shells.instanceCount = d > 14 ? 0 : d > 9 ? 4 : d > 4.5 || coarse ? 8 : 16
  }
  close.add(skinned(m.near, m.skin, true), fur)
  const lod = new T.LOD()
  lod.addLevel(close, 0, 0)
  lod.addLevel(distant, m.far, 0.08)
  root.add(lod)
  if (kind === 'Kangaroo') {
    root.held = boomerang()
    root.held.name = 'held-boomerang'
    // The fist closes around the middle of one wing; the other points ahead.
    root.held.rotation.set(-0.35, 0.3, PI / 2)
    root.held.position
      .set(0.15, 0, -0.005)
      .applyEuler(root.held.rotation)
      .add(new T.Vector3(0, -0.032, -0.045))
    bones.handR.add(root.held)
  }
  let pose, state
  root.begin = (a) => {
    const seed = abs(sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1
    pose = (kind === 'Hound' ? houndPose : kangarooPose)(m, bones, frame, seed)
    state = {
      t: seed * 40,
      v: a.speed || 0,
      x: a.x,
      z: a.z,
      walk: a.walk || 0,
      metres: 1 / 1.65,
      pitch: 0,
      bank: 0,
      fresh: true,
    }
  }
  root.pose = (a, dt, thrown = false) => {
    const s = state,
      speed = a.speed || 0,
      walk = a.walk || 0
    s.t += dt
    s.v += (speed - s.v) * (1 - exp(-dt * 8))
    // Learn how far one walk radian carries this actor. Gaits then advance by
    // ground covered, so feet stay planted whatever cadence the sim uses.
    const turn = min(3, abs(walk - s.walk)),
      moved = hypot(a.x - s.x, a.z - s.z)
    if (turn > 1e-4 && moved > 1e-4 && moved < 2)
      s.metres += (min(3, max(0.05, moved / turn)) - s.metres) * 0.5
    const cycles = s.fresh
      ? 0
      : moved > 1e-4 && moved < 2 && turn > 1e-4
        ? moved
        : turn * s.metres
    Object.assign(s, { x: a.x, z: a.z, walk })
    const dead = a.dead ? clamp01(a.fall ?? 1) : 0
    const c = cos(a.yaw),
      q = sin(a.yaw),
      span = kind === 'Hound' ? 0.33 : 0.5
    const rise = atan(
        (height(a.x + q * span, a.z - c * span) -
          height(a.x - q * span, a.z + c * span)) /
          (2 * span),
      ),
      slope = atan(
        (height(a.x + c * 0.3, a.z + q * 0.3) -
          height(a.x - c * 0.3, a.z - q * 0.3)) /
          0.6,
      ),
      follow = s.fresh ? 1 : 1 - exp(-dt * 11)
    s.pitch += (rise - s.pitch) * follow
    s.bank +=
      (slope * (kind === 'Hound' ? 1 : 0.45 + 0.55 * dead) - s.bank) * follow
    root.position.set(a.x, height(a.x, a.z), a.z)
    root.rotation.set(s.pitch, -a.yaw, s.bank, 'YXZ')
    if (root.held) root.held.visible = !thrown && !a.dead
    pose({
      v: a.dead ? 0 : s.v,
      t: s.t,
      dt: s.fresh ? 1 : dt,
      cycles,
      dead,
      attack: a.dead ? 0 : clamp01(a.attack || 0),
      thrown,
    })
    s.fresh = false
  }
  return root
}
