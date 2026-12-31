import * as T from 'three'

const { sin, cos, PI } = Math
// Low-poly plants built from loose, vertex-coloured triangles. Every plant is
// about one metre tall and rooted at the origin, so instances scale directly.
function sheaf() {
  const pts = [],
    rgb = []
  function tri(a, b, c, low, high = low) {
    pts.push(...a, ...b, ...c)
    rgb.push(...low.toArray(), ...low.toArray(), ...high.toArray())
  }
  return {
    tri,
    // A diamond leaf along `d`, turned about its length by `roll`.
    leaf(p, yaw, pitch, len, wide, roll, color) {
      const dx = cos(yaw) * cos(pitch) * len,
        dy = sin(pitch) * len,
        dz = sin(yaw) * cos(pitch) * len
      const sx = -sin(yaw) * wide * cos(roll),
        sy = wide * sin(roll),
        sz = cos(yaw) * wide * cos(roll)
      const mid = [p[0] + dx * 0.5, p[1] + dy * 0.5, p[2] + dz * 0.5]
      const l = [mid[0] - sx, mid[1] - sy, mid[2] - sz],
        r = [mid[0] + sx, mid[1] + sy, mid[2] + sz]
      tri(l, r, p, color)
      tri(r, l, [p[0] + dx, p[1] + dy, p[2] + dz], color)
    },
    stem(a, b, w, color) {
      tri([a[0] - w, a[1], a[2]], [a[0] + w, a[1], a[2]], b, color)
      tri([a[0], a[1], a[2] - w], [a[0], a[1], a[2] + w], b, color)
    },
    build() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      g.computeVertexNormals()
      return g
    },
  }
}
const colors = (...list) => list.map((c) => new T.Color(c))

// Porcupine grass: a prickly dome of stiff, straight golden needles.
export function spinifex(rand) {
  const s = sheaf(),
    base = colors(0x5d5526, 0x76602c, 0x4f5a2a),
    tips = colors(0xe6cf74, 0xbcc163, 0xf3dfa0)
  for (let i = 0; i < 132; i++) {
    const a = i * 2.4,
      rise = 0.12 + rand() * 1.42,
      len = 0.6 + rand() * 0.38,
      w = 0.009 + rand() * 0.009
    const x = cos(a) * 0.22 * rand(),
      z = sin(a) * 0.22 * rand()
    s.tri(
      [x - sin(a) * w, 0, z + cos(a) * w],
      [x + sin(a) * w, 0, z - cos(a) * w],
      [
        x + cos(a) * cos(rise) * len * 0.78,
        sin(rise) * len,
        z + sin(a) * cos(rise) * len * 0.78,
      ],
      base[i % 3],
      tips[i % 3],
    )
  }
  return s.build()
}

// Rounded silver-green bush, darker toward its woody heart.
export function saltbush(rand) {
  const s = sheaf(),
    leaves = colors(0x8fa287, 0xb4c0a2, 0x728567, 0xa2ad83),
    wood = new T.Color(0x5b3d2c)
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4
    s.stem([0, 0, 0], [0.38 * cos(a), 0.5, 0.38 * sin(a)], 0.018, wood)
  }
  for (let i = 0; i < 125; i++) {
    const a = i * 2.4,
      up = rand(),
      r = 0.52 * Math.sqrt(1 - (up * 0.94) ** 2) * (0.72 + rand() * 0.28)
    s.leaf(
      [r * cos(a), 0.07 + up * 0.68, r * sin(a)],
      a + (rand() - 0.5) * 2,
      0.1 + rand() * 1.1,
      0.12 + rand() * 0.09,
      0.028 + rand() * 0.022,
      rand() * PI,
      leaves[i % 4].clone().multiplyScalar(0.62 + 0.5 * up),
    )
  }
  return s.build()
}

// Open, many-stemmed scrub. Leaf clusters sit on bare, upswept branches.
export function mulga(rand) {
  const s = sheaf(),
    leaves = colors(0x707a3c, 0x929653, 0x586a3a),
    wood = new T.Color(0x4d3327)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      out = 0.16 + rand() * 0.42,
      h = 0.55 + rand() * 0.42
    const knee = [out * 0.45 * cos(a), h * 0.55, out * 0.45 * sin(a)],
      tip = [out * cos(a), h, out * sin(a)]
    s.stem([0, 0, 0], knee, 0.019, wood)
    s.stem(knee, tip, 0.011, wood)
    for (let j = 0; j < 13; j++)
      s.leaf(
        [
          tip[0] + (rand() - 0.5) * 0.24,
          tip[1] - rand() * 0.2,
          tip[2] + (rand() - 0.5) * 0.24,
        ],
        rand() * PI * 2,
        0.2 + rand() * 0.9,
        0.13 + rand() * 0.09,
        0.013 + rand() * 0.013,
        rand() * PI,
        leaves[j % 3],
      )
  }
  return s.build()
}

// Arching fronds with paired leaflets for the green valley.
export function fern(rand) {
  const s = sheaf(),
    dark = new T.Color(0x3d6a2c),
    light = new T.Color(0x8fc552)
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4,
      len = 0.66 + rand() * 0.3,
      top = 0.42 + rand() * 0.26
    const at = (t) => [cos(a) * len * t, top * sin(t * 2.25), sin(a) * len * t]
    for (let j = 1; j <= 8; j++) {
      const t = j / 9,
        p = at(t),
        q = at(t + 0.09),
        w = 0.23 * sin(PI * (0.16 + t * 0.8))
      for (const side of [-1, 1])
        s.tri(
          p,
          q,
          [q[0] - side * sin(a) * w, q[1] - w * 0.22, q[2] + side * cos(a) * w],
          dark,
          light,
        )
    }
  }
  return s.build()
}
