import * as T from 'three'
import { height } from './sim.js'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'

// Falls are staged the way a heavy body goes down: hooves and boots stay in
// the snow while the joints above them buckle, the trunk sinks and topples over
// them, then the neck and limbs land last. The resting pose is solved first,
// against the terrain and the real skin, and the motion leads into it. Every
// pose depends only on the age of the fall, so frame rate never changes it.

const { sin, cos, PI, atan2, acos, hypot, min, max, abs, exp } = Math
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1)
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const about = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle)
// Joint rotation: swing out from the body, twist along the limb, then flex.
const joint = (flex, out = 0, twist = 0) =>
  about(Z, out).multiply(about(Y, twist)).multiply(about(X, flex))
const bearing = (y, z) => atan2(-z, -y)
const wrapped = (a) => atan2(sin(a), cos(a))
// Gathers speed until it meets the ground, then gives once and lies still.
const land = (u, power = 2, give = 0.03) =>
  u <= 0
    ? 0
    : u < 1
      ? u ** power
      : u < 1.36
        ? 1 - give * sin(((u - 1) / 0.36) * PI)
        : 1

// Outermost skin points around each bone, kept with their weights so contact
// follows the deformed surface. Shoulder skin counts for both limb and trunk.
export function supports(geometry, list) {
  const { position, skinIndex, skinWeight } = geometry.attributes
  const rays = Array.from({ length: 34 }, (_, i) => {
    const y = 1 - (2 * i + 1) / 34,
      r = Math.sqrt(1 - y * y)
    return [r * cos(i * 2.39996), y, r * sin(i * 2.39996)]
  })
  const best = list.map(() => rays.map(() => ({ far: -Infinity, i: -1 })))
  for (let i = 0; i < position.count; i++)
    for (let k = 0; k < 4; k++) {
      if (skinWeight.getComponent(i, k) < 0.28) continue
      const b = skinIndex.getComponent(i, k),
        at = list[b].at
      const x = position.getX(i) - at[0],
        y = position.getY(i) - at[1],
        z = position.getZ(i) - at[2]
      rays.forEach((r, n) => {
        const far = x * r[0] + y * r[1] + z * r[2]
        if (far > best[b][n].far) best[b][n] = { far, i }
      })
    }
  const point = (i) => {
    const at = vec().fromBufferAttribute(position, i),
      parts = []
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k)
      if (weight < 0.02) continue
      const b = list[skinIndex.getComponent(i, k)]
      parts.push({ bone: b.name, weight, at: at.clone().sub(vec(...b.at)) })
    }
    const sum = parts.reduce((t, v) => t + v.weight, 0)
    for (const v of parts) v.weight /= sum
    return parts
  }
  const found = new Map()
  return Object.fromEntries(
    list.map((bone, b) => [
      bone.name,
      [...new Set(best[b].map((v) => v.i))]
        .filter((i) => i >= 0)
        .map((i) => {
          if (!found.has(i)) found.set(i, point(i))
          return found.get(i)
        }),
    ]),
  )
}

