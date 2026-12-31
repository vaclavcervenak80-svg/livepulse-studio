import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { collapse, supports } from './ragdoll.js'
import { flask } from './objects.js'
import { bear, bearBones } from './wildlife/bear.js'
import * as T from 'three'
import { prepared } from './prep.js'
import { height } from './sim.js'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'
import { hide } from './wildlife/fur.js'
import { deer, deerBones } from './wildlife/deer.js'
import { hare, hareBones } from './wildlife/hare.js'
import { hunter, hunterBones } from './wildlife/hunter.js'

const { sin, cos, PI, atan2, acos, hypot, min, max, exp, abs } = Math
const coarse = globalThis.matchMedia?.('(pointer:coarse)').matches
const kinds = {
  Stag: {
    bones: deerBones,
    build: (d) => deer(true, d),
    scale: 1,
    grain: 1,
    far: 17,
    tall: 1.2,
    reach: 1.75,
  },
  Doe: {
    bones: deerBones,
    build: (d) => deer(false, d),
    scale: 0.86,
    grain: 1,
    far: 17,
    tall: 0.9,
    reach: 1.45,
  },
  Hare: {
    bones: hareBones,
    build: hare,
    scale: 1.35,
    grain: 0.42,
    far: 10,
    tall: 0.2,
    reach: 0.6,
  },
  Bear: {
    bones: bearBones,
    build: bear,
    scale: 1.13,
    grain: 1.18,
    far: 20,
    tall: 0.85,
    reach: 1.96,
  },
  Human: {
    bones: hunterBones,
    build: (d) => hunter(d, true),
    scale: 1,
    grain: 0.64,
    far: 20,
    tall: 0.95,
    reach: 1.45,
  },
  Hunter: {
    bones: hunterBones,
    build: hunter,
    scale: 1,
    grain: 0.6,
    far: 18,
    tall: 0.95,
    reach: 1.35,
  },
}
const cache = new Map()
function model(kind) {
  if (cache.has(kind)) return cache.get(kind)
  const k = kinds[kind],
    fine = prepared(kind, true) ?? k.build(true),
    near = fine.geometry()
  const m = {
    ...k,
    near,
    shells: fine.geometry(near, kind === 'Hare' ? 0.0025 : 0.0042),
    distant: (prepared(kind, false) ?? k.build(false)).geometry(),
    skin: hide({ scale: k.grain }),
    fur: hide({ scale: k.grain, shells: true }),
    inverses: k.bones.map((b) =>
      new T.Matrix4().makeTranslation(...b.at.map((v) => -v)),
    ),
    at: Object.fromEntries(k.bones.map((b) => [b.name, b.at])),
  }
  m.supports = supports(m.distant, k.bones)
  cache.set(kind, m)
  return m
}
function rig(m) {
  const bones = {},
    list = m.bones.map((b) => {
      const o = (bones[b.name] = new T.Bone()),
        p = b.parent ? m.at[b.parent] : [0, 0, 0]
      o.position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2])
      if (b.parent) bones[b.parent].add(o)
      return o
    })
  return { bones, first: list[0], skeleton: new T.Skeleton(list, m.inverses) }
}

