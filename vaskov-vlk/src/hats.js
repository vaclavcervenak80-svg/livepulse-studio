// Three hats, modelled in a frame that sits level on the wolf's skull: y up out
// of the crown, -z over the brow. Units are metres.
import * as T from 'three'
import { seedRandom } from './sim.js'
import {
  Pattern,
  TAU,
  cloth,
  dye,
  metal,
  mix,
  mottle,
  place,
  ramp,
  tint,
  trim,
  weave,
} from './tailor.js'

const { sin, cos, PI, max, min, abs, hypot, sqrt, sign } = Math
// Where each hat rests on the head bone, the oval of fur it presses flat, how
// much further back that reaches into the mane, and how far the ears fold:
// both ears slip inside the ranger hat. flick is how freely they still turn.
export const fits = {
  beanie: {
    at: [0, 0.047, -0.034],
    tilt: 0.15,
    oval: [0.082, 0.106],
    back: 1.4,
    ears: 1.12,
    flick: 0.12,
  },
  ranger: {
    at: [0, 0.053, -0.036],
    tilt: 0.1,
    oval: [0.092, 0.112],
    back: 1.65,
    ears: 0.7,
    flick: 0,
  },
  crown: {
    at: [0, 0.047, -0.036],
    tilt: 0.14,
    oval: [0.088, 0.108],
    back: 1.38,
    ears: 1,
    flick: 0.4,
  },
}
export const frame = (id) => place(...fits[id].at, fits[id].tilt)

// A five-pad paw print pressed or cast onto a surface(x, y, lift).
function paw(p, mat, color, on, size) {
  const pad = (x, y, rx, ry) =>
    p.sheet(
      mat,
      12,
      4,
      (u, v) => {
        const a = u * TAU,
          r = v
        return on(
          (x + cos(a) * rx * r) * size,
          (y + sin(a) * ry * r) * size,
          0.16 * size * sqrt(max(0, 1 - r * r)),
        )
      },
      { closed: true, color },
    )
  pad(0, -0.32, 0.46, 0.36)
  pad(-0.62, 0.2, 0.17, 0.25)
  pad(-0.23, 0.55, 0.18, 0.27)
  pad(0.23, 0.55, 0.18, 0.27)
  pad(0.62, 0.2, 0.17, 0.25)
}
export { paw }

