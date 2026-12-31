import { moonwalker } from './moonwalker.js'
import { Body, Field, blend, noise, ramp, rgb } from './sculpt.js'
import { eye } from './deer.js'
import * as T from 'three'

const { abs, hypot, max, min, sin, cos, PI, round } = Math
const C = Object.fromEntries(
  Object.entries({
    parka: 0x4b4d3a,
    parkaDark: 0x34372a,
    vest: 0xcf5a12,
    vestDark: 0x9a3f0e,
    wool: 0x3c4043,
    boot: 0x3a2a1d,
    sole: 0x14130f,
    glove: 0x3b2b1e,
    skin: 0xa8765a,
    flush: 0xa65a48,
    beard: 0x4a3223,
    fur: 0x4a3828,
    furTip: 0x8b7252,
    canvas: 0x5d4c33,
    strap: 0x241d15,
    walnut: 0x6a3a1d,
    steel: 0x1c1e21,
    brass: 0x8d6b34,
  }).map(([k, v]) => [k, rgb(v)]),
)

export const hunterBones = [
  { name: 'pelvis', at: [0, 0.95, 0] },
  { name: 'chest', parent: 'pelvis', at: [0, 1.14, 0] },
  { name: 'head', parent: 'chest', at: [0, 1.54, 0.005] },
  { name: 'rifle', parent: 'chest', at: [0, 1.2, -0.4] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
])
  hunterBones.push(
    { name: 'arm' + n, parent: 'chest', at: [s * 0.185, 1.425, 0.005] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.3, 1.155, 0.02] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.095, 0.92, 0] },
    { name: 'shin' + n, parent: 'thigh' + n, at: [s * 0.108, 0.5, -0.02] },
    { name: 'foot' + n, parent: 'shin' + n, at: [s * 0.112, 0.1, 0.015] },
  )
const sides = [
  ['L', -1],
  ['R', 1],
]

// Cloth creases: sharp-ridged noise stretched across the limb.
const crease = (x, y, z, f, stretch) => {
  const a = noise(x * f * 0.55 + 4, y * f * stretch, z * f * 0.55)
  return (abs(a - 0.5) * 2 - 0.35) ** 2
}
const cloth =
  (base, dark, scale = 1) =>
  (x, y, z) => {
    const m = noise(x * 11, y * 11, z * 11),
      g = noise(x * 300, y * 300, z * 300)
    return {
      c: blend(base, dark, m * 0.55).map((v) => v * (0.85 + 0.3 * g) * scale),
      rough: 0.94,
      lie: 1,
    }
  }