// Limbs are solved in the sagittal plane. Angles are measured from straight down,
// positive toward the head, matching a bone's rotation.x.
const bearing = (y, z) => atan2(-z, -y)
const wrapped = (a) => atan2(sin(a), cos(a))
const joint = (p, a, b, turn = 0) => {
  const y = b[1] - a[1],
    z = b[2] - a[2],
    c = cos(p.a),
    s = sin(p.a)
  return { y: p.y + y * c - z * s, z: p.z + y * s + z * c, a: p.a + turn }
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
function reach(bones, l, root, y, z, bend, follow, toe) {
  const swing = wrapped(bearing(y - root.y, z - root.z) - l.whole),
    upper = swing * follow
  const [a, b, c, d] = l.names
  bones[a].rotation.x = upper - root.a
  const e = joint({ ...root, a: upper }, l.p[0], l.p[1])
  const far = min(
      max(hypot(y - e.y, z - e.z), abs(l.l1 - l.l2) + 0.002),
      (l.l1 + l.l2) * 0.9995,
    ),
    line = bearing(y - e.y, z - e.z)
  const f1 =
    line +
    bend * acos(min(1, (l.l1 ** 2 + far ** 2 - l.l2 ** 2) / (2 * l.l1 * far)))
  const ky = e.y - l.l1 * cos(f1),
    kz = e.z - l.l1 * sin(f1)
  const f2 = bearing(e.y - far * cos(line) - ky, e.z - far * sin(line) - kz)
  const r1 = wrapped(f1 - l.d1),
    r2 = wrapped(f2 - l.d2)
  bones[b].rotation.x = wrapped(r1 - upper)
  bones[c].rotation.x = wrapped(r2 - r1)
  bones[d].rotation.x = wrapped(toe - r2)
}
// Planted feet travel back exactly as fast as the body moves forward.
function step(phase, duty, stride, lift) {
  const p = phase - Math.floor(phase),
    h = (stride * duty) / 2
  if (p < duty) return { z: lerp(-h, h, p / duty), y: 0, air: 0 }
  const q = (p - duty) / (1 - duty),
    s = q * q * (3 - 2 * q)
  return { z: lerp(h, -h, s), y: lift * sin(PI * q ** 0.8), air: sin(PI * q) }
}

function quadruped(a, m, frame, bones, seed) {
  const small = a.hare,
    at = m.at
  const legs = []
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
      s,
      walk: s < 0 ? 0 : 0.5,
      run: s < 0 ? 0 : small ? 0.03 : 0.1,
    })
    legs.push({
      ...limb(
        at,
        ['arm', 'fore', 'cannon', 'toe'].map((b) => b + n),
      ),
      s,
      walk: s < 0 ? 0.25 : 0.75,
      run: s < 0 ? 0.48 : small ? 0.56 : 0.6,
    })
  }
  const u = small ? 0.19 : 1 // hare measurements relative to a deer
  let graze = 0,
    calm = 0,
    alert = 0,
    phase = seed
  return (o) => {
    const { v, t, dt, moved } = o
    const ease = (r) => 1 - exp(-dt * r)
    const g = small ? ramp(1.5, 4.5, v) : ramp(1.6, 5, v),
      go = ramp(0.05, 0.45, v)
    const stride = small ? lerp(0.42, 1.55, g) : lerp(1.2, 3.3, g),
      duty = small ? lerp(0.5, 0.24, g) : lerp(0.64, 0.27, g)
    phase += moved / m.scale / stride
    const wave = (at) => cos((phase - at) * PI * 2)
    const wary = a.angry > 0 || a.watch > 0 || a.panic > 0
    calm = wary || a.speed ? 0 : calm + dt
    const feeding =
      !a.bear && calm > 3 && sin(t * 0.33 + seed * 9) > -0.25 ? 1 : 0
    graze += (feeding - graze) * ease(feeding ? 1.6 : 4)
    alert += ((wary ? 1 : 0) - alert) * ease(7)
    const still = 1 - go,
      breath = sin(t * (small ? 7 : 1.9) + seed * 6)
    const hop = small ? go * (1 - g) : 0
    // Trunk: hindquarters drive, forehand catches, back coils between.
    const coil =
      ((small ? 0.4 : 0.085) * g + hop * 0.2) * (0.72 * wave(0.95) + 0.28)
    const crouch = small ? still * (1 - 0.35 * alert) : 0
    const pitch =
      go * g * (small ? 0.16 : 0.095) * wave(0.24) +
      coil +
      hop * 0.1 * wave(0.2) +
      crouch * 0.6 -
      graze * (small ? 0.14 : 0.03)
    const lift =
      g * (small ? 0.035 * wave(0.92) + 0.012 : 0.05 * wave(0.94) - 0.045) +
      hop * 0.02 * wave(0.9) +
      go * (1 - g) * (small ? 0 : -0.012 + 0.009 * cos(phase * PI * 4)) -
      crouch * 0.05 -
      graze * (small ? 0 : 0.01) +
      breath * 0.0022 * u
    const spine = -coil * 1.35 - crouch * 0.42 + breath * 0.003,
      chest = -coil * 0.3 - crouch * 0.22
    const base = at.pelvis
    bones.pelvis.position.set(0, base[1] + lift, base[2])
    bones.pelvis.rotation.x = pitch
    bones.spine.rotation.x = spine
    bones.chest.rotation.x = chest
    const hips = { y: base[1] + lift, z: base[2], a: pitch }
    const ribs = joint(
      joint(hips, base, at.spine, spine),
      at.spine,
      at.chest,
      chest,
    )
    // Gaze settles on one spot, then drifts to another.
    const glance = (sin(t * 0.41 + seed * 20) + sin(t * 0.23 + seed * 7)) * 0.5
    const look =
      still *
      (1 - alert) *
      (glance > 0 ? ramp(0.1, 0.5, glance) : -ramp(0.1, 0.5, -glance)) *
      (1 - graze * 0.7)
    const level = -(pitch + spine + chest) * 0.85
    const nod = small ? 0 : go * (1 - g) * 0.045 * cos(phase * PI * 4 + 0.7)
    if (small) {
      bones.neck.rotation.x =
        level * 0.5 + still * 0.22 + alert * 0.18 - graze * 0.75 - g * 0.12
      bones.head.rotation.x =
        level * 0.5 - still * 0.18 + graze * 0.3 + 0.012 * sin(t * 23) * still
      bones.neck.rotation.y = look * 0.3
      bones.head.rotation.y = look * 0.45
    } else {
      bones.neck.rotation.x =
        level * 0.4 + nod - g * 0.34 + alert * still * 0.1 - graze * 1.32
      bones.nape.rotation.x =
        level * 0.3 + nod * 0.5 - g * 0.12 + alert * still * 0.05 - graze * 0.86
      bones.head.rotation.x =
        level * 0.3 -
        nod +
        g * 0.42 -
        alert * still * 0.08 +
        graze * (0.92 + 0.05 * sin(t * 5))
      bones.neck.rotation.y = look * 0.28
      bones.nape.rotation.y = look * 0.34
      bones.head.rotation.y = look * 0.4
      bones.head.rotation.z = look * 0.06
      bones.jaw.rotation.x = -graze * 0.07 * max(0, sin(t * 7))
    }
    const flick = (k) =>
      max(0, sin(t * 0.9 + seed * 31 + k) - 0.9) * 10 * sin(t * 26)
    for (const [n, s] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const e = bones['ear' + n],
        back =
          g * (small ? 0.95 : 0.6) + (small ? still * (1 - alert) * 0.35 : 0)
      e.rotation.x = small ? back : back * 0.6
      e.rotation.y = small
        ? 0
        : s * (-alert * 0.4 + back * 0.7) + flick(s) * 0.3
      e.rotation.z = small
        ? -s * alert * 0.08 + flick(s) * 0.12
        : -s * back * 0.35
    }
    if (a.bear) {
      bones.neck.rotation.x *= 0.45
      bones.nape.rotation.x *= 0.45
      bones.jaw.rotation.x = a.angry ? -0.27 : -0.02
      bones.chest.rotation.x +=
        a.swipe > 1.28 ? -0.17 * sin((1.65 - a.swipe) * 8.5) : 0
    }
    bones.tail.rotation.x = small ? 0.2 * g : -1.7 * g - alert * 0.5 * (1 - g)
    bones.tail.rotation.z = small
      ? 0
      : still * max(0, sin(t * 0.7 + seed * 11) - 0.7) * 1.6 * sin(t * 17)

    for (const l of legs) {
      const w = step(
        phase - lerp(small ? l.run : l.walk, l.run, g),
        duty,
        stride,
        small
          ? lerp(0.03, l.hind ? 0.07 : 0.06, g)
          : lerp(l.hind ? 0.085 : 0.12, l.hind ? 0.27 : 0.34, g),
      )
      const home = l.p[3],
        shift = small
          ? 0
          : l.s * (l.hind ? 0.055 : -0.035) * (seed > 0.5 ? 1 : -1)
      let z =
          home[2] +
          go * w.z +
          crouch * (l.hind ? -0.012 : 0.006) +
          still * shift * (1 + graze * 1.6),
        y = home[1] + go * w.y - crouch * (l.hind ? 0.003 : 0),
        toe = -go * w.air * (small ? 0.9 : 1.05)
      const root = joint(
        l.hind ? hips : ribs,
        l.hind ? at.pelvis : at.chest,
        l.p[0],
      )
      reach(bones, l, root, y, z, l.hind ? -1 : 1, l.hind ? 0.5 : 0.42, toe)
    }
    frame.position.set(0, 0, 0)
  }
}

