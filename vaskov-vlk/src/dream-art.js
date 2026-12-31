import { bakedParts } from './geometry-file.js'
// Glowing toadstools, and what the ridge looks like after eating one. Every
// creature is one merged mesh drawn as an instanced pool and animated on the
// GPU, so a whole valley of them costs one draw call per species.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height } from './sim.js'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'

const { sin, cos, PI, min, max, hypot, round, abs } = Math
const TAU = PI * 2
const sight = 76
/** Vertex motion: soft parts drift, wings beat, legs follow the stride. */
const DRIFT = 1,
  FLAP = 2,
  STEP = 3

class Sculpture {
  parts = []
  add(geometry, color, { glow = 0, move = 0, by = 0, phase = 0, to } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    const p = g.attributes.position,
      n = p.count,
      a = new T.Color(color),
      b = to === undefined ? null : new T.Color(to),
      mix = new T.Color(),
      colors = new Float32Array(n * 3),
      part = new Float32Array(n * 4)
    g.computeBoundingBox()
    const { min: low, max: high } = g.boundingBox
    for (let i = 0; i < n; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)]
      mix.copy(a)
      if (b) mix.lerp(b, (v[1] - low.y) / max(1e-6, high.y - low.y))
      mix.toArray(colors, i * 3)
      part.set(
        [glow, by instanceof Function ? by(...v) : by, move, phase],
        i * 4,
      )
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    g.setAttribute('part', new T.BufferAttribute(part, 4))
    this.parts.push(g)
    return this
  }
  bake() {
    const g = mergeGeometries(this.parts)
    this.parts.forEach((p) => p.dispose())
    return g
  }
}
const ball = (r, [x, y, z], [a, b, c] = [1, 1, 1], n = 18) =>
  new T.SphereGeometry(r, n, max(6, n >> 1)).scale(a, b, c).translate(x, y, z)
const cone = (r, h, [x, y, z], n = 8, tilt = 0, roll = 0) =>
  new T.ConeGeometry(r, h, n)
    .translate(0, h / 2, 0)
    .rotateX(tilt)
    .rotateZ(roll)
    .translate(x, y, z)
// A tube through the points whose radius follows r(0..1).
function vine(points, r, segments = 16, sides = 8) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
    g = new T.TubeGeometry(curve, segments, 1, sides),
    { position, normal } = g.attributes
  for (let i = 0; i <= segments; i++) {
    const c = curve.getPointAt(i / segments),
      w = r(i / segments)
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      position.setXYZ(
        k,
        c.x + normal.getX(k) * w,
        c.y + normal.getY(k) * w,
        c.z + normal.getZ(k) * w,
      )
    }
  }
  return g
}
const taper = (a, b) => (t) => lerp(a, b, t)
function star(r, [x, y, z], turn = 0) {
  const s = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5 + PI / 2,
      l = i % 2 ? r * 0.45 : r
    s[i ? 'lineTo' : 'moveTo'](cos(a) * l, sin(a) * l)
  }
  return new T.ExtrudeGeometry(s, { depth: r * 0.3, bevelEnabled: false })
    .translate(0, 0, -r * 0.15)
    .rotateY(turn)
    .translate(x, y, z)
}
// A thin double-sided petal in the xy plane, its root at the origin.
function petal(length, width) {
  const s = new T.Shape()
  s.moveTo(0, 0)
  s.bezierCurveTo(width, length * 0.25, width * 1.1, length * 0.8, 0, length)
  s.bezierCurveTo(-width * 1.1, length * 0.8, -width, length * 0.25, 0, 0)
  return new T.ExtrudeGeometry(s, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 9,
  })
}
function eyes(k, x, y, z, r) {
  for (const s of [-1, 1])
    k.add(ball(r, [s * x, y, z], undefined, 14), 0xfffbe8, { glow: 0.65 })
      .add(
        ball(r * 0.62, [s * x * 1.06, y, z - r * 0.56], undefined, 12),
        0x160a34,
      )
      .add(
        ball(
          r * 0.2,
          [s * x * 1.06 + r * 0.2, y + r * 0.25, z - r * 1.1],
          undefined,
          8,
        ),
        0xffffff,
        { glow: 1.5 },
      )
}

