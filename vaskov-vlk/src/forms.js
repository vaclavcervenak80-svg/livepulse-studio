// The wolf's borrowed bodies: a machine, something from orbit, and a mother
// with nothing left to lose. Each form is one skinned kit of solid parts and
// one of energy, worn on the living skeleton, so every gait still applies.
import * as T from 'three'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'
import { wolfBones } from './wildlife/wolf.js'
import { hunterBones } from './wildlife/hunter.js'

const { sin, cos, PI, max, min, exp, abs, sign, round } = Math
const indexOf = (bones) => new Map(bones.map((b, i) => [b.name, i]))
const index = indexOf(wolfBones),
  upright = indexOf(hunterBones)
const at = Object.fromEntries(wolfBones.map((b) => [b.name, b.at]))
const flanks = [
  ['L', -1],
  ['R', 1],
]

export const forms = {
  robot: { id: 0, size: 1.1, bare: true, tint: 0x9fd8ff, glow: 0x1d5f86 },
  hybrid: { id: 1, size: 1.06, bare: true, tint: 0x9a7bff, glow: 0x1f8a52 },
  rage: { id: 2, size: 1.13, bare: false, tint: 0xff9a70, glow: 0x8a2408 },
}
/** Machine first, then orbit, then fury. */
export const formOf = (game) =>
  game.robot > 0
    ? 'robot'
    : game.hybrid > 0
      ? 'hybrid'
      : game.rage > 0
        ? 'rage'
        : null

/** Eases between bodies. `kind` outlives its timer until the change is over. */
export function formClock() {
  const s = { kind: null, power: 0, burst: 0, size: 1, warning: false }
  let game
  s.step = (g, dt) => {
    if (game !== g) {
      game = g
      Object.assign(s, { kind: null, power: 0, burst: 0 })
    }
    const want = formOf(g)
    if (want && want !== s.kind) {
      s.kind = want
      s.power = 0
      s.burst = 1
    }
    s.burst = max(0, s.burst - dt / 0.9)
    s.power = clamp01(s.power + (want ? dt / 0.75 : -dt / 0.5))
    if (!want && !s.power) s.kind = null
    s.warning = !!want && g[want] < 3
    const k = s.power * s.power * (3 - 2 * s.power)
    s.size = s.kind
      ? 1 + (forms[s.kind].size - 1) * k + 0.07 * sin(PI * s.burst) * k
      : 1
    return s
  }
  return s
}

// Parts are modelled in the rest pose and pinned to a single bone.
class Kit {
  solid = []
  energy = []
  constructor(joints = index) {
    this.joints = joints
  }
  add(bone, geometry, color, { glow = 0, rough = 0.4, flex, flat } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry
    if (flat) g.computeVertexNormals()
    g.computeBoundingBox()
    this.solid.push({
      bone: this.joints.get(bone),
      g,
      color: new T.Color(color),
      pivot: g.boundingBox.getCenter(new T.Vector3()),
      glow,
      rough,
      flex,
    })
    return this
  }
  // A pair of crossed blades that the shader cuts into a flame.
  flame(bone, from, to, wide, color, seed = 0) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to),
      along = b.clone().sub(a).normalize()
    const side = new T.Vector3(1, 0, 0)
    if (abs(along.x) > 0.8) side.set(0, 1, 0)
    side.cross(along).normalize()
    const other = side.clone().cross(along)
    for (const s of [side, other])
      this.energy.push({
        bone: this.joints.get(bone),
        a,
        b,
        s: s.clone().multiplyScalar(wide),
        color: new T.Color(color),
        seed,
      })
    return this
  }
  bake() {
    const out = {}
    const push = (k, ...v) => (out[k] ||= []).push(...v)
    for (const p of this.solid) {
      const { position, normal } = p.g.attributes
      for (let i = 0; i < position.count; i++) {
        const v = [position.getX(i), position.getY(i), position.getZ(i)]
        push('position', ...v)
        push('normal', normal.getX(i), normal.getY(i), normal.getZ(i))
        push('color', p.color.r, p.color.g, p.color.b)
        push('pivot', p.pivot.x, p.pivot.y, p.pivot.z)
        push('part', p.glow, p.flex ? p.flex(...v) : 0, p.rough)
        push('skinIndex', p.bone, 0, 0, 0)
        push('skinWeight', 1, 0, 0, 0)
      }
      p.g.dispose()
    }
    const solid = geometry(out)
    const fire = {}
    for (const p of this.energy)
      for (const [x, y] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 0],
        [1, 1],
        [-1, 1],
      ]) {
        const v = p.a.clone().lerp(p.b, y).addScaledVector(p.s, x)
        const add = (k, ...n) => (fire[k] ||= []).push(...n)
        add('position', v.x, v.y, v.z)
        add('color', p.color.r, p.color.g, p.color.b)
        add('pivot', p.a.x, p.a.y, p.a.z)
        add('part', x, y, p.seed)
        add('skinIndex', p.bone, 0, 0, 0)
        add('skinWeight', 1, 0, 0, 0)
      }
    return { solid, energy: this.energy.length ? geometry(fire) : null }
  }
}
function geometry(data) {
  const g = new T.BufferGeometry()
  for (const [name, v] of Object.entries(data)) {
    const four = name.startsWith('skin')
    g.setAttribute(
      name,
      name === 'skinIndex'
        ? new T.Uint16BufferAttribute(v, 4)
        : new T.Float32BufferAttribute(v, four ? 4 : 3),
    )
  }
  return g
}

const Y = new T.Vector3(0, 1, 0)
const box = (w, h, l, [x, y, z], tilt = 0, roll = 0) =>
  new T.BoxGeometry(w, h, l).rotateX(tilt).rotateZ(roll).translate(x, y, z)
const ball = (r, [x, y, z], [a, b, c] = [1, 1, 1], detail = 16) =>
  new T.SphereGeometry(r, detail, max(6, detail >> 1))
    .scale(a, b, c)
    .translate(x, y, z)
