import { Body, Field, blend, clamp01, noise, ramp, rgb } from './sculpt.js'
import * as T from 'three'

const { abs, hypot, max, min, sin, cos, PI } = Math
const C = Object.fromEntries(
  Object.entries({
    back: 0x57483a,
    flank: 0x80694f,
    grey: 0x8d8071,
    belly: 0xb7a78e,
    rump: 0xd2c3a2,
    mane: 0x3b2c21,
    shank: 0x4b3a2c,
    face: 0x74614d,
    brow: 0x4a3a2d,
    pale: 0xb9aa92,
    inner: 0xc4b39c,
    dark: 0x14110f,
    hoof: 0x1a1613,
    antler: 0x4d3823,
    tine: 0xc9b38c,
  }).map(([k, v]) => [k, rgb(v)]),
)

export const deerBones = [
  { name: 'pelvis', at: [0, 1.1, 0.45] },
  { name: 'spine', parent: 'pelvis', at: [0, 1.14, 0.14] },
  { name: 'chest', parent: 'spine', at: [0, 1.12, -0.2] },
  { name: 'neck', parent: 'chest', at: [0, 1.14, -0.5] },
  { name: 'nape', parent: 'neck', at: [0, 1.4, -0.67] },
  { name: 'head', parent: 'nape', at: [0, 1.63, -0.81] },
  { name: 'jaw', parent: 'head', at: [0, 1.6, -0.88] },
  { name: 'tail', parent: 'pelvis', at: [0, 1.16, 0.7] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
]) {
  deerBones.push(
    { name: 'ear' + n, parent: 'head', at: [s * 0.055, 1.705, -0.845] },
    { name: 'arm' + n, parent: 'chest', at: [s * 0.13, 1.02, -0.43] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.125, 0.8, -0.31] },
    { name: 'cannon' + n, parent: 'fore' + n, at: [s * 0.112, 0.46, -0.345] },
    { name: 'toe' + n, parent: 'cannon' + n, at: [s * 0.108, 0.125, -0.33] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.1, 1.05, 0.49] },
    { name: 'gaskin' + n, parent: 'thigh' + n, at: [s * 0.13, 0.8, 0.33] },
    { name: 'shank' + n, parent: 'gaskin' + n, at: [s * 0.112, 0.52, 0.605] },
    { name: 'foot' + n, parent: 'shank' + n, at: [s * 0.108, 0.13, 0.55] },
  )
}