function toadstool(k, [x, z], tall, wide, lean, cap, rim, spot) {
  const top = [x + lean[0], tall, z + lean[1]]
  k.add(
    vine(
      [[x, -0.12, z], [x + lean[0] * 0.2, tall * 0.4, z + lean[1] * 0.2], top],
      (t) => wide * (0.27 - 0.13 * t + 0.12 * (1 - t) ** 6),
      10,
      12,
    ),
    0xd9f4ff,
    { glow: 0.3, to: 0xfff1de },
  )
  // One lathed profile: dome, curled lip and a hollow of lit gills.
  const dome = [
    [0.0, 0.62],
    [0.3, 0.58],
    [0.6, 0.44],
    [0.85, 0.22],
    [0.98, 0.02],
    [1.0, -0.07],
    [0.94, -0.1],
  ]
  const spun = (profile) =>
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r * wide, y * wide)).reverse(),
      26,
    )
      .rotateX(lean[1] * 0.8)
      .rotateZ(-lean[0] * 0.8)
      .translate(...top)
  k.add(spun(dome), rim, { glow: 0.55, to: cap })
  k.add(
    spun([
      [0.94, -0.1],
      [0.6, 0.0],
      [0.13, 0.05],
    ]),
    0xfff0b8,
    { glow: 1.25 },
  )
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU
    k.add(
      new T.BoxGeometry(wide * 0.74, wide * 0.07, wide * 0.016)
        .translate(wide * 0.52, -wide * 0.045, 0)
        .rotateY(a)
        .rotateX(lean[1] * 0.8)
        .rotateZ(-lean[0] * 0.8)
        .translate(...top),
      rim,
      { glow: 0.9 },
    )
  }
  k.add(
    new T.TorusGeometry(wide * 0.19, wide * 0.035, 6, 18)
      .rotateX(PI / 2)
      .translate(x + lean[0] * 0.7, tall * 0.74, z + lean[1] * 0.7),
    0xffffff,
    { glow: 0.4 },
  )
  // Pale warts sit proud of the dome.
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = i ? 0.28 + 0.55 * ((i * 0.37) % 1) : 0,
      edge = max(
        1,
        dome.findIndex((p) => p[0] >= r),
      ),
      [r0, y0] = dome[edge - 1],
      [r1, y1] = dome[edge],
      y = lerp(y0, y1, (r - r0) / (r1 - r0))
    k.add(
      ball(wide * (0.075 + 0.05 * ((i * 0.61) % 1)), [0, 0, 0], [1, 0.5, 1], 8)
        .rotateX(r * 1.05)
        .rotateY(PI / 2 - a)
        .translate(cos(a) * r * wide, y * wide, sin(a) * r * wide)
        .rotateX(lean[1] * 0.8)
        .rotateZ(-lean[0] * 0.8)
        .translate(...top),
      spot,
      { glow: 1.5 },
    )
  }
}
function mushroomCluster() {
  const k = new Sculpture()
  toadstool(k, [0, 0], 0.62, 0.34, [0.03, 0.02], 0xff2f8e, 0xb52cff, 0xfff6cf)
  toadstool(
    k,
    [0.38, 0.12],
    0.4,
    0.23,
    [0.08, 0.02],
    0x20d7ff,
    0x4a5cff,
    0xe9ffff,
  )
  toadstool(
    k,
    [-0.34, 0.16],
    0.45,
    0.22,
    [-0.08, 0.04],
    0xa94dff,
    0xff4fc8,
    0xffe9ff,
  )
  toadstool(
    k,
    [-0.14, -0.33],
    0.29,
    0.18,
    [-0.03, -0.06],
    0xff8b2b,
    0xff3f7a,
    0xfffbd0,
  )
  toadstool(
    k,
    [0.25, -0.28],
    0.21,
    0.13,
    [0.04, -0.04],
    0x3dffb0,
    0x16b6d8,
    0xf4fff0,
  )
  toadstool(
    k,
    [0.08, 0.38],
    0.19,
    0.12,
    [0.01, 0.04],
    0xff2f8e,
    0xb52cff,
    0xfff6cf,
  )
  return k.bake()
}

// Stag: a lantern jellyfish that drifts at shoulder height.
function lanternJelly() {
  const k = new Sculpture()
  k.add(
    new T.LatheGeometry(
      [
        [0.5, 1.28],
        [0.66, 1.2],
        [0.72, 1.32],
        [0.66, 1.62],
        [0.45, 1.9],
        [0.18, 2.03],
        [0.001, 2.05],
      ].map((p) => new T.Vector2(...p)),
      32,
    ),
    0x2f6bff,
    {
      glow: 0.4,
      to: 0xff63d8,
      move: DRIFT,
      by: (x, y) => 0.03 * ramp(1.7, 1.2, y),
    },
  )
  k.add(ball(0.33, [0, 1.42, 0], [1, 0.8, 1]), 0xffe27a, { glow: 1.6 })
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU,
      c = cos(a),
      s = sin(a)
    k.add(ball(0.052, [c * 0.7, 1.26, s * 0.7], undefined, 8), 0x9dfff0, {
      glow: 2.2,
    })
    const reach = 0.85 + 0.25 * (i % 3)
    k.add(
      vine(
        [
          [c * 0.55, 1.26, s * 0.55],
          [c * 0.68, 0.95, s * 0.68],
          [c * 0.46, 0.6, s * 0.46],
          [c * 0.6, 1.26 - reach, s * 0.6],
        ],
        taper(0.034, 0.008),
        14,
        6,
      ),
      i % 2 ? 0x53ffe9 : 0xff7bf0,
      {
        glow: 0.8,
        move: DRIFT,
        by: (x, y) => 0.15 * ramp(1.2, 0.3, y),
        phase: i / 12,
      },
    )
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4
    k.add(
      vine(
        [
          [cos(a) * 0.14, 1.3, sin(a) * 0.14],
          [cos(a) * 0.26, 0.95, sin(a) * 0.26],
          [cos(a) * 0.1, 0.62, sin(a) * 0.1],
        ],
        (t) => 0.085 * (1 - t) + 0.025 + 0.02 * sin(t * 22),
        18,
      ),
      0xffa8e8,
      {
        glow: 0.5,
        move: DRIFT,
        by: (x, y) => 0.09 * ramp(1.2, 0.6, y),
        phase: i / 4,
      },
    )
  }
  eyes(k, 0.24, 1.6, -0.62, 0.105)
  // Antlers remembered as a crown of lamps.
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const tip = [s * (0.28 + i * 0.17), 2.52 - i * 0.13, 0.02 + i * 0.06]
      k.add(
        vine(
          [[s * 0.16, 1.97, 0], [s * (0.2 + i * 0.12), 2.2, 0], tip],
          taper(0.028, 0.01),
          8,
          6,
        ),
        0x8d6bff,
        { glow: 0.5 },
      ).add(ball(0.05, tip, undefined, 10), 0xfff08a, { glow: 2.4 })
    }
  return k.bake()
}