function beanie() {
  const p = new Pattern()
  const [ax, az] = [0.083, 0.106]
  const wales = 96,
    courses = 40
  // Fair Isle chart: cream peaks over a line of embers.
  const chart = [
    '............',
    '.....#......',
    '....###.....',
    '...##+##....',
    '..##+++##...',
    '.##++o++##..',
    '##++ooo++##.',
    '............',
    '+..+..+..+..',
    '............',
  ]
  const wool = {
    '#': [0.96, 0.87, 0.7],
    '+': [1, 0.66, 0.2],
    o: [0.44, 0.07, 0.06],
  }
  const sw = 1152 / wales,
    sh = 480 / courses,
    fuzz = mottle(1152, 480, 300, 200, 7),
    heather = mottle(1152, 480, 90, 44, 8)
  // Each stitch is a V of two plump legs.
  const stitch = (x, y) => {
    const u = ((x % sw) / sw) * 2 - 1,
      slant = (y / sh + abs(u) * 0.62) % 1,
      leg = max(0, 1 - abs(abs(u) - 0.47) / 0.5),
      lap = sin(slant * PI)
    return leg ** 0.6 * (0.35 + 0.65 * lap)
  }
  const knit = cloth({
    roughness: 0.95,
    sheen: 0x8a4a30,
    map: dye(1152, 480, (x, y) => {
      const u = ((x % sw) / sw) * 2 - 1,
        col = Math.floor(x / sw),
        row = Math.floor(y / sh + abs(u) * 0.62),
        yarn = chart[11 - row]?.[col % 12]
      let c =
        wool[yarn] ||
        mix([0.96, 0.32, 0.11], [0.52, 0.06, 0.07], ramp(12, 36, row))
      const k =
        (0.42 + 0.62 * stitch(x, y)) *
        (0.84 + 0.2 * fuzz(x, y) + 0.14 * heather(x, y))
      return c.map((v) => v * k)
    }),
    normalMap: weave(1152, 480, (x, y) => 3.6 * stitch(x, y) + fuzz(x, y)),
  })
  const rib = cloth({
    roughness: 0.96,
    sheen: 0x6a3a34,
    map: dye(
      256,
      128,
      (x, y) => {
        const k =
          0.55 + 0.5 * abs(sin((y * PI) / 16 + abs(((x % 32) - 16) / 16)))
        return [k, k, k]
      },
      [40, 1],
    ),
  })
  const yarn = cloth({ roughness: 1 })
  // Dome height above the band for a normalised radius from the centre.
  const top = 0.098
  const dome = (r) => 0.014 + top * (1 - min(1, r) ** 2.5) ** 0.62
  const lean = (y) => 0.16 * max(0, y - 0.03)
  const shell = (u, v) => {
    const a = u * TAU,
      e = (v * PI) / 2,
      r = cos(e) ** 0.7,
      y = dome(r),
      gather = 1 - 0.045 * ramp(0.55, 0.8, v) * abs(sin(a * 4)) ** 0.5 * r,
      bulge = 1 + 0.05 * sin(PI * min(1, v * 1.6))
    return [
      sin(a) * ax * r * gather * bulge,
      y - 0.006 * ramp(0.5, 0.85, v) * abs(cos(a * 4)) ** 6,
      -cos(a) * az * r * gather * bulge + lean(y),
    ]
  }
  // Ears pass through hand-bound openings in the knit.
  const inv = frame('beanie').invert(),
    holes = [-1, 1].map((s) => {
      const D = new T.Vector3(s * 0.3, 1, 0.06).normalize(),
        F = new T.Vector3(s * 0.34, 0.02, -1)
      F.addScaledVector(D, -F.dot(D)).normalize()
      const S = new T.Vector3().crossVectors(D, F),
        o = new T.Vector3(s * 0.04, 0.057, -0.045)
          .addScaledVector(F, -0.006)
          .addScaledVector(S, S.x * s > 0 ? 0.008 : -0.008)
          .applyMatrix4(inv)
      for (const v of [D, F, S]) v.transformDirection(inv)
      return { D, F, S, o }
    })
  const within = (h, x, y, z) => {
    const q = new T.Vector3(x, y, z).sub(h.o)
    return hypot(q.dot(h.S) / 0.031, q.dot(h.F) / 0.0235)
  }
  p.sheet(knit, 192, 56, shell, {
    closed: true,
    uv: (u, v) => [u, v * 0.96],
    skip: (x, y, z) => holes.some((h) => within(h, x, y, z) < 0.98),
  })
  for (const h of holes) {
    const ring = []
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU,
        q = h.o
          .clone()
          .addScaledVector(h.S, cos(a) * 0.031)
          .addScaledVector(h.F, sin(a) * 0.0235)
      let lo = -0.06,
        hi = 0.12
      for (let k = 0; k < 24; k++) {
        const m = (lo + hi) / 2,
          x = q.x + h.D.x * m,
          y = q.y + h.D.y * m,
          z = q.z + h.D.z * m - lean(y),
          r = hypot(x / ax, z / az) / 1.04
        if (r < 1 && y < dome(r)) lo = m
        else hi = m
      }
      ring.push(q.addScaledVector(h.D, lo).toArray())
    }
    p.cord(yarn, ring, 0.0052, tint(0x5e1216), {
      closed: true,
      sides: 10,
      twist: 26,
      lay: 2,
    })
  }
  // Deep turned-up 2x2 rib cuff.
  const ribs = 40
  const cuff = (u, v, lift = 0) => {
    const a = u * TAU,
      round = sin(PI * min(1, max(0, v))),
      wave = cos(a * ribs),
      out =
        0.007 +
        0.0062 * round ** 0.5 +
        0.0022 * sign(wave) * abs(wave) ** 0.5 * round +
        lift
    return [
      sin(a) * (ax + out),
      -0.019 + v * 0.043 + 0.002 * cos(2 * a),
      -cos(a) * (az + out),
    ]
  }
  p.sheet(rib, 400, 10, cuff, {
    closed: true,
    uv: (u, v) => [u, v],
    color: (u, v) => {
      const deep = 0.62 + 0.38 * (0.5 + 0.5 * cos(u * TAU * ribs))
      const c = v > 0.72 && v < 0.88 ? tint(0xf08a34) : tint(0x561318)
      return c.map((q) => q * deep * 1.25)
    },
  })
  p.sheet(
    rib,
    96,
    3,
    (u, v) => {
      const a = u * TAU,
        k = 0.007 - 0.013 * v
      return [sin(a) * (ax + k), -0.019 + 0.02 * v, -cos(a) * (az + k)]
    },
    { closed: true, color: tint(0x3a0d10) },
  )
  // Stitched leather patch with a brass paw.
  const hide = trim('leather'),
    onCuff = (x, y, lift) => {
      const a = x / az,
        o = 0.0158 + lift
      return [sin(a) * (ax + o), 0.0025 + y, -cos(a) * (az + o)]
    }
  patch(p, hide, tint(0xa3602c), onCuff, 0.05, 0.031, 0.0024)
  p.stitches(
    trim('thread'),
    edge(onCuff, 0.044, 0.025, 0.0026),
    34,
    tint(0xf3dcae),
    0.0006,
  )
  paw(
    p,
    trim('gold'),
    tint(0xe2aa4c),
    (x, y, l) => onCuff(x, y, l + 0.0022),
    0.0098,
  )
  // Hand-tied pompom.
  const rand = seedRandom(612),
    c = [0, dome(0) + 0.022, lean(dome(0)) + 0.002],
    shades = [0xfff0d2, 0xffe2b4, 0xf8a35c, 0xe95a2b].map(tint),
    seeds = []
  for (let i = 0; i < 1900; i++) {
    const y = 1 - (2 * (i + 0.5)) / 1900,
      a = i * 2.39996,
      r = sqrt(1 - y * y),
      j = () => (rand() - 0.5) * 0.28,
      dir = [r * cos(a) + j(), y + j(), r * sin(a) + j()]
    seeds.push({
      at: dir.map((v, k) => c[k] + v * 0.008),
      dir,
      long: 0.024 + 0.0045 * rand(),
      color:
        shades[rand() < 0.72 ? (rand() < 0.5 ? 0 : 1) : rand() < 0.6 ? 2 : 3],
    })
  }
  p.fibres(yarn, seeds, 0.00125)
  p.add(yarn, new T.SphereGeometry(0.02, 16, 12), tint(0xc98d62), place(...c))
  return p.sew()
}

