// A tricolour scent hound: deep chest, tucked waist, pendulous ears and a
// high-carried stern. It wears the hunters' blaze collar and tracking beacon.
import * as T from 'three'
import { Body, Field, blend, noise, ramp, rgb } from './sculpt.js'
import { ear, eye } from './deer.js'

const { abs, hypot, PI } = Math
const C = Object.fromEntries(
  Object.entries({
    black: 0x1b1715,
    tan: 0x91592f,
    rust: 0x6d3c20,
    white: 0xd8d0c2,
    pink: 0x9a5a50,
    dark: 0x0d0b0a,
    blaze: 0xf2560f,
    nylon: 0x2a2c2f,
    steel: 0x9ea3a5,
    tooth: 0xe2d9c2,
  }).map(([k, v]) => [k, rgb(v)]),
)

export const houndBones = [
  { name: 'pelvis', at: [0, 0.6, 0.3] },
  { name: 'spine', parent: 'pelvis', at: [0, 0.62, 0.08] },
  { name: 'chest', parent: 'spine', at: [0, 0.6, -0.12] },
  { name: 'neck', parent: 'chest', at: [0, 0.66, -0.31] },
  { name: 'head', parent: 'neck', at: [0, 0.855, -0.445] },
  { name: 'jaw', parent: 'head', at: [0, 0.832, -0.485] },
  { name: 'tail', parent: 'pelvis', at: [0, 0.655, 0.41] },
  { name: 'tail2', parent: 'tail', at: [0, 0.7, 0.53] },
  { name: 'tail3', parent: 'tail2', at: [0, 0.79, 0.62] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
])
  houndBones.push(
    { name: 'ear' + n, parent: 'head', at: [s * 0.058, 0.885, -0.46] },
    { name: 'arm' + n, parent: 'chest', at: [s * 0.08, 0.54, -0.29] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.088, 0.37, -0.2] },
    { name: 'cannon' + n, parent: 'fore' + n, at: [s * 0.08, 0.17, -0.225] },
    { name: 'toe' + n, parent: 'cannon' + n, at: [s * 0.08, 0.05, -0.225] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.075, 0.56, 0.33] },
    { name: 'gaskin' + n, parent: 'thigh' + n, at: [s * 0.092, 0.36, 0.23] },
    { name: 'shank' + n, parent: 'gaskin' + n, at: [s * 0.08, 0.19, 0.41] },
    { name: 'foot' + n, parent: 'shank' + n, at: [s * 0.08, 0.05, 0.365] },
  )