function rifle(body, res) {
  // Bolt-action hunting rifle. Trigger grip at the bone's origin, muzzle toward -z.
  const [ox, oy, oz] = [0, 1.2, -0.4]
  const put = (g, shade) => body.add(g.translate(ox, oy, oz), 'rifle', shade)
  const steel = (x, y, z) => ({
    c: C.steel.map((v) => v * (0.8 + 0.5 * noise(x * 90, y * 90, z * 30))),
    rough: 0.36,
  })
  const wood = (x, y, z) => {
    const g = noise(x * 60, y * 130, z * 13 + 2 * noise(x * 20, y * 20, z * 8))
    return { c: C.walnut.map((v) => v * (0.55 + 0.95 * g)), rough: 0.52 }
  }
  const s = new T.Shape()
  s.moveTo(0.29, 0.035)
  s.lineTo(0.296, -0.092)
  s.quadraticCurveTo(0.2, -0.085, 0.085, -0.036)
  s.quadraticCurveTo(0.05, -0.062, 0.022, -0.058)
  s.quadraticCurveTo(-0.002, -0.052, -0.012, -0.022)
  s.lineTo(-0.15, -0.024)
  s.quadraticCurveTo(-0.33, -0.016, -0.385, 0.004)
  s.quadraticCurveTo(-0.396, 0.018, -0.38, 0.027)
  s.lineTo(0.0, 0.031)
  s.quadraticCurveTo(0.05, 0.016, 0.1, 0.03)
  s.lineTo(0.29, 0.035)
  put(
    new T.ExtrudeGeometry(s, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.0105,
      bevelSize: 0.009,
      bevelSegments: round(5 * res),
      curveSegments: round(12 * res),
    })
      .translate(0, 0, -0.01)
      .rotateY(-PI / 2),
    wood,
  )
  put(
    new T.BoxGeometry(0.037, 0.128, 0.018, 1, 4, 1).translate(0, -0.028, 0.306),
    { c: C.sole, rough: 0.9 },
  )
  const lathe = (pts, x, y, shade, seg = 18) =>
    put(
      new T.LatheGeometry(
        pts.map(([r, z]) => new T.Vector2(r, z)),
        round(seg * res),
      )
        .rotateX(-PI / 2)
        .translate(x, y, 0),
      shade,
    )
  lathe(
    [
      [0, 0.055],
      [0.0165, 0.055],
      [0.0175, 0.05],
      [0.0175, 0.17],
      [0.0145, 0.2],
      [0.0115, 0.3],
      [0.0092, 0.62],
      [0.0092, 0.688],
      [0.0105, 0.69],
      [0.0105, 0.708],
      [0.0062, 0.71],
      [0.0055, 0.69],
    ],
    0,
    0.036,
    steel,
  )
  lathe(
    [
      [0, -0.075],
      [0.0115, -0.075],
      [0.0125, -0.05],
      [0.0125, 0.06],
    ],
    0,
    0.036,
    steel,
  )
  // Scope: ocular, tube, turrets, objective and recessed lenses.
  lathe(
    [
      [0.0155, -0.098],
      [0.0195, -0.098],
      [0.0205, -0.09],
      [0.0205, -0.045],
      [0.0127, -0.02],
      [0.0127, 0.13],
      [0.0225, 0.165],
      [0.0238, 0.172],
      [0.0238, 0.222],
      [0.0205, 0.222],
      [0.0205, 0.212],
    ],
    0,
    0.094,
    steel,
    24,
  )
  for (const z of [0.088, -0.216])
    put(
      new T.SphereGeometry(0.0195, 16, 8, 0, PI * 2, 0, 0.9)
        .rotateX(z > 0 ? PI / 2 : -PI / 2)
        .translate(0, 0.094, z > 0 ? z - 0.012 : z + 0.014),
      { c: [0.01, 0.018, 0.03], rough: 0.05 },
    )
  put(
    new T.CylinderGeometry(0.0095, 0.0095, 0.022, 14).translate(
      0,
      0.115,
      -0.05,
    ),
    steel,
  )
  put(
    new T.CylinderGeometry(0.0095, 0.0095, 0.022, 14)
      .rotateZ(PI / 2)
      .translate(0.021, 0.094, -0.05),
    steel,
  )
  for (const z of [0.005, -0.105]) {
    put(
      new T.TorusGeometry(0.0145, 0.0042, 8, 20)
        .scale(1, 1, 2)
        .translate(0, 0.094, z),
      steel,
    )
    put(new T.BoxGeometry(0.014, 0.032, 0.016).translate(0, 0.066, z), steel)
  }
  body.tube(
    [
      [ox + 0.012, oy + 0.038, oz + 0.035],
      [ox + 0.042, oy + 0.02, oz + 0.04],
      [ox + 0.058, oy - 0.004, oz + 0.046],
    ],
    [0.0048, 0.0042, 0.0042],
    'rifle',
    steel,
    { sides: 8, steps: 6 },
  )
  put(
    new T.SphereGeometry(0.0095, 14, 10).translate(0.06, -0.009, 0.047),
    steel,
  )
  body.tube(
    [
      [ox, oy - 0.018, oz - 0.045],
      [ox, oy - 0.048, oz - 0.036],
      [ox, oy - 0.05, oz - 0.006],
      [ox, oy - 0.028, oz + 0.004],
    ],
    [0.0032, 0.0032],
    'rifle',
    steel,
    { sides: 6, steps: 10 },
  )
  body.tube(
    [
      [ox, oy - 0.02, oz - 0.02],
      [ox, oy - 0.032, oz - 0.026],
      [ox, oy - 0.042, oz - 0.02],
    ],
    [0.003, 0.002],
    'rifle',
    { c: C.brass, rough: 0.35 },
    { sides: 6, steps: 6 },
  )
  // Slack leather sling.
  body.tube(
    [
      [ox, oy - 0.018, oz - 0.33],
      [ox - 0.012, oy - 0.13, oz - 0.2],
      [ox - 0.016, oy - 0.2, oz - 0.02],
      [ox - 0.008, oy - 0.17, oz + 0.14],
      [ox, oy - 0.075, oz + 0.235],
    ],
    [0.0115, 0.0115],
    'rifle',
    { c: C.strap, rough: 0.7 },
    {
      sides: 8,
      steps: round(26 * res),
      flat: 0.2,
      face: (x, y) => [0, y < 1.1 ? 1 : 0.8, 0.3],
    },
  )
}