// Tapered bar from a to b.
function bar(a, b, r0, r1, n = 8) {
  const p = new T.Vector3(...a),
    d = new T.Vector3(...b).sub(p)
  return new T.CylinderGeometry(r1, r0, d.length(), n)
    .applyQuaternion(
      new T.Quaternion().setFromUnitVectors(Y, d.clone().normalize()),
    )
    .translate(...p.addScaledVector(d, 0.5).toArray())
}
const spike = (a, b, r, n = 8) => bar(a, b, r, 0.0012, n)
// A tentacle or stalk that thins toward its tip.
function whip(points, r0, r1, segments = 18) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
  const g = new T.TubeGeometry(curve, segments, 1, 7),
    { position, normal } = g.attributes
  for (let i = 0; i <= segments; i++) {
    const c = curve.getPointAt(i / segments),
      r = lerp(r0, r1, i / segments)
    for (let j = 0; j <= 7; j++) {
      const k = i * 8 + j
      position.setXYZ(
        k,
        c.x + normal.getX(k) * r,
        c.y + normal.getY(k) * r,
        c.z + normal.getZ(k) * r,
      )
    }
  }
  return g
}
// Points along the spine, with the bone that carries each.
const ridge = [
  ['nape', 0.905, -0.53],
  ['nape', 0.865, -0.45],
  ['neck', 0.83, -0.37],
  ['chest', 0.825, -0.28],
  ['chest', 0.815, -0.18],
  ['back', 0.8, -0.07],
  ['back', 0.792, 0.04],
  ['loin', 0.79, 0.15],
  ['pelvis', 0.79, 0.27],
  ['pelvis', 0.765, 0.38],
]

function robotKit() {
  const k = new Kit(),
    white = 0xd3dce0,
    steel = 0x68747d,
    dark = 0x1b2229,
    cyan = 0x35dcff,
    plate = { flat: true, rough: 0.27 },
    lamp = { glow: 3, rough: 0.3 }
  // Helmet with a single sweeping visor.
  k.add('head', box(0.098, 0.022, 0.13, [0, 0.968, -0.645], 0.1), white, plate)
    .add('head', box(0.046, 0.02, 0.14, [0, 0.93, -0.79], 0.19), white, plate)
    .add('head', box(0.112, 0.034, 0.05, [0, 0.914, -0.72]), dark, plate)
    .add('head', box(0.104, 0.013, 0.056, [0, 0.917, -0.722]), cyan, lamp)
    .add('head', box(0.036, 0.018, 0.03, [0, 0.885, -0.88]), dark, plate)
    .add('jaw', box(0.044, 0.018, 0.15, [0, 0.845, -0.78], 0.04), steel, plate)
  // Reactor behind the breastbone.
  k.add(
    'chest',
    new T.TorusGeometry(0.057, 0.015, 8, 20).translate(0, 0.632, -0.492),
    steel,
    { rough: 0.25 },
  ).add('chest', ball(0.045, [0, 0.632, -0.484], [1, 1, 0.5]), cyan, lamp)
  ridge.forEach(([bone, y, z], i) => {
    const w = 0.07 + 0.055 * sin((PI * i) / 9)
    k.add(bone, box(w, 0.03, 0.086, [0, y + 0.008, z], -0.2), white, plate)
    k.add(bone, box(0.014, 0.036, 0.05, [0, y + 0.024, z]), cyan, lamp)
  })
  for (const [n, s] of flanks) {
    const hex = (r, d, x, y, z) =>
      new T.CylinderGeometry(r * 0.78, r, d, 6)
        .rotateZ((-s * PI) / 2)
        .translate(s * x, y, z)
    k.add('blade' + n, hex(0.112, 0.055, 0.147, 0.685, -0.285), white, plate)
      .add('blade' + n, hex(0.058, 0.02, 0.181, 0.685, -0.285), dark, plate)
      .add('blade' + n, hex(0.034, 0.02, 0.19, 0.685, -0.285), cyan, lamp)
      .add('thigh' + n, hex(0.108, 0.05, 0.128, 0.63, 0.36), white, plate)
      .add('thigh' + n, hex(0.034, 0.02, 0.158, 0.63, 0.36), cyan, lamp)
      .add(
        'head',
        box(0.014, 0.06, 0.1, [s * 0.066, 0.888, -0.655]),
        steel,
        plate,
      )
    // Blade antennae stand in for ears.
    k.add(
      'ear' + n,
      spike([s * 0.046, 0.945, -0.62], [s * 0.066, 1.112, -0.6], 0.032, 4),
      steel,
      plate,
    ).add('ear' + n, ball(0.009, [s * 0.066, 1.108, -0.6]), cyan, lamp)
    // Shin guards, pistons and lit joints.
    k.add(
      'fore' + n,
      bar(
        [s * 0.083, 0.41, -0.265],
        [s * 0.075, 0.19, -0.283],
        0.044,
        0.032,
        6,
      ),
      white,
      plate,
    )
      .add('fore' + n, ball(0.036, [s * 0.086, 0.445, -0.262]), cyan, lamp)
      .add('cannon' + n, ball(0.031, [s * 0.074, 0.158, -0.283]), dark, plate)
      .add(
        'toe' + n,
        box(0.082, 0.03, 0.1, [s * 0.074, 0.047, -0.345]),
        steel,
        plate,
      )
      .add(
        'gaskin' + n,
        bar([s * 0.085, 0.44, 0.294], [s * 0.076, 0.25, 0.44], 0.056, 0.032, 6),
        white,
        plate,
      )
      .add('gaskin' + n, ball(0.036, [s * 0.09, 0.475, 0.262]), cyan, lamp)
      .add('shank' + n, ball(0.031, [s * 0.074, 0.212, 0.47]), dark, plate)
      .add(
        'shank' + n,
        bar(
          [s * 0.074, 0.18, 0.466],
          [s * 0.073, 0.075, 0.442],
          0.033,
          0.027,
          6,
        ),
        steel,
        plate,
      )
      .add(
        'foot' + n,
        box(0.078, 0.03, 0.096, [s * 0.073, 0.046, 0.402]),
        steel,
        plate,
      )
    // Shoulder-mounted boosters.
    const a = [s * 0.112, 0.86, -0.13],
      b = [s * 0.118, 0.848, 0.1]
    k.add('back', bar(a, b, 0.036, 0.047, 10), steel, plate)
      .add('back', ball(0.036, a), white, { rough: 0.25 })
      .add(
        'back',
        bar(b, [b[0], b[1] - 0.001, 0.112], 0.037, 0.034, 10),
        cyan,
        lamp,
      )
      .add(
        'back',
        box(0.05, 0.06, 0.06, [s * 0.085, 0.812, -0.03]),
        dark,
        plate,
      )
      .flame('back', b, [s * 0.13, 0.82, 0.62], 0.06, 0x3fc4ff, s)
      .flame('back', b, [s * 0.125, 0.836, 0.36], 0.032, 0xd8fbff, s + 4)
  }
  // The brush becomes an articulated mast.
  for (let i = 1; i <= 5; i++) {
    const a = at['tail' + i],
      b = at['tail' + (i + 1)] || [0, 0.345, 0.664]
    k.add(
      'tail' + i,
      bar(a, b, 0.062 - i * 0.006, 0.044 - i * 0.004, 6),
      i % 2 ? white : steel,
      plate,
    )
    k.add('tail' + i, ball(0.05 - i * 0.004, a), cyan, lamp)
  }
  return k.add('tail5', ball(0.034, [0, 0.33, 0.667]), cyan, { glow: 4 }).bake()
}

