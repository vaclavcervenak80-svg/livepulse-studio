// Sculpted bodies for the frontier strangers. Everything here is plain vertex
// data, so the worker can build it before the first encounter.
import * as T from 'three'
import { Body, Field, blend, noise, ramp, rgb } from '../wildlife/sculpt.js'

const { abs, sin, cos, hypot, max, min, PI, round } = Math
const sides = [
  ['L', -1],
  ['R', 1],
]
const parents = {
  chest: 'pelvis',
  head: 'chest',
  jaw: 'head',
  arm: 'chest',
  fore: 'arm',
  hand: 'fore',
  thigh: 'pelvis',
  shin: 'thigh',
  foot: 'shin',
}
function skeleton(joints) {
  const list = []
  for (const [name, at] of Object.entries(joints)) {
    const parent = parents[name]
    if (!['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'].includes(name))
      list.push({ name, parent, at })
    else
      for (const [n, s] of sides)
        list.push({
          name: name + n,
          parent:
            parent === 'chest' || parent === 'pelvis' ? parent : parent + n,
          at: [s * at[0], at[1], at[2]],
        })
  }
  return list
}
const man = {
  pelvis: [0, 0.95, 0],
  chest: [0, 1.14, 0],
  head: [0, 1.54, -0.01],
  jaw: [0, 1.655, -0.02],
  arm: [0.2, 1.425, 0.005],
  fore: [0.315, 1.17, 0.02],
  hand: [0.39, 0.93, -0.02],
  thigh: [0.1, 0.92, 0],
  shin: [0.112, 0.5, -0.02],
  foot: [0.116, 0.1, 0.015],
}
const giant = {
  pelvis: [0, 1.13, 0.02],
  chest: [0, 1.36, 0.01],
  head: [0, 1.98, -0.13],
  jaw: [0, 2.09, -0.19],
  arm: [0.41, 1.83, 0],
  fore: [0.57, 1.39, 0.03],
  hand: [0.655, 0.95, -0.05],
  thigh: [0.18, 1.1, 0.01],
  shin: [0.2, 0.6, -0.03],
  foot: [0.21, 0.11, 0.03],
}
// `fall` is 1 to land on the back or -1 to land face down, and `rest` is how
// high the body's midline then sits.
export const figures = {
  Caveman: {
    at: man,
    scale: 1.02,
    grain: 0.7,
    far: 20,
    tall: 1.8,
    fall: 1,
    rest: 0.17,
  },
  'Rabid human': {
    at: man,
    scale: 1,
    grain: 0.62,
    far: 20,
    tall: 1.8,
    fall: -1,
    rest: 0.17,
  },
  Bigfoot: {
    at: giant,
    scale: 1,
    grain: 1.15,
    far: 25,
    tall: 2.5,
    fall: -1,
    rest: 0.33,
    dealer: true,
  },
  Yeti: {
    at: giant,
    scale: 1.05,
    grain: 1.2,
    far: 25,
    tall: 2.5,
    fall: -1,
    rest: 0.33,
    dealer: true,
  },
}
for (const f of Object.values(figures)) f.bones = skeleton(f.at)

const C = Object.fromEntries(
  Object.entries({
    skin: 0xa36c4c,
    dirt: 0x573a29,
    pelt: 0x8a6034,
    peltDark: 0x2e2018,
    hair: 0x2a1b13,
    hairTip: 0x6b4a30,
    bone: 0xd8c8a2,
    wood: 0x5d3b22,
    woodDark: 0x2f1d12,
    stone: 0x6d7073,
    sinew: 0xa98a5b,
    sick: 0x9a9c84,
    bruise: 0x5f4a55,
    blood: 0x5c0c0b,
    gum: 0x3a0f10,
    shirt: 0x8e2a22,
    shirtDark: 0x1d1a1c,
    denim: 0x35465a,
    denimPale: 0x71808b,
    leather: 0x5b371f,
    leatherDark: 0x2b1a10,
    canvas: 0x8b7447,
    iron: 0x4d5358,
    steel: 0x8f999e,
    brass: 0xb5883c,
    red: 0xa82c1d,
    teal: 0x176f77,
    russet: 0x7a4a2b,
    umber: 0x2b1b13,
    amber: 0xb27a47,
    face: 0x4c342a,
    snow: 0xdfe8ee,
    frost: 0x9fb6c6,
    ice: 0x7fb0c8,
    slate: 0x5b7180,
    horn: 0x6d6559,
    black: 0x0b0908,
    foam: 0xe9ecdf,
  }).map(([k, v]) => [k, rgb(v)]),
)
const dim = (c, v) => c.map((x) => x * v)
const grit = (x, y, z, f = 200) => 0.84 + 0.32 * noise(x * f, y * f, z * f)
const matte =
  (base, dark, f = 12, rough = 0.93) =>
  (x, y, z) => ({
    c: dim(blend(base, dark, noise(x * f, y * f, z * f) * 0.65), grit(x, y, z)),
    rough,
    lie: 1,
  })
const wood = (x, y, z) => ({
  c: dim(
    blend(C.wood, C.woodDark, noise(x * 45, y * 45, z * 45) * 0.8),
    grit(x, y, z, 120),
  ),
  rough: 0.85,
})
const metal =
  (c, rough = 0.36) =>
  (x, y, z) => ({
    c: dim(c, 0.6 + 0.7 * noise(x * 42, y * 42, z * 42)),
    rough,
  })
const leather = matte(C.leather, C.leatherDark, 20, 0.66)
const crease = (x, y, z, f) =>
  (abs(noise(x * f, y * f * 1.6, z * f) - 0.5) * 2 - 0.35) ** 2