function anatomy(stag) {
  const f = new Field({
    soft: (x, y, z) =>
      y > 0.82 ? (z < -0.55 ? 0.05 : 0.07) : y > 0.6 ? 0.035 : 0.014,
    // Rib shadows, tendon ridges and lumps of winter coat.
    warp: (x, y, z) => {
      const body = ramp(0.75, 0.9, y) * ramp(-0.8, -0.55, z)
      return (
        body *
        (0.0024 *
          sin(z * 74 + y * 16) *
          ramp(0.15, 0, abs(z + 0.02)) *
          ramp(1.2, 1.05, y) +
          0.014 * (noise(x * 9, y * 7, z * 6) - 0.5))
      )
    },
  })
  const bulk = stag ? 1 : 0.9
  f.ball('chest', [0, 1.035, -0.23], [0.192 * bulk, 0.27, 0.36], 0.05)
  f.ball('spine', [0, 1.055, 0.13], [0.192 * bulk, 0.222, 0.38], 0.1)
  f.ball('pelvis', [0, 1.095, 0.46], [0.158, 0.185, 0.25], 0.1)
  f.cone('chest', [0, 1.27, -0.4], [0, 1.215, -0.12], 0.062, 0.062, 0.12)
  f.cone('spine', [0, 1.215, -0.12], [0, 1.225, 0.36], 0.062, 0.06, 0.12)
  f.cone('pelvis', [0, 1.225, 0.36], [0, 1.15, 0.66], 0.058, 0.04, 0.12)
  f.ball('chest', [0, 0.93, -0.49], [0.105 * bulk, 0.15, 0.15], 0.1)
  const m = stag ? 1.2 : 0.84
  f.cone('neck', [0, 1.12, -0.5], [0, 1.38, -0.675], 0.148 * m, 0.108 * m, 0.13)
  f.cone('nape', [0, 1.38, -0.675], [0, 1.585, -0.79], 0.107 * m, 0.079, 0.06)
  if (stag) {
    f.cone('chest', [0, 1.02, -0.56], [0, 1.1, -0.63], 0.098, 0.094, 0.08)
    f.cone('neck', [0, 1.13, -0.655], [0, 1.27, -0.76], 0.094, 0.082, 0.08)
    f.cone('nape', [0, 1.27, -0.76], [0, 1.47, -0.83], 0.082, 0.052, 0.07)
  }
  f.cone('tail', [0, 1.165, 0.69], [0, 1.0, 0.755], 0.03, 0.022, 0.04, 0.008)
  // Skull: broad between the eyes, long and narrow through the nasal bone.
  f.ball('head', [0, 1.64, -0.885], [0.068, 0.076, 0.105], 0.04)
  f.cone('head', [0, 1.655, -0.93], [0, 1.545, -1.135], 0.051, 0.0335, 0.04)
  f.cone('head', [0, 1.69, -0.93], [0, 1.572, -1.13], 0.028, 0.021, 0.03)
  f.ball('head', [0, 1.528, -1.163], [0.036, 0.034, 0.037], 0.025)
  f.cone('jaw', [0, 1.588, -0.9], [0, 1.508, -1.12], 0.044, 0.021, 0.025)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    f.ball('head', [s * 0.036, 1.6, -0.9], [0.032, 0.054, 0.062], 0.03)
    f.cone(
      'head',
      [s * 0.05, 1.692, -0.9],
      [s * 0.05, 1.673, -0.972],
      0.018,
      0.013,
      0.02,
    )
    f.cone(
      'head',
      [s * 0.056, 1.632, -0.92],
      [s * 0.034, 1.585, -1.02],
      0.013,
      0.01,
      0.025,
    )
    if (stag)
      f.cone(
        'head',
        [s * 0.036, 1.7, -0.878],
        [s * 0.05, 1.745, -0.868],
        0.025,
        0.023,
        0.02,
      )
    // Shoulder, forearm, knee, cannon, fetlock, cloven hoof.
    f.ball('arm' + n, [s * 0.112, 1.06, -0.36], [0.07, 0.205, 0.115], 0.07, {
      rot: [-0.32, 0, 0],
    })
    f.cone(
      'arm' + n,
      [s * 0.127, 0.99, -0.43],
      [s * 0.125, 0.81, -0.32],
      0.077,
      0.058,
      0.07,
    )
    f.cone(
      'fore' + n,
      [s * 0.125, 0.81, -0.315],
      [s * 0.113, 0.48, -0.345],
      0.056,
      0.0275,
      0.05,
      0.004,
    )
    f.ball(
      'cannon' + n,
      [s * 0.112, 0.462, -0.35],
      [0.0285, 0.043, 0.031],
      0.02,
    )
    f.cone(
      'cannon' + n,
      [s * 0.112, 0.45, -0.345],
      [s * 0.108, 0.14, -0.332],
      0.022,
      0.0195,
      0.02,
    )
    f.cone(
      'cannon' + n,
      [s * 0.112, 0.42, -0.327],
      [s * 0.108, 0.15, -0.314],
      0.0105,
      0.011,
      0.012,
    )
    f.ball('thigh' + n, [s * 0.098, 0.985, 0.47], [0.076, 0.2, 0.17], 0.07, {
      rot: [0.22, 0, 0],
    })
    f.cone(
      'thigh' + n,
      [s * 0.108, 1.0, 0.44],
      [s * 0.128, 0.81, 0.36],
      0.085,
      0.066,
      0.06,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.127, 0.81, 0.375],
      [s * 0.112, 0.56, 0.585],
      0.069,
      0.026,
      0.05,
      0.006,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.114, 0.82, 0.54],
      [s * 0.112, 0.56, 0.635],
      0.03,
      0.011,
      0.04,
    )
    f.cone(
      'shank' + n,
      [s * 0.112, 0.565, 0.638],
      [s * 0.112, 0.48, 0.615],
      0.019,
      0.02,
      0.02,
    )
    f.ball('shank' + n, [s * 0.112, 0.515, 0.603], [0.0265, 0.046, 0.034], 0.02)
    f.cone(
      'shank' + n,
      [s * 0.112, 0.5, 0.603],
      [s * 0.108, 0.145, 0.552],
      0.0235,
      0.0195,
      0.02,
    )
    f.cone(
      'shank' + n,
      [s * 0.112, 0.48, 0.624],
      [s * 0.108, 0.155, 0.571],
      0.0105,
      0.011,
      0.012,
    )
    for (const [bone, z] of [
      ['toe' + n, -0.33],
      ['foot' + n, 0.55],
    ]) {
      f.ball(bone, [s * 0.108, 0.128, z + 0.003], [0.0245, 0.028, 0.028], 0.02)
      f.cone(
        bone,
        [s * 0.108, 0.12, z],
        [s * 0.108, 0.07, z - 0.03],
        0.021,
        0.0205,
        0.015,
      )
      for (const q of [-1, 1]) {
        f.ball(
          bone,
          [s * 0.108 + q * 0.012, 0.096, z + 0.02],
          [0.0075, 0.014, 0.0095],
          0.012,
        )
        f.cone(
          bone,
          [s * 0.108 + q * 0.0125, 0.06, z - 0.026],
          [s * 0.108 + q * 0.0155, 0.012, z - 0.062],
          0.0185,
          0.0125,
          0.007,
        )
        f.cone(
          bone,
          [s * 0.108 + q * 0.013, 0.045, z - 0.014],
          [s * 0.108 + q * 0.0145, 0.013, z - 0.012],
          0.0155,
          0.0145,
          0.008,
        )
      }
    }
  }
  for (const s of [-1, 1]) {
    f.ball('head', [s * 0.072, 1.655, -0.951], [0.019, 0.0165, 0.021], 0.014, {
      cut: true,
    })
    f.ball(
      'head',
      [s * 0.0225, 1.539, -1.189],
      [0.0085, 0.0075, 0.014],
      0.008,
      { cut: true, rot: [0, s * -0.5, 0] },
    )
    f.cone(
      'head',
      [s * 0.02, 1.517, -1.185],
      [s * 0.034, 1.53, -1.1],
      0.0028,
      0.002,
      0.007,
    )
    f.list.at(-1).cut = true
  }
  f.slice([0, 0.001, 0], [0, -1, 0], 0.004)
  return f
}

