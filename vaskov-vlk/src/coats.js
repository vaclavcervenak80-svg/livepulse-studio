// Three outfits cut from the wolf's own measurements. Every pocket, strap and
// stitch is laid on the measured body, then skinned to the same spine.
import * as T from 'three'
import { seedRandom } from './sim.js'
import { noise } from './wildlife/sculpt.js'
import { airflow } from './wildlife/wolf-fur.js'
import { edge, patch, paw } from './hats.js'
import {
  Pattern,
  TAU,
  cloth,
  dye,
  mix,
  mottle,
  place,
  ramp,
  tint,
  trim,
  weave,
} from './tailor.js'

const { sin, cos, PI, max, min, abs, hypot, atan2, floor, sign } = Math
const CY = 0.666,
  R = 0.15 // nominal girth, turns arc length into an angle

// Hems: z of the front and rear edge as a + b * cos(angle from the spine).
// hide: how far around the fur is pressed flat, at the shoulders and behind.
// sleeves: the forelegs are covered down to this height.
// haunch: thigh hair pressed under a long drape, from z to z above y.
export const cuts = {
  plaid: {
    // Cut the flanks high enough for the rear legs to swing forward.
    hem: [-0.352, 0.062, 0.19, 0.136],
    hide: [1.85, 3.2],
    sleeves: 0.423,
  },
  rescue: { hem: [-0.318, 0.056, 0.205, 0.05], hide: [1.5, 1.85] },
  night: {
    hem: [-0.322, 0.05, 0.4, 0.015],
    hide: [1.6, 1.62],
    haunch: [0.14, 0.4, 0.55],
  },
}

/** Girth of the torso, without limbs or tail, by angle and station. */
function measure(body) {
  const { position: P, skinIndex: J, skinWeight: W } = body.geometry.attributes,
    names = body.skeleton.bones.map((b) => b.name),
    trunk = names.map((n) => /^(pelvis|loin|back|chest|neck|blade)/.test(n))
  const A = 37,
    Z = 50,
    z0 = -0.5,
    dz = 0.02
  let g = new Float32Array(A * Z)
  for (let i = 0; i < P.count; i++) {
    const z = P.getZ(i),
      k = Math.round((z - z0) / dz)
    if (k < 0 || k >= Z) continue
    let on = 0
    for (let q = 0; q < 4; q++)
      if (trunk[J.getComponent(i, q)]) on += W.getComponent(i, q)
    if (on < 0.55) continue
    const x = P.getX(i),
      y = P.getY(i) - CY,
      j = Math.round((atan2(abs(x), y) / PI) * (A - 1))
    g[k * A + j] = max(g[k * A + j], hypot(x, y))
  }
  // Bridge limb openings and gaps, then relax into a smooth dress form.
  const at = (k, j) =>
    g[min(Z - 1, max(0, k)) * A + (j < 0 ? -j : j >= A ? 2 * A - 2 - j : j)]
  for (let pass = 0; pass < 30; pass++) {
    const next = g.slice()
    let gaps = 0
    for (let k = 0; k < Z; k++)
      for (let j = 0; j < A; j++) {
        if (g[k * A + j]) continue
        const near = [
          at(k, j - 1),
          at(k, j + 1),
          at(k - 1, j),
          at(k + 1, j),
        ].filter(Boolean)
        if (near.length)
          next[k * A + j] = near.reduce((a, b) => a + b) / near.length
        else gaps++
      }
    g = next
    if (!gaps) break
  }
  for (let pass = 0; pass < 5; pass++) {
    const next = g.slice()
    for (let k = 0; k < Z; k++)
      for (let j = 0; j < A; j++) {
        const m =
          (at(k, j - 1) + at(k, j + 1) + at(k - 1, j) + at(k + 1, j)) / 4
        next[k * A + j] = max(
          g[k * A + j] * 0.6 + m * 0.4,
          pass < 3 ? g[k * A + j] * 0.985 : 0,
        )
      }
    g = next
  }
  return (a, z) => {
    a = abs(((((a + PI) % TAU) + TAU) % TAU) - PI)
    const j = (a / PI) * (A - 1),
      k = min(Z - 1.001, max(0, (z - z0) / dz)),
      i = floor(j),
      q = floor(k),
      u = j - i,
      v = k - q
    return (
      (at(q, i) * (1 - u) + at(q, i + 1) * u) * (1 - v) +
      (at(q + 1, i) * (1 - u) + at(q + 1, i + 1) * u) * v
    )
  }
}

function fitter(body, id) {
  const girth = measure(body),
    { hem } = cuts[id],
    bones = body.skeleton.bones,
    joint = Object.fromEntries(bones.map((b, i) => [b.name, i])),
    spine = ['chest', 'back', 'loin', 'pelvis'].map((n) => joint[n]),
    anchors = [-0.13, 0.04, 0.21, 0.37]
  const f = {
    joint,
    at: (a, z, lift = 0) => {
      const r = girth(a, z) + lift
      return [sin(a) * r, CY + cos(a) * r, z]
    },
    front: (a) => hem[0] + hem[1] * cos(a),
    rear: (a) => hem[2] + hem[3] * cos(a),
    // Between the hems, v from 0 at the neck to 1 at the tail.
    between: (a, v) => {
      const z = f.front(a)
      return z + (f.rear(a) - z) * v
    },
    // Local x runs along the body, local y down the flank, on either side.
    flank: (side, a0, z0, base) => (x, y, lift) =>
      f.at(
        side * (a0 + y / R),
        z0 - side * x,
        (typeof base === 'function'
          ? base(side * (a0 + y / R), z0 - side * x)
          : base) + lift,
      ),
    skin: (x, y, z) => {
      if (z < -0.13) {
        const w = 0.55 * ramp(-0.2, -0.46, z) * ramp(0.56, 0.74, y)
        return [joint.chest, joint.neck, w]
      }
      let k = 0
      while (k < 2 && z > anchors[k + 1]) k++
      const w = (z - anchors[k]) / (anchors[k + 1] - anchors[k])
      return [spine[k], spine[k + 1], min(1, max(0, w))]
    },
  }
  return f
}
const line = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n))

