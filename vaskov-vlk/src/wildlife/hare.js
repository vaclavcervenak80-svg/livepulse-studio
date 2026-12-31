import { Body, Field, blend, noise, ramp, rgb } from './sculpt.js'
import { ear, eye } from './deer.js'
import * as T from 'three'

const { abs, hypot, max } = Math
const C = Object.fromEntries(
  Object.entries({
    back: 0x6f5d49,
    guard: 0x3f342a,
    flank: 0x9c8468,
    nape: 0x9b7552,
    white: 0xd9d3c7,
    paw: 0xb39f86,
    pink: 0xa87a68,
    dark: 0x17120f,
  }).map(([k, v]) => [k, rgb(v)]),
)

export const hareBones = [
  { name: 'pelvis', at: [0, 0.195, 0.125] },
  { name: 'spine', parent: 'pelvis', at: [0, 0.205, 0.04] },
  { name: 'chest', parent: 'spine', at: [0, 0.19, -0.05] },
  { name: 'neck', parent: 'chest', at: [0, 0.2, -0.125] },
  { name: 'head', parent: 'neck', at: [0, 0.252, -0.172] },
  { name: 'tail', parent: 'pelvis', at: [0, 0.205, 0.205] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
])
  hareBones.push(
    { name: 'ear' + n, parent: 'head', at: [s * 0.0135, 0.302, -0.186] },
    { name: 'arm' + n, parent: 'chest', at: [s * 0.034, 0.17, -0.105] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.036, 0.125, -0.07] },
    { name: 'cannon' + n, parent: 'fore' + n, at: [s * 0.033, 0.042, -0.092] },
    { name: 'toe' + n, parent: 'cannon' + n, at: [s * 0.033, 0.013, -0.11] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.042, 0.185, 0.125] },
    { name: 'gaskin' + n, parent: 'thigh' + n, at: [s * 0.054, 0.12, 0.05] },
    { name: 'shank' + n, parent: 'gaskin' + n, at: [s * 0.046, 0.05, 0.155] },
    { name: 'foot' + n, parent: 'shank' + n, at: [s * 0.046, 0.014, 0.055] },
  )