function coat(stag) {
  return (x, y, z, n) => {
    const ax = abs(x),
      mottle = noise(x * 16, y * 16, z * 11),
      broad = noise(x * 5 + 9, y * 5, z * 4)
    let c = blend(C.flank, C.back, ramp(1.0, 1.27, y + (broad - 0.5) * 0.16))
    c = blend(c, C.grey, 0.45 * ramp(0.35, 0.75, broad))
    let fur = 0.021,
      lie = ramp(0.86, 0.7, y),
      rough = 0.93,
      frost = ramp(1.12, 1.26, y) * 0.55
    const under = ramp(-0.35, -0.85, n[1]) * ramp(0.72, 0.8, y)
    if (z > -0.6) c = blend(c, C.belly, under * 0.85)
    // Neck ruff.
    const along = ramp(-0.42, -0.6, z) * ramp(0.92, 1.05, y)
    const front = ramp(0.25, -0.45, n[1] - n[2] * 0.6)
    if (stag) {
      c = blend(c, C.mane, along * (0.62 + 0.38 * front) * ramp(1.62, 1.5, y))
      fur += along * (0.018 + 0.05 * front) * ramp(1.62, 1.45, y)
    } else {
      c = blend(c, C.grey, along * 0.4)
      fur += along * 0.006
    }
    lie = max(lie, along * 0.75)
    // Cream rump patch with its dark border.
    const patch = hypot(ax * 1.25, (y - 1.04) * 0.78) + max(0, 0.64 - z) * 1.5
    if (z > 0.4 && y > 0.75) {
      c = blend(c, C.brow, ramp(0.24, 0.19, patch) * 0.6)
      c = blend(c, C.rump, ramp(0.185, 0.145, patch + (mottle - 0.5) * 0.03))
    }
    if (z > 0.68 && ax < 0.045 && y > 0.97 && y < 1.2) {
      c = blend(C.flank, C.brow, 0.4)
      fur = 0.03
    }
    if (y < 0.8 && z > -0.7) {
      const down = ramp(0.8, 0.5, y)
      c = blend(c, C.shank, down * 0.85)
      c = blend(c, C.flank, down * 0.35 * ramp(0.2, 0.7, n[2]))
      c = blend(
        c,
        C.belly,
        0.35 * ramp(0.62, 0.8, y) * ramp(0.02, -0.5, n[0] * Math.sign(x)),
      )
      fur = 0.004 + 0.015 * ramp(0.5, 0.78, y)
      if (y > 0.075 && y < 0.17) fur = 0.007
      frost = 0.5 * ramp(0.4, 0.08, y) * ramp(0.35, 0.65, mottle)
      if (y < 0.058) {
        c = blend(C.hoof, C.shank, 0.25 * mottle)
        rough = 0.55
        fur = 0
        frost = 0.3
      }
    }
    // Face.
    const d = (px, py, pz) => hypot(ax - px, y - py, z - pz)
    if (y > 1.46 && z < -0.78) {
      const t = ramp(-0.8, -0.9, z) * ramp(1.46, 1.57, y)
      let h = blend(C.face, C.grey, 0.3 + 0.3 * mottle)
      h = blend(h, C.brow, ramp(0.2, 0.75, n[1]) * ramp(0.045, 0.01, ax) * 0.85)
      h = blend(h, C.brow, ramp(-0.97, -0.87, z) * ramp(1.67, 1.7, y) * 0.55)
      h = blend(h, C.pale, ramp(0.0, -0.7, n[1]) * 0.8)
      h = blend(h, C.pale, ramp(0.042, 0.03, d(0.066, 1.655, -0.951)) * 0.4)
      h = blend(h, C.dark, ramp(0.031, 0.025, d(0.066, 1.655, -0.951)))
      h = blend(
        h,
        C.dark,
        0.7 *
          ramp(0.014, 0.006, hypot(ax - 0.054, y - 1.628, (z + 0.988) * 0.6)),
      )
      h = blend(h, C.pale, ramp(-1.085, -1.115, z) * 0.75)
      h = blend(h, C.brow, ramp(-1.11, -1.14, z) * ramp(1.522, 1.54, y) * 0.8)
      const pad = hypot(ax * 0.95, (y - 1.547) * 1.05, z + 1.196)
      const nose = ramp(0.041, 0.035, pad) * ramp(1.512, 1.52, y)
      h = blend(h, C.dark, nose)
      h = blend(
        h,
        C.dark,
        0.85 *
          ramp(0.006, 0.003, abs(y - (1.517 - (z + 1.185) * 0.15))) *
          ramp(-1.08, -1.12, z),
      )
      c = blend(c, h, t)
      fur =
        fur * (1 - t) + t * (0.005 + 0.007 * ramp(-0.95, -0.85, z)) * (1 - nose)
      if (d(0.066, 1.655, -0.951) < 0.03) fur = 0
      if (nose > 0.5) rough = 0.3
      frost = 0.15 * (1 - nose)
      lie = 0.3
    }
    const v = 1.04 + 0.4 * mottle
    return { c: c.map((q) => q * v), fur, lie, rough, frost }
  }
}