function anatomy() {
  const f = new Field({
    soft: (x, y) => 0.011 + 0.021 * ramp(0.27, 0.52, y),
    warp: (x, y, z) => {
      const flank = ramp(0.42, 0.5, y) * ramp(0.66, 0.58, y)
      return (
        // Ribs just show through a lean working coat.
        flank * 0.0022 * Math.sin(z * 105 + y * 22) * ramp(0.17, 0.02, abs(z)) +
        0.004 * (noise(x * 22, y * 20, z * 16) - 0.5)
      )
    },
  })
  f.ball('chest', [0, 0.545, -0.17], [0.112, 0.158, 0.21], 0.05)
  f.ball('chest', [0, 0.5, -0.29], [0.068, 0.09, 0.075], 0.06)
  f.ball('spine', [0, 0.59, 0.09], [0.094, 0.108, 0.21], 0.09)
  f.ball('pelvis', [0, 0.6, 0.29], [0.092, 0.1, 0.14], 0.08)
  f.cone('chest', [0, 0.675, -0.26], [0, 0.675, -0.05], 0.036, 0.034, 0.07)
  f.cone('neck', [0, 0.6, -0.27], [0, 0.835, -0.44], 0.088, 0.062, 0.07)
  f.cone('neck', [0, 0.57, -0.33], [0, 0.78, -0.455], 0.052, 0.04, 0.05)
  f.cone('tail', [0, 0.65, 0.38], [0, 0.7, 0.53], 0.034, 0.021, 0.04)
  f.cone('tail2', [0, 0.7, 0.53], [0, 0.79, 0.62], 0.021, 0.0165, 0.015)
  f.cone('tail3', [0, 0.79, 0.62], [0, 0.935, 0.65], 0.0165, 0.007, 0.015)
  // Domed skull with an occipital peak, clear stop and a long square muzzle.
  f.ball('head', [0, 0.878, -0.49], [0.06, 0.058, 0.082], 0.03)
  f.ball('head', [0, 0.918, -0.445], [0.022, 0.02, 0.03], 0.025)
  f.cone('head', [0, 0.866, -0.54], [0, 0.853, -0.69], 0.036, 0.0275, 0.03)
  f.ball('head', [0, 0.866, -0.707], [0.02, 0.0165, 0.017], 0.01)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    f.ball('head', [s * 0.04, 0.852, -0.505], [0.027, 0.036, 0.045], 0.02)
    f.cone(
      'head',
      [s * 0.027, 0.915, -0.52],
      [s * 0.043, 0.905, -0.545],
      0.012,
      0.009,
      0.014,
    )
    // Loose flews hang past the lower lip.
    f.ball('head', [s * 0.022, 0.838, -0.645], [0.0135, 0.028, 0.05], 0.014)
    f.ball(
      'head',
      [s * 0.0415, 0.888, -0.553],
      [0.0125, 0.0115, 0.013],
      0.006,
      {
        cut: true,
      },
    )
    f.ball('head', [s * 0.0105, 0.866, -0.725], [0.005, 0.0045, 0.008], 0.003, {
      cut: true,
    })
    f.ball('arm' + n, [s * 0.076, 0.565, -0.235], [0.042, 0.115, 0.075], 0.04, {
      rot: [-0.45, 0, 0],
    })
    f.cone(
      'arm' + n,
      [s * 0.084, 0.52, -0.28],
      [s * 0.088, 0.375, -0.2],
      0.05,
      0.034,
      0.04,
    )
    f.cone(
      'fore' + n,
      [s * 0.088, 0.375, -0.198],
      [s * 0.08, 0.175, -0.224],
      0.032,
      0.0185,
      0.022,
      0.004,
    )
    f.ball('cannon' + n, [s * 0.08, 0.168, -0.228], [0.02, 0.025, 0.021], 0.012)
    f.cone(
      'cannon' + n,
      [s * 0.08, 0.165, -0.225],
      [s * 0.08, 0.055, -0.227],
      0.0165,
      0.0175,
      0.01,
    )
    f.ball('thigh' + n, [s * 0.074, 0.51, 0.3], [0.046, 0.125, 0.105], 0.045, {
      rot: [0.3, 0, 0],
    })
    f.cone(
      'thigh' + n,
      [s * 0.08, 0.49, 0.285],
      [s * 0.092, 0.37, 0.235],
      0.058,
      0.04,
      0.035,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.091, 0.365, 0.245],
      [s * 0.081, 0.21, 0.392],
      0.041,
      0.0175,
      0.026,
      0.005,
    )
    // The tendon stands clear of the hock.
    f.cone(
      'gaskin' + n,
      [s * 0.086, 0.32, 0.345],
      [s * 0.08, 0.205, 0.422],
      0.014,
      0.009,
      0.018,
    )
    f.cone(
      'shank' + n,
      [s * 0.08, 0.195, 0.409],
      [s * 0.08, 0.055, 0.368],
      0.0185,
      0.0165,
      0.01,
    )
    for (const [bone, z] of [
      ['toe', -0.225],
      ['foot', 0.365],
    ]) {
      f.ball(bone + n, [s * 0.08, 0.03, z - 0.01], [0.03, 0.028, 0.034], 0.012)
      for (const [q, fwd] of [
        [-0.0215, 0.022],
        [-0.0075, 0.034],
        [0.0075, 0.034],
        [0.0215, 0.022],
      ])
        f.ball(
          bone + n,
          [s * 0.08 + q, 0.02, z - 0.012 - fwd],
          [0.0105, 0.0175, 0.02],
          0.005,
        )
    }
  }
  return f
}