// Rigid primitives, positioned in the rest pose and bound to one bone.
function kit(body, res) {
  const n = (v, least = 5) => max(least, round(v * res))
  return {
    n,
    ball(bone, c, r, shade, rot = 0) {
      const g = new T.SphereGeometry(1, n(16, 6), n(11, 4)).scale(...r)
      if (rot) g.rotateX(rot)
      body.add(g.translate(...c), bone, shade)
    },
    box(bone, c, d, shade, rot = [0, 0, 0]) {
      body.add(
        new T.BoxGeometry(...d)
          .rotateX(rot[0])
          .rotateY(rot[1])
          .rotateZ(rot[2])
          .translate(...c),
        bone,
        shade,
      )
    },
    ring(bone, c, r, w, shade, rot = [0, 0, 0], scale = [1, 1, 1]) {
      body.add(
        new T.TorusGeometry(r, w, n(8, 4), n(30, 12))
          .scale(...scale)
          .rotateX(rot[0])
          .rotateY(rot[1])
          .rotateZ(rot[2])
          .translate(...c),
        bone,
        shade,
      )
    },
    // Tapered cylinder between two points; a zero end radius makes a spike.
    rod(bone, a, b, r, s, shade, sides = 9) {
      const from = new T.Vector3(...a),
        to = new T.Vector3(...b),
        way = to.clone().sub(from)
      const g = new T.CylinderGeometry(s, r, way.length(), n(sides, 4))
      g.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          way.normalize(),
        ),
      )
      from.lerp(to, 0.5)
      body.add(g.translate(from.x, from.y, from.z), bone, shade)
    },
    turned(bone, c, points, shade, rot = [0, 0, 0], seg = 22) {
      body.add(
        new T.LatheGeometry(
          points.map((p) => new T.Vector2(...p)),
          n(seg, 9),
        )
          .rotateX(rot[0])
          .rotateY(rot[1])
          .rotateZ(rot[2])
          .translate(...c),
        bone,
        shade,
      )
    },
    tube: (points, r, bone, shade, o = {}) =>
      body.tube(
        points,
        [].concat(r, r).slice(0, max(2, [].concat(r).length)),
        bone,
        shade,
        {
          sides: n(o.sides || 8, 4),
          steps: n(o.steps || 18, 6),
          ...(o.flat && { flat: o.flat }),
          ...(o.face && { face: o.face }),
        },
      ),
  }
}
function eyes(k, x, y, z, r, white, iris) {
  for (const s of [-1, 1]) {
    k.ball('head', [s * x, y, z], [r, r, r], { c: white, rough: 0.12 })
    k.ball('head', [s * x, y, z - r * 0.55], [r * 0.58, r * 0.58, r * 0.55], {
      c: iris,
      rough: 0.08,
    })
    k.ball('head', [s * x, y, z - r * 0.86], [r * 0.3, r * 0.3, r * 0.28], {
      c: C.black,
      rough: 0.05,
    })
  }
}
// Palm, four curled fingers and a thumb. Claws are drawn as separate horn.
function handField(f, n, s, at, size, curl, spread = 1) {
  const [x, y, z] = [s * at[0], at[1], at[2]]
  const p = (a, b, c) => [x + s * a * size, y + b * size, z + c * size]
  f.ball(
    'hand' + n,
    p(0.004, -0.045, 0),
    [0.024 * size, 0.055 * size, 0.045 * size],
    0.02 * size,
  )
  const tips = []
  for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 0.023,
      long = [0.9, 1, 0.96, 0.78][i]
    const k0 = p(0.004, -0.085, a),
      k1 = p(
        0.004 - curl * 0.012,
        -0.085 - 0.042 * long,
        a * (1 + 0.4 * spread),
      ),
      k2 = p(
        0.004 - curl * 0.045,
        -0.085 - (0.075 - 0.028 * curl) * long,
        a * (1 + 0.7 * spread),
      )
    f.cone('hand' + n, k0, k1, 0.0125 * size, 0.0115 * size, 0.009 * size)
    f.cone('hand' + n, k1, k2, 0.0115 * size, 0.0085 * size, 0.006 * size)
    tips.push([k1, k2])
  }
  const t0 = p(-0.004, -0.03, -0.035),
    t1 = p(-0.018, -0.075, -0.062)
  f.cone('hand' + n, t0, t1, 0.0165 * size, 0.0105 * size, 0.012 * size)
  tips.push([t0, t1])
  return tips
}
function claws(k, bone, tips, r, long, shade) {
  for (const [a, b] of tips) {
    const l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
    const d = b.map((v, i) => (v - a[i]) / l)
    k.rod(
      bone,
      b,
      b.map((v, i) => v + d[i] * long),
      r,
      r * 0.12,
      shade,
      6,
    )
  }
}