function hybridKit() {
  const k = new Kit(),
    hide = 0x2b1758,
    lime = 0x4dff9a,
    pink = 0xd45cff,
    wet = { rough: 0.16 },
    lamp = { glow: 2.6, rough: 0.2 }
  // A swollen, faintly lit cranium over lidless black eyes.
  k.add(
    'head',
    ball(0.077, [0, 0.968, -0.62], [0.98, 0.86, 1.36], 24),
    0x52e6b0,
    {
      glow: 0.32,
      rough: 0.12,
    },
  )
  for (const [n, s] of flanks) {
    k.add(
      'head',
      new T.SphereGeometry(0.034, 18, 12)
        .scale(0.62, 0.8, 1.2)
        .rotateX(0.35)
        .rotateY(-s * 0.42)
        .translate(s * 0.047, 0.921, -0.722),
      0x020205,
      { rough: 0.03 },
    )
    for (let i = 0; i < 3; i++)
      k.add(
        'head',
        ball(
          0.0065 - i * 0.001,
          [s * (0.05 - i * 0.008), 0.888 - i * 0.004, -0.745 - i * 0.035],
          undefined,
          8,
        ),
        lime,
        lamp,
      )
    // Stalks ride the ear joints, so they twitch and fold with the ears.
    const tip = [s * 0.17, 1.235, -0.79]
    const sway = (x, y) => 0.05 * ramp(1, 1.24, y)
    k.add(
      'ear' + n,
      whip(
        [
          [s * 0.036, 0.985, -0.64],
          [s * 0.066, 1.12, -0.64],
          [s * 0.115, 1.21, -0.7],
          tip,
        ],
        0.013,
        0.006,
      ),
      hide,
      { ...wet, flex: sway },
    ).add('ear' + n, ball(0.03, tip), lime, { glow: 3.4, flex: () => 0.05 })
    // Two feelers trail from each shoulder.
    for (const [lift, out, color] of [
      [0.2, 0.36, lime],
      [-0.06, 0.3, pink],
    ]) {
      const end = [s * out, 0.76 + lift, 0.66]
      const flex = (x, y, z) => 0.13 * ramp(-0.2, 0.7, z)
      k.add(
        'chest',
        whip(
          [
            [s * 0.085, 0.77, -0.27],
            [s * (out * 0.72), 0.84 + lift * 0.8, -0.15],
            [s * (out + 0.05), 0.78 + lift * 1.3, 0.22],
            end,
          ],
          0.027,
          0.007,
          26,
        ),
        hide,
        { ...wet, flex },
      ).add('chest', ball(0.024, end), color, {
        glow: 3,
        flex: () => flex(0, 0, end[2]),
      })
    }
    // Glowing cuffs and splayed claws.
    k.add('cannon' + n, ball(0.034, [s * 0.074, 0.158, -0.283]), pink, {
      glow: 1.5,
    }).add('shank' + n, ball(0.034, [s * 0.074, 0.212, 0.47]), pink, {
      glow: 1.5,
    })
    for (const [bone, z] of [
      ['toe', -0.37],
      ['foot', 0.37],
    ])
      for (const d of [-1, 0, 1])
        k.add(
          bone + n,
          spike(
            [s * 0.074 + d * 0.021, 0.037, z],
            [s * 0.074 + d * 0.036, 0.008, z - 0.068],
            0.0105,
            6,
          ),
          lime,
          { glow: 1.1, rough: 0.2 },
        )
  }
  // A sail of quills with membrane light strung between them.
  ridge.forEach(([bone, y, z], i) => {
    const h = 0.1 + 0.15 * sin((PI * (i + 1)) / 10.5)
    const top = [0, y + h, z + 0.085]
    k.add(bone, spike([0, y - 0.02, z], top, 0.021), hide, wet)
      .add(bone, ball(0.0115, top), i % 2 ? pink : lime, lamp)
      .flame(
        bone,
        [0, y - 0.03, z + 0.03],
        [0, y + h * 0.95, z + 0.1],
        0.075,
        i % 2 ? 0x7a35ff : 0x18e08a,
        i,
      )
  })
  return k
    .add('tail5', ball(0.055, [0, 0.345, 0.664]), lime, { glow: 2.4 })
    .flame('tail5', [0, 0.345, 0.664], [0, 0.2, 0.92], 0.09, 0x39ffa0, 9)
    .bake()
}