function button(p, on, color, size = 0.0068) {
  const o = new T.Vector3(...on(0, 0, 0.001)),
    x = new T.Vector3(...on(0.004, 0, 0.001)).sub(o).normalize(),
    n = new T.Vector3(...on(0, 0, 0.02)).sub(o).normalize()
  x.addScaledVector(n, -x.dot(n)).normalize()
  const m = new T.Matrix4()
    .makeBasis(x, n, new T.Vector3().crossVectors(x, n))
    .setPosition(o)
  const profile = [
    [0, 0.0012],
    [0.6, 0.0012],
    [0.72, 0.0024],
    [0.9, 0.0026],
    [1, 0.0016],
    [1, 0],
  ].map(([r, y]) => new T.Vector2(r * size, y))
  p.add(trim('plastic'), new T.LatheGeometry(profile, 20), color, m)
  for (const s of [-1, 1])
    p.cord(
      trim('thread'),
      line(4, (t) =>
        new T.Vector3(
          (t * 2 - 1) * size * 0.4,
          0.0022,
          (t * 2 - 1) * size * 0.4 * s,
        )
          .applyMatrix4(m)
          .toArray(),
      ),
      0.0006,
      tint(0xe9d9bb),
      { sides: 4 },
    )
}

function plaid(f) {
  const p = new Pattern()
  // A brushed tartan twill: warp and weft each carry the same sett.
  const N = 512,
    dyes = [
      [0.74, 0.1, 0.1],
      [0.09, 0.065, 0.08],
      [0.9, 0.7, 0.42],
      [0.42, 0.05, 0.07],
    ],
    sett = (i) => {
      i = ((i % N) + N) % N
      if (i < 200) return abs(i - 100) < 5 ? 2 : 0
      if (i < 232) return 3
      if (i < 432) return abs(i - 332) < 5 ? 3 : 1
      return i < 464 ? 3 : 0
    },
    pile = mottle(N, N, 210, 210, 91),
    brush = mottle(N, N, 170, 40, 92),
    over = (x, y) => (((x + y) >> 1) & 3) < 2
  const flannel = cloth({
    roughness: 0.97,
    sheen: 0x70403a,
    map: dye(N, N, (x, y) => {
      const c = dyes[sett(over(x, y) ? x : y)],
        k = 0.74 + 0.2 * pile(x, y) + 0.2 * brush(x, y)
      return c.map((v) => v * k + 0.02 * brush(x, y))
    }),
    normalMap: weave(
      N,
      N,
      (x, y) => (over(x, y) ? 0.7 : 0) + pile(x, y) * 1.5 + brush(x, y),
    ),
  })
  const thread = trim('thread'),
    TILE = 0.165,
    wool = (_u, _v, q) => {
      const a = atan2(q[0], q[1] - CY)
      return [(a * R) / TILE, q[2] / TILE]
    },
    seam = tint(0x2a1417),
    horn = tint(0x4a3020)
  // Ease and wrinkles gather behind the elbows and above the hem.
  const ease = (a, z) => {
    const s = abs(a),
      fold =
        sin(z * 74 + 5 * s + 5 * noise(s * 3 + 4, z * 7, 2)) *
        ramp(0.5, 1.4, s) *
        (0.35 + 0.65 * ramp(0.24, 0, abs(z + 0.13)))
    return (
      0.021 +
      0.0034 * fold +
      0.012 * (noise(s * 3.2, z * 8 + 9, sign(a) + 3) - 0.5) +
      0.004 * ramp(1.7, 2.6, s)
    )
  }
  const shirt = (u, v, lift = 0) => {
    const a = -PI + u * TAU,
      z = f.between(a, v)
    const pleat = 0.0035 * ramp(0.15, 0.1, abs(a)) * ramp(0.2, 0.3, v)
    return f.at(a, z, ease(a, z) + pleat + 0.004 * ramp(0.94, 1, v) + lift)
  }
  p.sheet(flannel, 144, 96, shirt, {
    closed: true,
    uv: (u, v) => {
      const a = -PI + u * TAU
      return [(a * R) / TILE, f.between(a, v) / TILE]
    },
    color: (u, v) => {
      const a = abs(-PI + u * TAU),
        k =
          1 -
          0.3 * ramp(0.03, 0, abs(a - 0.13)) * ramp(0.24, 0.3, v) -
          0.18 * ramp(0.06, 0, v)
      return [k, k, k]
    },
  })
  p.cord(
    flannel,
    line(140, (u) => shirt(u, 1, -0.001)),
    0.0028,
    [0.55, 0.45, 0.45],
    {
      sides: 7,
    },
  )
  p.stitches(
    thread,
    (t) => shirt(t, 0.975, 0.0012),
    190,
    tint(0xc79b78),
    0.0006,
  )
  // Shoulder yoke, doubled and top-stitched, with a locker loop.
  const yokeZ = (a) => -0.115 - 0.055 * min(1, abs(a) / 1.45) ** 2
  p.sheet(
    flannel,
    76,
    14,
    (u, v) => {
      const a = (u * 2 - 1) * 1.9,
        z0 = f.front(a),
        z = z0 + (yokeZ(a) - z0) * v
      return f.at(a, z, ease(a, z) + (v > 0.97 ? -0.001 : 0.0042))
    },
    {
      // Cut on the bias so the check turns 45 degrees.
      uv: (u, v, q) => {
        const [x, y] = wool(u, v, q)
        return [(x + y) * 0.7071, (y - x) * 0.7071]
      },
    },
  )
  for (const d of [0.004, 0.009])
    p.stitches(
      thread,
      (t) => {
        const a = (t * 2 - 1) * 1.86,
          z = yokeZ(a) - d
        return f.at(a, z, ease(a, z) + 0.0052)
      },
      116,
      tint(0xe0b893),
      0.0006,
    )
  p.cord(
    flannel,
    line(16, (t) => {
      const z = -0.112 + 0.002 * t
      return f.at(
        (t - 0.5) * 0.16,
        z + 0.032 * sin(t * PI),
        ease(0, z) + 0.006 + 0.005 * sin(t * PI),
      )
    }),
    0.0022,
    [0.8, 0.7, 0.7],
    { sides: 6 },
  )
  // A fold-over collar with long points at the throat.
  const leaf = (u, v, lift = 0) => {
    const a = (u * 2 - 1) * 2.92,
      s = abs(a),
      z0 = f.front(a),
      long = 0.048 + 0.026 * ramp(1.7, 2.92, s),
      stand = 0.25
    let dz, out
    if (v < stand) {
      const e = (v / stand) * PI * 0.5
      dz = 0.004 - 0.017 * sin(e)
      out = 0.017 + 0.023 * (1 - cos(e)) + 0.004 * sin(e)
    } else {
      const t = (v - stand) / (1 - stand)
      dz = -0.013 + (long + 0.013) * t
      out = 0.044 + 0.005 * sin(t * PI) - 0.009 * t + 0.003 * sin(a * 5) * t
    }
    return f.at(a, z0 + dz, out + lift)
  }
  p.sheet(flannel, 110, 18, leaf, {
    uv: (u, v) => [
      ((u * 2 - 1) * 2.92 * R) / TILE + 0.13,
      (v * 0.075) / TILE + 0.3,
    ],
  })
  const outline = line(170, (t) =>
    t < 0.06
      ? leaf(0.002, 0.3 + (t / 0.06) * 0.7)
      : t > 0.94
        ? leaf(0.998, 0.3 + ((1 - t) / 0.06) * 0.7)
        : leaf((t - 0.06) / 0.88, 1),
  )
  p.cord(flannel, outline, 0.0019, [0.62, 0.5, 0.5], { sides: 6 })
  p.stitches(
    thread,
    (t) => leaf(0.012 + t * 0.976, 0.9, 0.0014),
    130,
    tint(0xe0b893),
    0.0006,
  )
  // Button placket down the breast.
  const placket = (x, t, l) => {
    const z = f.front(PI) + 0.004 + t * (f.rear(PI) - f.front(PI) - 0.008)
    return f.at(PI + x / 0.17, z, ease(PI, z) + l)
  }
  p.sheet(
    flannel,
    8,
    60,
    (u, v) => placket((u - 0.5) * 0.034, v, u === 0 || u === 1 ? 0 : 0.0046),
    { uv: (u, v) => [(u * 0.034) / TILE + 0.02, (v * 0.57) / TILE] },
  )
  for (const s of [-1, 1])
    p.stitches(
      thread,
      (t) => placket(s * 0.0125, t, 0.0056),
      78,
      tint(0xe0b893),
      0.0006,
    )
  for (let i = 0; i < 7; i++)
    button(
      p,
      (x, y, l) => placket(x, 0.06 + i * 0.145 + y / 0.57, l + 0.005),
      horn,
    )
  // Two flapped chest pockets on the flanks, cut on the bias.
  for (const s of [-1, 1]) {
    const on = f.flank(s, 1.12, 0.004, ease),
      bias = (u, v) => {
        const x = (u * 0.112) / TILE,
          y = (v * 0.118) / TILE
        return [(x + y) * 0.7071 + 0.2, (y - x) * 0.7071]
      }
    const pocket = (x, y, l) =>
      on(x, y + 0.012 * (1 - abs(x) / 0.056) * ramp(0, 0.05, y), l)
    patch(p, flannel, [0.96, 0.96, 0.96], pocket, 0.112, 0.118, 0.0052, {
      uv: bias,
      power: 9,
    })
    p.stitches(
      thread,
      edge(pocket, 0.104, 0.11, 0.0062),
      62,
      tint(0xe0b893),
      0.0006,
    )
    const flap = (x, y, l) =>
      on(
        x,
        y - 0.043 + 0.015 * (1 - abs(x) / 0.059) * ramp(-0.012, 0.018, y),
        l,
      )
    patch(p, flannel, [1, 1, 1], flap, 0.118, 0.042, 0.0098, {
      power: 10,
      uv: (u, v) => [(u * 0.118) / TILE + 0.42, (v * 0.042) / TILE + 0.1],
    })
    p.stitches(
      thread,
      edge(flap, 0.11, 0.034, 0.0108),
      50,
      tint(0xe0b893),
      0.0006,
    )
    button(p, (x, y, l) => on(x, y - 0.0165, l + 0.0098), horn)
    // Woven maker's label caught in the pocket seam.
    patch(
      p,
      thread,
      tint(0xc9a86c),
      (x, y, l) => on(x + s * 0.0565, y + 0.014, l + 0.002),
      0.007,
      0.013,
      0.0014,
      { n: 6, m: 6 },
    )
  }
  // Rolled short sleeves ride on the forelegs, not on the ribs.
  const parts = [p.sew(f.skin)]
  for (const s of [-1, 1]) {
    const q = new Pattern(),
      side = s < 0 ? 'L' : 'R'
    const sleeve = (u, v, lift = 0) => {
      const a = u * TAU,
        y = 0.612 - 0.182 * v,
        z = -0.343 + 0.075 * v,
        set = ramp(0, 0.35, v),
        wide = 0.063 + 0.013 * set - 0.008 * v,
        deep = 0.082 + 0.026 * set - 0.03 * v,
        fold = 0.0032 * sin(v * 23 + 2 * sin(a)) * ramp(0, 0.3, v) + lift
      return [
        s * (0.084 + 0.004 * (1 - v)) + sin(a) * (wide + fold),
        y + 0.02 * cos(a) * (1 - v),
        z - cos(a) * (deep + fold),
      ]
    }
    const yarn = (u, v) => [(u * 0.47) / TILE, (v * 0.21) / TILE]
    q.sheet(flannel, 56, 30, sleeve, { closed: true, uv: yarn })
    q.sheet(
      flannel,
      56,
      8,
      (u, v) => sleeve(u, 0.82 + 0.2 * v, 0.0025 + 0.0052 * sin(PI * v) ** 0.4),
      {
        closed: true,
        uv: (u, v) => [(u * 0.47) / TILE + 0.3, (v * 0.045) / TILE + 0.42],
        color: [0.86, 0.86, 0.86],
      },
    )
    for (const v of [0.85, 0.99])
      q.stitches(
        thread,
        (t) => sleeve(t, v, 0.0082),
        54,
        tint(0xe0b893),
        0.0006,
      )
    button(
      q,
      (x, y, l) =>
        sleeve(
          0.25 * s + 0.5 - 0.5 * (s > 0) + (s > 0 ? 0 : 0.5) + x / 0.4,
          0.92 + y / 0.2,
          0.0082 + l,
        ),
      horn,
      0.0058,
    )
    const { chest } = f.joint,
      arm = f.joint['arm' + side],
      fore = f.joint['fore' + side]
    parts.push(
      q.sew((_x, y) =>
        y > 0.5
          ? [arm, chest, ramp(0.5, 0.605, y)]
          : [arm, fore, 0.55 * ramp(0.485, 0.42, y)],
      ),
    )
  }
  return parts
}