function manHead(body, k, h, spec) {
  // A broad jaw and separate chin let both characters roar and snap.
  const { brow = 1, open = 0.5, skin, hair, beard = 0 } = spec
  const f = new Field({
    soft: () => 0.018,
    warp: (x, y, z) => 0.0016 * (noise(x * 70, y * 70, z * 70) - 0.5),
  })
  const rx = 0.077 + 0.006 * brow
  f.ball('head', [0, 1.705, 0.004], [rx, 0.095, 0.1], 0.03)
  f.cone('chest', [0, 1.46, 0.02], [0, 1.55, 0.008], 0.066, 0.058, 0.03)
  f.cone('head', [0, 1.55, 0.008], [0, 1.64, 0.008], 0.058, 0.058, 0.03)
  f.ball('head', [0, 1.665, -0.055], [0.052, 0.04, 0.045], 0.03)
  const chin = 1.605 - 0.022 * open
  f.ball('jaw', [0, chin + 0.005, -0.052], [0.045, 0.026, 0.047], 0.012)
  f.ball('jaw', [0, chin - 0.004, -0.083], [0.025, 0.02, 0.019], 0.016)
  for (const s of [-1, 1]) {
    f.cone(
      'jaw',
      [s * 0.055, 1.64, -0.005],
      [s * 0.035, chin, -0.055],
      0.023,
      0.02,
      0.018,
    )
    f.ball('head', [s * 0.043, 1.677, -0.068], [0.022, 0.015, 0.022], 0.018)
    f.ball('head', [s * 0.013, 1.668, -0.109], [0.012, 0.0095, 0.012], 0.008)
    f.ball('head', [s * 0.083, 1.69, 0.008], [0.011, 0.028, 0.02], 0.006)
    f.ball('head', [s * 0.032, 1.698, -0.099], [0.019, 0.0105, 0.021], 0.008, {
      cut: true,
    })
  }
  f.cone('head', [0, 1.708, -0.092], [0, 1.673, -0.119], 0.01, 0.0155, 0.012)
  f.cone(
    'head',
    [-0.045, 1.7175, -0.083 - 0.009 * brow],
    [0.045, 1.7175, -0.083 - 0.009 * brow],
    0.0105 + 0.005 * brow,
    0.0105 + 0.005 * brow,
    0.014,
  )
  const mouth = [0, 1.632 - 0.012 * open, -0.099]
  f.ball('head', mouth, [0.027, 0.0055 + 0.013 * open, 0.045], 0.005, {
    cut: true,
  })
  body.carve(
    f,
    [-0.12, 1.47, -0.16],
    [0.12, 1.83, 0.13],
    h,
    (x, y, z) => {
      const inMouth = ramp(
        1.3,
        1,
        hypot(
          x / 0.029,
          (y - mouth[1]) / (0.008 + 0.014 * open),
          (z - mouth[2]) / 0.046,
        ),
      )
      const scalp =
        hair *
        max(
          ramp(0.0, 0.03, z) * ramp(1.58, 1.62, y),
          ramp(1.745, 1.765, y + z * 0.25),
        )
      const chinHair =
        beard *
        ramp(0.02, -0.02, z) *
        max(
          ramp(1.652, 1.63, y + abs(x) * 0.12),
          ramp(0.037, 0.05, abs(x)) * ramp(1.69, 1.65, y),
        )
      const bushy =
        ramp(0.013, 0.007, abs(y - 1.724 + abs(x) * 0.12)) *
        ramp(-0.07, -0.085, z) *
        ramp(0.064, 0.05, abs(x)) *
        ramp(0.002, 0.012, abs(x))
      const g = noise(x * 210, y * 210, z * 210)
      let c = skin(x, y, z)
      const socket = ramp(
        0.024,
        0.014,
        hypot(abs(x) - 0.032, (y - 1.698) * 1.3, z + 0.09),
      )
      c = blend(c, spec.shadow, socket * 0.75)
      const coat = max(scalp, chinHair, bushy * min(1, brow + 0.35))
      c = blend(
        c,
        blend(C.hair, C.hairTip, g * spec.grey),
        coat * (1 - inMouth),
      )
      c = blend(c, C.gum, inMouth)
      return {
        c,
        fur: (0.034 * scalp + 0.03 * chinHair + 0.008 * bushy) * (1 - inMouth),
        rough: inMouth > 0.5 ? 0.3 : 0.62 + 0.3 * coat,
        lie: 0.9,
        frost: 0.25 * coat,
      }
    },
    { occlude: 0.018 },
  )
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.0072,
      z = -0.096 + abs(i) * 0.0032,
      fang = abs(i) === 2 ? 1.5 : 1
    const tooth = {
      c: dim(blend(C.bone, C.hair, 0.12 + 0.3 * noise(i * 3, 1, 1)), 0.85),
      rough: 0.35,
    }
    k.rod(
      'head',
      [x, mouth[1] + 0.008 + 0.012 * open, z],
      [x, mouth[1] + 0.004 + 0.012 * open - 0.008 * fang, z],
      0.0043,
      0.0026,
      tooth,
      5,
    )
    k.rod(
      'jaw',
      [x, mouth[1] - 0.01 - 0.011 * open, z],
      [x, mouth[1] - 0.004 - 0.011 * open + 0.005 * fang, z],
      0.0042,
      0.0026,
      tooth,
      5,
    )
  }
}
function caveman(body, detail) {
  const q = detail ? 1 : 2,
    k = kit(body, detail ? 1 : 0.55)
  const tan = (x, y, z) =>
    dim(
      blend(
        C.skin,
        C.dirt,
        0.75 * ramp(0.42, 0.72, noise(x * 13, y * 13, z * 13)) +
          0.35 * ramp(0.35, 0.1, y),
      ),
      grit(x, y, z),
    )
  // Bare arms and legs.
  const f = new Field({
    soft: () => 0.022,
    warp: (x, y, z) => 0.004 * (noise(x * 28, y * 28, z * 28) - 0.5),
  })
  f.ball('chest', [0, 1.32, 0], [0.205, 0.19, 0.145], 0.05)
  f.cone('chest', [-0.12, 1.435, 0.01], [0.12, 1.435, 0.01], 0.078, 0.078, 0.06)
  for (const s of [-1, 1])
    f.ball('chest', [s * 0.08, 1.35, -0.088], [0.11, 0.075, 0.052], 0.07)
  const nails = {}
  for (const [n, s] of sides) {
    f.ball('arm' + n, [s * 0.205, 1.415, 0.005], [0.078, 0.078, 0.076], 0.04)
    f.cone(
      'arm' + n,
      [s * 0.21, 1.4, 0.005],
      [s * 0.312, 1.18, 0.02],
      0.06,
      0.047,
      0.03,
      0.014,
    )
    f.cone(
      'fore' + n,
      [s * 0.315, 1.17, 0.02],
      [s * 0.385, 0.95, -0.016],
      0.052,
      0.033,
      0.02,
      0.01,
    )
    f.cone(
      'thigh' + n,
      [s * 0.1, 0.92, 0],
      [s * 0.112, 0.52, -0.02],
      0.1,
      0.064,
      0.04,
      0.008,
    )
    f.ball('shin' + n, [s * 0.112, 0.5, -0.032], [0.052, 0.06, 0.05], 0.025)
    f.cone(
      'shin' + n,
      [s * 0.112, 0.48, -0.005],
      [s * 0.116, 0.12, 0.018],
      0.06,
      0.042,
      0.03,
      0.012,
    )
    nails[n] = handField(f, n, s, man.hand, 1.16, n === 'R' ? 1 : 0.55)
  }
  body.carve(
    f,
    [-0.56, 0.24, -0.24],
    [0.56, 1.56, 0.22],
    0.0125 * q,
    (x, y, z) => {
      const hairy =
        ramp(0.14, 0.02, abs(x)) * ramp(-0.08, -0.12, z) * ramp(1.2, 1.3, y) +
        ramp(1.2, 1.1, y) * ramp(0.27, 0.33, abs(x)) * ramp(0.94, 1, y) +
        ramp(0.72, 0.5, y) * ramp(0.24, 0.2, abs(x))
      return {
        c: blend(tan(x, y, z), C.hair, 0.42 * hairy),
        fur: 0.011 * hairy,
        rough: 0.68,
        lie: 1,
      }
    },
    { occlude: 0.07 },
  )
  // A spotted hide hung from one shoulder, with a torn hem.
  const v = new Field({
    soft: () => 0.045,
    warp: (x, y, z) =>
      0.012 * crease(x, y, z, 13) +
      0.05 * ramp(0.76, 0.6, y) * noise(Math.atan2(x, z) * 5 + 9, 2, 3),
  })
  v.ball('chest', [0, 1.29, 0.002], [0.226, 0.23, 0.17], 0.05)
  v.cone('chest', [-0.17, 1.44, 0.012], [-0.04, 1.42, 0.01], 0.09, 0.095, 0.05)
  v.ball('pelvis', [0, 0.99, 0.004], [0.222, 0.2, 0.17], 0.09)
  for (const [n, s] of sides)
    v.cone(
      'thigh' + n,
      [s * 0.1, 0.94, 0],
      [s * 0.128, 0.7, -0.004],
      0.125,
      0.142,
      0.08,
    )
  v.slice([0.0, 1.4, 0], [0.62, 0.784, 0], 0.012)
  v.slice([0, 0.66, 0], [0, -1, 0], 0.012)
  body.carve(
    v,
    [-0.36, 0.58, -0.25],
    [0.36, 1.58, 0.25],
    0.0145 * q,
    (x, y, z) => {
      const bend = 2.2 * noise(x * 9, y * 9, z * 9 + 5),
        cell = noise(x * 16 + 7 + bend, y * 14 - bend, z * 16 + bend),
        spot = ramp(0.6, 0.67, cell) * (1 - ramp(0.79, 0.84, cell))
      return {
        c: dim(
          blend(
            blend(C.pelt, C.hairTip, noise(x * 5, y * 5, z * 5)),
            C.peltDark,
            spot * 0.9,
          ),
          grit(x, y, z, 90),
        ),
        fur: 0.028 + 0.016 * ramp(0.78, 0.66, y),
        lie: 1,
        frost: 0.35 * ramp(1.3, 1.45, y),
      }
    },
    { occlude: 0.08 },
  )
  // Fur mantle, rope belt and wrapped boots.
  const m = new Field({
    soft: () => 0.05,
    warp: (x, y, z) => 0.026 * (noise(x * 21, y * 14, z * 21) - 0.5),
  })
  m.cone('chest', [-0.2, 1.45, 0.02], [0.02, 1.5, 0.075], 0.075, 0.075, 0.05)
  m.cone('chest', [0.02, 1.5, 0.075], [0.16, 1.47, 0.05], 0.07, 0.055, 0.05)
  m.cone('armL', [-0.21, 1.44, 0.01], [-0.25, 1.35, 0.015], 0.09, 0.08, 0.05)
  for (const [n, s] of sides) {
    m.cone(
      'shin' + n,
      [s * 0.112, 0.36, 0],
      [s * 0.116, 0.14, 0.018],
      0.078,
      0.066,
      0.03,
    )
    m.cone(
      'foot' + n,
      [s * 0.117, 0.075, 0.035],
      [s * 0.122, 0.06, -0.12],
      0.062,
      0.057,
      0.04,
    )
  }
  m.slice([0, 0.012, 0], [0, -1, 0], 0.01)
  body.carve(
    m,
    [-0.38, -0.02, -0.24],
    [0.38, 1.64, 0.2],
    0.0145 * q,
    (x, y, z) => ({
      c: blend(C.peltDark, C.hairTip, 0.75 * noise(x * 30, y * 11, z * 30)),
      fur: (y > 1 ? 0.048 : 0.025) * ramp(0.02, 0.07, y),
      lie: 1,
      frost: 0.5,
    }),
    { occlude: 0.06 },
  )
  for (const [n, s] of sides)
    for (let i = 0; i < 3; i++)
      k.ring(
        'shin' + n,
        [s * 0.114, 0.17 + i * 0.07, 0.012],
        0.083 - i * 0.001,
        0.0062,
        matte(C.sinew, C.leather),
        [PI / 2 + (i % 2 ? 0.25 : -0.25), 0, 0],
      )
  k.ring(
    'pelvis',
    [0, 1.045, 0],
    0.216,
    0.014,
    matte(C.sinew, C.leather),
    [PI / 2, 0, 0],
    [1.02, 0.79, 1],
  )
  k.rod(
    'pelvis',
    [-0.06, 1.04, -0.185],
    [-0.075, 0.86, -0.2],
    0.012,
    0.008,
    matte(C.sinew, C.leather),
  )
  // Tooth necklace.
  const loop = (t) => [
    0.115 * sin(t),
    1.515 - 0.135 * (0.5 + 0.5 * cos(t)),
    -0.03 - 0.145 * (0.5 + 0.5 * cos(t)),
  ]
  k.tube(
    [-2.6, -1.8, -0.9, 0, 0.9, 1.8, 2.6].map(loop),
    0.0045,
    'chest',
    leather,
  )
  for (let i = -4; i <= 4; i++) {
    const [x, y, z] = loop(i * 0.3)
    k.rod(
      'chest',
      [x, y, z - 0.008],
      [x * 1.05, y - 0.045 + 0.003 * abs(i), z - 0.02],
      0.009,
      0.001,
      { c: C.bone, rough: 0.42 },
      6,
    )
  }
  manHead(body, k, 0.0052 * q, {
    brow: 1.5,
    open: 0.35,
    skin: tan,
    shadow: C.dirt,
    hair: 1,
    beard: 1,
    grey: 0.8,
  })
  eyes(
    k,
    0.032,
    1.698,
    -0.0835,
    0.0118,
    [0.48, 0.42, 0.34],
    [0.12, 0.055, 0.02],
  )
  // Heavy mane and beard mass below the shell hair.
  const h = new Field({
    soft: () => 0.03,
    warp: (x, y, z) => 0.03 * (noise(x * 36, y * 13, z * 36) - 0.5),
  })
  h.ball('head', [0, 1.735, 0.035], [0.105, 0.105, 0.105], 0.03)
  h.ball('head', [0, 1.63, 0.075], [0.105, 0.125, 0.06], 0.04)
  for (const s of [-1, 1])
    h.cone(
      'head',
      [s * 0.088, 1.72, 0.025],
      [s * 0.1, 1.55, 0.02],
      0.032,
      0.02,
      0.03,
    )
  h.cone('jaw', [-0.04, 1.6, -0.05], [0.04, 1.6, -0.05], 0.031, 0.031, 0.02)
  h.cone('jaw', [0, 1.582, -0.076], [0.005, 1.475, -0.096], 0.04, 0.012, 0.03)
  h.ball('head', [0, 1.672, -0.12], [0.072, 0.062, 0.085], 0.012, { cut: true })
  body.carve(
    h,
    [-0.17, 1.42, -0.17],
    [0.17, 1.87, 0.18],
    0.0085 * q,
    (x, y, z) => ({
      c: blend(C.hair, C.hairTip, 0.85 * noise(x * 60, y * 16, z * 60)),
      fur: 0.04,
      lie: 1,
      frost: 0.4,
    }),
    { occlude: 0.03 },
  )
  // Fire-hardened club with flint teeth. It rests forward from the right fist.
  const [hx, hy, hz] = [
    man.hand[0] + 0.001,
    man.hand[1] - 0.1,
    man.hand[2] - 0.006,
  ]
  const spine = [
    [0, 0, 0.17],
    [0, 0, 0],
    [0.004, 0.012, -0.24],
    [-0.006, 0.02, -0.47],
    [0, 0.026, -0.66],
  ].map(([x, y, z]) => [hx + x, hy + y, hz + z])
  body.tube(spine, [0.021, 0.02, 0.027, 0.047, 0.072, 0.062], 'handR', wood, {
    sides: k.n(12, 6),
    steps: k.n(24, 9),
    knob: 0.38,
  })
  k.ball('handR', [hx, hy + 0.027, hz - 0.66], [0.063, 0.063, 0.045], wood)
  k.ball('handR', [hx, hy, hz + 0.17], [0.027, 0.027, 0.022], wood)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      z = hz - 0.46 - 0.022 * i,
      y = hy + 0.022
    k.rod(
      'handR',
      [hx + cos(a) * 0.045, y + sin(a) * 0.045, z],
      [hx + cos(a) * 0.125, y + sin(a) * 0.125, z - 0.02],
      0.022,
      0.002,
      metal(C.stone, 0.6),
      4,
    )
  }
  for (const z of [-0.36, -0.385, 0.08, 0.1])
    k.ring(
      'handR',
      [hx, hy + (z < 0 ? 0.017 : 0), hz + z],
      z < 0 ? 0.041 : 0.022,
      0.007,
      matte(C.sinew, C.leather),
    )
}
function rabid(body, detail) {
  const q = detail ? 1 : 2,
    k = kit(body, detail ? 1 : 0.55)
  const pale = (x, y, z) => {
    const vein = ramp(0.06, 0.02, abs(noise(x * 34, y * 22, z * 34) - 0.5))
    const gore =
      ramp(0.5, 0.68, noise(x * 42, y * 30, z * 42)) *
      ramp(1.66, 1.62, y) *
      ramp(-0.03, -0.075, z) *
      ramp(1.4, 1.5, y)
    return dim(
      blend(
        blend(
          C.sick,
          C.bruise,
          0.4 * vein + 0.4 * ramp(0.55, 0.75, noise(x * 9, y * 9, z * 9)),
        ),
        C.blood,
        gore,
      ),
      grit(x, y, z),
    )
  }
  const flannel = (x, y, z) => {
    const a = Math.atan2(x, -z) * 0.17,
      band = (v, w) =>
        ramp(w, w - 0.004, abs((((v % 0.09) + 0.09) % 0.09) - 0.045))
    const dark = 0.5 * band(a, 0.018) + 0.5 * band(y, 0.018)
    const stain =
      ramp(0.55, 0.7, noise(x * 8 + 3, y * 7, z * 8)) * ramp(-0.02, -0.08, z)
    return {
      c: dim(
        blend(blend(C.shirt, C.shirtDark, dark * 0.92), C.blood, stain * 0.75),
        grit(x, y, z, 260) * 0.95,
      ),
      rough: 0.95,
      lie: 1,
      frost: 0.25 * ramp(1.4, 1.5, y),
    }
  }
  // Emaciated limbs first; torn cloth sits outside them.
  const f = new Field({ soft: () => 0.02 })
  f.ball('chest', [0, 1.31, 0.01], [0.155, 0.185, 0.105], 0.04)
  f.cone('chest', [-0.13, 1.44, 0.02], [0.13, 1.44, 0.02], 0.05, 0.05, 0.04)
  const nails = {}
  for (const [n, s] of sides) {
    f.cone(
      'arm' + n,
      [s * 0.195, 1.42, 0.005],
      [s * 0.312, 1.18, 0.02],
      0.043,
      0.034,
      0.02,
    )
    f.ball('fore' + n, [s * 0.317, 1.168, 0.027], [0.036, 0.038, 0.037], 0.015)
    f.cone(
      'fore' + n,
      [s * 0.316, 1.16, 0.02],
      [s * 0.387, 0.945, -0.016],
      0.037,
      0.0235,
      0.02,
      0.004,
    )
    f.cone(
      'thigh' + n,
      [s * 0.103, 0.6, -0.012],
      [s * 0.112, 0.5, -0.02],
      0.052,
      0.05,
      0.02,
    )
    f.cone(
      'shin' + n,
      [s * 0.112, 0.5, -0.02],
      [s * 0.116, 0.1, 0.016],
      0.049,
      0.034,
      0.02,
      0.006,
    )
    f.ball('foot' + n, [s * 0.118, 0.045, 0.035], [0.037, 0.043, 0.045], 0.03)
    f.cone(
      'foot' + n,
      [s * 0.118, 0.055, -0.01],
      [s * 0.124, 0.032, -0.13],
      0.036,
      0.03,
      0.03,
    )
    for (let i = 0; i < 5; i++)
      f.ball(
        'foot' + n,
        [s * (0.095 + i * 0.0155), 0.019, -0.17 + 0.0045 * i * i * 0.6],
        [0.0095, 0.013, 0.021],
        0.008,
      )
    nails[n] = handField(f, n, s, man.hand, 1.13, 0.75, 1.8)
  }
  f.slice([0, 0.006, 0], [0, -1, 0], 0.004)
  body.carve(
    f,
    [-0.54, -0.02, -0.22],
    [0.54, 1.52, 0.16],
    0.0108 * q,
    (x, y, z) => ({
      c: blend(
        pale(x, y, z),
        C.blood,
        0.8 *
          ramp(0.93, 0.8, y) *
          ramp(0.32, 0.36, abs(x)) *
          ramp(0.35, 0.6, noise(x * 25, y * 25, z * 25)),
      ),
      rough: 0.6,
      lie: 1,
      frost: 0.3 * ramp(0.15, 0.04, y),
    }),
    { occlude: 0.05 },
  )
  for (const [n] of sides)
    claws(k, 'hand' + n, nails[n], 0.0085, 0.028, {
      c: dim(C.bone, 0.45),
      rough: 0.4,
    })
  const v = new Field({
    soft: () => 0.04,
    warp: (x, y, z) =>
      0.013 * crease(x, y, z, 14) +
      0.055 * ramp(0.96, 0.86, y) * noise(Math.atan2(x, z) * 6 + 9, 4, 4) +
      0.055 *
        ramp(1.13, 1.02, y) *
        ramp(0.24, 0.29, abs(x)) *
        noise(z * 60, 2, 3),
  })
  v.ball('chest', [0, 1.31, 0.008], [0.182, 0.2, 0.132], 0.05)
  v.cone(
    'chest',
    [-0.12, 1.425, 0.018],
    [0.12, 1.425, 0.018],
    0.074,
    0.074,
    0.05,
  )
  v.ball('pelvis', [0, 1.0, 0.004], [0.178, 0.2, 0.128], 0.08)
  v.cone('armL', [-0.18, 1.42, 0.005], [-0.312, 1.18, 0.02], 0.064, 0.055, 0.04)
  v.cone(
    'foreL',
    [-0.315, 1.17, 0.02],
    [-0.36, 1.04, -0.002],
    0.055,
    0.052,
    0.025,
  )
  v.cone('armR', [0.18, 1.42, 0.005], [0.265, 1.28, 0.012], 0.064, 0.063, 0.04)
  v.slice([0, 0.845, 0], [0, -1, 0], 0.01)
  v.ball('chest', [0, 1.5, -0.075], [0.05, 0.115, 0.075], 0.014, { cut: true })
  // Claw tears expose the ribs.
  for (let i = 0; i < 3; i++)
    v.ball(
      'chest',
      [0.075 + i * 0.03, 1.25 - i * 0.018, -0.13],
      [0.0085, 0.085, 0.045],
      0.006,
      { cut: true, rot: [0, 0, 0.42] },
    )
  body.carve(v, [-0.46, 0.79, -0.2], [0.42, 1.56, 0.2], 0.0125 * q, flannel, {
    occlude: 0.07,
  })
  const j = new Field({
    soft: () => 0.03,
    warp: (x, y, z) =>
      0.011 * crease(x, y, z, 17) +
      0.055 * ramp(0.34, 0.2, y) * noise(z * 50, x * 50, 3),
  })
  j.cone(
    'pelvis',
    [-0.055, 0.95, 0.005],
    [0.055, 0.95, 0.005],
    0.115,
    0.115,
    0.05,
  )
  for (const [n, s] of sides) {
    j.cone(
      'thigh' + n,
      [s * 0.09, 0.9, 0.004],
      [s * 0.11, 0.51, -0.018],
      0.093,
      0.071,
      0.03,
    )
    j.cone(
      'shin' + n,
      [s * 0.112, 0.5, -0.018],
      [s * 0.116, n === 'L' ? 0.13 : 0.3, 0.012],
      0.07,
      0.066,
      0.03,
    )
  }
  j.ball('shinR', [0.115, 0.505, -0.09], [0.043, 0.05, 0.05], 0.008, {
    cut: true,
  })
  j.slice([0, 0.12, 0], [0, -1, 0], 0.01)
  body.carve(
    j,
    [-0.25, 0.08, -0.2],
    [0.25, 1.09, 0.2],
    0.0125 * q,
    (x, y, z) => {
      const worn = 0.65 * ramp(0.2, 0, abs(y - 0.57)) * ramp(0, -0.07, z)
      return {
        c: dim(
          blend(
            blend(
              C.denim,
              C.denimPale,
              worn + 0.25 * noise(x * 13, y * 13, z * 13),
            ),
            C.dirt,
            0.65 * ramp(0.4, 0.12, y),
          ),
          grit(x, y, z, 260),
        ),
        rough: 0.94,
        lie: 1,
        frost: 0.4 * ramp(0.4, 0.15, y),
      }
    },
    { occlude: 0.06 },
  )
  manHead(body, k, 0.0052 * q, {
    brow: 0.45,
    open: 1.25,
    skin: pale,
    shadow: C.bruise.map((c) => c * 0.35),
    hair: 0.75,
    grey: 0.35,
  })
  eyes(k, 0.032, 1.698, -0.0835, 0.0125, [0.62, 0.3, 0.2], [0.55, 0.04, 0.01])
  // Lank strands and strings of foam.
  for (let i = 0; i < 15; i++) {
    const a = -2.35 + i * 0.335,
      r = 0.082
    if (abs(a) > 2.4) continue
    const x = sin(a) * r,
      z = 0.018 + cos(a) * r
    k.tube(
      [
        [x * 0.5, 1.8, z * 0.55],
        [x * 1.09, 1.745, z * 1.08],
        [x * 1.17, 1.65 - 0.03 * noise(i, 3, 2), z + 0.012],
        [
          x * 1.2 + 0.01 * sin(i * 7),
          1.57 - 0.05 * noise(i, 1, 7),
          z + 0.018 + 0.012 * cos(i * 5),
        ],
      ],
      [0.013, 0.015, 0.009, 0.001],
      'head',
      { c: blend(C.hair, C.hairTip, 0.5 * noise(i, 9, 4)), rough: 0.55 },
      { sides: 5, steps: 10, flat: 0.5 },
    )
  }
  for (let i = 0; i < 17; i++) {
    const x = ((i * 0.618) % 1) * 0.052 - 0.026,
      y = 1.601 - 0.022 * noise(i, 2, 5)
    k.ball(
      'jaw',
      [x, y, -0.101 + abs(x) * 0.7],
      [0.0034, 0.003 + 0.0045 * noise(i, 7, 1), 0.0034],
      { c: C.foam, rough: 0.16 },
    )
  }
}