export function hare(detail) {
  const f = new Field({
    soft: (x, y) => (y > 0.13 ? 0.018 : 0.008),
    warp: (x, y, z) =>
      0.0055 * (noise(x * 38, y * 38, z * 30) - 0.5) * ramp(-0.17, -0.12, z),
  })
  f.ball('chest', [0, 0.18, -0.065], [0.055, 0.066, 0.09], 0.02)
  f.ball('spine', [0, 0.185, 0.035], [0.062, 0.073, 0.1], 0.04)
  f.ball('pelvis', [0, 0.187, 0.125], [0.063, 0.076, 0.088], 0.04)
  f.cone('neck', [0, 0.198, -0.11], [0, 0.25, -0.17], 0.041, 0.031, 0.035)
  f.ball('head', [0, 0.272, -0.2], [0.0305, 0.034, 0.045], 0.018)
  f.cone('head', [0, 0.27, -0.215], [0, 0.254, -0.252], 0.0265, 0.0175, 0.012)
  f.cone('head', [0, 0.288, -0.21], [0, 0.265, -0.258], 0.014, 0.011, 0.012)
  f.ball('tail', [0, 0.215, 0.212], [0.021, 0.026, 0.024], 0.008)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    f.ball('head', [s * 0.0105, 0.25, -0.256], [0.0125, 0.0115, 0.0125], 0.006)
    f.ball('head', [s * 0.021, 0.258, -0.212], [0.014, 0.018, 0.02], 0.012)
    f.cone(
      'head',
      [s * 0.0225, 0.297, -0.2],
      [s * 0.0235, 0.292, -0.226],
      0.0065,
      0.005,
      0.008,
    )
    f.ball('arm' + n, [s * 0.036, 0.165, -0.083], [0.021, 0.042, 0.03], 0.025)
    f.cone(
      'arm' + n,
      [s * 0.037, 0.155, -0.095],
      [s * 0.037, 0.125, -0.072],
      0.021,
      0.0165,
      0.02,
    )
    f.cone(
      'fore' + n,
      [s * 0.037, 0.125, -0.071],
      [s * 0.033, 0.045, -0.092],
      0.0155,
      0.0095,
      0.014,
    )
    f.cone(
      'cannon' + n,
      [s * 0.033, 0.042, -0.092],
      [s * 0.033, 0.013, -0.111],
      0.0098,
      0.0095,
      0.008,
    )
    f.ball('thigh' + n, [s * 0.044, 0.162, 0.103], [0.03, 0.066, 0.07], 0.02, {
      rot: [0.35, 0, 0],
    })
    f.cone(
      'thigh' + n,
      [s * 0.046, 0.18, 0.115],
      [s * 0.053, 0.122, 0.056],
      0.03,
      0.022,
      0.02,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.053, 0.12, 0.056],
      [s * 0.046, 0.054, 0.15],
      0.022,
      0.0115,
      0.016,
    )
    f.cone(
      'shank' + n,
      [s * 0.046, 0.05, 0.156],
      [s * 0.046, 0.0155, 0.06],
      0.0118,
      0.0115,
      0.01,
    )
    for (const q of [-1, 0, 1]) {
      f.cone(
        'foot' + n,
        [s * 0.046, 0.0155, 0.06],
        [s * 0.046 + q * 0.0085, 0.0085, 0.022 + abs(q) * 0.006],
        0.0095,
        0.0068,
        0.004,
      )
      f.cone(
        'toe' + n,
        [s * 0.033, 0.013, -0.111],
        [s * 0.033 + q * 0.0062, 0.0075, -0.13 + abs(q) * 0.004],
        0.0078,
        0.0056,
        0.003,
      )
    }
    f.ball('head', [s * 0.034, 0.279, -0.213], [0.009, 0.0085, 0.0105], 0.006, {
      cut: true,
    })
    f.cone(
      'head',
      [0, 0.2585, -0.27],
      [s * 0.0075, 0.2635, -0.267],
      0.0014,
      0.0012,
      0.003,
    )
    f.list.at(-1).cut = true
  }
  f.cone('head', [0, 0.257, -0.27], [0, 0.245, -0.268], 0.0014, 0.0014, 0.004)
  f.list.at(-1).cut = true

  const shade = (x, y, z, n) => {
    const ax = abs(x),
      m = noise(x * 70, y * 70, z * 50),
      g = noise(x * 190, y * 190, z * 120)
    let c = blend(C.flank, C.back, ramp(0.16, 0.235, y + (m - 0.5) * 0.04))
    c = blend(c, C.guard, 0.6 * ramp(0.5, 0.85, g) * ramp(0.15, 0.22, y))
    c = blend(
      c,
      C.nape,
      0.7 * ramp(-0.08, -0.12, z) * ramp(-0.19, -0.16, z) * ramp(0.19, 0.22, y),
    )
    c = blend(
      c,
      C.white,
      ramp(-0.35, -0.85, n[1]) * ramp(0.07, 0.11, y) * ramp(0.2, 0.17, y),
    )
    let fur = 0.0135,
      lie = 0,
      rough = 0.95
    if (y < 0.12) {
      const down = ramp(0.12, 0.05, y)
      c = blend(c, C.paw, down)
      c = blend(c, C.white, 0.5 * ramp(0.03, 0.012, y))
      fur = 0.0055 + 0.007 * (1 - down)
      lie = 0.6 * down
    }
    if (z > 0.193 && y > 0.18) {
      c = blend(C.white, C.guard, ramp(0.222, 0.238, y) * 0.8)
      fur = 0.017
    }
    if (z < -0.165 && y > 0.21) {
      const d = hypot(ax - 0.031, y - 0.279, z + 0.213)
      c = blend(C.flank, C.back, ramp(0.262, 0.292, y))
      c = blend(c, C.guard, 0.35 * g)
      c = blend(c, C.white, 0.75 * ramp(0.254, 0.238, y))
      c = blend(c, C.white, 0.7 * ramp(0.0185, 0.0135, d))
      c = blend(c, C.dark, ramp(0.0128, 0.0105, d))
      c = blend(
        c,
        C.white,
        0.5 * ramp(-0.252, -0.262, z) * ramp(0.262, 0.255, y),
      )
      const nose = ramp(
        0.0085,
        0.006,
        hypot(ax * 0.9, (y - 0.2635) * 1.3, z + 0.2695),
      )
      c = blend(c, C.pink, nose * 0.85)
      if (nose > 0.5) rough = 0.42
      fur =
        (0.003 + 0.0055 * ramp(-0.24, -0.19, z)) *
        (1 - nose) *
        ramp(0.0105, 0.016, d)
    }
    return {
      c: c.map((v) => v * (0.82 + 0.36 * m)),
      fur,
      lie,
      rough,
      frost: 0.3 * ramp(0.2, 0.24, y),
    }
  }
  const body = new Body(hareBones),
    k = detail ? 1 : 2,
    res = detail ? 1 : 0.5
  const cut = (x, y, z) => (y - 0.235) * 0.65 - (z + 0.155) * 0.76,
    lap = 0.0035 * k
  body.carve(f, [-0.1, -0.006, -0.2], [0.1, 0.29, 0.25], 0.0062 * k, shade, {
    keep: (x, y, z) => cut(x, y, z) < lap,
    occlude: 0.035,
  })
  body.carve(f, [-0.05, 0.2, -0.29], [0.05, 0.325, -0.14], 0.0032 * k, shade, {
    keep: (x, y, z) => cut(x, y, z) > -lap,
    occlude: 0.012,
  })
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    eye(
      body,
      'head',
      [s * 0.0245, 0.279, -0.2125],
      0.0102,
      [0.045, 0.022, 0.008],
      res,
    )
    // Pupil and wet catchlight.
    body.add(
      new T.SphereGeometry(0.0066, 14, 10).translate(
        s * 0.0288,
        0.279,
        -0.2132,
      ),
      'head',
      { c: [0.003, 0.003, 0.003], rough: 0.05 },
    )
    ear(
      body,
      'ear' + n,
      [s * 0.0135, 0.299, -0.186],
      [s * 0.2, 1, 0.42],
      [s * 0.75, 0.1, -0.7],
      0.128,
      0.0155,
      0.003,
      (t, inner, edge) => ({
        c: blend(
          inner
            ? blend(C.pink, C.flank, 0.35 + 0.65 * max(edge ** 2, t * 0.7))
            : blend(C.back, C.flank, 0.5),
          C.dark,
          ramp(0.8, 0.9, t),
        ),
        fur: inner ? 0.002 : 0.0035,
      }),
      res,
    )
    if (detail)
      for (let i = 0; i < 6; i++) {
        const a = -0.35 + i * 0.16
        body.tube(
          [
            [s * 0.014, 0.25 + i * 0.0014, -0.262],
            [s * 0.038, 0.252 + a * 0.03, -0.268 + i * 0.003],
            [s * 0.066, 0.243 + a * 0.075, -0.258 + i * 0.007],
          ],
          [0.00045, 0.0003, 0.0001],
          'head',
          { c: [0.75, 0.72, 0.66], rough: 0.6 },
          { sides: 3, steps: 6 },
        )
      }
  }
  return body
}