// Single-stroke letters on a 4 x 6 grid.
const glyphs = {
  R: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3],
    [2, 3, 4, 0],
  ],
  E: [
    [4, 0, 0, 0, 0, 6, 4, 6],
    [0, 3, 3, 3],
  ],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3, 3, 3, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]],
}
function lettering(word, W, H) {
  const ink = new Float32Array(W * H),
    k = min(W / (word.length * 5.6 + 1.2), H / 8.6),
    x0 = (W - (word.length * 5.6 - 1.6) * k) / 2,
    y0 = (H - 6 * k) / 2
  ;[...word].forEach((ch, n) => {
    for (const s of glyphs[ch])
      for (let i = 0; i + 3 < s.length; i += 2) {
        const [ax, ay, bx, by] = [s[i], s[i + 1], s[i + 2], s[i + 3]].map(
            (v, j) => (j % 2 ? y0 + v * k : x0 + (n * 5.6 + v) * k),
          ),
          dx = bx - ax,
          dy = by - ay
        for (
          let y = max(0, floor(min(ay, by) - k));
          y <= min(H - 1, max(ay, by) + k);
          y++
        )
          for (
            let x = max(0, floor(min(ax, bx) - k));
            x <= min(W - 1, max(ax, bx) + k);
            x++
          ) {
            const t = min(
                1,
                max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
              ),
              d = hypot(x - ax - dx * t, y - ay - dy * t)
            ink[y * W + x] = max(
              ink[y * W + x],
              min(1, max(0, 0.56 * k - d + 0.5)),
            )
          }
      }
  })
  return ink
}