// Cupped, slightly folded leaf with a real inner surface.
export function ear(
  body,
  bone,
  base,
  dir,
  facing,
  len,
  wide,
  thick,
  shade,
  res = 1,
) {
  const D = new T.Vector3(...dir).normalize(),
    F = new T.Vector3(...facing)
  F.addScaledVector(D, -F.dot(D)).normalize()
  const S = new T.Vector3().crossVectors(D, F),
    rows = Math.round(16 * res),
    cols = Math.round(9 * res)
  const pos = [],
    index = [],
    meta = []
  for (const side of [0, 1])
    for (let i = 0; i <= rows; i++) {
      const t = i / rows,
        w =
          wide *
          (0.42 + 1.05 * t) *
          Math.pow(max(0, 1 - t ** 2.6), 0.55) *
          (t < 0.55 ? 1 : 1 - 0.18 * (t - 0.55)),
        cup = 0.95 - 0.55 * t
      for (let j = 0; j <= cols; j++) {
        const a = ((j / cols) * 2 - 1) * (PI / 2) * 0.98,
          edge = 1 - (abs(j / cols - 0.5) * 2) ** 4
        const p = new T.Vector3(...base)
          .addScaledVector(D, t * len)
          .addScaledVector(S, sin(a) * w)
          .addScaledVector(
            F,
            -cos(a) * w * cup -
              (side ? 0 : thick * edge * (1 - t * 0.7)) -
              0.16 * len * sin(t * 2.2) * 0.5,
          )
        pos.push(p.x, p.y, p.z)
        meta.push([t, side, abs(j / cols - 0.5) * 2])
      }
    }
  const N = cols + 1,
    half = (rows + 1) * N
  for (const side of [0, 1])
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = side * half + i * N + j,
          q = [a, a + N, a + 1, a + 1, a + N, a + N + 1]
        if (side) q.reverse()
        index.push(...q)
      }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  let k = 0
  body.add(g, bone, () => shade(...meta[k++]))
}

