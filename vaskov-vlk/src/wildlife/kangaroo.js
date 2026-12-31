// A big red buck: narrow face, tall ears, slab-muscled chest and thighs, long
// spring-loaded feet and a tail thick enough to lean on.
import * as T from 'three'
import { Body, Field, blend, noise, ramp, rgb } from './sculpt.js'
import { ear, eye } from './deer.js'

const { abs, hypot, PI } = Math
const C = Object.fromEntries(
  Object.entries({
    red: 0x9a4f29,
    deep: 0x6a321b,
    sand: 0xb98a5e,
    cream: 0xd3c1a3,
    grey: 0x7d6a5c,
    dark: 0x1c1411,
    pink: 0xa97462,
    claw: 0x17120f,
    leather: 0x4a2c1b,
    cloth: 0x9c1f1b,
  }).map(([k, v]) => [k, rgb(v)]),
)

export const kangarooBones = [
  { name: 'pelvis', at: [0, 0.63, 0.12] },
  { name: 'spine', parent: 'pelvis', at: [0, 0.79, 0.02] },
  { name: 'chest', parent: 'spine', at: [0, 0.98, -0.06] },
  { name: 'neck', parent: 'chest', at: [0, 1.16, -0.12] },
  { name: 'head', parent: 'neck', at: [0, 1.4, -0.21] },
  { name: 'jaw', parent: 'head', at: [0, 1.385, -0.27] },
  { name: 'tail', parent: 'pelvis', at: [0, 0.52, 0.24] },
  { name: 'tail2', parent: 'tail', at: [0, 0.29, 0.52] },
  { name: 'tail3', parent: 'tail2', at: [0, 0.13, 0.84] },
  { name: 'tail4', parent: 'tail3', at: [0, 0.066, 1.16] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
])
  kangarooBones.push(
    { name: 'ear' + n, parent: 'head', at: [s * 0.036, 1.462, -0.215] },
    { name: 'arm' + n, parent: 'chest', at: [s * 0.155, 1.09, -0.1] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.2, 0.86, -0.075] },
    { name: 'hand' + n, parent: 'fore' + n, at: [s * 0.185, 0.71, -0.235] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.12, 0.59, 0.11] },
    { name: 'shin' + n, parent: 'thigh' + n, at: [s * 0.17, 0.4, -0.15] },
    { name: 'foot' + n, parent: 'shin' + n, at: [s * 0.15, 0.09, 0.17] },
    { name: 'toe' + n, parent: 'foot' + n, at: [s * 0.15, 0.036, -0.13] },
  )