function coat(x, y, z, n) {
  const ax = abs(x),
    m = noise(x * 26, y * 24, z * 22),
    grain = noise(x * 160, y * 150, z * 90)
  const wobble = (m - 0.5) * 0.075
  let c = blend(C.tan, C.rust, 0.45 * m)
  // Black saddle, white shirt, belly, stockings and flagged stern.
  const saddle =
    ramp(0.535, 0.575, y + wobble) *
    ramp(-0.36, -0.29, z + wobble) *
    ramp(0.52, 0.44, z)
  c = blend(c, C.black, saddle)
  c = blend(c, C.white, ramp(0.475, 0.435, y + wobble + 0.09 * ramp(0, 0.3, z)))
  if (z > -0.4)
    c = blend(
      c,
      C.white,
      ramp(-0.26, -0.33, z + wobble * 0.7) * ramp(0.65, 0.59, y + wobble),
    )
  const leg = ramp(0.3, 0.25, y + wobble)
  c = blend(c, C.white, leg)
  // Faint ticking keeps the white stockings from looking painted.
  c = blend(c, C.tan, 0.42 * ramp(0.7, 0.86, grain) * ramp(0.45, 0.35, y))
  if (z > 0.4 && y > 0.6)
    c = blend(
      blend(C.black, C.tan, ramp(0.0, -0.7, n[1]) * 0.7),
      C.white,
      ramp(0.8, 0.84, y),
    )
  let fur = 0.0062,
    rough = 0.9,
    lie = ramp(0.48, 0.36, y)
  if (y < 0.06) fur = 0.0035
  if (z < -0.42 && y > 0.77) {
    const d = hypot(ax - 0.046, y - 0.888, z + 0.556)
    c = blend(C.tan, C.rust, 0.5 * m + 0.35 * ramp(0.88, 0.93, y))
    const blazeLine = ramp(0.015, 0.007, ax) * ramp(-0.49, -0.53, z)
    c = blend(c, C.white, blazeLine * 0.95)
    c = blend(c, C.white, ramp(-0.595, -0.635, z + wobble * 0.3))
    c = blend(c, C.white, ramp(0.835, 0.81, y) * ramp(-0.5, -0.56, z) * 0.75)
    c = blend(c, C.dark, ramp(0.021, 0.0145, d) * 0.85)
    const pad = hypot(ax * 0.85, (y - 0.868) * 1.1, z + 0.719)
    const nose = ramp(0.0235, 0.0185, pad)
    c = blend(c, C.dark, nose)
    c = blend(c, C.dark, 0.75 * ramp(0.82, 0.812, y) * ramp(-0.58, -0.61, z))
    if (nose > 0.5) rough = 0.24
    fur = 0.0036 * (1 - nose) * ramp(0.014, 0.02, d)
    lie = 0
  }
  return {
    c: c.map((v) => v * (0.86 + 0.28 * grain)),
    fur,
    rough,
    lie,
    frost: 0.16 * ramp(0.58, 0.68, y),
  }
}