function antlers(body, res) {
  const tone = (from) => (x, y, z, n, t) => {
    const u = clamp01(from + (1 - from) * t),
      g = noise(x * 120, y * 45, z * 120)
    return {
      c: blend(C.antler, C.tine, u * u * 0.95).map(
        (c) => c * (0.68 + 0.62 * g),
      ),
      rough: 0.66,
      lie: 1,
    }
  }
  const o = {
    sides: Math.round(10 * res),
    steps: Math.round(26 * res),
    knob: 0.34,
  }
  for (const s of [-1, 1]) {
    const q = (x, y, z) => [
      s * x * (s > 0 ? 1 : 0.97),
      y + (s > 0 ? 0 : 0.008),
      z,
    ]
    body.tube(
      [
        q(0.049, 1.735, -0.87),
        q(0.082, 1.83, -0.825),
        q(0.17, 1.955, -0.735),
        q(0.268, 2.1, -0.7),
        q(0.33, 2.25, -0.745),
        q(0.335, 2.4, -0.835),
      ],
      [0.0225, 0.0205, 0.0175, 0.0165, 0.0125, 0.0015],
      'head',
      tone(0),
      { ...o, steps: Math.round(40 * res) },
    )
    // Pearled coronet where antler meets pedicle.
    const burr = new T.TorusGeometry(
      0.0225,
      0.0085,
      Math.round(7 * res),
      Math.round(22 * res),
    )
      .rotateX(PI / 2 + 0.3)
      .rotateZ(-s * 0.28)
      .translate(s * 0.05, 1.746 + (s > 0 ? 0 : 0.008), -0.866)
    const p = burr.attributes.position
    for (let i = 0; i < p.count; i++) {
      const j =
        0.004 * (noise(p.getX(i) * 260, p.getY(i) * 260, p.getZ(i) * 260) - 0.5)
      p.setXYZ(i, p.getX(i) + j, p.getY(i) + j, p.getZ(i) + j)
    }
    body.add(burr, 'head', { c: C.antler, rough: 0.8 })
    for (const [pts, r, from] of [
      [
        [
          q(0.06, 1.768, -0.86),
          q(0.082, 1.768, -0.955),
          q(0.1, 1.82, -1.045),
          q(0.1, 1.905, -1.085),
        ],
        0.0145,
        0.25,
      ],
      [
        [
          q(0.088, 1.843, -0.82),
          q(0.125, 1.855, -0.895),
          q(0.155, 1.905, -0.965),
          q(0.16, 1.975, -0.99),
        ],
        0.012,
        0.3,
      ],
      [
        [
          q(0.205, 2.0, -0.72),
          q(0.24, 2.02, -0.8),
          q(0.25, 2.085, -0.875),
          q(0.235, 2.165, -0.905),
        ],
        0.0125,
        0.35,
      ],
      [
        [
          q(0.312, 2.19, -0.715),
          q(0.375, 2.265, -0.7),
          q(0.415, 2.35, -0.715),
          q(0.42, 2.44, -0.755),
        ],
        0.012,
        0.5,
      ],
      [
        [q(0.33, 2.255, -0.748), q(0.3, 2.33, -0.72), q(0.262, 2.41, -0.725)],
        0.0105,
        0.55,
      ],
    ])
      body.tube(pts, [r, r * 0.86, r * 0.6, 0.0012], 'head', tone(from), {
        ...o,
        steps: Math.round(16 * res),
      })
  }
}