// Doe: a seahorse with a peacock's fan.
function fanSeahorse() {
  const k = new Sculpture()
  k.add(
    vine(
      [
        [0, 1.6, -0.26],
        [0, 1.63, 0.02],
        [0, 1.25, 0.12],
        [0, 0.95, -0.1],
        [0, 0.6, -0.02],
        [0, 0.32, 0.2],
        [0, 0.17, 0.02],
        [0, 0.33, -0.08],
        [0, 0.36, 0.04],
      ],
      (t) =>
        0.035 +
        0.2 * sin(PI * min(1, t * 1.25 + 0.12)) ** 1.6 +
        0.011 * sin(t * 110),
      70,
      14,
    ),
    0x00b7c7,
    { glow: 0.3, to: 0xffd34d },
  )
  k.add(ball(0.17, [0, 1.62, -0.2], [0.9, 0.95, 1.1]), 0xffc63d, { glow: 0.35 })
  k.add(
    vine(
      [
        [0, 1.6, -0.32],
        [0, 1.54, -0.5],
        [0, 1.53, -0.64],
      ],
      (t) => 0.06 - 0.035 * t + 0.03 * t ** 6,
      12,
    ),
    0xff8a3d,
    { glow: 0.4 },
  )
  eyes(k, 0.13, 1.67, -0.27, 0.066)
  for (let i = 0; i < 5; i++)
    k.add(
      cone(
        0.035,
        0.2 - i * 0.02,
        [0, 1.74 - i * 0.035, -0.14 + i * 0.09],
        6,
        0.2 + i * 0.32,
      ),
      0xff4fa8,
      { glow: 0.9 },
    )
  for (let i = 0; i < 11; i++) {
    const a = (i - 5) * 0.27,
      l = 0.95 - abs(i - 5) * 0.035,
      tone = i % 2 ? 0x7a3cff : 0xff3fa9
    const place = (g) => g.rotateX(0.5).rotateZ(-a).translate(0, 0.9, 0.18)
    const sway = {
      move: DRIFT,
      by: (x, y, z) => 0.07 * ramp(0.3, 1.1, hypot(x, y - 0.9, z)),
      phase: 0.1,
    }
    k.add(place(petal(l, 0.12)), tone, { glow: 0.4, to: 0x20e6d0, ...sway })
      .add(
        place(ball(0.075, [0, l * 0.8, 0.004], [1, 1.2, 0.3], 12)),
        0x35ffd2,
        { glow: 1.3, ...sway },
      )
      .add(
        place(ball(0.036, [0, l * 0.8, 0.004], [1, 1.2, 0.9], 10)),
        0x2014a0,
        { glow: 0.4, ...sway },
      )
  }
  for (const s of [-1, 1])
    for (const [tilt, l] of [
      [1.1, 0.42],
      [1.7, 0.34],
    ])
      k.add(
        petal(l, 0.12)
          .rotateZ(-s * tilt)
          .translate(s * 0.13, 1.13, 0),
        0xff70c8,
        {
          glow: 0.7,
          move: FLAP,
          by: (x) => abs(x) * 0.35,
        },
      )
  return k.bake()
}

// Hare: a ball of fluff that borrowed a butterfly's wings.
function puffMoth() {
  const k = new Sculpture()
  k.add(ball(0.17, [0, 0.32, 0], [0.95, 0.95, 1.1]), 0xfff2a8, {
    glow: 0.45,
    to: 0xff9ad5,
  })
  for (let i = 0; i < 46; i++) {
    const y = 1 - (2 * (i + 0.5)) / 46,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996
    if (sin(a) * r < -0.72) continue
    k.add(
      ball(
        0.05,
        [cos(a) * r * 0.155, 0.32 + y * 0.155, sin(a) * r * 0.175],
        undefined,
        6,
      ),
      i % 3 ? 0xffd6ef : 0xfff6b8,
      { glow: 0.4 },
    )
  }
  eyes(k, 0.072, 0.355, -0.17, 0.044)
  k.add(ball(0.02, [0, 0.3, -0.215], undefined, 8), 0xff4f8b, { glow: 0.8 })
  for (const s of [-1, 1]) {
    for (const [l, w, tilt, y, color, to] of [
      [0.58, 0.2, 0.86, 0.38, 0xff4fd0, 0x27d8ff],
      [0.4, 0.17, 1.85, 0.3, 0x7d4bff, 0xffb52e],
    ]) {
      const put = (g) =>
        g
          .rotateX(0.25)
          .rotateZ(-s * tilt)
          .translate(s * 0.1, y, 0.04)
      const beat = { move: FLAP, by: (x) => max(0, abs(x) - 0.1) * 0.75 }
      k.add(put(petal(l, w)), color, { glow: 0.6, to, ...beat })
        .add(
          put(ball(w * 0.42, [0, l * 0.68, 0.004], [1, 1.2, 0.18], 12)),
          0xfff3a0,
          { glow: 1.3, ...beat },
        )
        .add(
          put(ball(w * 0.2, [0, l * 0.68, 0.004], [1, 1.2, 0.5], 10)),
          0x2a0f7d,
          beat,
        )
    }
    const tip = [s * 0.17, 0.72, -0.14]
    k.add(
      vine(
        [[s * 0.05, 0.45, -0.08], [s * 0.08, 0.62, -0.08], tip],
        taper(0.011, 0.006),
        8,
        6,
      ),
      0x8f5cff,
      { glow: 0.5 },
    ).add(ball(0.03, tip, undefined, 10), 0x7dffd8, { glow: 2.4 })
    for (const z of [-0.08, 0.1])
      k.add(ball(0.045, [s * 0.075, 0.13, z], [1, 1.1, 1.3], 8), 0xffa24d, {
        glow: 0.3,
        move: STEP,
        by: 0.05,
        phase: z * s > 0 ? 0.5 : 0,
      })
  }
  return k.bake()
}