export function hound(detail) {
  const body = new Body(houndBones),
    f = anatomy(),
    k = detail ? 1 : 2.1,
    res = detail ? 1 : 0.55
  // The head is carved finer, meeting the body along a plane under the collar.
  const cut = (x, y, z) => (y - 0.79) * 0.62 - (z + 0.42) * 0.78,
    lap = 0.004 * k
  body.carve(f, [-0.18, -0.012, -0.5], [0.18, 0.96, 0.69], 0.0088 * k, coat, {
    keep: (x, y, z) => cut(x, y, z) < lap,
    occlude: 0.055,
  })
  body.carve(f, [-0.1, 0.72, -0.74], [0.1, 0.97, -0.36], 0.0044 * k, coat, {
    keep: (x, y, z) => cut(x, y, z) > -lap,
    occlude: 0.018,
  })
  // The lower jaw is its own closed form so an open mouth is really open.
  const jaw = new Field({ soft: () => 0.01 })
  jaw.cone('jaw', [0, 0.829, -0.5], [0, 0.822, -0.665], 0.0235, 0.0145, 0.02)
  jaw.ball('jaw', [0, 0.822, -0.672], [0.0165, 0.012, 0.017], 0.01)
  jaw.slice([0, 0.832, 0], [0, 1, 0], 0.004)
  body.carve(
    jaw,
    [-0.04, 0.79, -0.7],
    [0.04, 0.86, -0.46],
    0.0042 * k,
    (x, y, z, n) => ({
      c: n[1] > 0.6 ? C.pink : blend(C.white, C.dark, ramp(0.824, 0.831, y)),
      rough: n[1] > 0.6 ? 0.3 : 0.9,
      fur: n[1] > 0.2 ? 0 : 0.003,
    }),
    { occlude: 0.01 },
  )
  body.tube(
    [
      [0, 0.834, -0.53],
      [0, 0.8375, -0.6],
      [0, 0.8355, -0.668],
    ],
    [0.009, 0.0125, 0.0085],
    'jaw',
    { c: C.pink, rough: 0.2 },
    { sides: detail ? 10 : 5, steps: detail ? 12 : 5, flat: 0.4 },
  )
  const tooth = (bone, x, y, z, r, h, down) =>
    body.add(
      new T.ConeGeometry(r, h, detail ? 8 : 4)
        .rotateX(down ? PI : 0)
        .translate(x, y + (down ? -h : h) / 2, z),
      bone,
      { c: C.tooth, rough: 0.28 },
    )
  for (const s of [-1, 1]) {
    tooth('head', s * 0.0165, 0.842, -0.687, 0.0042, 0.024, true)
    tooth('jaw', s * 0.012, 0.829, -0.679, 0.0036, 0.019, false)
    if (detail)
      for (let i = 0; i < 5; i++) {
        tooth('head', s * 0.0195, 0.838, -0.66 + i * 0.019, 0.004, 0.012, true)
        tooth('jaw', s * 0.0155, 0.829, -0.655 + i * 0.019, 0.0036, 0.009)
      }
    eye(
      body,
      'head',
      [s * 0.0395, 0.888, -0.5495],
      0.0118,
      [0.09, 0.035, 0.009],
      res,
    )
    body.add(
      new T.SphereGeometry(0.0062, 10, 8).translate(
        s * 0.0432,
        0.8885,
        -0.5558,
      ),
      'head',
      { c: [0.003, 0.003, 0.003], rough: 0.05 },
    )
    ear(
      body,
      s < 0 ? 'earL' : 'earR',
      [s * 0.06, 0.893, -0.466],
      [s * 0.2, -1, -0.12],
      [-s, -0.1, -0.12],
      0.165,
      0.044,
      0.0045,
      (t, outer, edge) => ({
        c: outer
          ? blend(C.pink, C.tan, 0.5)
          : blend(
              blend(C.tan, C.rust, 0.5 + 0.4 * t),
              C.black,
              edge ** 3 * 0.25,
            ),
        fur: 0.0025,
        lie: 1,
      }),
      res,
    )
    for (const [bone, z] of [
      ['toe', -0.225],
      ['foot', 0.365],
    ])
      for (const [q, fwd] of [
        [-0.0215, 0.022],
        [-0.0075, 0.034],
        [0.0075, 0.034],
        [0.0215, 0.022],
      ])
        if (detail)
          body.add(
            new T.ConeGeometry(0.0036, 0.017, 6)
              .rotateX(-PI / 2 - 0.45)
              .translate(s * 0.08 + q, 0.0135, z - 0.037 - fwd),
            bone + (s < 0 ? 'L' : 'R'),
            { c: C.dark, rough: 0.42 },
          )
  }
  // Collar, buckle, brass-coloured tag and whip-antenna beacon. The neck runs
  // up and forward at 0.63 radians, so the ring leans with it.
  const lean = (g) => g.rotateX(-0.63).translate(0, 0.745, -0.385),
    ring = new T.CylinderGeometry(
      0.0825,
      0.0875,
      0.034,
      detail ? 40 : 16,
      1,
      true,
    )
  body.add(lean(ring), 'neck', { c: C.blaze, rough: 0.5 })
  for (const y of [-0.017, 0.017])
    body.add(
      lean(
        new T.TorusGeometry(
          y < 0 ? 0.0872 : 0.0822,
          0.0032,
          6,
          detail ? 40 : 16,
        )
          .rotateX(PI / 2)
          .translate(0, y, 0),
      ),
      'neck',
      { c: C.nylon, rough: 0.8 },
    )
  body.add(
    lean(new T.BoxGeometry(0.047, 0.038, 0.027).translate(0, 0, 0.093)),
    'neck',
    { c: C.nylon, rough: 0.45 },
  )
  body.add(
    lean(
      new T.CylinderGeometry(0.0016, 0.0026, 0.17, 6)
        .rotateX(0.42)
        .translate(0.014, 0.085, 0.127),
    ),
    'neck',
    { c: C.dark, rough: 0.6 },
  )
  body.add(
    lean(new T.SphereGeometry(0.005, 8, 6).translate(-0.013, 0.008, 0.107)),
    'neck',
    { c: [1, 0.12, 0.04], rough: 0.2 },
  )
  body.add(
    lean(
      new T.CylinderGeometry(0.0135, 0.0135, 0.0025, 18)
        .rotateX(PI / 2)
        .translate(0, -0.03, -0.093),
    ),
    'neck',
    { c: C.steel, rough: 0.25 },
  )
  return body
}