function anatomy() {
  const f = new Field({
    soft: (x, y) => 0.018 + 0.026 * ramp(0.2, 0.6, y),
    warp: (x, y, z) => 0.008 * (noise(x * 15, y * 13, z * 13) - 0.5),
  })
  f.ball('pelvis', [0, 0.6, 0.1], [0.172, 0.22, 0.19], 0.09)
  f.ball('spine', [0, 0.79, 0.005], [0.15, 0.2, 0.15], 0.1)
  f.ball('chest', [0, 1.02, -0.065], [0.155, 0.18, 0.128], 0.07)
  f.cone('neck', [0, 1.12, -0.09], [0, 1.37, -0.2], 0.098, 0.06, 0.07)
  f.ball('head', [0, 1.418, -0.24], [0.056, 0.062, 0.08], 0.03)
  f.cone('head', [0, 1.418, -0.29], [0, 1.36, -0.43], 0.043, 0.029, 0.03)
  f.cone('head', [0, 1.443, -0.28], [0, 1.383, -0.425], 0.024, 0.019, 0.025)
  f.cone('jaw', [0, 1.38, -0.275], [0, 1.334, -0.405], 0.031, 0.017, 0.016)
  f.cone('tail', [0, 0.55, 0.2], [0, 0.29, 0.52], 0.142, 0.09, 0.09)
  f.cone('tail2', [0, 0.29, 0.52], [0, 0.13, 0.84], 0.09, 0.068, 0.03)
  f.cone('tail3', [0, 0.13, 0.84], [0, 0.066, 1.16], 0.068, 0.05, 0.03)
  f.cone('tail4', [0, 0.066, 1.16], [0, 0.04, 1.5], 0.05, 0.021, 0.03)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    // Pectorals, deltoids and corded forearms.
    f.ball('chest', [s * 0.066, 1.055, -0.15], [0.075, 0.075, 0.046], 0.028)
    f.ball('arm' + n, [s * 0.158, 1.09, -0.095], [0.062, 0.075, 0.066], 0.04)
    f.cone(
      'arm' + n,
      [s * 0.165, 1.06, -0.095],
      [s * 0.2, 0.865, -0.077],
      0.052,
      0.038,
      0.03,
      0.011,
    )
    f.cone(
      'fore' + n,
      [s * 0.2, 0.862, -0.08],
      [s * 0.186, 0.72, -0.225],
      0.039,
      0.0245,
      0.02,
      0.007,
    )
    f.ball('hand' + n, [s * 0.184, 0.695, -0.253], [0.03, 0.024, 0.036], 0.012)
    for (let i = -2; i < 3; i++)
      f.cone(
        'hand' + n,
        [s * 0.184 + i * 0.011, 0.69, -0.27],
        [s * 0.184 + i * 0.015, 0.662, -0.306 + abs(i) * 0.006],
        0.0095,
        0.0065,
        0.006,
      )
    f.ball('thigh' + n, [s * 0.138, 0.53, 0.03], [0.09, 0.185, 0.18], 0.06, {
      rot: [0.5, 0, 0],
    })
    f.cone(
      'thigh' + n,
      [s * 0.135, 0.56, 0.06],
      [s * 0.168, 0.41, -0.13],
      0.125,
      0.074,
      0.05,
    )
    f.cone(
      'shin' + n,
      [s * 0.169, 0.4, -0.135],
      [s * 0.151, 0.115, 0.155],
      0.071,
      0.027,
      0.035,
      0.012,
    )
    f.cone(
      'shin' + n,
      [s * 0.158, 0.27, 0.06],
      [s * 0.15, 0.1, 0.19],
      0.027,
      0.014,
      0.025,
    )
    f.ball('foot' + n, [s * 0.15, 0.062, 0.18], [0.031, 0.048, 0.04], 0.02)
    f.cone(
      'foot' + n,
      [s * 0.15, 0.056, 0.165],
      [s * 0.15, 0.042, -0.12],
      0.034,
      0.034,
      0.018,
    )
    f.cone(
      'toe' + n,
      [s * 0.15, 0.036, -0.13],
      [s * 0.15, 0.024, -0.32],
      0.0325,
      0.02,
      0.014,
    )
    f.cone(
      'toe' + n,
      [s * 0.178, 0.032, -0.09],
      [s * 0.19, 0.02, -0.215],
      0.02,
      0.014,
      0.01,
    )
    f.ball('head', [s * 0.032, 1.394, -0.27], [0.026, 0.036, 0.048], 0.02)
    f.cone(
      'head',
      [s * 0.036, 1.456, -0.255],
      [s * 0.041, 1.447, -0.292],
      0.013,
      0.01,
      0.014,
    )
    f.ball(
      'head',
      [s * 0.0475, 1.434, -0.281],
      [0.0125, 0.0125, 0.0155],
      0.007,
      {
        cut: true,
      },
    )
    f.ball('head', [s * 0.0125, 1.378, -0.459], [0.006, 0.0045, 0.009], 0.004, {
      cut: true,
    })
  }
  f.slice([0, 0.002, 0], [0, -1, 0], 0.006)
  return f
}

