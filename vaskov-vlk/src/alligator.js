import { bakedParts } from './geometry-file.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height, angle, clamp, direction } from './sim.js'
import { winterLight } from './atmosphere.js'
const { sin, cos, PI, abs, min, max, hypot, exp, sign } = Math
const ease = T.MathUtils.smoothstep

// Bind pose: snout toward -Z, feet on zero. Name, parent, joint.
const joints = [
  ['pelvis', null, [0, 0.29, 0.55]],
  ['chest', 'pelvis', [0, 0.29, -0.1]],
  ['neck', 'chest', [0, 0.27, -0.55]],
  ['head', 'neck', [0, 0.27, -0.82]],
  ['jaw', 'head', [0, 0.215, -0.9]],
  ['eyes', 'head', [0, 0.395, -1.09]],
]
const tail = [0.85, 1.1, 1.35, 1.6, 1.85, 2.1, 2.35]
tail.forEach((z, i) =>
  joints.push(['tail' + i, i ? 'tail' + (i - 1) : 'pelvis', [0, 0.25, z]]),
)
const legs = [
  { id: 'fl', side: -1, front: true, phase: PI },
  { id: 'fr', side: 1, front: true, phase: 0 },
  { id: 'bl', side: -1, front: false, phase: 0 },
  { id: 'br', side: 1, front: false, phase: PI },
]
for (const l of legs) {
  const at = (x, y, z) => [x * l.side, y, z]
  l.path = l.front
    ? [at(0.23, 0.29, -0.4), at(0.45, 0.25, -0.32), at(0.47, 0.055, -0.43)]
    : [at(0.25, 0.3, 0.6), at(0.5, 0.27, 0.42), at(0.52, 0.055, 0.63)]
  joints.push(
    [l.id + 'Hip', l.front ? 'chest' : 'pelvis', l.path[0]],
    [l.id + 'Knee', l.id + 'Hip', l.path[1]],
    [l.id + 'Foot', l.id + 'Knee', l.path[2]],
  )
}
export const gatorBones = joints.map((j) => j[0])
const bone = (name) => gatorBones.indexOf(name)

const seams = [
  [-0.82, 'head', 'neck', 0.09],
  [-0.55, 'neck', 'chest', 0.14],
  [-0.1, 'chest', 'pelvis', 0.27],
  ...tail.map((z, i) => [z, i ? 'tail' + (i - 1) : 'pelvis', 'tail' + i, 0.12]),
].map(([z, a, b, h]) => [z, bone(a), bone(b), h])
// Blend across each spinal joint so armour and skin bend together.
function spine(x, y, z) {
  for (const [at, front, back, h] of seams)
    if (z < at + h) return [front, back, ease(z, at - h, at + h)]
  return [bone('tail6'), 0, 0]
}
const rigid = (name) => () => [bone(name), 0, 0]

const c = new T.Color(),
  tone = (hex) => new T.Color(hex)
const back = tone(0x262d1d),
  flank = tone(0x55603a),
  band = tone(0x8b8a56),
  belly = tone(0xc6bd8e),
  flesh = tone(0xc98878),
  throat = tone(0x7c3535),
  ivory = tone(0xf0e5c3),
  claw = tone(0x1b1a16),
  pupil = tone(0x050504),
  // Slightly over-bright irises catch torch and moonlight.
  gold = tone(0xe0a51f).multiplyScalar(1.7)
const plain = (color) => () => c.copy(color)