// A softly domed, round-cornered panel laid on(x, y, lift).
export function patch(p, mat, color, on, w, h, thick, options = {}) {
  const { n = 14, m = 10, uv, power = 5 } = options
  return p.sheet(
    mat,
    n,
    m,
    (u, v) => {
      let s = u * 2 - 1,
        t = v * 2 - 1
      const d = max(abs(s), abs(t)),
        l = (abs(s) ** power + abs(t) ** power) ** (1 / power)
      if (l > 0) {
        s *= d / l
        t *= d / l
      }
      return on(
        (s * w) / 2,
        (t * h) / 2,
        thick * (d > 0.99 ? -0.5 : d > 0.86 ? 0.8 : 1),
      )
    },
    { color, uv },
  )
}
export const edge = (on, w, h, lift) => (t) => {
  const a = t * TAU,
    c = cos(a),
    s = sin(a),
    k = (abs(c) ** 7 + abs(s) ** 7) ** (1 / 7)
  return on(((c / k) * w) / 2, ((s / k) * h) / 2, lift)
}

function ranger() {
  const p = new Pattern()
  const [ax, az] = [0.092, 0.113]
  const nap = mottle(256, 256, 120, 120, 51),
    wear = mottle(256, 256, 9, 9, 52),
    fluff = mottle(256, 256, 60, 34, 53)
  const felt = cloth({
    roughness: 0.93,
    sheen: 0x6d553a,
    map: dye(
      256,
      256,
      (x, y) => {
        const k =
          0.8 + 0.1 * nap(x, y) + 0.1 * fluff(x, y) + 0.08 * (wear(x, y) - 0.5)
        return [k, k, k]
      },
      [4, 4],
    ),
    normalMap: weave(
      256,
      256,
      (x, y) => nap(x, y) * 0.8 + fluff(x, y) * 0.7,
      [4, 4],
    ),
  })
  const hide = trim('leather'),
    gold = trim('gold'),
    thread = trim('thread')
  const tan = tint(0xb98a55)
  // Montana peak: four deep finger dents meeting at a point.
  const H = 0.122
  const crown = (u, v, lift = 0) => {
    const a = u * TAU,
      side = min(1, v / 0.66),
      over = max(0, (v - 0.66) / 0.34),
      e = (over * PI) / 2,
      dent =
        max(0, -cos(4 * a)) ** 1.4 * ramp(0.28, 0.78, v) * ramp(1.02, 0.84, v),
      r =
        (over ? 0.76 * cos(e) ** 0.8 : 1 - 0.24 * side ** 1.25) *
          (1 - 0.3 * dent) +
        lift / 0.1,
      y = over ? H * (0.8 + 0.2 * sin(e)) : H * 0.8 * side
    return [
      sin(a) * ax * r,
      y - 0.02 * dent * ramp(0.4, 0.75, v),
      -cos(a) * az * r,
    ]
  }
  p.sheet(felt, 160, 60, crown, {
    closed: true,
    uv: (u, v) => [u * 4, v],
    color: (u, v) => {
      const dent = max(0, -cos(4 * u * TAU)) ** 1.4 * ramp(0.4, 0.8, v)
      return tan.map((c) => c * (1.04 - 0.24 * dent - 0.12 * ramp(0.12, 0, v)))
    },
  })
  // Stiff flat brim with a pencil-curled edge, one closed profile.
  const brim = (u, r, lift = 0) => {
    const a = u * TAU,
      wide = 0.08 - 0.032 * ramp(0.35, 1, -cos(a)),
      s = sin(a),
      c = cos(a),
      curl =
        0.012 * ramp(0.72, 1, r) +
        0.007 * r * s * s +
        0.036 * r * r * ramp(0.3, 1, -c) -
        0.005 * r * ramp(0.4, 1, c)
    return [s * (ax + r * wide), curl + lift, -c * (az + r * wide)]
  }
  p.sheet(
    felt,
    128,
    24,
    (u, v) => {
      const k = v * 2
      if (k <= 1) return brim(u, k, 0.0022)
      return brim(u, 2 - k, -0.0022)
    },
    {
      closed: true,
      uv: (u, v) => [u * 6, v * 1.4],
      color: (u, v) => tan.map((c) => c * (v > 0.5 ? 0.78 : 0.94 + 0.08 * v)),
    },
  )
  const around = (n, at) => Array.from({ length: n }, (_, i) => at(i / n))
  p.cord(
    felt,
    around(128, (u) => brim(u, 1, 0)),
    0.0034,
    tint(0x7d5a35),
    {
      closed: true,
      sides: 8,
    },
  )
  for (const r of [0.86, 0.93])
    p.stitches(thread, (t) => brim(t, r, 0.0028), 150, tint(0x81603b), 0.0005)
  // Oiled strap, keeper and buckle.
  const strap = (u, v, lift) => {
    const q = crown(u, 0.035 + v * 0.17, lift)
    return q
  }
  p.sheet(
    hide,
    128,
    7,
    (u, v) => strap(u, v, 0.0036 - 0.003 * abs(v * 2 - 1) ** 6),
    {
      closed: true,
      uv: (u, v) => [u, v * 0.05],
      color: tint(0x5a2c18),
    },
  )
  for (const v of [0.13, 0.87])
    p.stitches(thread, (t) => strap(t, v, 0.0039), 120, tint(0xd6a566), 0.0005)
  const buckle = 0.25,
    onStrap = (x, y, l) =>
      strap(buckle + x / (TAU * 0.1), 0.5 + y / 0.026, 0.0045 + l)
  p.cord(
    gold,
    Array.from({ length: 28 }, (_, i) =>
      edge(onStrap, 0.024, 0.029, 0.001)(i / 28),
    ),
    0.0016,
    tint(0xe9b75c),
    { closed: true, sides: 8 },
  )
  p.cord(
    gold,
    [
      onStrap(0, 0, 0.0015),
      onStrap(0.007, 0, 0.0018),
      onStrap(0.0135, 0, 0.001),
    ],
    0.0011,
    tint(0xe9b75c),
  )
  // Braided gold hat cord, knotted at the front with two acorns.
  const braid = (u) => {
    const q = crown(u, 0.235, 0.0028)
    return q
  }
  for (const k of [0, 1])
    p.cord(
      thread,
      around(220, (u) => {
        const q = crown(
          u,
          0.232 + 0.008 * sin(u * TAU * 44 + k * PI),
          0.003 + 0.0011 * cos(u * TAU * 44 + k * PI),
        )
        return q
      }),
      0.0017,
      tint(k ? 0xd9a33d : 0xf0c768),
      { closed: true, sides: 6 },
    )
  p.add(
    thread,
    new T.SphereGeometry(0.0052, 12, 8),
    tint(0xe5b551),
    place(...braid(0.045)),
  )
  for (const s of [0, 1]) {
    const pts = []
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        u = 0.045 + 0.028 * t + s * 0.02 * t,
        q = brim(u, 0.12 + 0.55 * t - s * 0.12 * t, 0.0045),
        b = braid(u)
      const k = ramp(0, 0.35, t)
      pts.push(b.map((v, j) => v + (q[j] - v) * k))
    }
    p.cord(thread, pts, 0.0016, tint(0xe5b551), { twist: 9, lay: 2 })
    const e = pts.at(-1)
    p.add(
      thread,
      new T.SphereGeometry(0.0042, 12, 8),
      tint(0xc78d2e),
      place(e[0], e[1] + 0.001, e[2], 0, 0, 0, 1, 0.9, 1.5),
    )
    p.add(
      gold,
      new T.SphereGeometry(0.0035, 10, 8),
      tint(0xe9b75c),
      place(e[0], e[1] + 0.001, e[2] - 0.0045),
    )
  }
  // Five-point ranger star on a domed shield, facing forward.
  const front = crown(0, 0.36, 0.004),
    lean = -0.12
  const badge = place(front[0], front[1], front[2] - 0.001, lean)
  const disc = new T.CylinderGeometry(0.0165, 0.0178, 0.0026, 40)
  disc.rotateX(PI / 2)
  p.add(gold, disc, tint(0xb98236), badge)
  p.add(
    gold,
    new T.TorusGeometry(0.0167, 0.0011, 8, 48),
    tint(0xf4c768),
    badge.clone().multiply(place(0, 0, -0.0013)),
  )
  const star = [],
    tri = []
  star.push(0, 0, -0.0062)
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5,
      r = i % 2 ? 0.0059 : 0.0142
    star.push(sin(a) * r, cos(a) * r, -0.0016)
    tri.push(0, i + 1, ((i + 1) % 10) + 1)
  }
  const sg = new T.BufferGeometry()
  sg.setAttribute('position', new T.Float32BufferAttribute(star, 3))
  sg.setIndex(tri)
  sg.computeVertexNormals()
  p.add(gold, sg, tint(0xffd98a), badge, true)
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5
    p.add(
      gold,
      new T.SphereGeometry(0.0013, 8, 6),
      tint(0xffe2a0),
      badge.clone().multiply(place(sin(a) * 0.0142, cos(a) * 0.0142, -0.0022)),
    )
  }
  // Leather sweatband inside the opening.
  p.sheet(
    hide,
    96,
    2,
    (u, v) => {
      const a = u * TAU
      return [
        sin(a) * (ax - 0.0025),
        -0.004 + v * 0.02,
        -cos(a) * (az - 0.0025),
      ]
    },
    { closed: true, color: tint(0x4a2a1a) },
  )
  return p.sew()
}