// Bear: a tortoise carrying its own crystal island.
function islandTortoise() {
  const k = new Sculpture()
  k.add(
    new T.SphereGeometry(1, 32, 12, 0, TAU, 0, PI / 2)
      .scale(0.78, 0.72, 0.98)
      .translate(0, 0.68, 0.06),
    0x5b2bd6,
    { glow: 0.2, to: 0x1fd6a4 },
  )
  k.add(ball(0.8, [0, 0.67, 0.06], [0.95, 0.4, 1.18], 26), 0xffb05a, {
    glow: 0.2,
  })
  k.add(
    new T.TorusGeometry(0.8, 0.075, 8, 40)
      .scale(1, 1.25, 1)
      .rotateX(PI / 2)
      .translate(0, 0.7, 0.06),
    0xff5fae,
    { glow: 0.65 },
  )
  for (let i = 0; i < 17; i++) {
    const y = 0.94 - (i / 17) * 0.8,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996,
      p = [cos(a) * r * 0.77, 0.68 + y * 0.71, 0.06 + sin(a) * r * 0.97]
    k.add(
      new T.CylinderGeometry(0.12, 0.15, 0.05, 6)
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(
            new T.Vector3(0, 1, 0),
            new T.Vector3(cos(a) * r, y * 1.2, sin(a) * r).normalize(),
          ),
        )
        .translate(...p),
      i % 3 ? 0x24e0c0 : 0xffcf4a,
      { glow: 0.75 },
    )
  }
  for (const [x, z, h, r, tilt, roll, color] of [
    [0, 0.1, 0.85, 0.15, 0, 0, 0x6ff3ff],
    [0.24, 0.2, 0.6, 0.11, 0.2, -0.4, 0xff6bf2],
    [-0.26, 0.06, 0.56, 0.11, -0.1, 0.42, 0xa57bff],
    [0.06, -0.24, 0.48, 0.1, -0.42, -0.1, 0x7dffb2],
    [-0.08, 0.46, 0.52, 0.1, 0.5, 0.1, 0xffe066],
  ])
    k.add(cone(r, h, [x, 1.28, z], 5, tilt, roll), color, {
      glow: 1.1,
      to: 0xffffff,
    })
  k.add(
    vine(
      [
        [0, 0.75, -0.78],
        [0, 0.88, -1.08],
        [0, 1.16, -1.22],
      ],
      taper(0.23, 0.17),
      14,
      14,
    ),
    0xffa14f,
    { glow: 0.2 },
  )
  k.add(ball(0.27, [0, 1.25, -1.33], [0.95, 0.82, 1.15], 22), 0xffb95e, {
    glow: 0.25,
  })
  k.add(
    vine(
      [
        [-0.14, 1.17, -1.58],
        [0, 1.11, -1.645],
        [0.14, 1.17, -1.58],
      ],
      () => 0.014,
      10,
      6,
    ),
    0x7a1f5c,
  )
  eyes(k, 0.16, 1.36, -1.5, 0.086)
  for (const s of [-1, 1]) {
    k.add(
      vine(
        [
          [s * 0.12, 1.42, -1.25],
          [s * 0.26, 1.62, -1.2],
          [s * 0.2, 1.8, -1.3],
        ],
        taper(0.045, 0.016),
        10,
      ),
      0xff5fae,
      { glow: 1 },
    )
    for (const z of [-0.55, 0.66]) {
      const leg = {
        move: STEP,
        by: (x, y) => 0.21 * ramp(0.65, 0.1, y),
        phase: z * s > 0 ? 0.5 : 0,
      }
      k.add(
        vine(
          [
            [s * 0.5, 0.66, z],
            [s * 0.6, 0.35, z],
            [s * 0.6, 0.03, z - 0.03],
          ],
          (t) => 0.2 - 0.05 * sin(t * PI),
          10,
          12,
        ),
        0xff9b52,
        { glow: 0.2, ...leg },
      )
      for (const d of [-1, 0, 1])
        k.add(
          ball(0.052, [s * 0.6 + d * 0.095, 0.05, z - 0.19], undefined, 8),
          0xfff2a8,
          { glow: 0.9, ...leg },
        )
    }
  }
  k.add(
    vine(
      [
        [0, 0.6, 1.1],
        [0, 0.62, 1.35],
        [0, 0.8, 1.52],
      ],
      taper(0.13, 0.03),
      10,
    ),
    0xff9b52,
    { glow: 0.3, move: DRIFT, by: (x, y, z) => 0.1 * ramp(1.1, 1.5, z) },
  ).add(star(0.15, [0, 0.9, 1.54]), 0xffef7a, {
    glow: 1.8,
    move: DRIFT,
    by: 0.1,
  })
  return k.bake()
}