export function eye(body, bone, c, r, colour, res, squash = 1) {
  body.add(
    new T.SphereGeometry(r, Math.round(18 * res), Math.round(14 * res))
      .scale(1, squash, 1)
      .translate(...c),
    bone,
    { c: colour, rough: 0.06 },
  )
}

export function deer(stag, detail) {
  const body = new Body(deerBones),
    f = anatomy(stag),
    shade = coat(stag),
    k = detail ? 1 : 2.3,
    res = detail ? 1 : 0.5
  const seam = 0.74,
    lap = 0.012 * k
  // One field, three resolutions: broad torso, crisp face, fine legs.
  const inHead = (x, y, z) => (y - 1.5) * 0.62 - (z + 0.76) * 0.78
  body.carve(f, [-0.29, 0.7, -1.0], [0.29, 1.66, 0.84], 0.0185 * k, shade, {
    keep: (x, y, z) => y > seam - lap && inHead(x, y, z) < lap,
    occlude: 0.13,
  })
  body.carve(f, [-0.17, 1.27, -1.24], [0.15, 1.78, -0.7], 0.0068 * k, shade, {
    keep: (x, y, z) => inHead(x, y, z) > -lap,
    occlude: 0.035,
  })
  for (const [z, w] of [
    [-0.46, 0.27],
    [0.26, 0.5],
  ])
    for (const s of [0, 1])
      body.carve(
        f,
        [s ? 0.03 : -0.22, -0.02, z],
        [s ? 0.22 : -0.03, seam + 0.05, z + w],
        0.0078 * (detail ? 1 : 2),
        shade,
        {
          keep: (x, y) => y < seam + lap,
          occlude: 0.05,
        },
      )
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    eye(
      body,
      'head',
      [s * 0.0505, 1.654, -0.95],
      0.0205,
      [0.012, 0.007, 0.004],
      res,
    )
    ear(
      body,
      'ear' + n,
      [s * 0.054, 1.7, -0.84],
      [s * 0.86, 0.52, 0.2],
      [s * 0.35, 0.1, -1],
      0.185,
      0.04,
      0.008,
      (t, inner, edge) => ({
        c: inner
          ? blend(C.inner, C.brow, 0.55 * edge ** 3 + 0.25 * (1 - t))
          : blend(C.face, C.brow, 0.3 + 0.5 * t),
        fur: inner ? 0.014 * (1 - edge * 0.6) * (1 - t * 0.6) : 0.005,
        frost: 0.1,
      }),
      res,
    )
  }
  if (stag) antlers(body, res)
  return body
}