function rageKit() {
  const k = new Kit(),
    bone = 0xfff0d2,
    claw = { rough: 0.22, glow: 0.25 }
  for (const [n, s] of flanks) {
    k.add('head', ball(0.0165, [s * 0.0372, 0.9125, -0.7255]), 0xffb12e, {
      glow: 5,
    })
      .flame(
        'head',
        [s * 0.041, 0.914, -0.722],
        [s * 0.095, 0.965, -0.52],
        0.02,
        0xffa62b,
        s,
      )
      .add(
        'head',
        spike([s * 0.0165, 0.866, -0.838], [s * 0.0175, 0.812, -0.846], 0.0068),
        bone,
        claw,
      )
      .add(
        'jaw',
        spike([s * 0.0155, 0.85, -0.82], [s * 0.0165, 0.889, -0.828], 0.0056),
        bone,
        claw,
      )
    for (const [b, z] of [
      ['toe', -0.368],
      ['foot', 0.372],
    ])
      for (const d of [-1.5, -0.5, 0.5, 1.5])
        k.add(
          b + n,
          spike(
            [s * 0.074 + d * 0.016, 0.036, z],
            [s * 0.074 + d * 0.021, 0.006, z - 0.066],
            0.0088,
            6,
          ),
          0xff7a24,
          { glow: 1.6, rough: 0.3 },
        )
    // Heat pours off the shoulders and haunches.
    k.flame(
      'blade' + n,
      [s * 0.11, 0.72, -0.27],
      [s * 0.24, 1.02, -0.06],
      0.1,
      0xff3a12,
      s + 2,
    ).flame(
      'thigh' + n,
      [s * 0.1, 0.68, 0.36],
      [s * 0.2, 0.94, 0.58],
      0.085,
      0xff3a12,
      s + 5,
    )
  }
  ridge.forEach(([b, y, z], i) => {
    const h = 0.42 - 0.021 * i
    k.flame(b, [0, y - 0.05, z], [0, y + h, z + 0.2], 0.105, 0xff4413, i)
    k.flame(
      b,
      [0, y - 0.04, z],
      [0, y + h * 0.58, z + 0.12],
      0.06,
      0xffc04a,
      i + 20,
    )
    for (const s of [-1, 1])
      if (i < 5)
        k.flame(
          b,
          [s * 0.07, y - 0.09, z],
          [s * 0.21, y + h * 0.5, z + 0.19],
          0.085,
          0xff5a1a,
          i * 3 + s,
        )
  })
  for (let i = 1; i <= 5; i++) {
    const [, y, z] = at['tail' + i]
    k.flame(
      'tail' + i,
      [0, y, z],
      [0, y + 0.2, z + 0.17],
      0.085,
      0xff5a1a,
      i + 40,
    )
  }
  return k.bake()
}

// Black-tipped hackles, a bronze torc and lit eyes for a pack guardian.
function guardianKit() {
  const k = new Kit(),
    bronze = 0xc98a3a
  k.add(
    'neck',
    new T.TorusGeometry(0.128, 0.02, 10, 32, PI * 1.82)
      .rotateZ(-PI * 0.41)
      .scale(0.9, 1.06, 1)
      .rotateX(-0.62)
      .translate(0, 0.725, -0.405),
    bronze,
    { rough: 0.2, glow: 0.12 },
  )
  k.add('neck', ball(0.034, [0, 0.614, -0.488], [1, 1.15, 0.7]), 0xffc35a, {
    glow: 1.7,
    rough: 0.2,
  })
  ridge.slice(0, 7).forEach(([b, y, z], i) => {
    for (const s of [-1, 0, 1])
      k.add(
        b,
        spike(
          [s * 0.032, y - 0.035, z],
          [s * 0.075, y + (s ? 0.075 : 0.115) - i * 0.006, z + 0.1],
          0.03,
          5,
        ),
        s ? 0x1c1d21 : 0x33353b,
        { rough: 0.95, flex: (x, h) => 0.006 * ramp(y, y + 0.1, h) },
      )
  })
  for (const [n, s] of flanks) {
    k.add('head', ball(0.0125, [s * 0.0365, 0.912, -0.725]), 0xffbe45, {
      glow: 2.6,
    })
    // Bronze shoulder guards, engraved by their own facets.
    k.add(
      'blade' + n,
      new T.IcosahedronGeometry(0.1, 1)
        .scale(0.4, 1.02, 0.94)
        .translate(s * 0.125, 0.705, -0.28),
      bronze,
      { flat: true, rough: 0.28 },
    )
  }
  return k.bake()
}

// The same visitor walking upright: a swollen brain, black almond eyes,
// feelers from the shoulders and light at every joint.
function alienKit() {
  const k = new Kit(upright),
    hide = 0x2b1758,
    lime = 0x4dff9a,
    pink = 0xd45cff,
    wet = { rough: 0.16 },
    lamp = { glow: 2.6, rough: 0.2 }
  k.add(
    'head',
    ball(0.152, [0, 1.815, 0.02], [0.96, 0.92, 1.14], 28),
    0x52e6b0,
    {
      glow: 0.3,
      rough: 0.12,
    },
  )
  for (const s of [-1, 0, 1])
    k.add(
      'head',
      whip(
        [
          [s * 0.05, 1.86, -0.135],
          [s * 0.075, 1.95, -0.05],
          [s * 0.07, 1.95, 0.08],
          [s * 0.05, 1.86, 0.18],
        ],
        0.012,
        0.009,
      ),
      s ? pink : lime,
      { glow: 1.2, rough: 0.2 },
    )
  for (const [n, s] of flanks) {
    k.add(
      'head',
      new T.SphereGeometry(0.047, 20, 14)
        .scale(1.05, 0.66, 0.5)
        .rotateZ(s * 0.5)
        .rotateY(-s * 0.4)
        .translate(s * 0.047, 1.7, -0.092),
      0x020205,
      { rough: 0.03 },
    )
    const tip = [s * 0.23, 2.17, -0.13]
    k.add(
      'head',
      whip(
        [
          [s * 0.07, 1.92, 0],
          [s * 0.11, 2.05, 0.02],
          [s * 0.18, 2.14, -0.05],
          tip,
        ],
        0.017,
        0.008,
      ),
      hide,
      { ...wet, flex: (x, y) => 0.014 * ramp(1.94, 2.17, y) },
    ).add('head', ball(0.036, tip), lime, { glow: 3.4, flex: () => 0.014 })
    for (const [lift, out, color] of [
      [0.24, 0.46, lime],
      [-0.2, 0.4, pink],
    ]) {
      const end = [s * out, 1.36 + lift, 0.42]
      const flex = (x, y, z) => 0.012 * ramp(0.1, 0.42, z)
      k.add(
        'chest',
        whip(
          [
            [s * 0.09, 1.38, 0.08],
            [s * out * 0.6, 1.4 + lift * 0.6, 0.24],
            [s * (out + 0.04), 1.36 + lift * 1.3, 0.29],
            end,
          ],
          0.03,
          0.009,
          22,
        ),
        hide,
        { ...wet, flex },
      ).add('chest', ball(0.028, end), color, { glow: 3, flex: () => 0.012 })
    }
    k.add('arm' + n, ball(0.072, [s * 0.2, 1.44, 0.005]), hide, wet)
      .add('arm' + n, ball(0.032, [s * 0.235, 1.485, -0.01]), pink, lamp)
      .add('fore' + n, ball(0.05, jointAt('fore' + n)), lime, lamp)
      .add('shin' + n, ball(0.062, [s * 0.108, 0.5, -0.045]), pink, lamp)
      .add('foot' + n, ball(0.056, [s * 0.112, 0.13, 0]), lime, {
        glow: 1.6,
      })
  }
  k.add('chest', ball(0.05, [0, 1.33, -0.145], [1, 1.2, 0.5]), lime, {
    glow: 3,
  })
  for (let i = 0; i < 6; i++) {
    const y = 1.48 - i * 0.085,
      bone = i < 4 ? 'chest' : 'pelvis',
      top = [0, y + 0.09, 0.27 - i * 0.016]
    k.add(bone, spike([0, y, 0.1], top, 0.022), hide, wet).add(
      bone,
      ball(0.012, top),
      i % 2 ? pink : lime,
      lamp,
    )
  }
  return k.bake()
}
const jointAt = (name) => hunterBones.find((b) => b.name === name).at