const V = Array.from({ length: 8 }, () => new T.Vector3()),
  Q = Array.from({ length: 5 }, () => new T.Quaternion()),
  euler = new T.Euler()
function biped(a, m, bones, seed) {
  const at = m.at,
    legs = [],
    arms = []
  const vec = (n, from) =>
    new T.Vector3(...at[n]).sub(new T.Vector3(...at[from]))
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    legs.push({
      n,
      s,
      hip: at['thigh' + n],
      knee: at['shin' + n],
      foot: at['foot' + n],
    })
    const upper = vec('fore' + n, 'arm' + n),
      lower = new T.Vector3(s * 0.372, 0.925, -0.02).sub(
        new T.Vector3(...at['fore' + n]),
      )
    arms.push({
      n,
      s,
      root: vec('arm' + n, 'chest'),
      l1: upper.length(),
      l2: lower.length(),
      d1: upper.normalize(),
      d2: lower.normalize(),
      grip:
        s > 0
          ? new T.Vector3(0.05, -0.073, 0.145)
          : new T.Vector3(-0.056, -0.098, -0.168),
      pole: new T.Vector3(s * (s > 0 ? 0.75 : 0.35), -1, 0.25).normalize(),
    })
  }
  let phase = seed,
    aim = 0,
    kick = 0,
    last = a.firedAt,
    started = false
  return ({ v, t, dt, moved }) => {
    const ease = (r) => 1 - exp(-dt * r)
    const want = !a.stun && a.alert > 0.02 && !(a.scared > 0) ? 1 : 0
    aim = started ? aim + (want - aim) * ease(5) : want
    started = true
    if (a.firedAt !== last) kick = 1
    last = a.firedAt
    kick *= exp(-dt * 7)
    const g = ramp(2.2, 4.2, v),
      go = ramp(0.05, 0.5, v),
      still = 1 - go
    const stride = lerp(1.35, 2.35, g),
      duty = lerp(0.62, 0.38, g)
    phase += moved / stride
    const beat = phase * PI * 2,
      breath = sin(t * 1.6 + seed * 5)
    const bend = 0.135 * ramp(0, 0.6, a.stun || 0)
    const lift =
      -bend -
      0.028 -
      g * 0.035 +
      go * 0.018 * cos(beat * 2 + 0.6) -
      aim * 0.022 * still
    const lean = -go * (0.05 + 0.17 * g) - aim * 0.05
    const twist = go * (0.09 + 0.08 * g) * sin(beat)
    const base = at.pelvis
    bones.pelvis.position.set(go * 0.014 * sin(beat), base[1] + lift, 0)
    bones.pelvis.rotation.set(lean * 0.3, twist, 0)
    const yaw = -0.62 * aim - twist * 1.7
    bones.chest.rotation.set(
      lean * 0.7 + breath * 0.006 - kick * 0.05 * -1,
      yaw,
      0,
    )
    const scan =
      (1 - aim) *
      (1 - g) *
      0.55 *
      sin(t * 0.37 + seed * 9) *
      ramp(0.2, 0.7, abs(sin(t * 0.19 + seed * 4)))
    bones.head.rotation.set(
      -lean * 0.8 - aim * 0.3,
      -yaw - twist + scan,
      -aim * 0.14,
    )
    const hips = { y: base[1] + lift, z: 0, a: lean * 0.3 }
    for (const l of legs) {
      const w = step(
        phase + (l.s > 0 ? 0.5 : 0),
        duty,
        stride,
        lerp(0.11, 0.24, g),
      )
      const stance = still * (l.s < 0 ? -0.11 - 0.09 * aim : 0.09 + 0.07 * aim)
      const y =
          l.foot[1] + go * (w.y + (w.z > 0 ? 0.05 * ramp(0.15, 0.4, w.z) : 0)),
        z = l.foot[2] + go * w.z + stance
      const root = joint(hips, base, l.hip),
        l1 = hypot(l.hip[1] - l.knee[1], l.hip[2] - l.knee[2]),
        l2 = hypot(l.knee[1] - l.foot[1], l.knee[2] - l.foot[2])
      const far = min(hypot(y - root.y, z - root.z), (l1 + l2) * 0.9995),
        line = bearing(y - root.y, z - root.z)
      const f1 =
        line + acos(min(1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far)))
      const ky = root.y - l1 * cos(f1),
        kz = root.z - l1 * sin(f1)
      const f2 = bearing(
        root.y - far * cos(line) - ky,
        root.z - far * sin(line) - kz,
      )
      const r1 = f1 - bearing(l.knee[1] - l.hip[1], l.knee[2] - l.hip[2]),
        r2 = f2 - bearing(l.foot[1] - l.knee[1], l.foot[2] - l.knee[2])
      bones['thigh' + l.n].rotation.set(r1 - hips.a, -twist, 0)
      bones['shin' + l.n].rotation.x = r2 - r1
      const roll =
        go *
        (w.air
          ? -(0.35 + 0.6 * g) * w.air + 0.2 * ramp(-0.1, -0.4, w.z)
          : w.z > 0
            ? -0.45 * ramp(0.12, 0.42, w.z)
            : 0.16 * ramp(-0.2, -0.4, w.z))
      bones['foot' + l.n].rotation.set(
        roll - r2,
        stance ? -l.s * 0.18 * still : 0,
        0,
      )
    }
    if (a.player) {
      bones.chest.rotation.x -= a.bite * 0.38
      for (const l of arms) {
        bones['arm' + l.n].rotation.set(
          0.8 * l.s * go * sin(beat) + 0.12 + a.bite,
          0,
          l.s * (-0.18 + 0.1 * go),
        )
        bones['fore' + l.n].rotation.x = 0.3 + 0.81 * go
      }
      return
    }
    if (a.sled) {
      bones.pelvis.position.y = 0.86
      for (const n of ['L', 'R']) {
        bones['thigh' + n].rotation.x = 1.27
        bones['shin' + n].rotation.x = -1.37
        bones['foot' + n].rotation.x = 0.1
      }
    }
    // Rifle in the walker's frame: carried across the body, or shouldered.
    const chest = V[0].set(0, at.chest[1] + lift, 0)
    const spot = V[1].set(
      lerp(0.17, 0.068, aim),
      lerp(1.1, 1.56, aim) + lift + breath * 0.003 + go * 0.012 * cos(beat * 2),
      lerp(-0.235, -0.4, aim) + kick * 0.06,
    )
    Q[0].setFromEuler(
      euler.set(
        lerp(0.42, -0.045, aim) + kick * 0.13,
        lerp(0.98 + g * 0.1, 0, aim),
        lerp(0.2, 0, aim),
        'YXZ',
      ),
    )
    Q[1].copy(bones.pelvis.quaternion).multiply(bones.chest.quaternion).invert()
    spot.sub(chest).applyQuaternion(Q[1])
    const hold = Q[2].copy(Q[1]).multiply(Q[0])
    bones.rifle.position.copy(spot)
    bones.rifle.quaternion.copy(hold)
    if (a.sip) bones.head.rotation.x += 0.16 * a.sip
    for (const l of arms) {
      const wrist = V[2].copy(l.grip).applyQuaternion(hold).add(spot),
        line = V[3]
      if (l.s < 0 && a.flask) {
        const grasp = V[6]
          .set(-0.3, 0.97, -0.15)
          .lerp(V[5].set(-0.047, 1.52, -0.28), a.sip)
        wrist.copy(grasp.sub(chest).applyQuaternion(Q[1]))
        bones.bottle.position.copy(wrist)
        bones.bottle.quaternion
          .setFromEuler(euler.set(0.26 + a.sip * 1.73, 0, -0.08))
          .premultiply(Q[1])
      }
      line.copy(wrist).sub(l.root)
      const far = min(line.length(), (l.l1 + l.l2) * 0.999)
      line.normalize()
      const pole = V[4].copy(l.pole).applyQuaternion(Q[1])
      pole.addScaledVector(line, -pole.dot(line)).normalize()
      const c = clamp01((l.l1 ** 2 + far ** 2 - l.l2 ** 2) / (2 * l.l1 * far))
      const upper = V[5]
        .copy(line)
        .multiplyScalar(c)
        .addScaledVector(pole, Math.sqrt(1 - c * c))
      const lower = V[6]
        .copy(line)
        .multiplyScalar(far)
        .addScaledVector(upper, -l.l1)
        .normalize()
      Q[3].setFromUnitVectors(l.d1, upper)
      Q[4].setFromUnitVectors(l.d2, lower)
      bones['arm' + l.n].quaternion.copy(Q[3])
      bones['fore' + l.n].quaternion.copy(Q[3]).invert().multiply(Q[4])
    }
  }
}