// Sculpt around the stock, then bind each glove to its wrist so it can let go.
function gloves(body, h) {
  const o = [0, 1.2, -0.4],
    at = (x, y, z) => [o[0] + x, o[1] + y, o[2] + z]
  const f = new Field({ warp: (x, y, z) => 0.0022 * crease(x, y, z, 70, 1) })
  f.ball('rifle', at(0.024, -0.036, 0.05), [0.021, 0.034, 0.042], 0.02)
  f.cone(
    'rifle',
    at(0.034, -0.05, 0.085),
    at(0.052, -0.075, 0.15),
    0.032,
    0.04,
    0.02,
  )
  f.cone(
    'rifle',
    at(0.026, -0.004, 0.06),
    at(-0.012, 0.03, 0.04),
    0.0125,
    0.0105,
    0.008,
  )
  f.cone(
    'rifle',
    at(-0.012, 0.03, 0.04),
    at(-0.029, 0.004, 0.02),
    0.0105,
    0.0095,
    0.005,
  )
  f.cone(
    'rifle',
    at(0.027, -0.018, 0.022),
    at(0.021, -0.03, -0.022),
    0.0115,
    0.0095,
    0.006,
  )
  for (let i = 0; i < 3; i++) {
    const y = -0.045 - i * 0.017,
      z = 0.018 + i * 0.011
    f.cone(
      'rifle',
      at(0.03, y, z + 0.018),
      at(0.014, y, z - 0.018),
      0.0115,
      0.0112,
      0.006,
    )
    f.cone(
      'rifle',
      at(0.014, y, z - 0.018),
      at(-0.024, y, z + 0.004),
      0.0112,
      0.0095,
      0.005,
    )
  }
  f.ball('rifle', at(-0.004, -0.043, -0.245), [0.034, 0.02, 0.05], 0.02)
  f.cone(
    'rifle',
    at(-0.02, -0.056, -0.21),
    at(-0.058, -0.1, -0.165),
    0.031,
    0.04,
    0.02,
  )
  f.cone(
    'rifle',
    at(-0.03, -0.03, -0.225),
    at(-0.032, 0.012, -0.25),
    0.0125,
    0.0105,
    0.008,
  )
  for (let i = 0; i < 4; i++) {
    const z = -0.212 - i * 0.0215
    f.cone(
      'rifle',
      at(0.012, -0.04, z),
      at(0.036, -0.016, z - 0.003),
      0.0118,
      0.0112,
      0.006,
    )
    f.cone(
      'rifle',
      at(0.036, -0.016, z - 0.003),
      at(0.03, 0.016, z - 0.004),
      0.0112,
      0.0092,
      0.004,
    )
  }
  body.carve(
    f,
    at(-0.12, -0.16, -0.32),
    at(0.12, 0.06, 0.21),
    h,
    cloth(C.glove, C.strap),
    { occlude: 0.02 },
  )
}