const packs = {
  Bigfoot: { cloth: C.red, bag: C.canvas },
  Yeti: { cloth: C.teal, bag: C.leather },
}
function shield(k, bone, [x, y, z], r, yaw, paint, spokes) {
  // A dished timber round, iron bound, facing local +z before it is turned.
  const turn = new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
  const p = (a, b, c) => new T.Vector3(a, b, c).applyMatrix4(turn).toArray()
  k.turned(
    bone,
    [x, y, z],
    [
      [0.001, -0.028],
      [r * 0.96, -0.012],
      [r, 0],
      [r * 0.96, 0.012],
      [r * 0.55, 0.034],
      [0.001, 0.044],
    ],
    (a, b, c) => {
      const inv = new T.Vector3(a, b, c).applyMatrix4(turn.clone().invert())
      const angle = Math.atan2(inv.y, inv.x)
      const field = sin(angle * spokes) > 0
      const seam = ramp(0.006, 0.002, abs(((inv.x + 9) % 0.075) - 0.0375))
      return {
        c: dim(
          blend(
            field ? paint : C.bone,
            C.woodDark,
            0.22 + 0.4 * noise(a * 24, b * 7, c * 24) + seam * 0.3,
          ),
          grit(a, b, c),
        ),
        rough: 0.76,
      }
    },
    [PI / 2, yaw, 0],
    34,
  )
  k.ring(bone, [x, y, z], r, 0.016, metal(C.iron), [0, yaw, 0])
  k.ball(
    bone,
    p(0, 0, 0.045),
    [r * 0.24, r * 0.24, r * 0.24],
    metal(C.steel, 0.28),
  )
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4 + 0.2
    k.ball(
      bone,
      p(cos(a) * r * 0.86, sin(a) * r * 0.86, 0.022),
      [0.013, 0.013, 0.013],
      metal(C.brass, 0.3),
    )
  }
}
function wares(body, k, q, kind) {
  const { cloth, bag } = packs[kind]
  const fabric = matte(cloth, dim(cloth, 0.35), 18)
  // Ash pack frame, canvas body and a tied bedroll.
  for (const s of [-1, 1]) {
    k.tube(
      [
        [s * 0.27, 1.13, 0.37],
        [s * 0.28, 1.6, 0.39],
        [s * 0.26, 2.13, 0.37],
      ],
      0.022,
      'chest',
      wood,
      { steps: 12 },
    )
    body.tube(
      [
        [s * 0.23, 1.3, 0.33],
        [s * 0.38, 1.42, 0.1],
        [s * 0.32, 1.6, -0.285],
        [s * 0.26, 1.83, -0.27],
        [s * 0.23, 2.035, -0.04],
        [s * 0.22, 1.98, 0.2],
        [s * 0.23, 1.88, 0.36],
      ],
      [0.038, 0.038],
      'chest',
      leather,
      {
        sides: k.n(8, 5),
        steps: k.n(34, 14),
        flat: 0.3,
        face: (x, y, z) => [x * 0.7, max(0, y - 1.8) * 4, z],
      },
    )
    k.box(
      'chest',
      [s * 0.285, 1.72, -0.305],
      [0.085, 0.06, 0.018],
      metal(C.brass, 0.3),
      [0.25, 0, 0],
    )
  }
  for (const y of [1.19, 1.62, 2.06])
    k.rod('chest', [-0.31, y, 0.385], [0.31, y, 0.385], 0.019, 0.019, wood)
  const f = new Field({
    soft: () => 0.05,
    warp: (x, y, z) => 0.014 * crease(x, y, z, 12),
  })
  f.box('chest', [0, 1.53, 0.5], [0.255, 0.3, 0.135], 0.075, 0, 0.03)
  f.box('chest', [0, 1.75, 0.51], [0.268, 0.095, 0.152], 0.06, 0, 0.012)
  for (const s of [-1, 1])
    f.box(
      'chest',
      [s * 0.285, 1.42, 0.49],
      [0.065, 0.12, 0.09],
      0.035,
      0,
      0.012,
    )
  body.carve(
    f,
    [-0.42, 1.17, 0.32],
    [0.42, 1.92, 0.7],
    0.019 * q,
    (x, y, z) => ({
      ...matte(bag, C.leatherDark, 13)(x, y, z),
      frost: 0.75 * ramp(1.75, 1.85, y),
    }),
    { occlude: 0.06 },
  )
  k.rod(
    'chest',
    [-0.36, 1.955, 0.5],
    [0.36, 1.955, 0.5],
    0.108,
    0.108,
    (x, y, z) => ({
      ...fabric(x, y, z),
      c:
        abs(((x + 9) % 0.18) - 0.09) < 0.024
          ? dim(C.bone, 0.8)
          : fabric(x, y, z).c,
      frost: 0.6,
    }),
    18,
  )
  for (const s of [-1, 1]) {
    k.ring('chest', [s * 0.2, 1.955, 0.5], 0.112, 0.013, leather, [
      0,
      PI / 2,
      0,
    ])
    // Rolled cloth shows a spiral at each end.
    for (const r of [0.035, 0.07])
      k.ring(
        'chest',
        [s * 0.361, 1.955, 0.5],
        r,
        0.006,
        matte(C.bone, C.canvas),
        [0, PI / 2, 0],
      )
  }
  // The stock: shields for the back, a helm, a wolf barding plate and collars.
  shield(k, 'chest', [0, 1.5, 0.69], 0.275, 0, cloth, kind === 'Yeti' ? 3 : 2)
  shield(
    k,
    'chest',
    [-0.415, 1.52, 0.45],
    0.2,
    -PI / 2,
    kind === 'Yeti' ? C.slate : C.teal,
    2,
  )
  const helm = [0.43, 1.78, 0.43]
  k.rod('chest', [0.27, 1.98, 0.4], [0.45, 1.99, 0.43], 0.013, 0.011, wood)
  k.rod('chest', [0.43, 1.99, 0.43], [0.43, 1.9, 0.43], 0.005, 0.005, leather)
  k.turned(
    'chest',
    helm,
    [
      [0.17, -0.02],
      [0.165, -0.004],
      [0.116, 0.022],
      [0.112, 0.06],
      [0.086, 0.108],
      [0.04, 0.132],
      [0.001, 0.138],
    ],
    metal(C.steel, 0.28),
  )
  k.ring(
    'chest',
    [helm[0], helm[1] + 0.022, helm[2]],
    0.115,
    0.009,
    metal(C.brass, 0.3),
    [PI / 2, 0, 0],
  )
  for (const [i, y] of [1.5, 1.33].entries()) {
    const c = [0.44, y, 0.45 - i * 0.05]
    k.ring(
      'chest',
      c,
      0.085,
      0.017,
      matte(C.black, C.shirtDark),
      [0, PI / 2, 0],
      [1, 1, 1.4],
    )
    for (let a = 0; a < 8; a++) {
      const u = (a * PI) / 4
      k.rod(
        'chest',
        [c[0], c[1] + 0.095 * sin(u), c[2] + 0.095 * cos(u)],
        [c[0], c[1] + 0.145 * sin(u), c[2] + 0.145 * cos(u)],
        0.013,
        0.001,
        metal(C.steel, 0.25),
        5,
      )
    }
  }
  // Lantern pole: a warm beacon that reads as friendly from a distance.
  k.tube(
    [
      [-0.27, 1.75, 0.4],
      [-0.31, 2.3, 0.37],
      [-0.36, 2.62, 0.2],
      [-0.41, 2.64, -0.02],
      [-0.43, 2.55, -0.12],
    ],
    [0.023, 0.02, 0.013],
    'chest',
    wood,
    { steps: 24 },
  )
  const [lx, ly, lz] = lantern
  k.rod(
    'chest',
    [lx, 2.56, lz],
    [lx, ly + 0.13, lz],
    0.005,
    0.005,
    metal(C.iron),
  )
  k.turned(
    'chest',
    [lx, ly + 0.075, lz],
    [
      [0.079, 0],
      [0.076, 0.012],
      [0.03, 0.052],
      [0.001, 0.062],
    ],
    metal(C.iron),
    [0, 0, 0],
    8,
  )
  k.turned(
    'chest',
    [lx, ly - 0.09, lz],
    [
      [0.001, -0.018],
      [0.072, -0.018],
      [0.074, 0.008],
      [0.001, 0.01],
    ],
    metal(C.iron),
    [0, 0, 0],
    8,
  )
  for (let i = 0; i < 4; i++) {
    const a = i * PI * 0.5 + PI / 4
    k.rod(
      'chest',
      [lx + cos(a) * 0.063, ly - 0.09, lz + sin(a) * 0.063],
      [lx + cos(a) * 0.063, ly + 0.08, lz + sin(a) * 0.063],
      0.0062,
      0.0062,
      metal(C.iron),
      5,
    )
  }
  // Belt, coin pouches and a scarf.
  k.ring(
    'pelvis',
    [0, 1.225, 0.005],
    0.335,
    0.032,
    leather,
    [PI / 2, 0, 0],
    [1.02, 0.87, 1.4],
  )
  k.box('pelvis', [0, 1.225, -0.31], [0.125, 0.095, 0.03], metal(C.brass, 0.26))
  k.box('pelvis', [0, 1.225, -0.322], [0.075, 0.05, 0.018], leather)
  for (const [x, z, r] of [
    [-0.21, -0.255, 0.075],
    [0.22, -0.25, 0.066],
    [0.33, -0.06, 0.08],
  ]) {
    k.ball('pelvis', [x, 1.13, z], [r, r * 1.2, r * 0.8], leather)
    k.ring(
      'pelvis',
      [x, 1.13 + r * 0.95, z],
      r * 0.45,
      0.01,
      matte(C.sinew, C.leather),
      [PI / 2, 0, 0],
    )
  }
  k.ring(
    'chest',
    [0, 1.985, -0.08],
    0.2,
    0.062,
    (x, y, z) => ({ ...fabric(x, y, z), frost: 0.3 }),
    [PI / 2 - 0.42, 0, 0],
    [1.1, 0.98, 1],
  )
  const tail = new Field({
    soft: () => 0.05,
    warp: (x, y, z) => 0.012 * crease(x, y, z, 20),
  })
  tail.box('chest', [0.1, 1.72, -0.335], [0.062, 0.17, 0.02], 0.016, 0.16, 0.02)
  tail.box(
    'chest',
    [0.19, 1.77, -0.32],
    [0.055, 0.12, 0.018],
    0.016,
    0.42,
    0.02,
  )
  body.carve(
    tail,
    [0, 1.52, -0.42],
    [0.3, 1.93, -0.2],
    0.013 * q,
    (x, y, z) => ({
      ...fabric(x, y, z),
      c:
        abs(((y + 9) % 0.09) - 0.045) < 0.01
          ? dim(C.bone, 0.75)
          : fabric(x, y, z).c,
    }),
  )
}
export const lantern = [-0.43, 2.36, -0.12]
function giantBody(body, detail, kind) {
  const q = detail ? 1 : 2,
    yeti = kind === 'Yeti',
    k = kit(body, detail ? 1 : 0.55)
  const f = new Field({
    soft: () => 0.05,
    // Hanging locks: fine across the body, long along its height.
    warp: (x, y, z) =>
      0.05 *
      (noise(x * 19, y * 5.5, z * 19) - 0.5) *
      ramp(0.1, 0.25, y) *
      (1 + 0.7 * ramp(1.2, 0.8, y)) *
      (1 - bare(x, y, z)),
  })
  // Leathery face, palms and feet.
  const bare = (x, y, z) =>
    max(
      ramp(0.142, 0.112, hypot(x * 1.12, (y - 2.115) * 0.95, z + 0.36)) *
        ramp(-0.23, -0.27, z),
      ramp(0.93, 0.86, y) * ramp(0.46, 0.52, abs(x)),
      ramp(0.1, 0.06, y) * ramp(-0.02, -0.1, z),
    )
  f.ball('pelvis', [0, 1.13, 0.03], [0.31, 0.27, 0.265], 0.1)
  f.ball('chest', [0, 1.4, -0.005], [0.335, 0.3, 0.29], 0.12)
  f.ball('chest', [0, 1.68, 0], [0.4, 0.31, 0.29], 0.12)
  f.cone('chest', [-0.29, 1.84, 0.01], [0.29, 1.84, 0.01], 0.17, 0.17, 0.1)
  f.ball('chest', [0, 1.95, 0.0], [0.24, 0.19, 0.2], 0.12)
  f.ball('head', [0, 2.13, -0.17], [0.165, 0.185, 0.165], 0.05)
  if (yeti) {
    f.ball('head', [0, 2.215, -0.13], [0.165, 0.135, 0.165], 0.06)
    for (const s of [-1, 1])
      f.cone(
        'head',
        [s * 0.14, 2.13, -0.2],
        [s * 0.15, 1.96, -0.23],
        0.055,
        0.03,
        0.05,
      )
    for (const [x, l] of [
      [0, 0.24],
      [-0.065, 0.17],
      [0.065, 0.17],
    ])
      f.cone(
        'jaw',
        [x, 2.0, -0.31],
        [x * 1.1, 2.0 - l, -0.33],
        0.042,
        0.014,
        0.03,
      )
  } else {
    f.cone('head', [0, 2.2, -0.15], [0, 2.375, -0.09], 0.135, 0.055, 0.07)
    f.ball('jaw', [0, 1.985, -0.275], [0.09, 0.06, 0.08], 0.05)
  }
  f.cone(
    'head',
    [-0.082, 2.194, -0.322],
    [0.082, 2.194, -0.322],
    0.036,
    0.036,
    0.03,
  )
  f.ball('head', [0, 2.09, -0.32], [0.088, 0.054, 0.066], 0.03)
  f.ball('jaw', [0, 2.026, -0.295], [0.084, 0.042, 0.078], 0.011)
  f.cone('head', [0, 2.165, -0.335], [0, 2.117, -0.375], 0.021, 0.027, 0.02)
  for (const s of [-1, 1]) {
    f.ball('head', [s * 0.025, 2.113, -0.375], [0.021, 0.016, 0.02], 0.012)
    f.ball('head', [s * 0.092, 2.112, -0.293], [0.041, 0.032, 0.04], 0.025)
    f.ball('head', [s * 0.056, 2.152, -0.338], [0.03, 0.0165, 0.034], 0.01, {
      cut: true,
    })
    f.ball(
      'head',
      [s * 0.0165, 2.104, -0.394],
      [0.0075, 0.0062, 0.011],
      0.004,
      { cut: true },
    )
  }
  const tips = {}
  for (const [n, s] of sides) {
    f.ball('arm' + n, [s * 0.42, 1.82, 0], [0.155, 0.16, 0.155], 0.07)
    f.cone(
      'arm' + n,
      [s * 0.43, 1.79, 0],
      [s * 0.565, 1.42, 0.03],
      0.13,
      0.1,
      0.05,
      0.022,
    )
    f.cone(
      'fore' + n,
      [s * 0.57, 1.4, 0.03],
      [s * 0.648, 1.0, -0.045],
      0.108,
      0.068,
      0.04,
      0.022,
    )
    for (const [y, r] of [
      [1.32, 0.055],
      [1.2, 0.05],
      [1.1, 0.038],
    ])
      f.cone(
        'fore' + n,
        [s * (0.62 + (1.4 - y) * 0.13), y, 0.045],
        [s * (0.65 + (1.4 - y) * 0.13), y - 0.15, 0.095],
        r,
        0.012,
        0.04,
      )
    f.cone(
      'thigh' + n,
      [s * 0.18, 1.08, 0.01],
      [s * 0.2, 0.62, -0.025],
      0.19,
      0.125,
      0.07,
      0.012,
    )
    f.cone(
      'shin' + n,
      [s * 0.2, 0.6, -0.025],
      [s * 0.21, 0.17, 0.028],
      0.125,
      0.085,
      0.05,
      0.022,
    )
    f.cone(
      'shin' + n,
      [s * 0.21, 0.27, 0.03],
      [s * 0.212, 0.12, 0.055],
      0.092,
      0.088,
      0.05,
    )
    f.cone(
      'foot' + n,
      [s * 0.21, 0.085, 0.07],
      [s * 0.225, 0.07, -0.16],
      0.083,
      0.088,
      0.05,
    )
    for (let i = 0; i < 5; i++) {
      const r = 0.036 - 0.0035 * i
      f.ball(
        'foot' + n,
        [s * (0.158 + i * 0.037), r, -0.265 + 0.008 * i * i * 0.6],
        [r * 0.86, r, r * 1.55],
        0.02,
      )
    }
    tips[n] = handField(f, n, s, giant.hand, 1.95, 0.5)
  }
  f.slice([0, 0.012, 0], [0, -1, 0], 0.008)
  const base = yeti ? C.frost : C.umber,
    mid = yeti ? C.snow : C.russet,
    tip = yeti ? [0.95, 0.97, 0.96] : C.amber,
    hide = yeti ? C.slate : C.face
  const shade = (x, y, z) => {
    const u = bare(x, y, z),
      lock = noise(x * 24, y * 6, z * 24),
      patch = noise(x * 4 + 3, y * 3, z * 4)
    let c = blend(base, mid, min(1, 0.12 + lock * 0.75 + patch * 0.4))
    c = blend(c, tip, 0.5 * ramp(0.55, 0.85, lock) * ramp(0.9, 1.8, y))
    if (yeti)
      c = blend(
        c,
        C.ice,
        0.35 * ramp(0.5, 0.1, y) +
          0.3 * ramp(1.2, 0.95, y) * ramp(0.45, 0.6, abs(x)),
      )
    const wrinkle = 0.78 + 0.4 * noise(x * 90, y * 160, z * 90)
    let skin = dim(hide, wrinkle)
    const eye = hypot(abs(x) - 0.056, (y - 2.152) * 1.4, (z + 0.34) * 0.7)
    skin = blend(
      skin,
      dim(hide, 0.25),
      0.8 * ramp(0.045, 0.022, eye) * ramp(-0.25, -0.3, z),
    )
    if (z < -0.3)
      skin = blend(
        skin,
        C.black,
        0.75 *
          ramp(0.0065, 0.003, abs(y - 2.05 - 2.6 * x * x)) *
          ramp(0.07, 0.055, abs(x)),
      )
    const face = ramp(0.29, 0.2, hypot(x, y - 2.12, z + 0.3))
    return {
      c: blend(c, skin, u),
      fur:
        (0.058 - 0.03 * face + 0.02 * ramp(1.2, 1.7, y) * (1 - face)) *
        (1 - u) *
        ramp(0.0, 0.12, y),
      rough: 0.62 + 0.3 * (1 - u),
      lie: 0.92,
      frost: yeti ? 0 : 0.42 * (1 - u) * ramp(1.6, 1.95, y),
    }
  }
  const lap = 0.02 * q,
    seam = (x, y, z) => (y - 1.99) * 0.75 - (z + 0.1) * 0.66
  body.carve(f, [-0.86, -0.03, -0.44], [0.86, 2.3, 0.42], 0.0195 * q, shade, {
    occlude: 0.12,
    keep: (x, y, z) => seam(x, y, z) < lap,
  })
  // Finer sampling keeps the friendly face readable beside the player.
  body.carve(f, [-0.27, 1.72, -0.48], [0.27, 2.5, 0.14], 0.0092 * q, shade, {
    occlude: 0.03,
    keep: (x, y, z) => seam(x, y, z) > -lap,
  })
  eyes(
    k,
    0.056,
    2.15,
    -0.324,
    0.0165,
    [0.16, 0.12, 0.09],
    yeti ? [0.08, 0.42, 0.62] : [0.36, 0.17, 0.045],
  )
  // Heavy lids soften the stare.
  for (const s of [-1, 1])
    k.ball('head', [s * 0.056, 2.1595, -0.3255], [0.0205, 0.0125, 0.0185], {
      c: dim(hide, 0.62),
      rough: 0.6,
    })
  const horn = (x, y, z) => ({
    c: dim(
      blend(C.horn, C.bone, ramp(2.3, 2.6, y)),
      0.65 + 0.5 * noise(x * 40, y * 120, z * 40),
    ),
    rough: 0.5,
  })
  if (yeti) {
    for (const s of [-1, 1]) {
      body.tube(
        [
          [s * 0.1, 2.24, -0.13],
          [s * 0.21, 2.3, -0.1],
          [s * 0.285, 2.41, -0.12],
          [s * 0.255, 2.52, -0.19],
          [s * 0.2, 2.565, -0.25],
        ],
        [0.046, 0.041, 0.031, 0.018, 0.003],
        'head',
        horn,
        { sides: k.n(11, 6), steps: k.n(26, 10), knob: 0.16 },
      )
      k.rod(
        'jaw',
        [s * 0.043, 2.044, -0.352],
        [s * 0.046, 2.092, -0.375],
        0.0095,
        0.002,
        { c: C.bone, rough: 0.35 },
        7,
      )
      k.ring(
        'jaw',
        [s * 0.071, 1.9, -0.328],
        0.027,
        0.01,
        metal(C.brass, 0.28),
        [PI / 2, 0, 0],
      )
    }
    k.ring('jaw', [0, 1.85, -0.329], 0.029, 0.011, metal(C.brass, 0.28), [
      PI / 2,
      0,
      0,
    ])
  } else {
    // A travelling merchant's slouch hat with a feather.
    const felt = matte(C.leather, C.leatherDark, 9, 0.95)
    k.turned(
      'head',
      [0, 2.285, -0.12],
      [
        [0.001, -0.012],
        [0.17, -0.012],
        [0.255, -0.022],
        [0.315, 0.012],
        [0.32, 0.022],
        [0.255, -0.004],
        [0.158, 0.012],
        [0.15, 0.09],
        [0.128, 0.165],
        [0.07, 0.186],
        [0.001, 0.168],
      ],
      (x, y, z) => ({ ...felt(x, y, z), frost: 0.7 }),
      [0.11, 0, -0.05],
      36,
    )
    k.ring(
      'head',
      [0.003, 2.317, -0.117],
      0.156,
      0.016,
      matte(C.red, dim(C.red, 0.4)),
      [PI / 2 + 0.11, 0, -0.05],
      [1, 1, 1.5],
    )
    body.tube(
      [
        [0.15, 2.31, -0.12],
        [0.19, 2.42, -0.08],
        [0.21, 2.54, 0.0],
        [0.19, 2.6, 0.07],
      ],
      [0.006, 0.026, 0.03, 0.002],
      'head',
      (x, y, z, n, t) => ({
        c: blend(C.teal, C.bone, ramp(0.55, 0.8, t)),
        rough: 0.8,
      }),
      { sides: k.n(8, 5), steps: k.n(18, 8), flat: 0.18 },
    )
  }
  wares(body, k, q, kind)
}

export function figure(kind, detail) {
  const body = new Body(figures[kind].bones)
  if (kind === 'Caveman') caveman(body, detail)
  else if (kind === 'Rabid human') rabid(body, detail)
  else giantBody(body, detail, kind)
  return body
}