// Hunter: a three-eyed octopus wizard. Its trumpet flower still points where
// the rifle does, so a threat reads the same way in either world.
function octopusWizard() {
  const k = new Sculpture()
  k.add(ball(0.34, [0, 1.36, 0], [1, 1.12, 1], 28), 0xff4f9a, {
    glow: 0.25,
    to: 0xffa1e8,
  })
  k.add(ball(0.27, [0, 0.98, 0], [1, 0.9, 0.95], 20), 0xe03fb0, { glow: 0.2 })
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU,
      c = cos(a),
      s = sin(a),
      step = {
        move: STEP,
        by: (x, y) => 0.19 * ramp(0.85, 0.1, y),
        phase: i % 2 ? 0.5 : 0,
      }
    k.add(
      vine(
        [
          [c * 0.14, 0.95, s * 0.14],
          [c * 0.37, 0.72, s * 0.37],
          [c * 0.34, 0.3, s * 0.34],
          [c * 0.55, 0.055, s * 0.55],
          [c * 0.72, 0.14, s * 0.72],
        ],
        taper(0.105, 0.022),
        20,
        9,
      ),
      0x6e35ff,
      { glow: 0.35, to: 0xff4f9a, ...step },
    )
    for (let j = 0; j < 4; j++)
      k.add(
        ball(
          0.03 - j * 0.003,
          [
            c * (0.4 + (j === 3) * 0.12 + j * 0.012),
            0.66 - j * 0.17,
            s * (0.4 + (j === 3) * 0.12 + j * 0.012),
          ],
          undefined,
          6,
        ),
        0x74fff0,
        { glow: 1.8, ...step },
      )
  }
  eyes(k, 0.155, 1.4, -0.29, 0.083)
  k.add(ball(0.095, [0, 1.56, -0.27], undefined, 14), 0xfffbe8, {
    glow: 0.8,
  }).add(ball(0.056, [0, 1.565, -0.325], undefined, 12), 0xb0102f, {
    glow: 0.9,
  })
  // Hat: a bent cone, a wide brim and a hatband of stars.
  k.add(
    new T.CylinderGeometry(0.54, 0.57, 0.035, 32)
      .rotateX(0.09)
      .translate(0, 1.69, 0.02),
    0x2b2bd0,
    { glow: 0.35 },
  )
  k.add(
    vine(
      [
        [0, 1.68, 0.02],
        [0, 1.98, 0.03],
        [0.05, 2.23, 0.09],
        [0.21, 2.38, 0.16],
      ],
      taper(0.3, 0.02),
      20,
      20,
    ),
    0x3a2be0,
    { glow: 0.35, to: 0x9a3dff },
  )
  k.add(star(0.12, [0.24, 2.42, 0.17]), 0xffe95c, { glow: 2.2 })
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU
    k.add(
      star(0.062, [sin(a) * 0.3, 1.79, 0.02 - cos(a) * 0.3], -a),
      0xffe95c,
      { glow: 1.6 },
    )
  }
  k.add(
    vine(
      [
        [0.3, 1.1, 0.08],
        [0.33, 1.16, -0.2],
        [0.22, 1.22, -0.48],
        [0.18, 1.25, -0.82],
      ],
      (t) => 0.034 + 0.02 * t,
      16,
      10,
    ),
    0x37e08b,
    { glow: 0.5 },
  )
  k.add(
    new T.LatheGeometry(
      [
        [0.05, 0],
        [0.075, 0.12],
        [0.13, 0.22],
        [0.24, 0.29],
        [0.2, 0.285],
        [0.1, 0.2],
        [0.02, 0.05],
      ].map((p) => new T.Vector2(...p)),
      20,
    )
      .rotateX(-PI / 2)
      .translate(0.18, 1.25, -0.8),
    0xffc13d,
    { glow: 0.9 },
  )
  k.add(ball(0.055, [0.18, 1.25, -0.98], undefined, 10), 0xff3b5c, {
    glow: 2.4,
  })
  for (const s of [-1, 1])
    k.add(
      vine(
        [
          [s * 0.2, 1.05, -0.06],
          [s * 0.42, 0.94, -0.22],
          [s > 0 ? 0.24 : 0.12, 1.16, s > 0 ? -0.3 : -0.52],
        ],
        taper(0.07, 0.04),
        12,
      ),
      0x8a3dff,
      { glow: 0.35 },
    )
  return k.bake()
}

/** What each inhabitant becomes. `float` lifts it, `tall` sizes its fall. */
export const beasts = {
  Stag: { name: 'lantern-jelly', build: lanternJelly, float: 0.16 },
  Doe: { name: 'fan-seahorse', build: fanSeahorse, float: 0.14 },
  Hare: { name: 'puff-moth', build: puffMoth, float: 0.13 },
  Bear: { name: 'island-tortoise', build: islandTortoise, float: 0 },
  Hunter: { name: 'octopus-wizard', build: octopusWizard, float: 0 },
}
const speciesOf = (a) =>
  beasts[a.kind] ? a.kind : a.hunter ? 'Hunter' : a.hare ? 'Hare' : 'Doe'