function legs(body, k) {
  const f = new Field({
    soft: () => 0.035,
    warp: (x, y, z) =>
      0.011 *
      crease(x, y, z, 15, 1.7) *
      (0.4 + ramp(0.62, 0.45, y) + ramp(0.3, 0.2, y)),
  })
  f.cone('pelvis', [-0.06, 0.95, 0.01], [0.06, 0.95, 0.01], 0.112, 0.112, 0.05)
  for (const [n, s] of sides) {
    f.cone(
      'thigh' + n,
      [s * 0.088, 0.9, 0.005],
      [s * 0.107, 0.51, -0.018],
      0.094,
      0.078,
      0.03,
    )
    f.cone(
      'shin' + n,
      [s * 0.108, 0.51, -0.018],
      [s * 0.112, 0.24, 0.012],
      0.079,
      0.079,
      0.03,
    )
    f.ball('thigh' + n, [s * 0.15, 0.68, 0.0], [0.05, 0.075, 0.06], 0.02)
  }
  body.carve(
    f,
    [-0.26, 0.15, -0.2],
    [0.26, 1.08, 0.2],
    0.0145 * k,
    (x, y, z, n) => {
      const s = cloth(C.wool, C.sole, 0.85)(x, y, z, n)
      s.frost = 0.5 * ramp(0.62, 0.3, y)
      return s
    },
    { occlude: 0.08 },
  )
  for (const [n, s] of sides) {
    const b = new Field({
      soft: () => 0.011,
      warp: (x, y, z) => 0.004 * crease(x, y, z, 34, 1.5) * ramp(0.03, 0.09, y),
    })
    const X = s * 0.112
    b.cone('shin' + n, [X, 0.29, 0.016], [X, 0.13, 0.018], 0.071, 0.056, 0.03)
    b.cone('foot' + n, [X, 0.085, 0.035], [X, 0.065, -0.06], 0.053, 0.05, 0.03)
    b.ball(
      'foot' + n,
      [X + s * 0.004, 0.058, -0.125],
      [0.051, 0.045, 0.075],
      0.03,
    )
    b.slice([0, 0.02, 0], [0, -1, 0], 0.006)
    body.carve(
      b,
      [X - 0.1, 0.0, -0.24],
      [X + 0.1, 0.38, 0.13],
      0.0095 * k,
      (x, y, z, nn) => ({
        ...cloth(C.boot, C.strap)(x, y, z, nn),
        rough: 0.7,
        frost: 0.45 * ramp(0.17, 0.08, y) * ramp(0.045, 0.075, y),
      }),
      { occlude: 0.04 },
    )
    // Lugged rubber sole and fur cuff.
    const sole = new T.CapsuleGeometry(0.052, 0.16, 6, round(18 / k))
      .rotateX(PI / 2)
      .scale(0.98, 0.52, 1.07)
      .translate(X + s * 0.002, 0.029, -0.056)
    body.add(sole, 'foot' + n, { c: C.sole, rough: 0.8, frost: 0.1 })
    body.add(
      new T.TorusGeometry(0.069, 0.017, round(10 / k), round(24 / k))
        .rotateX(PI / 2)
        .scale(1, 1.15, 1)
        .translate(X, 0.3, 0.015),
      'shin' + n,
      (x, y, z) => ({
        c: blend(C.fur, C.furTip, noise(x * 60, y * 60, z * 60)),
        fur: 0.016,
        lie: 1,
        frost: 0.5,
      }),
    )
    if (k === 1)
      for (let i = 0; i < 6; i++) {
        const y = 0.112 + i * 0.026,
          z = -0.068 + i * 0.0155
        body.tube(
          [
            [X - 0.032, y + 0.004, z + 0.012],
            [X, y, z - 0.009],
            [X + 0.032, y + 0.004, z + 0.012],
          ],
          [0.0032, 0.0032],
          i > 1 ? 'shin' + n : 'foot' + n,
          { c: C.canvas, rough: 0.8 },
          { sides: 5, steps: 8 },
        )
      }
  }
}