const baked = new Map()
const makers = {
  robot: robotKit,
  hybrid: hybridKit,
  rage: rageKit,
  guardian: guardianKit,
  alien: alienKit,
}
export function formKit(kind) {
  if (!baked.has(kind)) baked.set(kind, makers[kind]())
  return baked.get(kind)
}

const uniformsFor = () => ({
  formTime: { value: 0 },
  formReveal: { value: 1 },
  formKind: { value: 0 },
  formPulse: { value: 1 },
  formThrust: { value: 1 },
})
const shared = `uniform float formTime,formReveal,formKind,formPulse,formThrust;\n`
// Cheap winter sky for polished surfaces: there is no environment map.
const sky = `
vec3 formSky(vec3 n,vec3 v,float shine){
  vec3 r=inverseTransformDirection(reflect(-v,n),viewMatrix);
  float f=.09+.6*pow(1.-saturate(dot(n,v)),4.);
  float horizon=smoothstep(-.12,.02,r.y)*(1.-.45*smoothstep(.02,.7,r.y));
  return shine*f*mix(vec3(.05,.06,.075),vec3(.78,.9,1.05),horizon);
}
`
function solidMaterial(uniforms) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.4,
    metalness: 0.25,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      shared +
      'attribute vec3 pivot;attribute vec3 part;varying vec3 vPart;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
// Parts fly in and lock down from muzzle to tail.
float ready=smoothstep(0.,.2,formReveal*1.3-(pivot.z+.98)*.54);
vec3 away=normalize(vec3(pivot.x,pivot.y-.6,0.)+vec3(0.,.001,0.));
vec3 transformed=pivot+(position-pivot)*ready+away*.5*(1.-ready);
float swing=formTime*2.7-position.z*5.+pivot.x*9.;
transformed+=part.y*vec3(sin(swing),cos(swing*.83),.3*sin(swing*1.31));
vPart=part;`,
      )
    s.fragmentShader =
      shared +
      'varying vec3 vPart;\n' +
      s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + sky)
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=vPart.z;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `totalEmissiveRadiance+=vColor.rgb*vPart.x*formPulse
  +diffuseColor.rgb*.4*formSky(normal,normalize(vViewPosition),1.)
  +formSky(normal,normalize(vViewPosition),.55*(1.-vPart.z));`,
        )
  }
  m.customProgramCacheKey = () => 'form-solid'
  return m
}
function energyMaterial(uniforms) {
  const m = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    fog: false,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      shared +
      'attribute vec3 pivot;attribute vec3 part;varying vec3 vPart;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
float beat=.86+.14*sin(formTime*17.+part.z*2.3);
vec3 transformed=pivot+(position-pivot)*formThrust*beat*smoothstep(.45,1.,formReveal);
vPart=part;`,
      )
    s.fragmentShader =
      shared +
      'varying vec3 vPart;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float h=vPart.y;