const cache = new Map()
export function dreamGeometry(name) {
  if (!cache.has(name))
    cache.set(
      name,
      name === 'mushrooms'
        ? (bakedParts.get('Animals')?.mushrooms ?? mushroomCluster())
        : (bakedParts.get('Special')?.[name] ?? beasts[name].build()),
    )
  return cache.get(name)
}

function dreamMaterial(time) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.38,
    side: T.DoubleSide,
  })
  m.onBeforeCompile = (s) => {
    s.uniforms.dreamTime = time
    s.vertexShader =
      `uniform float dreamTime;
attribute vec4 part;attribute vec4 gait;
varying vec3 vDream;\n` +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float seed=6.2831*(gait.x+part.w);
if(part.z>2.5){
  float a=gait.y+6.2831*part.w;
  transformed.z-=part.y*sin(a)*gait.z;
  transformed.y+=part.y*.7*max(0.,cos(a))*gait.z;
}else if(part.z>1.5){
  transformed.y+=part.y*sin(dreamTime*(5.+4.*gait.z)+6.2831*gait.x);
}else if(part.z>.5){
  transformed+=part.y*vec3(sin(dreamTime*1.9+position.y*4.+seed),.3*sin(dreamTime*1.3+seed),cos(dreamTime*1.6+position.y*3.+seed));
}
vDream=vec3(part.x*(1.+.6*gait.w),gait.x,position.y);`,
      )
    s.fragmentShader =
      'uniform float dreamTime;varying vec3 vDream;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float rim=pow(1.-saturate(abs(dot(normal,normalize(vViewPosition)))),2.4);
vec3 film=.5+.5*cos(6.2831*(vec3(0.,.33,.67)+vDream.y+vDream.z*.45+dreamTime*.04));
totalEmissiveRadiance+=vColor.rgb*vDream.x*(.92+.08*sin(dreamTime*1.5+vDream.y*6.2831))+film*rim*.5;`,
      )
  }
  m.customProgramCacheKey = () => 'dream-solid'
  return m
}

/** An instanced pool that grows by doubling and never shrinks. */
function pool(group, geometry, material, name, size = 8) {
  let mesh
  const grow = (n) => {
    const old = mesh
    const g = geometry.clone()
    g.setAttribute(
      'gait',
      new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(
        T.DynamicDrawUsage,
      ),
    )
    mesh = new T.InstancedMesh(g, material, n)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.name = name
    mesh.count = 0
    mesh.visible = false
    // Instances roam all around the player: one shared bound is meaningless.
    mesh.frustumCulled = false
    group.add(mesh)
    if (!old) return
    mesh.instanceMatrix.array.set(old.instanceMatrix.array)
    g.attributes.gait.array.set(old.geometry.attributes.gait.array)
    mesh.count = old.count
    group.remove(old)
    old.geometry.dispose()
    old.dispose()
  }
  grow(size)
  return {
    clear: () => (mesh.count = 0),
    put(matrix, a, b, c, d) {
      if (mesh.count === mesh.instanceMatrix.count) grow(mesh.count * 2)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.geometry.attributes.gait.setXYZW(mesh.count++, a, b, c, d)
    },
    flush() {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) return
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.attributes.gait.needsUpdate = true
    },
  }
}

// Pools of light on the snow and slow spores, both in one instanced mesh.
function glowGeometry() {
  const position = [],
    mote = [],
    quad = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]
  for (let i = 0; i < 15; i++)
    for (let v = 0; v < 12; v += 2) {
      position.push(quad[v], quad[v + 1], 0)
      mote.push(i ? 1 : 0, (i * 0.618) % 1, (i * 0.414) % 1)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('mote', new T.Float32BufferAttribute(mote, 3))
  return g
}
const additive = (more) =>
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    ...more,
  })
const glowMaterial = (time) =>
  additive({
    uniforms: { dreamTime: time },
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: T.DoubleSide,
    vertexShader: `uniform float dreamTime;attribute vec3 mote;attribute vec4 gait;
varying vec2 vQuad;varying vec4 vTint;
void main(){
  vQuad=position.xy;
  vec4 view;
  if(mote.x<.5){
    view=modelViewMatrix*instanceMatrix*vec4(position.x*1.5,.03,position.y*1.5,1.);
    vTint=vec4(.75,.25,1.,.42);
  }else{
    float life=fract(mote.y+gait.x+dreamTime*.09),a=6.2831*(mote.z+life*.5);
    view=modelViewMatrix*instanceMatrix*vec4(cos(a)*(.2+.5*mote.y),.25+1.35*life,sin(a)*(.2+.5*mote.y),1.);
    view.xy+=position.xy*(.018+.02*mote.z);
    vTint=vec4(mix(vec3(1.,.5,.9),vec3(.35,1.,.9),mote.y),sin(3.1416*life));
  }
  gl_Position=projectionMatrix*view;
}`,
    fragmentShader: `varying vec2 vQuad;varying vec4 vTint;
void main(){
  float a=max(0.,1.-length(vQuad));
  gl_FragColor=vec4(vTint.rgb,a*a*vTint.a);
  #include <colorspace_fragment>
}`,
  })