function coat(x, y, z, n) {
  const ax = abs(x),
    m = noise(x * 17, y * 15, z * 15),
    grain = noise(x * 120, y * 110, z * 110),
    wobble = (m - 0.5) * 0.07
  let c = blend(C.red, C.deep, 0.62 * m)
  // Pale throat, belly and inner limbs grade into the ochre flanks.
  const front =
    y > 0.42 && z < 0.12
      ? ramp(-0.25, -0.86, n[2]) * ramp(0.15, 0.07, ax + wobble)
      : 0
  c = blend(c, C.cream, front * ramp(1.42, 1.3, y) * 0.95)
  c = blend(c, C.sand, 0.55 * ramp(0.05, -0.7, n[1]))
  if (z > 0.3 && y < 0.5)
    c = blend(c, C.sand, 0.55 * ramp(0.35, 1.2, z) + 0.2 * m)
  let fur = 0.017,
    rough = 0.94,
    lie = 0.75
  if (y < 0.3 && z < 0.3) {
    const low = ramp(0.29, 0.1, y)
    c = blend(c, C.sand, low * 0.7)
    c = blend(c, C.dark, ramp(-0.08, -0.25, z) * ramp(0.12, 0.05, y) * 0.85)
    fur = 0.017 - 0.0125 * low
    lie = 1
  }
  // Forearms darken into bare black paws.
  if (ax > 0.13 && y > 0.6 && y < 0.87 && z < -0.05) {
    const paw = ramp(-0.12, -0.24, z)
    c = blend(c, C.dark, paw * 0.92)
    fur = 0.011 - 0.008 * paw
    lie = 1
  }
  if (y > 1.31 && z < -0.17) {
    const d = hypot(ax - 0.05, y - 1.434, z + 0.283),
      face = ramp(-0.25, -0.33, z)
    c = blend(blend(C.red, C.deep, 0.5 * m), C.grey, face * 0.7)
    // Dark whisker patch above the pale cheek stripe of a red kangaroo.
    const line = y - (1.394 + (z + 0.33) * 0.4)
    c = blend(c, C.cream, ramp(0.024, 0.008, abs(line)) * face * 0.85)
    c = blend(
      c,
      C.dark,
      ramp(-0.375, -0.41, z) * ramp(-0.02, 0.004, line) * 0.55,
    )
    c = blend(c, C.cream, ramp(1.372, 1.345, y) * face * 0.8)
    c = blend(c, C.dark, ramp(0.022, 0.0145, d) * 0.9)
    const nose = ramp(0.026, 0.0205, hypot(ax * 0.9, y - 1.379, z + 0.452))
    c = blend(c, C.dark, nose)
    if (nose > 0.5) rough = 0.3
    fur = (0.0045 + 0.007 * (1 - face)) * (1 - nose) * ramp(0.014, 0.022, d)
    lie = 0
  }
  return {
    c: c.map((v) => v * (0.82 + 0.36 * grain)),
    fur,
    rough,
    lie,
    frost: 0.05 * ramp(1, 1.2, y),
  }
}