float lick=.34*h*sin(formTime*9.-h*7.+vPart.z*1.7)+.13*h*sin(formTime*21.-h*15.+vPart.z);
float wide=sqrt(max(0.,1.-h))*(.35+.6*smoothstep(0.,.22,h))*.72;
float body=1.-smoothstep(wide*.35,wide+.001,abs(vPart.x+lick));
diffuseColor.a*=body*(1.-h)*(1.-h*.4)*formPulse*.85;`,
      )
  }
  m.customProgramCacheKey = () => 'form-energy'
  return m
}
// The wolf's own surface, replaced from the nose back.
function shellMaterial(uniforms) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      shared +
      'attribute vec4 coat;varying vec3 vRest;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        // Fill out the volume that the missing fur used to give.
        '#include <begin_vertex>\nvRest=position;transformed+=normal*coat.x*.42;',
      )
    s.fragmentShader =
      shared +
      'varying vec3 vRest;\n' +
      s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
${sky}
float formHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
float sweep=smoothstep(0.,.16,formReveal*1.95-(vRest.z+.98));
vec3 formView=normalize(vViewPosition),base,light;
float fresnel=pow(1.-saturate(dot(normal,formView)),2.);
vec3 fine=fwidth(vRest);
if(formKind<.5){
  // Riveted plate with current running along the seams.
  vec2 p=vec2(vRest.z*8.,vRest.y*11.);
  p.x+=.5*mod(floor(p.y),2.);
  vec2 q=abs(fract(p)-.5),w=vec2(fine.z*8.,fine.y*11.)+.012;
  vec2 seam=smoothstep(.485-w,vec2(.485),q);
  float id=formHash(floor(p));
  base=mix(vec3(.055,.07,.085),vec3(.23,.27,.3),step(.4,id));
  base=mix(base,vec3(.6,.65,.68),step(.82,id));
  base*=1.-.85*max(seam.x,seam.y);
  float live=step(.45,formHash(vec2(floor(p.y+.5),3.)));
  float flow=pow(.5+.5*sin(vRest.z*11.-formTime*7.),5.);
  light=vec3(.05,.72,1.)*seam.y*live*(.35+2.6*flow)*formPulse;
  light+=formSky(normal,formView,.75);
  roughnessFactor=mix(roughnessFactor,.3,sweep);
  metalnessFactor=mix(metalnessFactor,.4,sweep);
}else{
  // Oil-slick hide, lit from within by spots that fire nose to tail.
  vec3 film=.5+.5*cos(6.2831*(vec3(0.,.33,.62)+fresnel*.9+vRest.z*.7+formTime*.05));
  base=mix(vec3(.05,.018,.13),vec3(.012,.17,.17),smoothstep(.42,.78,vRest.y));
  base=mix(base,film*.55,.2+.55*fresnel);
  vec2 g=vec2(vRest.z*17.,vRest.y*17.+abs(vRest.x)*5.),c=floor(g);
  float id=formHash(c);
  vec2 jig=vec2(formHash(c+7.),formHash(c+19.))*.4+.3;
  float dot_=1.-smoothstep(.1+.14*id,.16+.17*id,length(fract(g)-jig));
  float wave=.5+.5*sin(vRest.z*7.-formTime*3.6+id*1.5);
  light=mix(vec3(.12,1.,.48),vec3(.75,.2,1.),step(.78,id))*dot_*step(.5,id)*(.35+2.3*wave*wave)*formPulse;
  float vein=abs(sin(vRest.z*24.+1.7*sin(vRest.y*29.)+sin(vRest.x*37.)));
  light+=vec3(.28,.08,.85)*(1.-smoothstep(.02,.13,vein))*(.25+.7*wave);
  light+=vec3(.1,.75,.5)*fresnel*.4+formSky(normal,formView,.5);
  roughnessFactor=mix(roughnessFactor,.2,sweep);
}
diffuseColor.rgb=mix(diffuseColor.rgb*.5,base,sweep);
vec3 hot=formKind<.5?vec3(.2,.85,1.):vec3(.3,1.,.5);
totalEmissiveRadiance+=light*sweep+hot*sweep*(1.-sweep)*14.;`,
        )
  }
  m.customProgramCacheKey = () => 'form-shell'
  return m
}