function finish(geo, weights, color, skin = 1) {
  geo.deleteAttribute('uv')
  const p = geo.attributes.position,
    n = p.count
  const colors = new Float32Array(n * 3),
    index = new Uint16Array(n * 4),
    weight = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)],
      [a, b, t] = weights(...v, i)
    index.set([a, b], i * 4)
    weight.set([1 - t, t], i * 4)
    color(...v, i).toArray(colors, i * 3)
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.setAttribute('skinIndex', new T.BufferAttribute(index, 4))
  geo.setAttribute('skinWeight', new T.BufferAttribute(weight, 4))
  geo.setAttribute(
    'scaly',
    new T.BufferAttribute(new Float32Array(n).fill(skin), 1),
  )
  return geo
}
// Join closed rings, capped at both ends, winding outward along the path.
function skin(rows) {
  const across = rows[0].length,
    position = rows.flat(2),
    index = []
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < across; j++) {
      const a = i * across + j,
        b = i * across + ((j + 1) % across)
      index.push(a, b, a + across, b, b + across, a + across)
    }
  for (const [row, flip] of [
    [0, true],
    [rows.length - 1, false],
  ]) {
    const k = position.length / 3,
      start = row * across
    for (let q = 0; q < 3; q++)
      position.push(rows[row].reduce((s, v) => s + v[q], 0) / across)
    for (let j = 0; j < across; j++) {
      const a = start + j,
        b = start + ((j + 1) % across)
      index.push(...(flip ? [k, b, a] : [k, a, b]))
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

// z, half width, top, bottom, and how square the underside is.
const trunk = [
  [-1.8, 0.05, 0.285, 0.248, 0.7],
  [-1.77, 0.108, 0.305, 0.238, 0.4],
  [-1.68, 0.17, 0.32, 0.235, 0.3],
  [-1.52, 0.176, 0.308, 0.235, 0.3],
  [-1.34, 0.178, 0.315, 0.235, 0.3],
  [-1.2, 0.195, 0.345, 0.235, 0.3],
  [-1.07, 0.225, 0.392, 0.23, 0.3],
  [-0.95, 0.246, 0.4, 0.215, 0.35],
  [-0.84, 0.245, 0.382, 0.165, 0.6],
  [-0.68, 0.235, 0.368, 0.135, 0.8],
  [-0.45, 0.285, 0.41, 0.118, 0.8],
  [-0.12, 0.36, 0.465, 0.105, 0.75],
  [0.25, 0.385, 0.485, 0.1, 0.75],
  [0.58, 0.345, 0.465, 0.11, 0.8],
  [0.85, 0.26, 0.42, 0.125, 0.9],
  [1.12, 0.195, 0.38, 0.125, 0.9],
  [1.45, 0.142, 0.335, 0.12, 0.9],
  [1.8, 0.098, 0.29, 0.12, 0.9],
  [2.15, 0.062, 0.24, 0.12, 0.9],
  [2.45, 0.032, 0.2, 0.125, 0.9],
  [2.66, 0.008, 0.165, 0.14, 0.9],
]
const mandible = [
  [-1.755, 0.045, 0.232, 0.205, 0.7],
  [-1.73, 0.095, 0.233, 0.185, 0.8],
  [-1.64, 0.15, 0.233, 0.168, 0.8],
  [-1.45, 0.156, 0.233, 0.16, 0.8],
  [-1.25, 0.163, 0.233, 0.152, 0.8],
  [-1.05, 0.195, 0.23, 0.14, 0.8],
  [-0.9, 0.215, 0.225, 0.135, 0.8],
  [-0.8, 0.18, 0.21, 0.145, 0.8],
]
function sample(profile, z) {
  let i = 1
  while (i < profile.length - 1 && profile[i][0] < z) i++
  const p = profile[i - 1],
    q = profile[i],
    t = clamp((z - p[0]) / (q[0] - p[0]), 0, 1)
  const before = profile[i - 2] || p,
    after = profile[i + 1] || q
  return p.map((v, k) => {
    if (!k) return z
    // Finite-difference tangents respect the uneven section spacing.
    const run = q[0] - p[0],
      m = ((q[k] - before[k]) / (q[0] - before[0])) * run,
      n = ((after[k] - v) / (after[0] - p[0])) * run
    const u = t * t,
      w = u * t
    return max(
      0.004,
      (2 * w - 3 * u + 1) * v +
        (w - 2 * u + t) * m +
        (3 * u - 2 * w) * q[k] +
        (w - u) * n,
    )
  })
}
function loft(profile, step, across, squareTop) {
  const first = profile[0][0],
    last = profile.at(-1)[0],
    n = Math.ceil((last - first) / step),
    rows = []
  for (let i = 0; i <= n; i++) {
    const z = first + ((last - first) * i) / n,
      [, w, top, bottom, square] = sample(profile, z),
      mid = bottom + (top - bottom) * (squareTop ? 0.62 : 0.4)
    rows.push(
      Array.from({ length: across }, (_, j) => {
        const a = (j / across) * PI * 2,
          s = sin(a),
          co = cos(a)
        const power = s < 0 ? square : squareTop ? 0.3 : 0.82
        const y =
          mid + sign(s) * abs(s) ** power * (s > 0 ? top - mid : mid - bottom)
        return [w * sign(co) * abs(co) ** 0.82, y, z]
      }),
    )
  }
  return skin(rows)
}
function backAt(across, z) {
  const [, w, top, bottom] = sample(trunk, z),
    mid = bottom + (top - bottom) * 0.4,
    co = min(1, across) ** (1 / 0.82)
  return [across * w, mid + (top - mid) * Math.sqrt(1 - co * co) ** 0.82]
}
function hide(x, y, z) {
  const [, w, top, bottom] = sample(trunk, clamp(z, -1.8, 2.66)),
    up = (y - bottom) / (top - bottom)
  if (z < -0.88 && y < bottom + 0.012 && abs(x) < w * 0.93)
    return c.copy(flesh).lerp(throat, ease(z, -1.35, -0.9))
  c.copy(belly).lerp(flank, ease(up, 0.08, 0.38))
  c.lerp(back, ease(up, 0.45, 0.86))
  const stripe = sin(z * 11.5 + sin(x * 9) * 0.7)
  if (z > -0.6)
    c.lerp(
      band,
      ease(stripe, 0.55, 0.95) * 0.55 * ease(up, 0.15, 0.4) * (1.1 - up * 0.75),
    )
  return c.multiplyScalar(0.92 + 0.12 * sin(x * 31 + z * 23) * sin(y * 37))
}

export function gatorGeometry() {
  const parts = [],
    add = (...args) => parts.push(finish(...args))
  const ball = (x, y, z, a, b, d, n = 10) =>
    new T.SphereGeometry(1, n, Math.ceil(n * 0.7))
      .scale(a, b, d)
      .translate(x, y, z)
  // Open cones: height along +Y, moved to stand on their base.
  const spike = (r, h, sides = 5) =>
    new T.ConeGeometry(r, h, sides, 1, true).translate(0, h / 2, 0)

  add(loft(trunk, 0.062, 26), spine, hide)
  add(loft(mandible, 0.062, 20, true), rigid('jaw'), (x, y, z) => {
    const [, w, top] = sample(mandible, clamp(z, -1.755, -0.8))
    if (y > top - 0.008 && abs(x) < w * 0.92)
      return c.copy(flesh).lerp(throat, ease(z, -1.4, -0.95))
    return c.copy(belly).lerp(flank, ease(y, 0.165, 0.225) * 0.9)
  })
  add(
    ball(0, 0.226, -1.27, 0.082, 0.022, 0.31, 12),
    rigid('jaw'),
    plain(throat),
    0,
  )

  for (const s of [-1, 1]) {
    // Interlocking teeth: upper outside the lower lip, lower inside the upper.
    for (let i = 0; i < 15; i++) {
      const z = -1.735 + i * 0.05,
        big = [2, 3, 8, 9].includes(i) ? 1.55 : 0.85 + 0.2 * sin(i * 2.1)
      const upper = sample(trunk, z),
        lower = sample(mandible, z + 0.02)
      add(
        spike(0.0098 * big, 0.037 * big)
          .rotateX(PI)
          .translate(s * (upper[1] - 0.009), 0.245, z),
        rigid('head'),
        plain(ivory),
        0,
      )
      add(
        spike(0.009, 0.034 * (i % 4 === 1 ? 1.5 : 1)).translate(
          s * (lower[1] - 0.02),
          0.228,
          z + 0.022,
        ),
        rigid('jaw'),
        plain(ivory),
        0,
      )
    }
    add(
      ball(s * 0.106, 0.376, -1.06, 0.066, 0.056, 0.105),
      rigid('head'),
      plain(back),
    )
    add(
      ball(s * 0.134, 0.395, -1.09, 0.032, 0.029, 0.036, 14),
      rigid('eyes'),
      plain(gold),
      0,
    )
    add(
      ball(s * 0.16, 0.396, -1.1, 0.0085, 0.024, 0.007, 8),
      rigid('eyes'),
      plain(pupil),
      0,
    )
    // A heavy brow shades the eye.
    add(
      ball(s * 0.12, 0.418, -1.065, 0.047, 0.018, 0.082),
      rigid('head'),
      plain(back),
    )
    add(
      ball(s * 0.046, 0.318, -1.7, 0.036, 0.02, 0.042),
      rigid('head'),
      plain(back),
    )
    add(
      ball(s * 0.05, 0.334, -1.708, 0.012, 0.007, 0.019, 8),
      rigid('head'),
      plain(pupil),
      0,
    )

    // Keeled armour in staggered rows, rising into the paired tail crest.
    const plate = (across, z, wide, tall, long) => {
      const [x, y] = backAt(across, z)
      add(
        spike(1, 1, 4)
          .rotateY(PI / 4)
          .scale(wide, tall, long)
          .rotateZ(-s * across * 0.75)
          .translate(s * x, y - 0.009, z),
        spine,
        (_x, py) =>
          c.copy(back).lerp(flank, ease(py, y + tall * 0.2, y + tall) * 0.75),
      )
    }
    for (let i = 0; i < 15; i++) {
      const z = -0.52 + i * 0.108
      plate(0.15, z, 0.052, 0.042, 0.07)
      plate(0.44, z + 0.045, 0.05, 0.036, 0.065)
      plate(0.72, z, 0.042, 0.026, 0.056)
    }
    for (let i = 0; i < 8; i++)
      plate(0.42, 1.08 + i * 0.095, 0.022, 0.066 + i * 0.003, 0.068)
    if (s > 0)
      for (let i = 0; i < 9; i++)
        plate(0, 1.82 + i * 0.09, 0.017, 0.1 - i * 0.007, 0.064)
    plate(0.35, -0.66, 0.045, 0.045, 0.06)
  }

  for (const l of legs) {
    const names = ['Hip', 'Knee', 'Foot'].map((n) => bone(l.id + n))
    const curve = new T.CatmullRomCurve3(
        // Start well inside the trunk so a raised shoulder never shows its end.
        l.path.map(([x, y, z], i) => new T.Vector3(i ? x : x * 0.35, y, z)),
      ),
      ref = new T.Vector3(0, 0, 1),
      rows = []
    const n = 13,
      across = 10
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        p = curve.getPoint(t),
        d = curve.getTangent(t),
        u = ref.clone().cross(d).normalize(),
        v = d.clone().cross(u)
      const r =
        (l.front ? 0.082 : 0.112) * (1 - 0.56 * ease(t, 0, 0.85)) +
        0.012 * sin(t * PI * 3)
      rows.push(
        Array.from({ length: across }, (_, j) => {
          const a = (j / across) * PI * 2
          return p
            .clone()
            .addScaledVector(u, cos(a) * r)
            .addScaledVector(v, sin(a) * r * 1.15)
            .toArray()
        }),
      )
    }
    const along = (i) =>
      i < (n + 1) * across ? Math.floor(i / across) / n : i % 2
    add(
      skin(rows),
      (x, y, z, i) => {
        const t = i === (n + 1) * across ? 0 : along(i)
        return t < 0.75
          ? [names[0], names[1], ease(t, 0.36, 0.64)]
          : [names[1], names[2], ease(t, 0.86, 1)]
      },
      (x, y, z) =>
        c
          .copy(belly)
          .lerp(flank, ease(y, 0.05, 0.2))
          .lerp(back, ease(y, 0.24, 0.36) * 0.35),
    )
    const [fx, , fz] = l.path[2],
      foot = rigid(l.id + 'Foot')
    add(
      ball(fx, 0.034, fz - 0.045, 0.066, 0.03, l.front ? 0.085 : 0.115),
      foot,
      plain(flank),
    )
    const toes = l.front ? 5 : 4
    for (let i = 0; i < toes; i++) {
      const a = (i / (toes - 1) - 0.5) * 1.35 + l.side * 0.16,
        reach = (l.front ? 0.12 : 0.155) - abs(i - (toes - 1) / 2) * 0.012
      const x = fx + sin(a) * reach,
        z = fz - 0.03 - cos(a) * reach
      add(
        new T.SphereGeometry(1, 7, 5)
          .scale(0.018, 0.017, 0.062)
          .rotateY(-a)
          .translate(x, 0.022, z),
        foot,
        plain(flank),
      )
      add(
        spike(0.0095, 0.045, 5)
          .rotateX(-PI / 2 - 0.2)
          .rotateY(-a)
          .translate(x + sin(a) * 0.052, 0.022, z - cos(a) * 0.052),
        foot,
        plain(claw),
        0,
      )
    }
  }
  const geo = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  return geo
}

function gatorMaterial() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 })
  m.name = 'alligator'
  m.customProgramCacheKey = () => 'alligator'
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute float scaly;varying float vScaly;varying vec3 vRest;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRest=position;vScaly=scaly;',
      )
    s.fragmentShader =
      'varying float vScaly;varying vec3 vRest;\n' +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      {
        // Staggered scales in bind space, so they never swim while it moves.
        vec2 cell=vec2((abs(vRest.x)+vRest.y*.8)*34.,vRest.z*27.);
        cell.x+=.5*mod(floor(cell.y),2.);
        vec2 f=abs(fract(cell)-.5);
        float raised=1.-smoothstep(.27,.49,max(f.x,f.y));
        float close=vScaly*(1.-smoothstep(5.,15.,length(vViewPosition)));
        diffuseColor.rgb*=mix(1.,.62+.45*raised,close);
        roughnessFactor=mix(.13,mix(.62,.38,raised),vScaly);
        float bump=raised*.0035*close;
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
        vec3 r1=cross(sy,normal),r2=cross(normal,sx);
        float det=dot(sx,r1)*faceDirection;
        vec3 grad=sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2);
        normal=normalize(max(abs(det),1e-9)*normal-grad);
      }`,
      )
  }
  return winterLight(m)
}

// Attack counts from one to zero: a gaping warning, a lunge that snaps shut
// as the bite lands at one half, then a killing shake.
export function strike(attack) {
  const p = 1 - clamp(attack || 0, 0, 1)
  return {
    gape: ease(p, 0, 0.2) * (1 - ease(p, 0.44, 0.51)),
    lunge: ease(p, 0.36, 0.5) * (1 - ease(p, 0.62, 1)),
    shake: sin((p - 0.5) * 38) * ease(p, 0.5, 0.57) * (1 - ease(p, 0.75, 1)),
  }
}

let shared
const bounds = new T.Sphere(new T.Vector3(0, 0, 0.4), 2.9),
  identity = new T.Matrix4()
export function alligator() {
  shared ||= {
    geometry: bakedParts.get('Animals')?.Alligator ?? gatorGeometry(),
    material: gatorMaterial(),
  }
  const root = new T.Group(),
    frame = new T.Group(),
    body = new T.Group(),
    bones = {},
    pivot = 0.28
  root.name = 'alligator'
  root.rotation.order = 'YXZ'
  root.add(frame)
  frame.add(body)
  body.position.y = -pivot
  const list = joints.map(([name, parent, at]) => {
    const b = (bones[name] = new T.Bone())
    b.name = name
    b.position.set(...at)
    if (parent) {
      b.position.sub(new T.Vector3(...joints[bone(parent)][2]))
      bones[parent].add(b)
    } else body.add(b)
    return b
  })
  body.updateMatrixWorld(true)
  const inverses = joints.map(([, , at]) =>
    new T.Matrix4().makeTranslation(-at[0], -at[1], -at[2]),
  )
  const skeleton = new T.Skeleton(list, inverses)
  const mesh = new T.SkinnedMesh(shared.geometry, shared.material)
  mesh.bind(skeleton, identity)
  mesh.boundingSphere = bounds
  mesh.castShadow = mesh.receiveShadow = true
  body.add(mesh)

  let time = 0,
    seed = 0,
    fresh = true,
    move = 0,
    afloat = 0,
    look = 0,
    pitch = 0,
    bank = 0,
    turn = 0,
    lastYaw = 0
  root.reset = () => {
    fresh = true
  }
  root.dispose = () => skeleton.dispose()
  root.pose = (a, wet, wolf, dt) => {
    if (fresh) {
      seed = abs(sin(a.x * 12.99 + a.z * 78.2) * 43758.5) % 1
      time = seed * 20
      lastYaw = a.yaw
      turn = look = 0
    }
    time += dt
    const follow = (rate) => (fresh ? 1 : 1 - exp(-dt * rate))
    const fall = a.dead ? clamp(a.fall ?? 1, 0, 1) : 0,
      life = 1 - fall
    const { gape, lunge, shake } = strike(a.dead ? 0 : a.attack)
    move +=
      ((a.dead ? 0 : clamp((a.speed || 0) / 1.2, 0, 1)) - move) * follow(6)
    afloat += (wet - afloat) * follow(5)
    if (dt > 0)
      turn += (clamp(angle(a.yaw - lastYaw) / dt / 2, -1, 1) - turn) * follow(4)
    lastYaw = a.yaw
    const near = wolf && !a.dead && hypot(wolf.x - a.x, wolf.z - a.z) < 13,
      rel = near ? angle(direction(a, wolf) - a.yaw) : 0
    look += ((abs(rel) < 2 ? clamp(rel, -0.6, 0.6) : 0) - look) * follow(3)

    const fx = sin(a.yaw),
      fz = -cos(a.yaw),
      reach = lunge * 0.42
    const x = a.x + fx * reach,
      z = a.z + fz * reach,
      ground = height(x, z),
      dry = 1 - afloat
    const rise =
      (height(x + fx * 0.9, z + fz * 0.9) -
        height(x - fx * 0.9, z - fz * 0.9)) /
      1.8
    const tilt =
      (height(x - fz * 0.4, z + fx * 0.4) -
        height(x + fz * 0.4, z - fx * 0.4)) /
      0.8
    pitch += (Math.atan(rise) * dry - pitch) * follow(9)
    bank += (Math.atan(tilt) * dry - bank) * follow(9)

    const rest = (1 - move) * dry * (1 - lunge) * life
    const swim = -0.205 + 0.012 * sin(time * 1.25) + 0.13 * lunge - 0.02 * move
    root.position.set(
      x,
      ground +
        swim * afloat * life -
        0.085 * rest +
        0.015 * move * dry * abs(sin(a.walk || 0)),
      z,
    )
    root.rotation.set(pitch + 0.1 * lunge, -a.yaw, bank)
    // Roll around the body. The corpse settles belly up, or floats that way.
    frame.position.y =
      pivot +
      fall * (dry * -0.055 + afloat * -0.2) +
      0.13 * sin(PI * fall) * dry
    frame.rotation.z =
      (seed < 0.5 ? 1 : -1) * PI * 0.95 * ease(fall, 0, 1) +
      shake * 0.2 +
      0.035 * sin(a.walk || 0) * move * dry
    const breath = 1 + 0.012 * sin(time * 1.4) * life
    frame.scale.set(breath, breath, 1)

    // The bend travels from shoulders to tail; swimming is mostly tail.
    const stroke = (a.walk || 0) * (1 - 0.25 * afloat),
      idle = 0.035 * life
    const weave = (lag, size) =>
      size * move * sin(stroke - lag) +
      idle * sin(time * 0.8 - lag) -
      turn * 0.06 * life
    bones.pelvis.rotation.y = 0.055 * move * sin(stroke)
    bones.chest.rotation.y = -weave(0.5, 0.11) * (1 - 0.5 * afloat)
    bones.neck.rotation.set(0.13 * gape, -look * 0.42 + shake * 0.2, 0)
    bones.head.rotation.set(
      0.4 * gape + 0.055 * afloat * life - 0.05 * lunge * (1 - gape),
      -look * 0.42 + shake * 0.34 - 0.05 * move * sin(stroke),
      shake * 0.24,
    )
    // Between strikes it sometimes basks with its mouth ajar.
    const bask = ease(sin(time * 0.21 + seed * 6), 0.55, 0.85) * rest
    bones.jaw.rotation.x = -0.015 - 0.78 * gape - 0.17 * bask - 0.3 * fall
    if (gape < 0.01 && !fall) bones.head.rotation.x += 0.12 * bask
    const blink = (time + seed * 3) % 4.7
    bones.eyes.scale.y = a.dead
      ? 1 - 0.65 * fall
      : 1 - 0.9 * max(0, 1 - abs(blink - 0.12) / 0.12)
    for (let i = 0; i < tail.length; i++) {
      const b = bones['tail' + i]
      b.rotation.y =
        weave(0.9 + i * 0.62, 0.09 + 0.026 * i + 0.05 * afloat) +
        lunge * 0.15 * sin(i * 0.8) +
        fall * 0.09 * (seed - 0.5)
      b.rotation.x = (i < 3 ? 0.045 : -0.035) * rest
    }
    for (const l of legs) {
      const s = l.side,
        swing = (a.walk || 0) + l.phase,
        fore = 0.5 * sin(swing) * move * dry,
        lift = 0.38 * max(0, cos(swing)) * move * dry
      // Folded back along the flanks in water; spread low when resting.
      const tuck =
          -0.95 * afloat * life + 0.1 * sin(time * 1.7 + l.phase) * afloat,
        up = lift + 0.33 * rest + 0.35 * fall
      bones[l.id + 'Hip'].rotation.set(0, s * (fore + tuck), s * up)
      bones[l.id + 'Knee'].rotation.set(
        0,
        s * fore * 0.35,
        s * (fall * 0.45 - lift * 0.35),
      )
      bones[l.id + 'Foot'].rotation.set(
        -0.45 * lift,
        -s * fore * 0.8,
        -s * (lift * 0.65 + 0.33 * rest),
      )
    }
    fresh = false
  }
  return root
}