function torso(body, k) {
  const f = new Field({
    soft: () => 0.05,
    warp: (x, y, z) =>
      0.012 * crease(x, y, z, 12, 1.5) * (0.5 + 0.9 * ramp(0.2, 0.26, abs(x))) +
      0.007 * ramp(0.018, 0.004, abs(y - 1.045)) * ramp(0.23, 0.2, abs(x)),
  })
  f.ball('chest', [0, 1.31, 0.005], [0.195, 0.2, 0.135], 0.05)
  f.cone('chest', [-0.1, 1.42, 0.01], [0.1, 1.42, 0.01], 0.082, 0.082, 0.06)
  f.ball('chest', [0, 1.13, 0.0], [0.178, 0.16, 0.132], 0.07)
  f.ball('pelvis', [0, 1.0, 0.004], [0.216, 0.5, 0.147], 0.05)
  f.cone('chest', [0, 1.46, 0.005], [0, 1.54, -0.005], 0.082, 0.074, 0.04)
  for (const [n, s] of sides) {
    f.cone(
      'thigh' + n,
      [s * 0.092, 0.98, 0.0],
      [s * 0.106, 0.8, -0.006],
      0.115,
      0.122,
      0.05,
    )
    f.cone(
      'arm' + n,
      [s * 0.172, 1.42, 0.005],
      [s * 0.298, 1.165, 0.018],
      0.079,
      0.064,
      0.05,
    )
    f.cone(
      'fore' + n,
      [s * 0.299, 1.155, 0.018],
      [s * 0.372, 0.925, -0.02],
      0.064,
      0.049,
      0.025,
    )
  }
  f.slice([0, 0.795, 0], [0, -1, 0], 0.012)
  body.carve(
    f,
    [-0.46, 0.76, -0.2],
    [0.46, 1.64, 0.22],
    0.0145 * k,
    (x, y, z, n) => {
      const s = cloth(C.parka, C.parkaDark)(x, y, z, n)
      s.frost = 0.4 * ramp(1.36, 1.46, y)
      if (abs(x) < 0.007 && z < 0) s.c = C.strap
      return s
    },
    { occlude: 0.08 },
  )
  // Blaze vest worn over the parka.
  const v = new Field({
    soft: () => 0.06,
    warp: (x, y, z) => 0.007 * crease(x, y, z, 13, 1.4),
  })
  v.ball('chest', [0, 1.31, 0.005], [0.216, 0.205, 0.16], 0.05)
  v.cone(
    'chest',
    [-0.095, 1.425, 0.01],
    [0.095, 1.425, 0.01],
    0.094,
    0.094,
    0.06,
  )
  v.ball('chest', [0, 1.13, 0.0], [0.208, 0.18, 0.166], 0.07)
  v.slice([0, 1.07, 0], [0, -1, 0], 0.012)
  for (const s of [-1, 1]) {
    v.ball('chest', [s * 0.275, 1.335, 0.005], [0.105, 0.17, 0.15], 0.012, {
      cut: true,
    })
    v.box(
      'chest',
      [s * 0.102, 1.155, -0.14],
      [0.05, 0.056, 0.02],
      0.008,
      s * 0.5,
      0.006,
    )
    v.box(
      'chest',
      [s * 0.102, 1.2, -0.143],
      [0.053, 0.017, 0.022],
      0.006,
      s * 0.5,
      0.004,
    )
    v.box(
      'chest',
      [s * 0.1, 1.365, -0.122],
      [0.036, 0.034, 0.024],
      0.006,
      s * 0.5,
      0.005,
    )
  }
  v.ball('chest', [0, 1.55, -0.02], [0.098, 0.1, 0.11], 0.012, { cut: true })
  body.carve(
    v,
    [-0.26, 1.03, -0.2],
    [0.26, 1.56, 0.2],
    0.0125 * k,
    (x, y, z, n) => {
      const s = cloth(C.vest, C.vestDark)(x, y, z, n)
      if (z < 0) s.c = blend(s.c, C.strap, ramp(0.008, 0.004, abs(x)))
      s.c = blend(s.c, [0.42, 0.44, 0.42], ramp(0.014, 0.011, abs(y - 1.275)))
      s.frost = 0.3 * ramp(1.42, 1.5, y)
      return s
    },
    { occlude: 0.05 },
  )
  // Hood ruff, belt, straps and a weathered pack with a bedroll.
  const ruff = new T.TorusGeometry(0.098, 0.03, round(12 / k), round(34 / k))
    .rotateX(PI / 2 - 0.24)
    .scale(1.12, 0.95, 1.06)
    .translate(0, 1.508, 0.022)
  body.add(ruff, 'chest', (x, y, z) => ({
    c: blend(C.fur, C.furTip, noise(x * 45, y * 45, z * 45)),
    fur: 0.034,
    lie: 0.2,
    frost: 0.45,
  }))
  const leather = { c: C.strap, rough: 0.62 }
  for (const s of [-1, 1])
    body.tube(
      [
        [s * 0.115, 1.1, 0.15],
        [s * 0.192, 1.13, 0.0],
        [s * 0.158, 1.25, -0.133],
        [s * 0.132, 1.38, -0.135],
        [s * 0.114, 1.48, -0.09],
        [s * 0.106, 1.528, 0.02],
        [s * 0.1, 1.46, 0.13],
      ],
      [0.021, 0.021],
      'chest',
      leather,
      {
        sides: 8,
        steps: round(34 / k),
        flat: 0.28,
        face: (x, y, z) => [x, max(0, y - 1.42) * 2.2, z],
      },
    )
  const p = new Field({
    soft: () => 0.05,
    warp: (x, y, z) => 0.009 * crease(x, y, z, 14, 1.2),
  })
  p.ball('chest', [0, 1.24, 0.225], [0.17, 0.21, 0.105], 0.04)
  p.cone('chest', [-0.09, 1.12, 0.23], [0.09, 1.12, 0.23], 0.09, 0.09, 0.05)
  p.cone('chest', [-0.09, 1.36, 0.215], [0.09, 1.36, 0.215], 0.082, 0.082, 0.05)
  p.ball('chest', [0, 1.17, 0.325], [0.1, 0.085, 0.045], 0.012)
  p.cone('chest', [-0.2, 1.49, 0.205], [0.2, 1.49, 0.205], 0.062, 0.062, 0.008)
  body.carve(
    p,
    [-0.28, 0.98, 0.07],
    [0.28, 1.58, 0.4],
    0.0145 * k,
    (x, y, z, n) => {
      const roll = y > 1.435
      const s = cloth(roll ? C.wool : C.canvas, C.strap, roll ? 1.25 : 1)(
        x,
        y,
        z,
        n,
      )
      if (abs(abs(x) - 0.1) < 0.012) s.c = C.strap
      s.frost = 0.75 * ramp(1.36, 1.5, y)
      return s
    },
    { occlude: 0.06 },
  )
}