// Motes around the body and a sigil on the snow. Both run on the GPU.
function auraMotes(uniforms) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  const count = 84,
    seeds = new Float32Array(count * 4)
  for (let i = 0; i < count * 4; i++)
    seeds[i] = i % 4 ? (sin(i * 91.7 + 3) * 43758.5453) % 1 : i / 4 / count
  for (let i = 0; i < seeds.length; i++) seeds[i] = abs(seeds[i])
  g.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = count
  const m = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: `${shared}
uniform float formBurst;
attribute vec4 seed;varying vec2 vQuad;varying vec4 vTint;varying float vHeart;
void main(){
  vQuad=position.xy;vHeart=0.;
  float life=fract(seed.y+formTime*(.35+.4*seed.z)),size,fade=sin(3.14159*life);
  vec3 p,tint;
  if(formKind<.5){
    // Loose current climbing the chassis.
    float a=6.2831*seed.x*5.+formTime*1.6;
    p=vec3(cos(a)*(.34+.16*seed.z),.08+1.05*life,sin(a)*(.6+.25*seed.w)-.05);
    size=.008+.011*seed.w;tint=vec3(.3,.86,1.);
    fade*=step(.35,fract(seed.z*7.+formTime*9.));
  }else if(formKind<1.5){
    // A double helix wound along the spine.
    float strand=step(.5,fract(seed.x*42.))*3.14159,a=seed.x*15.-formTime*1.9+strand;
    p=vec3(cos(a)*.4,.68+sin(a)*.4,mix(-1.02,.92,seed.x));
    size=.013+.012*seed.z;tint=strand>1.?vec3(.8,.32,1.):vec3(.3,1.,.55);
    fade=.55+.45*sin(formTime*4.+seed.x*30.);
  }else if(seed.x<.1){
    // Hearts keep watch in a slow ring: whoever stands inside it is hers.
    float a=6.2831*seed.x*10.5+formTime*1.1;
    p=vec3(cos(a)*.86,.82+.09*sin(formTime*2.+a*2.),sin(a)*1.12-.08);
    size=.062+.009*sin(formTime*7.);tint=vec3(1.,.38,.2);fade=1.;vHeart=1.;
  }else{
    float a=6.2831*seed.z+life*1.3;
    p=vec3(cos(a)*(.16+.3*seed.w),.2+1.55*life,sin(a)*(.3+.5*seed.w)+.2*life);
    size=(.009+.017*seed.w)*(1.2-life);tint=mix(vec3(1.,.72,.25),vec3(1.,.2,.06),life);
  }
  vec3 core=vec3(0.,.65,-.05);
  p+=normalize(p-core+vec3(.0001))*1.5*formBurst*(1.-formBurst)*(.6+seed.w);
  size*=1.+2.4*formBurst;
  vTint=vec4(tint,fade*formReveal*formPulse);
  vec4 view=modelViewMatrix*vec4(p,1.);
  view.xy+=position.xy*size*length(modelMatrix[1].xyz);
  gl_Position=projectionMatrix*view;
}`,
    fragmentShader: `
varying vec2 vQuad;varying vec4 vTint;varying float vHeart;
void main(){
  float a;
  if(vHeart>.5){
    vec2 p=vQuad*1.25;p.y+=.1;
    float x=abs(p.x),y=p.y-sqrt(x)*.62;
    a=1.-smoothstep(.62,.8,length(vec2(x,y)));
  }else{
    float d=length(vQuad);
    a=pow(max(0.,1.-d),2.)+.9*(1.-smoothstep(.12,.3,d));
  }
  gl_FragColor=vec4(vTint.rgb,a*vTint.a);
  #include <colorspace_fragment>
}`,
  })
  const o = new T.Mesh(g, m)
  o.frustumCulled = false
  o.renderOrder = 7
  return o
}
function auraSigil(uniforms) {
  const o = new T.Mesh(
    new T.PlaneGeometry(4, 4).rotateX(-PI / 2),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader:
        'varying vec2 vAt;void main(){vAt=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `${shared}
uniform float formBurst;varying vec2 vAt;
float band(float r,float at,float w){return 1.-smoothstep(w*.3,w,abs(r-at));}
void main(){
  float r=length(vAt),a=atan(vAt.y,vAt.x),glow;vec3 tint;
  if(formKind<.5){
    float hex=cos(3.14159/6.)/cos(mod(a+formTime*.4,3.14159/3.)-3.14159/6.);
    float tick=step(.55,fract(a*24./6.2831-formTime*.7));
    glow=band(r,1.16*hex,.035)+.7*tick*band(r,.98,.05);tint=vec3(.15,.75,1.);
  }else if(formKind<1.5){
    float w=r+.05*sin(a*5.+formTime*1.3);
    glow=.8*pow(.5+.5*cos(w*21.-formTime*4.),6.)*smoothstep(1.35,.7,r)*smoothstep(.2,.6,r);
    tint=mix(vec3(.2,1.,.5),vec3(.65,.25,1.),.5+.5*sin(a*3.-formTime));
  }else{
    // A heartbeat, double and heavy.
    float beat=fract(formTime*1.25),thump=exp(-9.*beat)+.7*exp(-9.*fract(beat+.72));
    float jag=.05*sin(a*17.+formTime*5.)+.035*sin(a*29.-formTime*8.);
    glow=band(r,1.2+.07*thump+jag,.11)*(.55+.8*thump)+.32*(1.-smoothstep(.2,1.2,r))*thump;
    tint=vec3(1.,.3,.07);
  }
  float shock=band(r,.35+1.55*(1.-formBurst),.16)*step(.001,formBurst)*formBurst*2.;
  gl_FragColor=vec4(tint,min(1.,(glow*.75*formReveal*formPulse+shock)*(1.-smoothstep(1.75,1.98,r))));
  #include <colorspace_fragment>
}`,
    }),
  )
  o.renderOrder = 6
  return o
}

function skinned(geometry, material, skeleton, shadow) {
  const o = new T.SkinnedMesh(geometry, material)
  o.bind(skeleton, new T.Matrix4())
  o.boundingSphere = new T.Sphere(new T.Vector3(0, 0.65, 0), 2)
  o.castShadow = o.receiveShadow = shadow
  return o
}

/** Hangs all three bodies on one rig. Everything is hidden until update(). */
export function createForms(root, skeleton, skin) {
  const uniforms = { ...uniformsFor(), formBurst: { value: 0 } },
    group = new T.Group(),
    fur = root.children.filter((o) => o.isSkinnedMesh),
    solid = solidMaterial(uniforms),
    energy = energyMaterial(uniforms),
    shell = skinned(skin, shellMaterial(uniforms), skeleton, true),
    kits = {}
  group.name = 'forms'
  // Wardrobe code looks for direct skinned children: keep these out of its way.
  root.add(group)
  group.add(shell)
  for (const kind of Object.keys(forms)) {
    const kit = formKit(kind),
      o = (kits[kind] = new T.Group())
    o.add(skinned(kit.solid, solid, skeleton, true))
    if (kit.energy) {
      const fire = skinned(kit.energy, energy, skeleton, false)
      fire.renderOrder = 7
      o.add(fire)
    }
    group.add(o)
  }
  const motes = auraMotes(uniforms),
    sigil = auraSigil(uniforms)
  group.add(motes, sigil)
  group.visible = false

  // Embers under the coat. The hide is shared with the fitting room, so its
  // colour is put back as soon as each layer has been drawn.
  let heat = 0
  for (const o of fur) {
    const before = o.onBeforeRender
    o.onBeforeRender = function (...args) {
      before.apply(this, args)
      if (!heat) return
      const m = args[4] || o.material
      m.color.setRGB(1 + 0.5 * heat, 1 - 0.42 * heat, 1 - 0.68 * heat)
      m.emissive.setRGB(0.13 * heat, 0.016 * heat, 0.002 * heat)
    }
    o.onAfterRender = (_r, _s, _c, _g, material) => {
      if (!heat) return
      const m = material || o.material
      m.color.setRGB(1, 1, 1)
      m.emissive.setRGB(0, 0, 0)
    }
  }
  let thrust = 0.4
  return {
    group,
    kits,
    shell,
    uniforms,
    update(
      { kind, power = 0, burst = 0, warning },
      { time, speed = 0, air = 0, drop = 0 },
      dt,
    ) {
      const on = !!kind
      group.visible = on
      const bare = on && forms[kind].bare
      for (const o of fur) o.visible = !bare
      shell.visible = bare
      heat = 0
      if (!on) return
      for (const k of Object.keys(kits)) kits[k].visible = k === kind
      const blink = warning && sin(time * 15) < 0 ? 0.3 : 1
      const pulse = blink * (0.9 + 0.12 * sin(time * 5.3))
      const goal =
        kind === 'robot'
          ? 0.28 + 0.75 * ramp(3, 9, speed) + 0.8 * air
          : 0.85 + 0.25 * ramp(3, 9, speed) + 0.2 * air
      thrust += (goal - thrust) * (1 - exp(-dt * 9))
      uniforms.formTime.value = time % 1000
      uniforms.formReveal.value = power
      uniforms.formKind.value = forms[kind].id
      uniforms.formPulse.value = pulse
      uniforms.formThrust.value = thrust
      uniforms.formBurst.value = burst
      if (kind === 'rage')
        heat = power * (0.72 + 0.16 * sin(time * 7.8)) * blink
      sigil.position.y = 0.055 - drop
    },
    dispose() {
      for (const o of [
        solid,
        energy,
        shell.material,
        motes.material,
        sigil.material,
      ])
        o.dispose()
      motes.geometry.dispose()
      sigil.geometry.dispose()
    },
  }
}

/** The hybrid's human shape. Hidden until the clock says otherwise. */
export function alienHuman(man) {
  const uniforms = { ...uniformsFor(), formBurst: { value: 0 } },
    group = new T.Group(),
    skins = []
  man.traverse((o) => o.isSkinnedMesh && skins.push(o))
  const [{ skeleton }] = skins
  const suit = skinned(
    formKit('alien').solid,
    solidMaterial(uniforms),
    skeleton,
    true,
  )
  suit.boundingSphere = new T.Sphere(new T.Vector3(0, 1.1, 0), 1.8)
  // The helix was wound along a wolf's spine. Stand it up.
  const helix = new T.Group(),
    sigil = auraSigil(uniforms)
  helix.rotation.x = PI / 2
  helix.position.set(0, 1.02, -0.68)
  helix.add(auraMotes(uniforms))
  group.name = 'alien-human'
  group.visible = false
  group.add(suit, helix, sigil)
  man.add(group)
  uniforms.formKind.value = forms.hybrid.id
  // The hide is cached by the model, so its colour is restored after drawing.
  let glow = 0
  for (const o of skins) {
    const before = o.onBeforeRender,
      after = o.onAfterRender
    o.onBeforeRender = function (...args) {
      before.apply(this, args)
      if (!glow) return
      const m = args[4] || o.material
      m.color.setRGB(1 - 0.5 * glow, 1 + 0.25 * glow, 1 - 0.05 * glow)
      m.emissive.setRGB(0.035 * glow, 0.11 * glow, 0.12 * glow)
    }
    o.onAfterRender = function (...args) {
      after.apply(this, args)
      if (!glow) return
      const m = args[4] || o.material
      m.color.setRGB(1, 1, 1)
      m.emissive.setRGB(0, 0, 0)
    }
  }
  return ({ kind, power, burst }, time, drop = 0, pitch = 0, bank = 0) => {
    const on = (group.visible = kind === 'hybrid' && power > 0)
    glow = on ? power : 0
    if (!on) return
    uniforms.formTime.value = time % 1000
    uniforms.formReveal.value = power
    uniforms.formBurst.value = burst
    uniforms.formPulse.value = 0.95 + 0.08 * sin(time * 2.4)
    sigil.position.y = 0.055 - drop
    sigil.rotation.set(pitch, 0, bank)
  }
}

/** Feelers at the edge of sight and glowing hands, in first person. */
export function alienView(camera) {
  const group = new T.Group(),
    stalk = new T.MeshStandardMaterial({
      color: 0x51308f,
      emissive: 0x1b0b45,
      roughness: 0.2,
    }),
    lamp = new T.MeshBasicMaterial({ color: 0x74ffb0 }),
    cast = new T.Color(0x58e0a8),
    light = new T.Color(0x14643f)
  const pair = flanks.map(([, s]) => {
    const o = new T.Group(),
      tip = [s * 0.05, -0.15, -0.16]
    o.add(
      new T.Mesh(
        whip(
          [[0, 0.05, 0], [s * 0.035, 0, -0.08], [s * 0.06, -0.07, -0.15], tip],
          0.012,
          0.005,
        ),
        stalk,
      ),
      new T.Mesh(ball(0.017, tip), lamp),
    )
    o.position.set(s * 0.2, 0.38, -0.42)
    group.add(o)
    return o
  })
  group.name = 'alien-view'
  group.visible = false
  camera.add(group)
  const plain = new Map()
  return ({ kind, power }, time, visible, motion = 1, palms = []) => {
    const k = kind === 'hybrid' ? power : 0
    group.visible = visible && k > 0
    for (const m of palms) {
      if (!plain.has(m)) plain.set(m, m.color.clone())
      m.color.copy(plain.get(m)).lerp(cast, k * 0.8)
      m.emissive.setRGB(0, 0, 0).lerp(light, k)
    }
    if (!group.visible) return
    group.position.y = 0.2 * (1 - k)
    pair.forEach((o, i) => {
      o.rotation.x = 0.07 * motion * sin(time * 1.7 + i * 2)
      o.rotation.z = 0.09 * motion * sin(time * 1.3 + i)
    })
  }
}

/** Body language for each form, added to the solved gait. */
export function carry(bones, { kind, power = 0 }, time, bite = 0) {
  if (!kind) return
  const k = power
  if (kind === 'robot') {
    // Servos: the head turns in detents and the mast holds stiff.
    const y = bones.head.rotation.y,
      scan = round(3 * sin(time * 1.1)) / 3
    bones.head.rotation.y = lerp(y, round(y * 9) / 9 + 0.13 * scan, k)
    for (let i = 1; i <= 5; i++) {
      const r = bones['tail' + i].rotation
      r.y *= 1 - 0.8 * k
      r.x = lerp(r.x, i === 1 ? -1.45 : 0.06, 0.8 * k)
    }
  } else if (kind === 'hybrid') {
    bones.head.rotation.z += 0.13 * k * sin(time * 1.4)
    bones.neck.rotation.y += 0.09 * k * sin(time * 1.9 + 1)
    bones.nape.rotation.y -= 0.09 * k * sin(time * 1.9)
    for (let i = 1; i <= 5; i++) {
      const r = bones['tail' + i].rotation
      r.x -= k * (i === 1 ? 0.85 : 0.2)
      r.y += 0.2 * k * sin(time * 3.1 - i * 0.8)
    }
  } else {
    // Head low between the shoulders, ears pinned, teeth showing.
    bones.neck.rotation.x -= 0.22 * k
    bones.head.rotation.x += 0.17 * k + 0.012 * k * sin(time * 31)
    if (!bite) bones.jaw.rotation.x -= (0.17 + 0.03 * sin(time * 23)) * k
    for (const [n, s] of flanks) {
      bones['ear' + n].rotation.x += 0.6 * k
      bones['ear' + n].rotation.y -= s * 0.3 * k
    }
    bones.tail1.rotation.x -= 0.75 * k
  }
}

let warden
/** Regalia for a grown guardian, shared across the pack. */
export function guardianRegalia(skeleton) {
  warden ||= { uniforms: uniformsFor() }
  warden.material ||= solidMaterial(warden.uniforms)
  const o = skinned(formKit('guardian').solid, warden.material, skeleton, true)
  o.name = 'guardian'
  o.visible = false
  return o
}
export function guardianTime(time) {
  if (!warden) return
  warden.uniforms.formTime.value = time % 1000
  warden.uniforms.formPulse.value = 0.85 + 0.2 * sin(time * 2.2)
}
export const guardianBuild = (a) =>
  a.guardian ? { x: 1.24, y: 1.13, z: 1.14 } : { x: 1, y: 1, z: 1 }