export function collapse(a, bones, frame, { at, skin, seed = 0.5, speed = 0 }) {
  const human = a.hunter,
    size = frame.scale.x,
    root = frame.parent
  // Repeatable per-animal variation.
  let n = 0
  const vary = (lo, hi) => {
    const v = sin((seed + a.x * 0.31 + a.z * 0.17) * 91.7 + ++n * 47.3) * 9173.1
    return lerp(lo, hi, v - Math.floor(v))
  }
  const p = vec(),
    q = new T.Quaternion(),
    w = new T.Quaternion(),
    axis = vec()
  root.updateWorldMatrix(true, true)
  const home = root.getWorldQuaternion(new T.Quaternion())
  const joints = Object.keys(at)
  const start = Object.fromEntries(
    joints.map((k) => [k, bones[k].quaternion.clone()]),
  )
  const lean = frame.quaternion.clone()

  const impact = a.impact || { angle: a.yaw + 1.6, force: 1 }
  const push = impact.angle - a.yaw,
    force = min(1.5, impact.force)
  const lateral = sin(push),
    ahead = cos(push)
  const side =
    abs(lateral) > 0.25 ? Math.sign(lateral) : vary(-1, 1) < 0 ? -1 : 1
  const pace = human ? 0.92 : a.bear ? 1.2 : a.hare ? 0.6 : 1
  const unit = human ? 1 : (at.pelvis[1] * size) / 1.1
  const sink = a.bear ? 0.035 : a.hare ? 0.008 : 0.018

  // Trunk placement, by the world position of one point between the hips and
  // shoulders (or of a person's hips).
  const pivot = bones.pelvis.position.clone()
  if (!human)
    pivot.add(
      vec(...at.chest)
        .sub(vec(...at.pelvis))
        .multiplyScalar(0.5),
    )
  const centre = frame.localToWorld(pivot.clone())
  const origin = centre.clone()
  const place = (rotation, spot) => {
    frame.quaternion.copy(rotation)
    frame.position
      .copy(root.worldToLocal(p.copy(spot)))
      .sub(
        axis.copy(pivot).multiplyScalar(size).applyQuaternion(frame.quaternion),
      )
    frame.updateWorldMatrix(false, true)
  }
  const spare = vec()
  const touch = (parts, out) => {
    out.set(0, 0, 0)
    for (const v of parts)
      out.addScaledVector(
        spare.copy(v.at).applyMatrix4(bones[v.bone].matrixWorld),
        v.weight,
      )
    return out
  }
  const clearance = (list) => {
    let least = Infinity
    for (const k of list)
      for (const v of skin[k]) {
        touch(v, p)
        least = min(least, p.y - height(p.x, p.z))
      }
    return least
  }
  const trunk = human ? ['pelvis', 'chest'] : ['pelvis', 'spine', 'chest']

  // Swing a limb about its root, in the vertical plane it lies in, until its
  // first point rests on the snow. Negative angles lift it clear.
  const pivotAt = vec(),
    radial = vec()
  function rest(bone, chain, lowest, highest, share = 1, depth = sink) {
    const b = bones[bone]
    b.getWorldPosition(pivotAt)
    const tip = skin[chain.at(-1)]
    radial.set(0, 0, 0)
    for (const v of tip) radial.add(touch(v, p))
    radial.divideScalar(tip.length).sub(pivotAt)
    const length = radial.length()
    radial.y = 0
    const flat = radial.length()
    if (flat < length * 0.12) return 0
    radial.divideScalar(flat)
    let angle = highest
    for (const k of chain)
      for (const v of skin[k]) {
        touch(v, p)
        const lever =
          (p.x - pivotAt.x) * radial.x + (p.z - pivotAt.z) * radial.z
        if (lever < length * 0.22) continue
        const give = depth + (k === 'head' && v.antler ? 0.09 : 0)
        angle = min(angle, atan2(p.y - height(p.x, p.z) + give, lever))
      }
    angle = max(-lowest, angle) * share
    if (abs(angle) < 1e-5) return 0
    axis.set(radial.z, 0, -radial.x)
    b.parent.getWorldQuaternion(w)
    q.setFromAxisAngle(axis, angle).multiply(w)
    b.quaternion.premultiply(q).premultiply(w.invert())
    b.updateWorldMatrix(false, true)
    return angle
  }
  if (!human && !skin.head.marked) {
    // Tines slip into the snow. The skull does not.
    for (const v of skin.head) v.antler = a.kind === 'Stag' && v[0].at.y > 0.14
    skin.head.marked = true
  }

  // Lift a limb that is folding under the trunk, always toward the sky side so
  // it cannot flip from one direction to the other.
  function clear(chain, aside, weight) {
    const b = bones[chain[0]]
    b.getWorldPosition(pivotAt)
    const length = size * 0.55
    let angle = 0
    for (const k of chain)
      for (const v of skin[k]) {
        touch(v, p)
        const lever = (p.x - pivotAt.x) * aside.x + (p.z - pivotAt.z) * aside.z
        const depth = height(p.x, p.z) - sink - 0.004 - p.y
        if (depth > 0 && lever > 0)
          angle = max(
            angle,
            atan2(depth, max(lever, length * 0.3)) *
              ramp(0, length * 0.3, lever),
          )
      }
    if (angle < 1e-5) return
    axis.set(-aside.z, 0, aside.x)
    b.parent.getWorldQuaternion(w)
    q.setFromAxisAngle(axis, min(0.7, angle) * weight).multiply(w)
    b.quaternion.premultiply(q).premultiply(w.invert())
    b.updateWorldMatrix(false, true)
  }

  const legs = []
  for (const [k, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    const add = (names, hind) => {
      const foot = names.at(-1),
        [u, v, e] = names.slice(-3).map((name) => at[name])
      const span = (i, j) => hypot(j[1] - i[1], j[2] - i[2]),
        dir = (i, j) => bearing(j[1] - i[1], j[2] - i[2])
      const spot = bones[foot].getWorldPosition(vec()),
        sole = at[foot][1] * size
      legs.push({
        names,
        s,
        hind,
        foot,
        // The joint above the two-bone part: scapula or femur in quadrupeds.
        upper: names.length > 3 ? names[0] : null,
        root: at[names[0]],
        elbow: u,
        l1: span(u, v),
        l2: span(v, e),
        d1: dir(u, v),
        d2: dir(v, e),
        whole: dir(at[names[0]], e),
        parent: human || hind ? 'pelvis' : 'chest',
        spot,
        hover: max(0, spot.y - height(spot.x, spot.z) - sole),
        sole,
        aim: bones[foot].getWorldQuaternion(new T.Quaternion()),
      })
    }
    if (human)
      add(
        ['thigh', 'shin', 'foot'].map((b) => b + k),
        true,
      )
    else {
      add(
        ['thigh', 'gaskin', 'shank', 'foot'].map((b) => b + k),
        true,
      )
      add(
        ['arm', 'fore', 'cannon', 'toe'].map((b) => b + k),
        false,
      )
    }
  }
  const planted = Object.fromEntries(joints.map((k) => [k, new T.Quaternion()]))
  // Keep a foot where it stood while its hip or shoulder moves above it.
  // As the trunk comes down, the foot is pushed out along the snow.
  function plant(l, t, away, raise) {
    const hip = bones[l.parent],
      base = at[l.parent]
    p.copy(l.spot).lerp(l.end, away)
    p.y =
      height(p.x, p.z) +
      lerp(l.sole, l.rise, away) +
      l.hover * (1 - ramp(0, 0.24 * pace, t)) ** 2 +
      raise
    hip.worldToLocal(p)
    p.x -= l.root[0] - base[0]
    p.y -= l.root[1] - base[1]
    p.z -= l.root[2] - base[2]
    const out = max(-1.2, min(1.2, atan2(p.x, max(0.1, -p.y))))
    let y = p.x * -sin(out) + p.y * cos(out),
      z = p.z,
      upper = 0,
      ey = 0,
      ez = 0
    if (l.upper) {
      upper =
        max(-0.6, min(0.6, wrapped(bearing(y, z) - l.whole))) *
        (l.hind ? 0.5 : 0.42)
      const dy = l.elbow[1] - l.root[1],
        dz = l.elbow[2] - l.root[2]
      ey = dy * cos(upper) - dz * sin(upper)
      ez = dy * sin(upper) + dz * cos(upper)
    }
    // Stop short of a fully closed joint, where bone would meet bone.
    y = min(y, ey - (l.l1 + l.l2) * 0.32)
    const far = max(
        (l.l1 + l.l2) * 0.42,
        min((l.l1 + l.l2) * 0.998, hypot(y - ey, z - ez)),
      ),
      line = bearing(y - ey, z - ez),
      bend = !human && l.hind ? -1 : 1
    const f1 =
      line +
      bend *
        acos(
          max(
            -1,
            min(1, (l.l1 ** 2 + far ** 2 - l.l2 ** 2) / (2 * l.l1 * far)),
          ),
        )
    const f2 = bearing(
      -far * cos(line) + l.l1 * cos(f1),
      -far * sin(line) + l.l1 * sin(f1),
    )
    const r1 = wrapped(f1 - l.d1),
      r2 = wrapped(f2 - l.d2)
    const [first, second, third, fourth] = l.names
    if (l.upper) {
      planted[first].copy(joint(upper, out))
      planted[second].copy(joint(r1 - upper))
      planted[third].copy(joint(wrapped(r2 - r1)))
    } else {
      planted[first].copy(joint(r1, out))
      planted[second].copy(joint(wrapped(r2 - r1)))
    }
    // The sole stays flat until the ankle runs out of travel.
    w.copy(home).multiply(frame.quaternion)
    if (l.parent === 'chest')
      w.multiply(bones.pelvis.quaternion)
        .multiply(bones.spine.quaternion)
        .multiply(bones.chest.quaternion)
    else w.multiply(bones.pelvis.quaternion)
    for (const k of l.names.slice(0, -1)) w.multiply(planted[k])
    const flat = planted[l.foot].copy(w.invert()).multiply(l.aim)
    const angle = 2 * acos(min(1, abs(flat.w)))
    if (angle > 0.85) flat.slerp(q.identity(), 1 - 0.85 / angle)
  }

  // ---- The pose it comes to rest in -----------------------------------------
  const rests = Object.fromEntries(joints.map((k) => [k, new T.Quaternion()]))
  const middle = {}
  const limbs = []
  const finish = new T.Quaternion()
  const target = centre.clone()
  const heading = home.clone()
  const shove = vec(sin(impact.angle), 0, -cos(impact.angle))
  const forward = vec(sin(a.yaw), 0, -cos(a.yaw))
  let topple, landing, kneel, dip, neckAt
  // Which way a person tips, in body space.
  const tip = vec()

  if (human) {
    const wide = vary(-0.42, 0.42)
    tip.set(sin(push + wide), 0, -cos(push + wide))
    const back = ramp(0.35, 0.8, tip.z),
      front = ramp(0.35, 0.8, -tip.z),
      flank = 1 - back - front
    const over = abs(tip.x) > 0.12 ? Math.sign(tip.x) : side
    // A pack and a slack shoulder never let anyone lie perfectly flat.
    const twist =
      over *
      (back * -vary(0.5, 0.95) +
        front * vary(0.35, 0.75) +
        flank * vary(-0.42, 0.3))
    finish
      .setFromAxisAngle(vec(tip.z, 0, -tip.x).normalize(), PI / 2)
      .multiply(about(Y, twist))
    rests.pelvis.copy(joint(vary(-0.04, 0.08), 0, vary(-0.1, 0.1)))
    rests.chest.copy(
      joint(
        back * 0.05 - front * 0.04 - flank * vary(0.12, 0.26),
        vary(-0.09, 0.09),
        vary(-0.16, 0.16),
      ),
    )
    rests.head.copy(
      joint(
        back * 0.04 - flank * 0.1,
        0,
        over * (front * -1.2 + back * vary(0.2, 0.6) + flank * 0.1),
      ),
    )
    middle.chest = joint(
      -0.46 * back + 0.13 * front - 0.16 * flank,
      over * flank * 0.24,
      vary(-0.12, 0.12),
    )
    middle.head = joint(-0.34 * back - 0.26 * front - 0.2, 0, over * 0.16)
    const bent = vary(0, 1) < 0.5 ? -1 : 1
    for (const l of legs) {
      const loose = l.s === bent ? vary(0.5, 1) : vary(0.08, 0.3)
      const under = l.s === over ? 1 : 0
      rests[l.names[0]].copy(
        joint(
          back * 0.38 * loose +
            front * (0.02 + 0.16 * loose) +
            flank * (0.2 + 0.52 * loose),
          l.s * (0.1 + 0.2 * loose * (1 - flank)) - flank * l.s * 0.07,
          -l.s * (0.2 + 0.55 * loose * back + 0.24 * front) * (1 - flank * 0.7),
        ),
      )
      rests[l.names[1]].copy(
        joint(-0.1 - loose * (back * 0.72 + front * 0.6 + flank * 0.85)),
      )
      rests[l.names[2]].copy(
        joint(-0.42 - 0.15 * front, 0, -l.s * vary(0.05, 0.28)),
      )
      limbs.push({ l, down: 1.1, up: 0.8 + under * 0.1, from: 0.44, to: 1 })
    }
    for (const [k, s] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const under = s === over
      const raise = vary(0, 1)
      rests['arm' + k].copy(
        joint(
          back * 0.08 +
            front * 0.12 +
            flank * (under ? vary(0.95, 1.35) : vary(0.45, 0.8)),
          s *
            (back * lerp(0.4, 1.12, raise) +
              front * lerp(0.8, 1.9, raise) +
              flank * (under ? 0.22 : 0.02)),
          0,
        ),
      )
      rests['fore' + k].copy(
        joint(
          back * vary(0.2, 0.75) +
            front * vary(0.45, 0.95) +
            flank * vary(0.4, 0.9),
        ),
      )
      middle['arm' + k] = joint(
        0.5 * back + 0.75 * front + 0.35 * flank,
        s * (0.34 + 0.24 * flank),
      )
      middle['fore' + k] = joint(0.65 + 0.15 * front)
      limbs.push({
        names: ['arm' + k, 'fore' + k],
        s,
        down: 1.15,
        up: 1.5,
        from: 0.32,
        to: vary(0.92, 1.04),
      })
    }
    topple = lerp(0.9, 0.98, front) * pace
    landing = lerp(0.66, 0.86, front) * pace
    kneel = front * 0.4 + flank * 0.18
    dip = 0
    neckAt = 1
    target
      .addScaledVector(shove, 0.2 + 0.16 * force)
      .addScaledVector(forward, front * 0.24 - back * 0.1)
  } else {
    // Hit from ahead or while running, the forehand goes first. Hit from
    // behind, the haunches give way and it sits before going over.
    const lead = ahead * 0.75 - speed * 0.13 + vary(-0.55, 0.55)
    dip = (lead > 0.35 ? 0.24 : -0.3) * vary(0.75, 1.1) * (a.bear ? 0.55 : 1)
    const roll = a.bear ? vary(1.4, 1.66) : vary(1.36, 1.62)
    finish.setFromAxisAngle(Z, -side * roll)
    // A slight sideways curve, as the spine follows the ground.
    const curve = side * vary(-0.03, 0.09)
    rests.pelvis.copy(joint(vary(-0.05, 0.05)))
    rests.spine.copy(joint(vary(-0.07, 0.03), 0, curve))
    rests.chest.copy(joint(vary(-0.05, 0.05), 0, curve))
    const reach = vary(0, 1),
      soft = a.bear ? 0.4 : a.hare ? 0.6 : 1
    rests.neck.copy(joint(lerp(-0.72, -0.12, reach) * soft))
    if (bones.nape) rests.nape.copy(joint(lerp(-0.3, 0.16, reach) * soft))
    rests.head.copy(
      joint(
        lerp(0.32, 0.05, reach),
        // Antlers hold a stag's face turned a little to the sky.
        a.kind === 'Stag' ? side * 0.16 : 0,
        0,
      ),
    )
    if (bones.jaw) rests.jaw.copy(joint(-0.06))
    for (const k of ['L', 'R'])
      rests['ear' + k].copy(joint(a.hare ? 0.75 : 0.2))
    rests.tail.copy(joint(a.hare ? 0 : -0.06))
    middle.neck = joint(dip < 0 ? 0.2 : -0.16, 0, -side * 0.12)
    if (bones.nape) middle.nape = joint(dip < 0 ? 0.12 : -0.05, 0, -side * 0.1)
    middle.head = joint(-0.12, 0, -side * 0.08)
    const gather = [vary(-0.16, 0.2), vary(-0.12, 0.2)]
    for (const l of legs) {
      const under = l.s === side,
        g =
          gather[l.hind ? 0 : 1] + (under ? -0.13 : 0.13) * (a.bear ? 1.4 : 1),
        f = vary(0.7, 1.25) * (a.bear ? 0.7 : 1)
      const flex = l.hind
        ? [g + 0.1, -0.24 * f, 0.26 * f, -0.4 * f]
        : [g, 0.3 * f, -0.46 * f, -0.5 * f]
      l.names.forEach((name, i) =>
        rests[name].copy(joint(flex[i], i ? 0 : -l.s * 0.03)),
      )
      limbs.push({
        l,
        down: a.bear ? 0.95 : under ? 0.42 : 0.3,
        up: 0.6,
        from: 0.4,
        to: (under ? 0.88 : 1) + vary(0, 0.12),
      })
    }
    topple = vary(0.8, 0.9) * pace
    landing = 0.55 * pace
    kneel = 0
    neckAt = vary(1, 1.12)
    target
      .addScaledVector(shove, unit * (0.2 + 0.14 * force))
      .addScaledVector(forward, min(0.42, speed * 0.06) * max(0.4, unit))
  }
  const spread = human ? 0.45 : 0.5 * unit
  const slope = vec(
    height(target.x - spread, target.z) - height(target.x + spread, target.z),
    2 * spread,
    height(target.x, target.z - spread) - height(target.x, target.z + spread),
  )
    .normalize()
    .applyQuaternion(heading.invert())
  const settle = new T.Quaternion().setFromUnitVectors(Y, slope)
  const pose = (map) => {
    for (const k of joints) if (k !== 'rifle') bones[k].quaternion.copy(map[k])
  }
  pose(rests)
  finish.premultiply(settle)
  // Belly skin moves with both ends, so level the trunk on skin owned by one.
  const only = (k, other) =>
    skin[k].filter((v) => !v.some((o) => o.bone === other && o.weight > 0.12))
  const front = only('chest', human ? 'pelvis' : 'spine'),
    rear = only('pelvis', human ? 'chest' : 'spine')
  const lowest = (points) =>
    points.reduce((least, v) => {
      touch(v, p)
      return min(least, p.y - height(p.x, p.z))
    }, Infinity)
  for (let i = 0; i < 7; i++) {
    place(finish, target)
    const c = lowest(front),
      h = lowest(rear)
    // Lie along the ground instead of balancing on one hip or shoulder.
    bones.chest.getWorldPosition(radial).sub(bones.pelvis.getWorldPosition(p))
    radial.y = 0
    const length = max(0.12 * size, radial.length()) * (human ? 1.9 : 1)
    radial.normalize()
    q.setFromAxisAngle(
      axis.set(radial.z, 0, -radial.x),
      max(-0.3, min(0.3, atan2(c - h, length))) * 0.8,
    )
    q.premultiply(w.copy(home).invert()).multiply(home)
    finish.premultiply(q)
    place(finish, target)
    target.y -= clearance(trunk) + sink
  }
  place(finish, target)
  const chains = limbs.map((m) => m.names || m.l.names)
  limbs.forEach((m, i) => {
    let angle = 0
    for (let k = 0; k < 6; k++)
      angle += rest(chains[i][0], chains[i], m.up + angle, m.down - angle)
    if (human)
      for (let k = 0; k < 3; k++)
        rest(chains[i][1], chains[i].slice(1), 0.12, 0.12)
  })
  // The neck gives along its whole length until the skull is down.
  const neck = human
    ? ['head']
    : ['neck', 'nape', 'head'].filter((k) => bones[k])
  const bent = neck.map(() => 0)
  for (let k = 0; k < 8; k++)
    neck.forEach((name, i) => {
      const down = human ? 0.65 : [0.6, 0.45, 0.35][i],
        up = human ? 0.4 : 0.6
      bent[i] += rest(
        name,
        neck.slice(i),
        up + bent[i],
        min(human ? 0.14 : [0.09, 0.07, 0.05][i], down - bent[i]),
        neck.length > 1 ? 0.6 : 1,
      )
    })
  for (const k of joints) rests[k].copy(bones[k].quaternion)
  limbs.forEach((m, i) => {
    // Each limb is only ever lifted toward the side it comes to rest on.
    const tip = skin[chains[i].at(-1)]
    m.aside = vec()
    for (const v of tip) m.aside.add(touch(v, p))
    m.aside.divideScalar(tip.length)
    m.aside.sub(bones[chains[i][0]].getWorldPosition(p)).setY(0).normalize()
  })
  for (const l of legs) {
    l.end = bones[l.foot].getWorldPosition(vec())
    l.rise = l.end.y - height(l.end.x, l.end.z)
  }

  // The rifle is let go, and lands flat in clear snow beside the body.
  let gun
  if (human && bones.rifle) {
    const body = []
    for (const k of joints)
      if (k !== 'rifle') for (const v of skin[k]) body.push(touch(v, vec()))
    pose(start)
    place(lean, origin)
    const from = bones.rifle.getWorldPosition(vec()),
      hold = bones.rifle.getWorldQuaternion(new T.Quaternion())
    const flat = vec(0, 0, -1).applyQuaternion(hold),
      compass = atan2(flat.x, -flat.z)
    let best = Infinity
    for (let i = 0; i < 48; i++) {
      const r = 0.3 + 0.22 * (i % 4),
        around = Math.floor(i / 4) * (PI / 6) + 0.2
      for (const turn of [0, 0.45, -0.45, 0.9, -0.9]) {
        const x = from.x + r * cos(around),
          z = from.z + r * sin(around),
          yaw = compass + turn
        const plain = r + abs(turn) * 0.2
        if (plain >= best) continue
        let room = Infinity
        for (let s = -0.8; s <= 0.31; s += 0.12)
          for (const v of body)
            room = min(
              room,
              hypot(v.x - x + s * sin(yaw), v.z - z - s * cos(yaw)),
            )
        const cost = plain + max(0, 0.16 - room) * 40
        if (cost < best) {
          best = cost
          gun = { x, z, yaw }
        }
      }
    }
    const e = 0.4,
      up = vec(
        height(gun.x - e, gun.z) - height(gun.x + e, gun.z),
        2 * e,
        height(gun.x, gun.z - e) - height(gun.x, gun.z + e),
      ).normalize()
    // The sampled heading `s` runs backwards along the barrel.
    const lie = new T.Quaternion()
      .setFromUnitVectors(Y, up)
      .multiply(about(Y, -gun.yaw))
      .multiply(about(Z, side * PI * 0.5))
    let rise = -Infinity
    for (const v of skin.rifle) {
      p.copy(v[0].at).applyQuaternion(lie)
      rise = max(rise, height(gun.x + p.x, gun.z + p.z) - p.y)
    }
    const spot = vec(gun.x, rise - 0.012, gun.z)
    const time = Math.sqrt(max(0.3, from.y - spot.y) / 4.4)
    gun = { from, hold, spot, lie, time }
  }
  pose(start)
  place(lean, origin)
  const loft = clearance(trunk) + sink
  // ---- The fall --------------------------------------------------------------
  const end = 1.55 * pace
  const turning = new T.Quaternion(),
    here = vec(),
    none = new T.Quaternion(),
    mixed = new T.Quaternion()
  const upright = settle.clone().invert().multiply(finish)
  function move(name, t, from, to, power = 1.8, give = 0.03) {
    const b = bones[name].quaternion.copy(start[name])
    if (middle[name]) b.slerp(middle[name], ramp(0, 0.4 * pace, t))
    b.slerp(
      rests[name],
      land((t - from * pace) / ((to - from) * pace), power, give),
    )
  }
  const update = (age) => {
    const t = max(0, age)
    if (t >= end) {
      pose(rests)
      place(finish, target)
    } else {
      const fall = land(t / topple, human ? 2.5 : 2.7, 0.022)
      // Stay over the feet, then go over them with gathering speed.
      turning.copy(settle)
      none.identity()
      turning.slerp(none, 1 - ramp(0, 0.7 * pace, t))
      mixed.identity().slerp(upright, fall)
      if (dip) {
        const lurch = sin(PI * clamp01(t / (0.95 * pace)) ** 0.85)
        turning.multiply(about(X, dip * lurch * (1 - fall * 0.5)))
      }
      turning.multiply(mixed)
      none.identity()
      turning.multiply(none.slerp(lean, 1 - ramp(0, 0.35 * pace, t)))

      for (const k of trunk)
        move(k, t, human ? 0.35 : 0.05, human ? 1 : 0.95, 1.5, 0)
      for (const k of neck) move(k, t, 0.36, neckAt, 2.1, 0.045)
      for (const k of joints)
        if (/ear|tail|jaw/.test(k)) move(k, t, 0.1, 1.1, 1.4, 0)

      // Shoulder skin bears on the snow too. Give the limbs a pose that owes
      // nothing to the previous frame before measuring it.
      for (const names of chains)
        for (const k of names)
          bones[k].quaternion.copy(start[k]).slerp(rests[k], clamp01(fall))

      const slide = 1 - (1 - clamp01(t / (1.05 * pace))) ** 2.2
      const drift = lerp(fall, slide, 0.45)
      here.set(
        lerp(origin.x, target.x, drift),
        lerp(origin.y, target.y, fall),
        lerp(origin.z, target.z, drift),
      )
      place(turning, here)
      // Legs carry less and less of the weight until the body meets the snow.
      const held = kneel * 0.95
      const stage = 0.44 * pace
      const gap =
        kneel && t < stage
          ? lerp(loft, held, land(t / stage, 1.7, 0))
          : kneel
            ? held * (1 - land((t - stage) / (landing - stage), 1.8, 0))
            : loft * (1 - land(t / landing, 1.9, 0))
      const after = (t - landing) / pace
      const press =
        after > 0
          ? 0.024 * unit * exp(-after * 9) * sin(after * 15) * (1 - t / end)
          : 0
      here.y -= clearance(trunk) + sink - max(0, gap) + press
      place(turning, here)

      limbs.forEach((m, i) => {
        const names = chains[i],
          from = m.from * pace,
          to = m.to * pace
        if (m.l) {
          const away = ramp(from * 0.55, lerp(from, to, 0.75), t),
            loose = land((t - from) / (to - from), 1.9, 0.02),
            grip = ramp(0, 0.13 * pace, t)
          let raise = 0
          for (let pass = 0; pass < 3; pass++) {
            plant(m.l, t, away, raise)
            for (const k of names)
              bones[k].quaternion
                .copy(start[k])
                .slerp(planted[k], grip)
                .slerp(rests[k], loose)
            bones[names[0]].updateWorldMatrix(false, true)
            const depth = -sink - clearance(names.slice(-2))
            if (depth <= 0.004) break
            raise += depth * grip
          }
        } else for (const k of names) move(k, t, m.from, m.to, 1.7, 0.035)
        // Loose joints trail the trunk for a moment after it stops.
        const late = t - to
        if (late > 0) {
          const sway =
            0.05 *
            exp((-late / pace) * 7) *
            sin((late / pace) * 19) *
            (1 - t / end)
          bones[names[1]].quaternion.multiply(q.setFromAxisAngle(X, sway))
        }
        bones[names[0]].updateWorldMatrix(false, true)
        const over =
          (m.l ? ramp(0.35, 0.8, fall) : 1) * (1 - ramp(0.8 * end, end, t))
        for (let k = 0; k < 2; k++) clear(names, m.aside, over)
      })
      for (let k = 0; k < 2; k++)
        neck.forEach((name, i) =>
          rest(name, neck.slice(i), 0.8, 0, 1, sink + 0.004),
        )
    }
    if (gun) {
      const u = min(1, t / gun.time)
      p.copy(gun.from).lerp(gun.spot, u)
      p.y = lerp(gun.from.y, gun.spot.y, u * u)
      const hop = (t - gun.time) / 0.2
      if (hop > 0 && hop < 1) p.y += 0.035 * sin(PI * hop)
      q.copy(gun.hold).slerp(gun.lie, u ** 1.3)
      bones.chest.updateWorldMatrix(true, false)
      bones.rifle.position.copy(bones.chest.worldToLocal(p))
      bones.rifle.quaternion
        .copy(bones.chest.getWorldQuaternion(w).invert())
        .multiply(q)
    }
    return t >= end
  }
  update.landing = landing
  return update
}