function face(body, k, human) {
  const f = new Field({ soft: () => 0.03 })
  f.ball('head', [0, 1.7, 0.0], [0.074, 0.093, 0.093], 0.03)
  f.ball('head', [0, 1.638, -0.038], [0.054, 0.062, 0.055], 0.035)
  f.cone('head', [0, 1.56, 0.012], [0, 1.64, 0.005], 0.056, 0.055, 0.03)
  f.cone('head', [0, 1.698, -0.09], [0, 1.664, -0.108], 0.0085, 0.0125, 0.014)
  f.cone(
    'head',
    [-0.03, 1.712, -0.084],
    [0.03, 1.712, -0.084],
    0.0105,
    0.0105,
    0.014,
  )
  f.cone('head', [0, 1.617, -0.083], [0, 1.607, -0.078], 0.018, 0.02, 0.02)
  for (const s of [-1, 1]) {
    f.ball('head', [s * 0.0105, 1.662, -0.103], [0.0085, 0.0075, 0.0095], 0.007)
    f.ball('head', [s * 0.037, 1.67, -0.068], [0.021, 0.017, 0.021], 0.02)
    f.ball('head', [s * 0.03, 1.6945, -0.097], [0.015, 0.0049, 0.02], 0.005, {
      cut: true,
    })
    f.cone(
      'head',
      [s * 0.0165, 1.7035, -0.0895],
      [s * 0.045, 1.7025, -0.0785],
      0.0042,
      0.0045,
      0.006,
    )
  }
  f.cone(
    'head',
    [-0.017, 1.6355, -0.1],
    [0.017, 1.6355, -0.1],
    0.0052,
    0.0052,
    0.006,
  )
  const beardAt = (x, y, z) =>
    max(
      ramp(1.652, 1.632, y + abs(x) * 0.1) * ramp(0.03, -0.02, z),
      ramp(0.034, 0.046, abs(x)) * ramp(1.69, 1.65, y) * ramp(0.03, 0.0, z),
      ramp(1.656, 1.65, y) *
        ramp(1.638, 1.642, y) *
        ramp(0.03, 0.024, abs(x)) *
        ramp(-0.07, -0.085, z),
    ) *
    (1 -
      ramp(0.0085, 0.005, abs(y - 1.6355)) * ramp(0.022, 0.016, abs(x)) * 0.9)
  body.carve(
    f,
    [-0.1, 1.52, -0.14],
    [0.1, 1.82, 0.12],
    0.0046 * k,
    (x, y, z) => {
      const g = noise(x * 260, y * 260, z * 260),
        b = beardAt(x, y, z),
        scalp = ramp(0.0, 0.025, z) * ramp(1.59, 1.625, y)
      let c = blend(
        C.skin,
        C.flush,
        0.75 *
          max(
            ramp(0.024, 0.01, hypot(x, y - 1.664, z + 0.116)),
            ramp(0.028, 0.012, hypot(abs(x) - 0.04, y - 1.672, z + 0.08)),
          ),
      )
      c = blend(
        c,
        C.flush,
        0.6 * ramp(0.006, 0.003, abs(y - 1.6355)) * ramp(0.024, 0.018, abs(x)),
      )
      c = blend(
        c,
        C.beard,
        ramp(0.0075, 0.0045, abs(y - 1.714 + abs(abs(x) - 0.032) * 0.25)) *
          ramp(0.01, 0.016, abs(x)) *
          ramp(0.054, 0.046, abs(x)),
      )
      c = blend(
        c,
        C.flush.map((v) => v * 0.5),
        0.55 *
          ramp(
            0.02,
            0.013,
            hypot(abs(x) - 0.03, (y - 1.6945) * 1.4, z + 0.088),
          ),
      )
      c = blend(
        c,
        C.beard.map((v) => v * (0.65 + 0.8 * g)),
        max(b, scalp),
      )
      return {
        c: c.map((v) => v * (0.92 + 0.16 * g)),
        fur: 0.015 * b * b * ramp(1.7, 1.6, y) + 0.009 * scalp,
        rough: 0.62 + 0.3 * max(b, scalp),
        lie: 1,
        frost: b * 0.35,
      }
    },
    { occlude: 0.02 },
  )
  for (const s of [-1, 1]) {
    eye(body, 'head', [s * 0.03, 1.694, -0.0785], 0.0112, [0.42, 0.38, 0.34], 1)
    eye(
      body,
      'head',
      [s * 0.03, 1.694, -0.0841],
      0.0062,
      [0.05, 0.075, 0.07],
      1,
    )
    eye(
      body,
      'head',
      [s * 0.03, 1.694, -0.0876],
      0.0032,
      [0.003, 0.003, 0.003],
      0.8,
    )
  }
  if (human) return
  // Trapper hat with turned-up fur brim and ear flaps.
  const h = new Field({
    soft: () => 0.05,
    warp: (x, y, z) => 0.005 * crease(x, y, z, 26, 1.2),
  })
  h.ball('head', [0, 1.752, 0.006], [0.094, 0.092, 0.11], 0.02)
  h.slice([0, 1.725, 0], [0, -1, 0], 0.006)
  body.carve(
    h,
    [-0.13, 1.7, -0.14],
    [0.13, 1.87, 0.14],
    0.0085 * k,
    (x, y, z, n) => {
      const s = cloth(C.canvas, C.strap)(x, y, z, n)
      if (abs(x) < 0.004 || abs(z - 0.01) < 0.004)
        s.c = s.c.map((v) => v * 0.55)
      s.frost = 0.3
      return s
    },
    { occlude: 0.03 },
  )
  const w = new Field({ soft: () => 0.05 })
  w.cone(
    'head',
    [-0.055, 1.752, -0.094],
    [0.055, 1.752, -0.094],
    0.023,
    0.023,
    0.02,
  )
  for (const s of [-1, 1]) {
    w.cone(
      'head',
      [s * 0.055, 1.752, -0.094],
      [s * 0.09, 1.742, -0.03],
      0.023,
      0.022,
      0.02,
    )
    w.cone(
      'head',
      [s * 0.09, 1.745, -0.03],
      [s * 0.092, 1.74, 0.06],
      0.021,
      0.022,
      0.02,
    )
    w.cone(
      'head',
      [s * 0.092, 1.74, 0.06],
      [0, 1.735, 0.118],
      0.022,
      0.022,
      0.02,
    )
    w.ball('head', [s * 0.086, 1.675, 0.018], [0.0165, 0.068, 0.046], 0.02)
  }
  body.carve(
    w,
    [-0.14, 1.58, -0.14],
    [0.14, 1.8, 0.16],
    0.0085 * k,
    (x, y, z) => ({
      c: blend(C.fur, C.furTip, noise(x * 55, y * 55, z * 55)).map(
        (v) => v * 0.9,
      ),
      fur: 0.017,
      lie: 0.8,
      frost: 0.4,
    }),
    { occlude: 0.03 },
  )
}

export function hunter(detail, human = false) {
  const body = new Body(hunterBones),
    k = detail ? 1 : 2
  if (human) {
    moonwalker(body, k, C)
    face(body, k, true)
    return body
  }
  legs(body, k)
  torso(body, k)
  face(body, k, false)
  rifle(body, detail ? 1 : 0.6)
  const first = body.p.length
  gloves(body, 0.005 * k)
  for (let i = first; i < body.p.length; i += 3) {
    const right = body.p[i + 2] > -0.46
    const s = right ? 1 : -1
    body.p[i] += s * 0.372 - (right ? 0.05 : -0.056)
    body.p[i + 1] += 0.925 - (1.2 + (right ? -0.073 : -0.098))
    body.p[i + 2] += -0.02 - (-0.4 + (right ? 0.145 : -0.168))
    body.i[(i / 3) * 4] = body.names.get(right ? 'foreR' : 'foreL')
  }
  return body
}