// Ribbons of colour across the whole sky, drawn behind the trees.
function aurora(uniforms) {
  const o = new T.Mesh(
    new T.SphereGeometry(220, 32, 20),
    additive({
      uniforms,
      // Opaque enough to replace a bright noon sky as well as a dark one.
      blending: T.NormalBlending,
      side: T.BackSide,
      vertexShader:
        'varying vec3 vRay;void main(){vRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float dreamTime,dreamPower;varying vec3 vRay;
vec3 rainbow(float x){return .5+.5*cos(6.2831*(x+vec3(0.,.36,.68)));}
void main(){
  vec3 d=normalize(vRay);
  float t=dreamTime*.08,sky=smoothstep(-.03,.22,d.y);
  vec2 p=d.xz/(.28+max(0.,d.y));
  p+=.35*vec2(sin(p.y*1.7+t*2.),cos(p.x*1.4-t*1.6));
  float w=sin(p.x*2.1+sin(p.y*1.3+t*3.)*1.4)+.5*sin(p.y*3.1-t*4.);
  float ribbon=pow(.5+.5*sin(w*2.4+t*2.),2.);
  vec3 c=rainbow(w*.16+p.x*.05+t)*(.2+.55*ribbon)+vec3(.08,.02,.2);
  // Fixed, softly breathing stars.
  vec2 q=p*9.,cell=floor(q);
  float id=fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5453);
  float far=length(fract(q)-.5);
  c+=step(.86,id)*(1.-smoothstep(.02,.15,far))*(.7+.3*sin(dreamTime*.8+id*40.))*vec3(1.,.94,.8);
  gl_FragColor=vec4(c,sky*dreamPower*.88);
  #include <colorspace_fragment>
}`,
    }),
  )
  o.name = 'dream-aurora'
  o.frustumCulled = false
  o.renderOrder = 1
  return o
}
// Bubbles and petals that wrap around the player instead of being respawned.
function driftwood(uniforms) {
  const n = 130,
    seeds = new Float32Array(n * 4),
    g = new T.InstancedBufferGeometry()
  for (let i = 0; i < seeds.length; i++)
    seeds[i] = abs(sin(i * 127.1 + 11.7) * 43758.5453) % 1
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = n
  const o = new T.Mesh(
    g,
    additive({
      uniforms,
      blending: T.NormalBlending,
      vertexShader: `uniform float dreamTime,dreamPower;uniform vec3 dreamEye;attribute vec4 seed;
varying vec2 vQuad;varying vec4 vTint;varying float vShape;
void main(){
  vec3 box=vec3(26.,9.,26.);
  vec3 p=seed.xyz*box+vec3(sin(dreamTime*.3+seed.w*20.),dreamTime*(.12+.2*seed.w),cos(dreamTime*.24+seed.x*20.));
  p=mod(p-dreamEye+box*.5,box)-box*.5;
  float edge=1.-smoothstep(9.,13.,length(p.xz)),near=smoothstep(1.,2.4,length(p));
  vec4 view=viewMatrix*vec4(p+dreamEye,1.);
  float turn=dreamTime*(seed.w-.5)+seed.x*6.;
  view.xy+=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*position.xy*(.035+.085*seed.w*seed.w);
  vQuad=position.xy;vShape=seed.y;
  vTint=vec4(.55+.45*cos(6.2831*(seed.w+vec3(0.,.33,.67))),dreamPower*edge*near*(1.-smoothstep(3.6,4.5,abs(p.y))));
  gl_Position=projectionMatrix*view;
}`,
      fragmentShader: `varying vec2 vQuad;varying vec4 vTint;varying float vShape;
void main(){
  float r=length(vQuad),a;
  if(vShape<.45)a=.75*smoothstep(.62,.88,r)*(1.-smoothstep(.88,.98,r))+.8*(1.-smoothstep(.05,.2,length(vQuad-vec2(-.35,.35))));
  else{float s=.42+.3*cos(5.*atan(vQuad.y,vQuad.x));a=.8*(1.-smoothstep(s,s+.16,r));}
  gl_FragColor=vec4(vTint.rgb,a*vTint.a);
  #include <colorspace_fragment>
}`,
    }),
  )
  o.name = 'dream-motes'
  o.frustumCulled = false
  o.renderOrder = 8
  return o
}

/**
 * Returns draw(game, dt, actors, settings). Call it after the rest of the frame
 * is posed and before rendering. draw.clear(actors) ends the dream at once.
 */
export function dreamArt(scene, camera, renderer) {
  const time = { value: 0 },
    uniforms = {
      dreamTime: time,
      dreamPower: { value: 0 },
      dreamEye: { value: new T.Vector3() },
    },
    material = dreamMaterial(time),
    garden = new T.Group(),
    dream = new T.Group(),
    canvas = renderer?.domElement
  garden.name = 'mushrooms'
  dream.name = 'dream'
  dream.visible = false
  scene.add(garden, dream)
  const caps = pool(
      garden,
      dreamGeometry('mushrooms'),
      material,
      'mushroom-caps',
      16,
    ),
    lights = pool(
      garden,
      glowGeometry(),
      glowMaterial(time),
      'mushroom-glow',
      16,
    )
  let herd, veil
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const masked = new Set(),
    matrix = new T.Matrix4(),
    spot = new T.Vector3(),
    slope = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    turn = new T.Quaternion(),
    scale = new T.Vector3(),
    euler = new T.Euler()
  let wake = 0,
    filtered = false,
    plain = '',
    last = [],
    game

  const seedOf = (o) => abs(sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453) % 1
  const inSight = (a, w) => !a.eaten && hypot(a.x - w.x, a.z - w.z) < sight

  function plant(g) {
    const w = g.wolf,
      near = []
    for (const m of g.mushrooms || [])
      if (!m.eaten && hypot(m.x - w.x, m.z - w.z) < 90) near.push(m)
    if (near.length === last.length && near.every((m, i) => m === last[i]))
      return
    last = near
    caps.clear()
    lights.clear()
    for (const m of near) {
      const seed = seedOf(m)
      spot.set(m.x, height(m.x, m.z), m.z)
      turn.setFromEuler(euler.set(0, seed * TAU, 0))
      scale.setScalar(0.92 + seed * 0.3)
      matrix.compose(spot, turn, scale)
      caps.put(matrix, seed, 0, 0, 0)
      // The light lies on the slope; the toadstools grow straight up.
      const e = 0.5
      slope
        .set(
          height(m.x - e, m.z) - height(m.x + e, m.z),
          2 * e,
          height(m.x, m.z - e) - height(m.x, m.z + e),
        )
        .normalize()
      matrix.compose(spot, turn.setFromUnitVectors(up, slope), scale)
      lights.put(matrix, seed, 0, 0, 0)
    }
    caps.flush()
    lights.flush()
  }
  // Pools are only built the first time somebody eats a mushroom.
  function open() {
    if (herd) return
    herd = new Map()
    for (const kind of Object.keys(beasts))
      herd.set(
        kind,
        pool(dream, dreamGeometry(kind), material, beasts[kind].name),
      )
    veil = aurora(uniforms)
    dream.add(veil, driftwood(uniforms))
  }
  function clear(actors = []) {
    wake = 0
    dream.visible = false
    uniforms.dreamPower.value = 0
    if (filtered) {
      canvas.style.filter = plain
      filtered = false
    }
    if (!masked.size) return
    // The world normally resets this every frame. Never rely on it.
    for (const o of actors)
      if (o && masked.has(o))
        o.visible = !o.actor || !game || inSight(o.actor, game.wolf)
    masked.clear()
  }
  function grade(power, calm) {
    if (!canvas?.style) return
    if (!filtered) {
      plain = canvas.style.filter || ''
      filtered = true
    }
    const hue = round(power * (calm ? 24 : 24 + 34 * sin(time.value * 0.16)))
    const next = `saturate(${(1 + 0.85 * power).toFixed(2)}) contrast(${(1 + 0.06 * power).toFixed(2)}) brightness(${(1 + 0.05 * power).toFixed(2)}) hue-rotate(${hue}deg)`
    if (canvas.style.filter !== next) canvas.style.filter = next
  }

  function draw(g, dt, actors = [], settings) {
    if (game && game !== g) clear(actors)
    game = g
    const calm = !!(
      still?.matches ||
      settings?.reducedMotion ||
      settings?.reduceMotion ||
      settings?.bob === false
    )
    time.value = (time.value + dt * (calm ? 0.2 : 1)) % 3600
    plant(g)
    if (!(g.trip > 0)) return clear(actors)
    open()
    wake = min(1, wake + dt / 1.3)
    const rise = min(wake, clamp01(g.trip / 1.5)),
      power = rise * rise * (3 - 2 * rise)
    dream.visible = true
    uniforms.dreamPower.value = power
    uniforms.dreamEye.value.setFromMatrixPosition(camera.matrixWorld)
    if (!camera.parent || camera.parent === scene)
      uniforms.dreamEye.value.copy(camera.position)
    veil.position.copy(uniforms.dreamEye.value)
    grade(power, calm)
    for (const p of herd.values()) p.clear()
    // New arrivals swell into place; they shrink again as the dream thins.
    const grown = 0.4 + 0.6 * min(ramp(0, 0.45, wake), ramp(0, 0.5, g.trip))
    for (let i = 0; i < actors.length; i++) {
      const o = actors[i],
        a = g.actors?.[i] || o?.actor
      if (!o || !a) continue
      const seen = inSight(a, g.wolf)
      o.visible = false
      masked.add(o)
      if (!seen) continue
      const kind = speciesOf(a),
        { float } = beasts[kind],
        seed = i * 0.381966 + 0.13
      const down = a.dead
        ? ramp(0, 0.6, (g.time || 0) - (a.downAt ?? -Infinity))
        : 0
      const hover =
        float * (1 - down) * (1 + 0.4 * sin(time.value * 1.6 + seed * 9))
      spot.copy(o.position)
      spot.y += hover + down * 0.22 * (kind === 'Hare' ? 0.4 : 1)
      turn.setFromEuler(
        euler.set(
          0,
          -(a.yaw || 0),
          down * 1.35 + (1 - down) * 0.05 * sin(time.value * 1.1 + seed * 7),
          'YXZ',
        ),
      )
      const breath = 1 + 0.025 * (1 - down) * sin(time.value * 2 + seed * 5)
      scale.set(grown / breath, grown * breath, grown / breath)
      matrix.compose(spot, turn, scale)
      herd
        .get(kind)
        .put(
          matrix,
          seed % 1,
          ((a.walk || 0) * 2) % TAU,
          down ? 0 : clamp01((a.speed || 0) / 2.5),
          down ? 0 : clamp01(a.alert || 0),
        )
    }
    for (const p of herd.values()) p.flush()
    for (const o of masked) if (!actors.includes(o)) masked.delete(o)
  }
  draw.clear = clear
  return draw
}