function rescue(f) {
  const p = new Pattern()
  const pores = mottle(256, 256, 128, 128, 14),
    slub = mottle(256, 256, 22, 22, 15),
    grid = (x, y) => (x % 32 < 2 || y % 32 < 2 ? 1 : 0),
    basket = (x, y) => abs(sin((x * PI) / 4)) * abs(sin((y * PI) / 4))
  const shellCloth = cloth({
    roughness: 0.62,
    map: dye(256, 256, (x, y) => {
      const k =
        0.86 + 0.08 * pores(x, y) + 0.07 * slub(x, y) - 0.09 * grid(x, y)
      return [k, k, k]
    }),
    normalMap: weave(
      256,
      256,
      (x, y) => grid(x, y) * 1.1 + 0.55 * basket(x, y) + 1.2 * slub(x, y),
    ),
  })
  // Glass-bead tape: a fine honeycomb that flares in the light.
  const tape = cloth({
    roughness: 0.3,
    metalness: 0.45,
    envMap: trim('steel').envMap,
    emissive: new T.Color(0x14181a),
    map: dye(
      128,
      128,
      (x, y) => {
        const e =
          ((x + y) % 16 < 1.5 || (x - y + 128) % 16 < 1.5 ? 0.16 : 0) +
          0.06 * pores(x, y)
        return [0.96 - e, 0.98 - e, 1 - e]
      },
      [1, 1],
    ),
  })
  const web = trim('webbing'),
    thread = trim('thread'),
    plastic = trim('plastic'),
    steel = trim('steel'),
    orange = tint(0xff5a0a),
    black = tint(0x15191d),
    lime = tint(0xd3f03a),
    white = tint(0xf2f2ea),
    fabric = (_u, _v, q) => [(atan2(q[0], q[1] - CY) * R) / 0.09, q[2] / 0.09]
  // The armhole is scooped, then the panel drops low behind the elbow.
  const low = (z) =>
    1.5 + 0.42 * ramp(-0.21, -0.12, z) - 0.28 * ramp(0.13, 0.22, z)
  const seams = [-0.215, -0.02, 0.06, 0.2]
  const loft = (a, z) => {
    let d = 1
    for (const s of seams) d = min(d, abs(z - s) / 0.02)
    d = min(d, abs(abs(a) - 0.36) / 0.13)
    const pad = min(1, d) ** 0.55
    return 0.0235 + 0.0075 * pad + 0.0035 * (noise(a * 5 + 8, z * 24, 6) - 0.5)
  }
  const vest = (u, v, lift = 0) => {
    const s = u * 2 - 1
    let a = s * 1.7
    for (let i = 0; i < 3; i++) a = s * low(f.between(a, v))
    const z = f.between(a, v),
      rim = ramp(1, 0.96, abs(s)) * ramp(0, 0.025, v) * ramp(1, 0.975, v)
    return f.at(a, z, 0.02 + (loft(a, z) - 0.02) * rim + lift)
  }
  p.sheet(shellCloth, 128, 110, vest, {
    uv: fabric,
    color: (u, v, q) => {
      const a = atan2(q[0], q[1] - CY)
      let d = 1
      for (const s of seams) d = min(d, abs(q[2] - s) / 0.006)
      d = min(d, abs(abs(a) - 0.36) / 0.04)
      const base = abs(a) < 0.36 ? tint(0xff6a12) : orange
      return base.map((c) => c * (0.66 + 0.34 * min(1, d)))
    },
  })
  // Spacer-mesh lining and bound edges.
  p.sheet(web, 64, 40, (u, v) => vest(u, v, -0.006), {
    color: tint(0x20262b),
    uv: fabric,
  })
  const rim = [
    ...line(70, (t) => vest(t, 0)).slice(0, -1),
    ...line(80, (t) => vest(1, t)).slice(0, -1),
    ...line(70, (t) => vest(1 - t, 1)).slice(0, -1),
    ...line(80, (t) => vest(0, 1 - t)).slice(0, -1),
  ]
  p.cord(web, rim, 0.0046, black, {
    closed: true,
    sides: 9,
    uv: (u, v) => [u * 0.1, v * 2],
  })
  const ribbon = (mat, z0, wide, lift, color, a0, a1, options = {}) => {
    const {
      bend = () => 0,
      n = 72,
      uv = (u, v) => [u * 18, v * 1.2],
      under = 0,
    } = options
    p.sheet(
      mat,
      n,
      6,
      (u, v) => {
        const a = a0 + (a1 - a0) * u,
          z = z0 + bend(a) + (v - 0.5) * wide,
          base =
            abs(a) < low(z)
              ? loft(a, z)
              : 0.024 +
                under *
                  ramp(low(z), low(z) + 0.3, abs(a)) *
                  ramp(TAU - low(z), TAU - low(z) - 0.3, abs(a))
        return f.at(a, z, base + (v === 0 || v === 1 ? -0.001 : lift))
      },
      { color, uv },
    )
  }
  const slope = (a) => 0.02 * cos(a)
  for (const z of [-0.125, 0.128]) {
    const w = low(z) - 0.02
    ribbon(shellCloth, z, 0.05, 0.0022, lime, -w, w, {
      bend: slope,
      uv: (u, v) => [u * 5, v * 0.5],
    })
    ribbon(tape, z, 0.031, 0.0042, white, -w, w, {
      bend: slope,
      uv: (u, v) => [u * 14, v],
    })
    for (const s of [-1, 1])
      p.stitches(
        thread,
        (t) => {
          const a = (t * 2 - 1) * (w - 0.01),
            q = z + slope(a) + s * 0.0215
          return f.at(a, q, loft(a, q) + 0.0036)
        },
        110,
        tint(0x5d6a12),
        0.0006,
      )
  }
  // Chest and girth straps close with real side-release buckles.
  const strapUp = (z, bend, under) => {
    const w = low(z)
    ribbon(web, z, 0.029, 0.0032, black, w - 0.34, TAU - w + 0.34, {
      bend,
      n: 96,
      under,
      uv: (u, v) => [u * 0.7, v * 0.03],
    })
  }
  strapUp(0.045, slope, 0)
  strapUp(-0.085, slope, 0.004)
  strapUp(-0.29, (a) => 0.052 * cos(a) + 0.03, 0.022)
  for (const [z, a0] of [
    [0.045, 1.72],
    [-0.085, 1.72],
  ])
    for (const s of [-1, 1]) {
      const on = (x, y, l) => {
        const a = s * (a0 + y / R),
          q = z + slope(a) - s * x
        return f.at(a, q, loft(a, q) + 0.003 + l)
      }
      patch(p, plastic, tint(0x22272b), on, 0.036, 0.021, 0.0085, { power: 6 })
      patch(
        p,
        plastic,
        tint(0x2c3338),
        (x, y, l) => on(x, y + 0.02, l),
        0.03,
        0.016,
        0.007,
        { power: 5 },
      )
      for (const e of [-1, 1])
        patch(
          p,
          plastic,
          tint(0x111417),
          (x, y, l) => on(x + e * 0.0155, y + 0.013, l + 0.002),
          0.007,
          0.018,
          0.007,
          { n: 6, m: 6, power: 3 },
        )
      p.cord(
        steel,
        line(1, (t) => on((t - 0.5) * 0.034, -0.015, 0.0045)),
        0.0018,
        tint(0xb8c0c6),
        { sides: 8 },
      )
    }
  // Embroidered name panels read correctly from either side.
  const W = 512,
    H = 160,
    ink = lettering('RESCUE', W, H),
    satin = (x, y) => 0.5 + 0.5 * sin((x + y * 0.3) * 1.5)
  const name = cloth({
    roughness: 0.7,
    map: dye(W, H, (x, y) => {
      const i = ink[y * W + x],
        d = min(x, y, W - 1 - x, H - 1 - y),
        border = d > 9 && d < 15 ? 1 : 0,
        k = 0.8 + 0.2 * satin(x, y)
      return mix(
        [0.055, 0.08, 0.13],
        [0.98 * k, 0.98 * k, 0.94 * k],
        max(i, border),
      )
    }),
    normalMap: weave(
      W,
      H,
      (x, y) => ink[y * W + x] * (2.6 + 0.8 * satin(x, y)) + 0.4 * basket(x, y),
    ),
  })
  for (const s of [-1, 1]) {
    const on = f.flank(s, 1.02, 0.0, loft)
    patch(p, name, [1, 1, 1], (x, y, l) => on(x, -y, l), 0.168, 0.054, 0.0042, {
      n: 30,
      m: 12,
      power: 12,
      uv: (u, v) => [u, v],
    })
    p.stitches(
      thread,
      edge(on, 0.163, 0.049, 0.0052),
      84,
      tint(0xff8a3c),
      0.0006,
    )
    // Handler's paw roundel on the shoulder.
    const badge = f.flank(s, 0.94, -0.212, loft)
    p.sheet(
      web,
      40,
      6,
      (u, v) =>
        badge(
          cos(u * TAU) * 0.027 * v,
          sin(u * TAU) * 0.027 * v,
          v > 0.98 ? -0.001 : 0.0042,
        ),
      {
        closed: true,
        color: tint(0x10294d),
        uv: (u, v) => [u * 0.17, v * 0.03],
      },
    )
    p.cord(
      thread,
      line(60, (t) =>
        badge(cos(t * TAU) * 0.0262, sin(t * TAU) * 0.0262, 0.0042),
      ).slice(0, -1),
      0.0017,
      white,
      { closed: true, twist: 60, lay: 2 },
    )
    paw(p, thread, white, (x, y, l) => badge(x, -y - 0.001, l + 0.0042), 0.0185)
    // Load-bearing webbing, bar-tacked every 25 mm, and a steel ring.
    ribbonRow(s)
  }
  function ribbonRow(s) {
    const on = f.flank(s, 0.57, 0.0, loft)
    p.sheet(
      web,
      60,
      4,
      (u, v) =>
        on(
          (u - 0.5) * 0.17,
          (v - 0.5) * 0.02,
          v === 0 || v === 1 ? 0 : 0.0032 + 0.0022 * abs(sin(u * PI * 7)),
        ),
      { color: black, uv: (u, v) => [v * 0.02, u * 0.17] },
    )
    for (let i = 0; i <= 7; i++)
      p.cord(
        thread,
        line(4, (t) => on((i / 7 - 0.5) * 0.168, (t - 0.5) * 0.017, 0.0036)),
        0.0013,
        tint(0xff7a2a),
        { sides: 5 },
      )
  }
  // Rubber-wrapped lift handle and leash ring along the spine.
  const grip = (t) => {
    const z = -0.055 + t * 0.135,
      q = f.at(0, z, loft(0, z) + 0.004 + 0.036 * sin(PI * t) ** 0.55)
    return q
  }
  p.sheet(
    web,
    10,
    40,
    (u, v) => {
      const q = grip(v),
        a = u * TAU,
        thick = 0.0032 + 0.0042 * ramp(0.2, 0.32, v) * ramp(0.8, 0.68, v)
      return [
        q[0] +
          cos(a) * (0.0125 - 0.003 * ramp(0.2, 0.3, v) * ramp(0.8, 0.7, v)),
        q[1] + sin(a) * thick,
        q[2],
      ]
    },
    {
      closed: true,
      color: (u, v) => (v > 0.27 && v < 0.73 ? tint(0x2d3338) : black),
      uv: (u, v) => [u * 0.05, v * 0.15],
    },
  )
  for (const z of [-0.06, 0.085]) {
    const on = (x, y, l) => f.at(x / R, z + y, loft(x / R, z + y) + l)
    patch(p, web, black, on, 0.032, 0.026, 0.0052, {
      power: 8,
      uv: (u, v) => [u * 0.03, v * 0.03],
    })
    p.stitches(
      thread,
      edge(on, 0.025, 0.019, 0.0062),
      22,
      tint(0xff7a2a),
      0.0007,
    )
    p.stitches(
      thread,
      (t) => on((t - 0.5) * 0.024, (t - 0.5) * 0.018, 0.0062),
      7,
      tint(0xff7a2a),
      0.0007,
    )
    p.stitches(
      thread,
      (t) => on((t - 0.5) * 0.024, (0.5 - t) * 0.018, 0.0062),
      7,
      tint(0xff7a2a),
      0.0007,
    )
  }
  const ringAt = f.at(0, 0.108, loft(0, 0.108) + 0.012)
  p.add(
    steel,
    new T.TorusGeometry(0.0135, 0.0024, 10, 36),
    tint(0xd5dde2),
    place(...ringAt, -1.05),
  )
  // A small rescue beacon behind the collar.
  const z = -0.185,
    lamp = f.at(0, z, loft(0, z)),
    glow = cloth({
      roughness: 0.12,
      emissive: new T.Color(0xff1f0c),
      emissiveIntensity: 1.1,
    })
  p.add(
    plastic,
    new T.CylinderGeometry(0.0155, 0.018, 0.008, 32),
    tint(0x171b1e),
    place(lamp[0], lamp[1] + 0.003, z, -0.25),
  )
  p.add(
    glow,
    new T.SphereGeometry(0.0125, 24, 12, 0, TAU, 0, PI / 2),
    tint(0xff2a16),
    place(lamp[0], lamp[1] + 0.007, z, -0.25, 0, 0, 1, 0.8, 1),
  )
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 4,
      arc = line(12, (t) => {
        const e = (t - 0.5) * PI
        return new T.Vector3(
          sin(e) * cos(a) * 0.0145,
          cos(e) * 0.0125 + 0.006,
          sin(e) * sin(a) * 0.0145,
        )
          .applyMatrix4(place(lamp[0], lamp[1], z, -0.25))
          .toArray()
      })
    if (i % 2 === 0) p.cord(plastic, arc, 0.0011, black, { sides: 5 })
  }
  return [p.sew(f.skin)]
}