export function kangaroo(detail) {
  const body = new Body(kangarooBones),
    f = anatomy(),
    k = detail ? 1 : 2,
    res = detail ? 1 : 0.55
  const cut = (x, y, z) => (y - 1.32) * 0.86 - (z + 0.18) * 0.5,
    lap = 0.005 * k
  body.carve(f, [-0.28, -0.012, -0.36], [0.28, 1.46, 1.56], 0.0125 * k, coat, {
    keep: (x, y, z) => cut(x, y, z) < lap,
    occlude: 0.08,
  })
  body.carve(f, [-0.1, 1.22, -0.49], [0.1, 1.5, -0.1], 0.0052 * k, coat, {
    keep: (x, y, z) => cut(x, y, z) > -lap,
    occlude: 0.022,
  })
  const claw = (bone, x, y, z, r, l, tilt) =>
    body.add(
      new T.ConeGeometry(r, l, detail ? 8 : 4)
        .rotateX(-PI / 2 - tilt)
        .translate(x, y, z - l / 2),
      bone,
      { c: C.claw, rough: 0.35 },
    )
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    claw('toe' + n, s * 0.15, 0.021, -0.326, 0.0125, 0.062, 0.16)
    claw('toe' + n, s * 0.19, 0.018, -0.217, 0.0085, 0.04, 0.16)
    for (let i = -2; i < 3; i++)
      claw(
        'hand' + n,
        s * 0.184 + i * 0.0155,
        0.654,
        -0.3 + abs(i) * 0.006,
        0.0048,
        0.034,
        0.85,
      )
    eye(
      body,
      'head',
      [s * 0.0435, 1.434, -0.279],
      0.0138,
      [0.035, 0.016, 0.007],
      res,
    )
    body.add(
      new T.SphereGeometry(0.0074, 10, 8).translate(s * 0.05, 1.4345, -0.2835),
      'head',
      { c: [0.003, 0.003, 0.003], rough: 0.05 },
    )
    ear(
      body,
      'ear' + n,
      [s * 0.036, 1.455, -0.213],
      [s * 0.36, 1, 0.08],
      [s * 0.6, 0, -0.8],
      0.165,
      0.034,
      0.0045,
      (t, inner, edge) => ({
        c: inner
          ? blend(C.pink, C.cream, 0.3 + 0.6 * edge ** 2)
          : blend(C.red, C.grey, 0.45 + 0.3 * t),
        fur: inner ? 0.003 : 0.005,
      }),
      res,
    )
    // Wrapped leather bracers for the boomerang arm and its partner.
    const elbow = new T.Vector3(s * 0.2, 0.862, -0.08),
      axis = new T.Vector3(s * 0.186, 0.72, -0.225).sub(elbow),
      turn = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        axis.clone().normalize(),
      )
    for (let i = 0; i < 5; i++) {
      const at = elbow.clone().addScaledVector(axis, 0.6 + i * 0.075)
      body.add(
        new T.TorusGeometry(0.0375 - i * 0.0018, 0.0085, 6, detail ? 22 : 10)
          .rotateX(PI / 2 + (i % 2 ? 0.1 : -0.1))
          .applyQuaternion(turn)
          .translate(...at.toArray()),
        'fore' + n,
        { c: C.leather.map((v) => v * (i % 2 ? 1.25 : 0.9)), rough: 0.7 },
      )
    }
  }
  // Faded red neckerchief with a knotted front and two loose tails.
  const scarf = (x, y, z) => ({
    c: C.cloth.map((v) => v * (0.7 + 0.6 * noise(x * 70, y * 70, z * 70))),
    rough: 0.95,
  })
  for (const [r, y, tube] of [
    [0.094, 1.2, 0.019],
    [0.1, 1.175, 0.017],
  ])
    body.add(
      new T.TorusGeometry(r, tube, detail ? 10 : 5, detail ? 40 : 16)
        .rotateX(PI / 2 - 0.36)
        .translate(0, y, -0.135),
      'neck',
      scarf,
    )
  body.add(
    new T.SphereGeometry(0.026, 12, 9)
      .scale(1.1, 1, 0.85)
      .translate(0, 1.15, -0.237),
    'neck',
    scarf,
  )
  for (const s of [-1, 1])
    body.tube(
      [
        [s * 0.008, 1.145, -0.243],
        [s * 0.026, 1.105, -0.249],
        [s * 0.034, 1.055, -0.236],
      ],
      [0.012, 0.022, 0.004],
      'neck',
      scarf,
      { sides: detail ? 9 : 5, steps: detail ? 12 : 5, flat: 0.32 },
    )
  if (detail)
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++)
        body.tube(
          [
            [s * 0.018, 1.365 + i * 0.003, -0.43],
            [s * 0.05, 1.36 + i * 0.006, -0.44 + i * 0.004],
            [s * 0.085, 1.34 + i * 0.012, -0.42 + i * 0.008],
          ],
          [0.0007, 0.0005, 0.0002],
          'head',
          { c: [0.05, 0.04, 0.035], rough: 0.6 },
          { sides: 3, steps: 5 },
        )
  return body
}