const eyeAt = new T.Vector3()
// The automatic rifle has a dark receiver, curved magazine and gas tube.
// Mount them on the existing rifle joint so aim, recoil and falls still agree.
let rifleKit
function automaticKit() {
  if (!rifleKit) {
    const steel = new T.MeshStandardMaterial({
      color: 0x343638,
      roughness: 0.41,
      metalness: 0.42,
    })
    rifleKit = new T.Group()
    const add = (geometry, y, z, tilt = 0) => {
      const mesh = new T.Mesh(geometry, steel)
      mesh.position.set(0, y, z)
      mesh.rotation.x = tilt
      rifleKit.add(mesh)
    }
    add(new T.BoxGeometry(0.061, 0.084, 0.26), 0.01, -0.11)
    add(new T.BoxGeometry(0.043, 0.035, 0.26), 0.056, -0.31)
    add(new T.BoxGeometry(0.023, 0.075, 0.028), 0.068, -0.48)
    add(new T.BoxGeometry(0.043, 0.119, 0.059), -0.069, 0.027, -0.32)
    const profile = new T.Shape()
    profile.moveTo(-0.043, 0)
    profile.quadraticCurveTo(-0.039, -0.104, 0.046, -0.22)
    profile.lineTo(0.12, -0.18)
    profile.quadraticCurveTo(0.05, -0.096, 0.048, 0)
    const mag = new T.ExtrudeGeometry(profile, {
      depth: 0.04,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      bevelSegments: 2,
    })
    mag.translate(0, 0, -0.02).rotateY(Math.PI / 2)
    add(mag, -0.019, -0.131)
    const pieces = rifleKit.children.map((mesh) => {
      mesh.updateMatrix()
      const geo = mesh.geometry
      return (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(mesh.matrix)
    })
    rifleKit = new T.Mesh(mergeGeometries(pieces), steel)
  }
  return rifleKit.clone()
}

export function animal(a) {
  const m = model(a.kind)
  const root = new T.Group(),
    frame = new T.Group(),
    { bones, first, skeleton } = rig(m)
  // Only hunter clothing needs independent wetness for each character.
  const wetness = { value: 0 }
  const skin = a.hunter ? hide({ scale: m.grain, wetness }) : m.skin
  if (a.hunter)
    root.markPoint = (point) => {
      bones.chest.localToWorld(point.set(0.055, 0.1, -0.17))
      point.y = Math.max(point.y, height(point.x, point.z) + 0.21)
      return point
    }
  root.dispose = () => {
    if (a.hunter) skin.dispose()
    skeleton.dispose()
  }
  root.add(frame)
  frame.add(first)
  frame.scale.setScalar(m.scale)
  const bounds = new T.Sphere(new T.Vector3(0, m.tall, 0), m.reach),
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
    fur = skinned(m.shells, m.fur, false)
  // Draw hair layers only where individual strands can be seen.
  fur.onBeforeRender = (_r, _s, camera) => {
    const d = eyeAt
      .setFromMatrixPosition(camera.matrixWorld)
      .distanceTo(root.position)
    m.shells.instanceCount = Math.min(
      root.furLimit ?? 16,
      d > 15 ? 0 : d > 11 ? 4 : d > 5.5 || coarse ? 8 : 16,
    )
  }
  close.add(skinned(m.near, skin, true), fur)
  const lod = new T.LOD()
  lod.addLevel(close, 0, 0)
  lod.addLevel(skinned(m.distant, skin, true), m.far, 0.08)
  root.add(lod)
  root.detail = (quality, distance) => {
    // Keep the player and close encounters detailed even amid a crowd.
    lod.levels[1].distance = m.far * (a.player ? 1 : quality.lod)
    root.furLimit = a.player || distance < 3.5 ? 16 : quality.fur
  }

  const seed = abs(sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1
  const pose =
    a.hunter || a.player
      ? biped(a, m, bones, seed)
      : quadruped(a, m, frame, bones, seed)
  if (a.hunter) {
    root.autoKit = automaticKit()
    root.autoKit.visible = false
    bones.rifle.add(root.autoKit)
    if (a.flask) {
      bones.bottle = flask()
      bones.chest.add(bones.bottle)
      bones.bottle.scale.setScalar(1.12)
    }
    // Render a displaced second silhouette from the live skinned legs only.
    const lens = new T.MeshBasicMaterial({
      color: 0xffc375,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
    const wobble = { value: 0 }
    lens.onBeforeCompile = (s) => {
      s.uniforms.wobble = wobble
      s.vertexShader =
        'uniform float wobble;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\ngl_Position.x+=wobble*projectionMatrix[0][0];',
        )
      s.vertexShader =
        'varying float level;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nlevel=position.y;',
        )
      s.fragmentShader =
        'varying float level;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          'diffuseColor.a*=1.-smoothstep(.7,.98,level);\n#include <opaque_fragment>',
        )
    }
    const ghost = (root.goggles = skinned(m.distant, lens, false))
    ghost.visible = false
    ghost.userData.wobble = wobble
    root.add(ghost)
    const dispose = root.dispose
    root.dispose = () => {
      dispose()
      lens.dispose()
    }
  }
  const paces = a.hare ? 3.4 : 1.65
  let physics,
    settled = false,
    v = a.speed,
    clock,
    walked = a.walk,
    pitch = 0,
    bank = 0
  root.updatePose = (y, t, progress = 0) => {
    if (root.autoKit) {
      root.autoKit.visible = !!a.automatic && !a.rifleTaken
      if (a.rifleTaken) bones.rifle.scale.setScalar(0.0001)
    }
    if (bones.bottle) bones.bottle.visible = !!a.flask
    if (root.goggles?.visible)
      root.goggles.userData.wobble.value = 0.22 + 0.088 * sin(t * 5.1)
    wetness.value = a.marked ? 1 : ramp(0.26, 0.84, progress)
    if (physics) {
      if (!settled) {
        settled = physics(t - (a.downAt ?? -Infinity))
        bones.chest.getWorldPosition(root.contact)
      }
      return
    }
    const first = clock === undefined || t < clock,
      dt = first ? 0 : min(0.1, t - clock)
    clock = t
    v = first ? a.speed : v + (a.speed - v) * (1 - exp(-dt * 7))
    const moved = min(1.2, (a.walk - walked) / paces)
    walked = a.walk
    root.position.set(a.x, y, a.z)
    // Rest on the local slope, expressed in the direction the body faces.
    const s = sin(a.yaw),
      c = cos(a.yaw),
      span = a.hare ? 0.25 : 0.55
    const rise =
      (height(a.x + s * span, a.z - c * span) -
        height(a.x - s * span, a.z + c * span)) /
      (2 * span)
    const tilt =
      (height(a.x + c * 0.4, a.z + s * 0.4) -
        height(a.x - c * 0.4, a.z - s * 0.4)) /
      0.8
    const follow = first ? 1 : 1 - exp(-dt * 10)
    pitch += (Math.atan(rise) - pitch) * follow
    bank += (Math.atan(tilt) - bank) * follow
    root.rotation.set(
      a.hunter || a.player ? 0 : pitch,
      -a.yaw,
      a.hunter || a.player ? 0 : bank,
      'YXZ',
    )
    if (a.dead && !a.player) {
      if (first) pose({ v, t, dt: 0, moved: 0 })
      physics = collapse(a, bones, frame, {
        at: m.at,
        skin: m.supports,
        seed,
        speed: v,
      })
      settled = physics(t - (a.downAt ?? -Infinity))
      root.landing = physics.landing
      root.contact = bones.chest.getWorldPosition(new T.Vector3())
      return
    }
    if (a.hunter) {
      // Recoil interrupts aim and rocks the hunter back on their heels.
      const flinch = ramp(0, 0.6, a.stun || 0)
      frame.rotation.set(0.19 * flinch, 0, 0.095 * flinch)
      frame.position.set(0, 0, 0)
    }
    pose({ v, t, dt, moved })
    if (a.impact) {
      const age = t - a.impact.time
      const hit =
        age < 0.41
          ? Math.sin(age * 7.66) * Math.exp(-age * 4) * a.impact.force
          : 0
      const side = sin(a.impact.angle - a.yaw)
      frame.position.x = hit * 0.23 * side
      frame.position.z = -hit * 0.2 * cos(a.impact.angle - a.yaw)
      bones.chest.rotation.z -= side * hit * 0.31
      bones.head.rotation.y += side * hit * 0.48
      bones.head.rotation.x += hit * 0.33
    }
  }
  return root
}