function night(f) {
  const p = new Pattern(),
    rand = seedRandom(2718)
  // Velvet painted as embroidery: rgb plus a raised-thread height.
  const W = 1024,
    H = 1024,
    ink = new Float32Array(W * H),
    lift = new Float32Array(W * H),
    tone = new Float32Array(W * H)
  const stamp = (cx, cy, r, shape, shade = 1) => {
    for (let y = floor(cy - r); y <= cy + r; y++)
      for (let x = floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue
        const a = min(1, max(0, shape(x - cx, y - cy) + 0.5)),
          o = y * W + x
        if (a > ink[o]) {
          ink[o] = a
          tone[o] = shade
          lift[o] = a * (0.7 + 0.3 * sin((x + y) * 1.3))
        }
      }
  }
  // Cloth is about 0.72 m across and 0.75 m long: nearly square texels.
  const starAt = (x, y, r, points = 4, shade = 1) =>
    stamp(
      x,
      y,
      r + 1,
      (dx, dy) => {
        const d = hypot(dx, dy),
          a = atan2(dx, dy),
          k = abs((((((a * points) / TAU) % 1) + 1.5) % 1) - 0.5) * 2
        return r * (0.2 + 0.8 * (1 - (1 - abs(2 * k - 1)) ** 0.45)) - d
      },
      shade,
    )
  const seg = (ax, ay, bx, by, w, shade = 0.8, dash = 0) => {
    const n = Math.ceil(hypot(bx - ax, by - ay) / 1.4)
    for (let i = 0; i <= n; i++) {
      if (dash && floor((i * 1.4) / dash) % 2) continue
      const t = i / n
      stamp(
        ax + (bx - ax) * t,
        ay + (by - ay) * t,
        w + 1,
        (dx, dy) => w - hypot(dx, dy),
        shade,
      )
    }
  }
  const curve = (at, w, shade, n = 60) => {
    let a = at(0)
    for (let i = 1; i <= n; i++) {
      const b = at(i / n)
      seg(...a, ...b, w, shade)
      a = b
    }
  }
  const M = 64 // border width
  for (const d of [8, 12, M - 8, M - 3])
    for (const [a, b, c, e] of [
      [d, d, W - d, d],
      [d, H - d, W - d, H - d],
      [d, d, d, H - d],
      [W - d, d, W - d, H - d],
    ])
      seg(a, b, c, e, d === 12 ? 1 : 1.7, 1)
  // Running wave scrolls, moons and stars along the border.
  const border = (n, at) => {
    for (let i = 0; i < n; i++) {
      curve(
        (t) => {
          const e = t * 5.4,
            r = 13 * (1 - t * 0.72)
          return at((i + 0.5) / n, cos(e) * r, sin(e) * r)
        },
        1.6,
        1,
      )
      curve(
        (t) =>
          at(
            (i + 0.5 + (t * 0.8 - 0.4)) / n,
            0,
            (i % 2 ? 1 : -1) * 13 * cos(t * PI),
          ),
        1.1,
        0.9,
        30,
      )
      const s = at((i + 0.98) / n, 0, 0)
      starAt(...s, 7, 4, 1)
    }
  }
  for (const y of [M / 2 + 3, H - M / 2 - 3])
    border(16, (t, a, b) => [M + t * (W - 2 * M) + a, y + b])
  for (const x of [M / 2 + 3, W - M / 2 - 3])
    border(16, (t, a, b) => [x + b, M + t * (H - 2 * M) + a])
  // The wolf constellation down the back, with its great crescent moon.
  const crescent = (cx, cy, r, open, turn = 0) =>
    stamp(cx, cy, r + 1, (dx, dy) =>
      min(
        r - hypot(dx, dy),
        hypot(dx - cos(turn) * r * open, dy - sin(turn) * r * open) - r * 0.86,
      ),
    )
  crescent(W / 2, 330, 62, 0.5, PI / 2)
  curve(
    (t) => [W / 2 + cos(t * TAU) * 82, 330 + sin(t * TAU) * 82],
    1.2,
    0.9,
    90,
  )
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24,
      far = i % 2 ? 97 : 112
    seg(
      W / 2 + cos(a) * 88,
      330 + sin(a) * 88,
      W / 2 + cos(a) * far,
      330 + sin(a) * far,
      1.5,
      1,
    )
  }
  starAt(W / 2, 352, 26, 8, 1)
  const wolf = [
    [0, 0],
    [38, -46],
    [62, -8],
    [118, 10],
    [168, 74],
    [104, 96],
    [60, 150],
    [84, 238],
    [-20, 262],
    [-88, 214],
    [-66, 120],
    [-42, 44],
  ]
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 236,
      at = wolf.map(([x, y]) => [cx + s * x * 0.82, 560 + y * 0.82])
    at.forEach((q, i) => seg(...q, ...at[(i + 1) % at.length], 0.9, 0.62, 9))
    at.forEach((q, i) => starAt(...q, i % 3 ? 11 : 18, 4, 1))
    // Moon phases march along each flank.
    for (let i = 0; i < 5; i++)
      crescent(
        W / 2 + s * (150 + i * 58),
        260 + i * 24,
        17 - abs(i - 2) * 2.5,
        0.38 + i * 0.1,
        s > 0 ? 0 : PI,
      )
  }
  for (let i = 0; i < 260; i++) {
    const x = M + 14 + rand() * (W - 2 * M - 28),
      y = M + 14 + rand() * (H - 2 * M - 28),
      big = rand()
    if (ink[floor(y) * W + floor(x)]) continue
    if (big > 0.86) starAt(x, y, 9 + rand() * 8, big > 0.95 ? 8 : 4, 1)
    else stamp(x, y, 4, (dx, dy) => 1 + big * 1.4 - hypot(dx, dy), 0.85)
  }
  const nap = mottle(W, H, 256, 256, 41),
    crush = mottle(W, H, 22, 15, 42)
  const flow = (m) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.airflow = airflow
      s.vertexShader =
        'attribute float sway;uniform vec2 airflow;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
{ // The same air that combs the coat lifts the hem.
  float k=sway*sway,rush=airflow.y;
  float w=sin(airflow.x*(2.4+rush*8.)-position.z*15.+position.y*7.)+.45*sin(airflow.x*(5.+rush*9.)-position.z*31.+position.x*9.);
  float flank=clamp(position.x*8.,-1.,1.);
  transformed+=k*vec3(flank*(.004+.022*rush)*(w+.9),.004*w*rush+.014*rush,.012*rush*(1.+.4*w));
}`,
        )
    }
    m.customProgramCacheKey = () => 'mantle'
  }
  const velvet = cloth(
    {
      roughness: 0.78,
      sheen: 0x8f6ae0,
      map: dye(W, H, (x, y) => {
        const o = y * W + x,
          k = 0.8 + 0.22 * nap(x, y),
          c = crush(x, y),
          edgeBand = min(x, y, W - 1 - x, H - 1 - y) < M - 3 ? 0.62 : 1,
          base = mix([0.18, 0.1, 0.36], [0.3, 0.18, 0.53], c).map(
            (v) => v * k * edgeBand,
          ),
          t = tone[o] * (0.76 + 0.3 * lift[o])
        return mix(base, [1 * t, 0.79 * t, 0.4 * t], ink[o])
      }),
      normalMap: weave(W, H, (x, y) => lift[y * W + x] * 2.4 + nap(x, y) * 0.5),
    },
    flow,
  )
  const satin = cloth({ roughness: 0.42, sheen: 0x9a7bff }, flow)
  const bullion = cloth(
    { metalness: 1, roughness: 0.36, envMap: trim('gold').envMap },
    flow,
  )
  const gold = trim('gold'),
    plush = cloth({ roughness: 1 })

  // Over the back it follows the body; past the widest point it hangs free.
  const turn = 1.18,
    fall = (z) =>
      0.205 *
      (1 - 0.55 * ramp(0.27, 0.41, z) ** 2) *
      (0.8 + 0.2 * ramp(-0.34, -0.2, z))
  const drape = (u, v, off = 0) => {
    const s = u * 2 - 1,
      m = abs(s) * 1.0,
      q = 0.5 // share of the half-width that lies on the body
    const a = min(1, m / q) * turn,
      z = f.between(a, v),
      d = m > q ? ((m - q) / (1 - q)) * fall(z) : 0,
      k = d / 0.2,
      base =
        0.031 +
        0.046 * ramp(0.04, 0.24, z) * ramp(0.45, 1.1, a) +
        0.004 * sin(z * 30 + 1) * ramp(0.4, 1.1, a) +
        0.006 * (noise(a * 3 + 5, z * 9, sign(s) + 4) - 0.5)
    const o = f.at(a, z, base + off)
    if (d) {
      const fold =
        sin(z * 47 + 1.8 * sin(z * 11 + sign(s)) + k) * (0.003 + 0.017 * k) +
        0.006 * k * sin(z * 101 + sign(s))
      const e = min(1, d / 0.05),
        slope = (PI / 2 - turn) * (1 - e) // turn smoothly from surface to plumb
      o[0] += 0.05 * (1 - Math.exp(-d / 0.05)) * 0.55 + 0.16 * d * 1 + fold
      o[1] -= d * cos(slope * 0.4) - 0.004 * k * k * sin(z * 47)
      o[2] += 0.025 * k * k
    }
    o[0] *= sign(s) || 1
    return o
  }
  const sway = (u, v) =>
    max(ramp(0.5, 1, abs(u * 2 - 1)), 0.55 * ramp(0.72, 1, v))
  p.sheet(velvet, 176, 128, (u, v) => drape(u, v), { sway })
  p.sheet(satin, 88, 64, (u, v) => drape(u, v, -0.0035), {
    sway,
    color: tint(0x5a2fa0),
  })
  const hem = [
    ...line(150, (t) => [0, t]).slice(0, -1),
    ...line(150, (t) => [t, 1]).slice(0, -1),
    ...line(150, (t) => [1, 1 - t]),
  ]
  const hemAt = (t) => {
    const i = Math.round(t * (hem.length - 1))
    return hem[i]
  }
  p.cord(
    bullion,
    hem.map(([u, v]) => drape(u, v)),
    0.0036,
    tint(0xf0bd55),
    { sides: 8, twist: 210, lay: 2, sway: (t) => sway(...hemAt(t)) },
  )
  // Bullion fringe hangs from the flank and rear hems.
  for (let i = 0; i < 250; i++) {
    const t = i / 249,
      [u, v] = hemAt(t),
      o = drape(u, v),
      long = 0.017 + 0.003 * rand()
    p.cord(
      bullion,
      [0, 0.5, 1].map((k) => [
        o[0],
        o[1] - 0.002 - long * k,
        o[2] + 0.002 * k * (v > 0.99 ? 1 : 0),
      ]),
      (k) => 0.0012 + 0.0005 * k,
      tint(i % 2 ? 0xe3a842 : 0xffd98c),
      { sides: 4, sway: () => sway(u, v) },
    )
  }
  // Ermine collar, full at the nape and tapering to the clasp.
  const reach = 2.35,
    core = (s) => {
      const a = s * reach,
        fat = 0.027 * (1 - 0.42 * abs(s) ** 2.2)
      return [f.at(a, f.front(a) + 0.004, 0.027 + fat * 0.45), fat]
    }
  p.cord(
    plush,
    line(80, (t) => core(t * 2 - 1)[0]),
    (t) => core(t * 2 - 1)[1] * 0.72 * min(1, 8 * min(t, 1 - t) + 0.25),
    tint(0xc9c2b6),
    { sides: 14 },
  )
  const seeds = []
  for (let i = 0; i < 5200; i++) {
    const s = rand() * 2 - 1,
      [o, fat] = core(s),
      a = s * reach,
      e = rand() * TAU,
      out = [sin(a), cos(a), 0],
      dir = out.map((q, k) => q * cos(e) + (k === 2 ? sin(e) : 0)),
      tail =
        abs(((s * 9 + 40.5) % 1) - 0.5) < 0.09 &&
        abs(sin(e * 1 + floor(s * 9 + 40.5) * 2.1)) < 0.42 &&
        cos(e) > 0
    seeds.push({
      at: o.map((q, k) => q + dir[k] * fat * 0.66),
      dir: [
        dir[0] + (rand() - 0.5) * 0.7,
        dir[1] - 0.12 + (rand() - 0.5) * 0.7,
        dir[2] + 0.5 + (rand() - 0.5) * 0.7,
      ],
      long: fat * (0.55 + 0.35 * rand()),
      droop: 0.003,
      color: tail
        ? tint(0x17131a)
        : mix(tint(0xf6f1e6), tint(0xd8d0c2), rand()),
    })
  }
  p.fibres(plush, seeds, 0.0013)
  // Moon clasps joined by a double chain across the breast.
  const clasp = (s) => {
    const [o] = core(s * 0.93),
      a = s * reach * 0.93
    const n = new T.Vector3(sin(a), cos(a), -0.8).normalize(),
      m = new T.Matrix4().lookAt(n, new T.Vector3(), new T.Vector3(0, 1, 0))
    return m.setPosition(
      o[0] + n.x * 0.026,
      o[1] + n.y * 0.026,
      o[2] + n.z * 0.026,
    )
  }
  for (const s of [-1, 1]) {
    const m = clasp(s),
      disc = new T.CylinderGeometry(0.0165, 0.018, 0.004, 40)
    disc.rotateX(PI / 2)
    p.add(gold, disc, tint(0xc58c35), m)
    p.add(
      gold,
      new T.TorusGeometry(0.017, 0.0018, 8, 48),
      tint(0xffd27a),
      m.clone().multiply(place(0, 0, 0.002)),
    )
    const moon = line(20, (t) => {
      const e = (t - 0.5) * 4.2 + PI
      return new T.Vector3(cos(e) * 0.0092, sin(e) * 0.0092, 0.0036)
        .applyMatrix4(m)
        .toArray()
    })
    p.cord(gold, moon, (t) => 0.0004 + 0.0027 * sin(PI * t), tint(0xffe3a4), {
      sides: 8,
    })
    p.add(
      gold,
      new T.OctahedronGeometry(0.0042),
      tint(0xe9f3ff),
      m.clone().multiply(place(0.0035, 0, 0.0042, 0, 0, 0, 1, 1, 0.6)),
      true,
    )
  }
  for (const drop of [0.014, 0.036]) {
    const a = new T.Vector3().setFromMatrixPosition(clasp(-1)),
      b = new T.Vector3().setFromMatrixPosition(clasp(1)),
      // Swing the chain around the front of the breast, over the ruff.
      way = (t) => {
        const e = sin(t * PI)
        return new T.Vector3(
          ((a.x - b.x) / 2) * cos(t * PI),
          a.y + 0.035 * e - drop * e * e,
          a.z + (-0.566 - a.z) * e,
        )
      }
    const n = 62
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        d = way(t + 0.01)
          .sub(way(t - 0.01))
          .normalize(),
        m = new T.Matrix4().makeRotationFromQuaternion(
          new T.Quaternion()
            .setFromUnitVectors(new T.Vector3(1, 0, 0), d)
            .multiply(
              new T.Quaternion().setFromAxisAngle(
                new T.Vector3(1, 0, 0),
                i % 2 ? PI / 2 : 0,
              ),
            ),
        )
      const link = new T.TorusGeometry(0.0034, 0.0009, 6, 12)
      link.scale(1.35, 0.85, 1)
      p.add(gold, link, tint(0xf5c566), m.setPosition(way(t)))
    }
  }
  return [p.sew(f.skin)]
}

export function tailor(id, body) {
  return { plaid, rescue, night }[id](fitter(body, id))
}