function summit() {
  const p = new Pattern()
  const [ax, az] = [0.087, 0.107]
  const gold = trim('gold')
  const brushed = metal(0.34, {
    normalMap: weave(
      256,
      128,
      (() => {
        const a = mottle(256, 128, 8, 110, 71),
          b = mottle(256, 128, 40, 30, 72)
        return (x, y) => a(x, y) * 0.5 + b(x, y) * 0.5
      })(),
      [8, 1],
    ),
  })
  const velvet = cloth({ roughness: 1, sheen: 0xd06a8c })
  const jewel = cloth({
    roughness: 0.04,
    metalness: 0.35,
    envMap: gold.envMap,
    emissive: new T.Color(0x02181c),
  })
  const ice = cloth({ roughness: 0.08, metalness: 0.75, envMap: gold.envMap })
  // The skyline of Frostpine Ridge, tallest over the brow. Angle in turns.
  const peaks = [
    [0, 0.074, 0.062],
    [0.095, 0.045, 0.05],
    [0.18, 0.06, 0.056],
    [0.275, 0.04, 0.05],
    [0.36, 0.053, 0.054],
    [0.44, 0.036, 0.046],
    [0.5, 0.05, 0.05],
  ]
  const summits = peaks.flatMap(([u, h, w]) =>
    u && u < 0.5
      ? [
          [u, h, w],
          [1 - u, h, w],
        ]
      : [[u, h, w]],
  )
  const base = 0.026
  const ridge = (u) => {
    let best = 0.012,
      face = 0,
      tall = 0
    for (const [c, h, w] of summits) {
      const d = ((u - c + 1.5) % 1) - 0.5,
        jag = 0.0022 * sin(d * 260 + c * 40) * min(1, abs(d) * 60),
        y = h * (1 - abs(d) / w) + jag
      if (y > best) {
        best = y
        face = d / w
        tall = h
      }
    }
    return [best, face, tall]
  }
  const ring = (u, y, out = 0) => {
    const a = u * TAU,
      flare = 0.12 * max(0, y - 0.02)
    return [sin(a) * (ax + out + flare), y, -cos(a) * (az + out + flare)]
  }
  const cols = 560
  const snowline = (u, tall) =>
    base + tall * 0.6 + 0.004 * sin(u * 300) + 0.0025 * sin(u * 710)
  // Chased mountain faces: a crease down each summit and folded spurs.
  const relief = (u, k) => {
    const [, face] = ridge(u),
      spur = abs(((abs(face) * 3.2 + k * 1.4) % 1) - 0.5)
    return (
      0.0026 +
      0.0042 * (1 - abs(face)) * k * 0.9 +
      0.0021 * spur * ramp(0.05, 0.3, k)
    )
  }
  p.sheet(
    brushed,
    cols,
    18,
    (u, v) => {
      const h = ridge(u)[0]
      return ring(
        u,
        base + v * h,
        relief(u, min(1, v * 1.1)) - 0.002 * ramp(0.93, 1, v),
      )
    },
    {
      closed: true,
      uv: (u, v) => [u, v],
      color: (u, v) => {
        const [h, face, tall] = ridge(u),
          y = base + v * h,
          snow = ramp(-0.0012, 0.0012, y - snowline(u, tall)),
          shade = 0.86 + 0.2 * ramp(-0.15, 0.15, face)
        return mix(
          tint(0xe9a93f).map((c) => c * shade),
          [0.93, 0.96, 1],
          snow,
        )
      },
    },
  )
  p.sheet(
    gold,
    cols / 2,
    4,
    (u, v) => ring(u, base - 0.004 + v * (ridge(u)[0] + 0.004), -0.0006),
    { closed: true, color: tint(0xc98d35) },
  )
  p.cord(
    gold,
    Array.from({ length: cols }, (_, i) =>
      ring(i / cols, base + ridge(i / cols)[0], 0.001),
    ),
    0.0012,
    tint(0xffe2a2),
    { closed: true, sides: 6 },
  )
  // Heavy band with rolled edges, rope and milgrain.
  p.sheet(
    gold,
    192,
    12,
    (u, v) => ring(u, 0.001 + v * 0.026, 0.0024 + 0.0014 * sin(v * PI)),
    { closed: true, color: tint(0xe7ac48) },
  )
  for (const [y, r, twist] of [
    [0.0005, 0.0034, 0],
    [0.027, 0.0026, 90],
  ])
    p.cord(
      gold,
      Array.from({ length: 360 }, (_, i) => ring(i / 360, y, 0.0032)),
      r,
      tint(0xf6c665),
      { closed: true, sides: 9, twist, lay: 2 },
    )
  for (let i = 0; i < 132; i++)
    for (const y of [0.0052, 0.0222])
      p.add(
        gold,
        new T.SphereGeometry(0.00125, 6, 5),
        tint(0xffd98c),
        place(...ring(i / 132, y, 0.0042)),
      )
  // Cushion-cut glacier stones between scrolls of wire.
  const stones = 14
  for (let i = 0; i < stones; i++) {
    const u = i / stones,
      a = u * TAU,
      q = ring(u, 0.0137, 0.0048),
      big = i === 0,
      sc = big ? 1.45 : i % 2 ? 0.62 : 1
    const n = new T.Vector3(sin(a) / ax, 0, -cos(a) / az).normalize(),
      at = place(q[0], q[1], q[2], 0, Math.atan2(n.x, n.z))
    const gem = new T.CylinderGeometry(0.0033 * sc, 0.0059 * sc, 0.0034 * sc, 8)
    gem.rotateY(PI / 8)
    gem.rotateX(PI / 2)
    gem.translate(0, 0, 0.0018 * sc)
    p.add(
      i % 2 ? ice : jewel,
      gem,
      i % 2 ? [0.9, 0.97, 1] : tint(0x12b3c4),
      at,
      true,
    )
    p.add(
      gold,
      new T.TorusGeometry(0.0059 * sc, 0.00095, 7, 24),
      tint(0xffd27a),
      at,
    )
    for (let k = 0; k < 4; k++) {
      const e = PI / 4 + (k * PI) / 2
      p.add(
        gold,
        new T.SphereGeometry(0.0011 * sc, 6, 5),
        tint(0xffe0a0),
        at
          .clone()
          .multiply(
            place(cos(e) * 0.0053 * sc, sin(e) * 0.0053 * sc, 0.0024 * sc),
          ),
      )
    }
    for (const s of [-1, 1]) {
      const pts = []
      for (let k = 0; k <= 16; k++) {
        const t = k / 16,
          e = t * 5.2,
          r = 0.0045 * (1 - t * 0.72)
        pts.push(
          ring(
            u +
              0.5 / stones +
              (s * (0.0044 + cos(e) * r * 0.9 - 0.0008)) / (TAU * 0.098),
            0.0137 + s * sin(e) * r,
            0.0044,
          ),
        )
      }
      p.cord(gold, pts, 0.00075, tint(0xffd98c), { sides: 5 })
    }
  }
  // Diamonds set at the three highest summits.
  for (const [u, h] of [summits[0], ...summits.filter((q) => q[1] === 0.06)]) {
    const g = new T.OctahedronGeometry(0.0062)
    p.add(
      ice,
      g,
      [0.86, 0.96, 1],
      place(
        ...ring(u, base + h + 0.0055, 0.001),
        0,
        u * -TAU,
        0,
        0.75,
        1.15,
        0.75,
      ),
      true,
    )
    p.add(
      gold,
      new T.SphereGeometry(0.0026, 10, 8),
      tint(0xffd27a),
      place(...ring(u, base + h - 0.0008, 0.001)),
    )
  }
  // Padded velvet lining closes the gap to the fur.
  p.sheet(
    velvet,
    160,
    10,
    (u, v) => {
      const a = u * TAU,
        e = v * PI,
        puff = 0.011 + 0.0016 * abs(sin(a * 14)) ** 0.6,
        k = -sin(e) * puff
      return [sin(a) * (ax + k), 0.013 - cos(e) * 0.016, -cos(a) * (az + k)]
    },
    { closed: true, color: tint(0x6d1231) },
  )
  return p.sew()
}

export const hats = { beanie, ranger, crown: summit }
