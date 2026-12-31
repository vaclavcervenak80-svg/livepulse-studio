// Sculpts creatures at load time. Muscles and bones are smooth-blended volumes;
// surface nets turn them into a skinned mesh with baked occlusion.
import * as T from 'three'

const { min, max, abs, sqrt, exp, sin, floor, ceil } = Math
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const ramp = (a, b, x) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const lerp = (a, b, t) => a + (b - a) * t
export const rgb = (hex) => new T.Color(hex).toArray()
export const blend = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const lattice = (x, y, z) => {
  let h =
    Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440670441)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export function noise(x, y, z) {
  const i = floor(x),
    j = floor(y),
    k = floor(z)
  let u = x - i,
    v = y - j,
    w = z - k
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  w = w * w * (3 - 2 * w)
  const row = (b, c) => lerp(lattice(i, b, c), lattice(i + 1, b, c), u)
  return lerp(
    lerp(row(j, k), row(j + 1, k), v),
    lerp(row(j, k + 1), row(j + 1, k + 1), v),
    w,
  )
}

export class Field {
  constructor({ soft = () => 0.03, warp } = {}) {
    this.list = []
    this.soft = soft
    this.warp = warp
  }
  // Tapered limb segment. `swell` bulges the middle like a muscle belly.
  cone(bone, a, b, r, s = r, k = 0.04, swell = 0) {
    const [ax, ay, az] = a,
      bx = b[0] - ax,
      by = b[1] - ay,
      bz = b[2] - az,
      l = bx * bx + by * by + bz * bz || 1e-9
    this.list.push({
      bone,
      k,
      d(x, y, z) {
        x -= ax
        y -= ay
        z -= az
        let t = (x * bx + y * by + z * bz) / l
        t = t < 0 ? 0 : t > 1 ? 1 : t
        x -= bx * t
        y -= by * t
        z -= bz * t
        return (
          sqrt(x * x + y * y + z * z) -
          r -
          (s - r) * t -
          swell * 4 * t * (1 - t)
        )
      },
    })
    return this
  }
  // Ellipsoid, optionally rotated and optionally carved away.
  ball(bone, c, r, k = 0.05, { rot, cut = false } = {}) {
    const m = new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(...(rot || [0, 0, 0])))
        .transpose().elements,
      [cx, cy, cz] = c,
      [rx, ry, rz] = r
    this.list.push({
      bone,
      k,
      cut,
      d(x, y, z) {
        x -= cx
        y -= cy
        z -= cz
        const X = (m[0] * x + m[4] * y + m[8] * z) / rx,
          Y = (m[1] * x + m[5] * y + m[9] * z) / ry,
          Z = (m[2] * x + m[6] * y + m[10] * z) / rz
        const a = sqrt(X * X + Y * Y + Z * Z),
          b = sqrt(
            (X * X) / (rx * rx) + (Y * Y) / (ry * ry) + (Z * Z) / (rz * rz),
          )
        return b < 1e-6 ? -min(rx, ry, rz) : (a * (a - 1)) / b
      },
    })
    return this
  }
  // Rounded panel, turned about the vertical axis.
  box(bone, c, half, round, yaw = 0, k = 0.01) {
    const s = sin(yaw),
      q = Math.cos(yaw)
    this.list.push({
      bone,
      k,
      d(x, y, z) {
        x -= c[0]
        z -= c[2]
        const X = abs(x * q - z * s) - half[0] + round,
          Y = abs(y - c[1]) - half[1] + round,
          Z = abs(x * s + z * q) - half[2] + round
        return (
          sqrt(max(X, 0) ** 2 + max(Y, 0) ** 2 + max(Z, 0) ** 2) +
          min(max(X, Y, Z), 0) -
          round
        )
      },
    })
    return this
  }
  // Keeps only the side of a plane its normal points away from.
  slice(p, n, k = 0.01) {
    const o = p[0] * n[0] + p[1] * n[1] + p[2] * n[2]
    this.list.push({
      k,
      slice: true,
      cut: true,
      d: (x, y, z) => o - x * n[0] - y * n[1] - z * n[2],
    })
    return this
  }
  sample(x, y, z, list = this.list) {
    let d = 9
    for (let i = 0; i < list.length; i++) {
      const p = list[i],
        e = p.cut ? -p.d(x, y, z) : p.d(x, y, z),
        h = max(p.k - abs(d - e), 0) / p.k,
        s = h * h * p.k * 0.25
      d = p.cut ? max(d, e) + s : min(d, e) - s
    }
    return this.warp ? d + this.warp(x, y, z) : d
  }
  near(x, y, z, reach) {
    return this.list.filter((p) => p.slice || p.d(x, y, z) < reach + p.k)
  }
}

// One vertex stream that every sculpted, swept or lathed piece is merged into.
export class Body {
  constructor(bones) {
    this.names = new Map(bones.map((b, i) => [b.name, i]))
    this.p = []
    this.n = []
    this.c = []
    this.s = []
    this.i = []
    this.w = []
    this.index = []
  }
  vertex(p, n, shade, bones, weights) {
    this.p.push(p[0], p[1], p[2])
    this.n.push(n[0], n[1], n[2])
    this.c.push(shade.c[0], shade.c[1], shade.c[2])
    // fur length (m), roughness, coat lie (0 body, 1 limb), frost
    this.s.push(
      shade.fur || 0,
      shade.rough ?? 0.92,
      shade.lie || 0,
      shade.frost || 0,
    )
    for (let j = 0; j < 4; j++) {
      this.i.push(bones[j] || 0)
      this.w.push(weights[j] || 0)
    }
    return this.p.length / 3 - 1
  }
  // Any rigid three.js geometry, attached to a single bone.
  add(g, bone, shade) {
    const p = g.attributes.position,
      n = g.attributes.normal,
      base = this.p.length / 3,
      b = [this.names.get(bone)]
    for (let i = 0; i < p.count; i++) {
      const at = [p.getX(i), p.getY(i), p.getZ(i)],
        nn = [n.getX(i), n.getY(i), n.getZ(i)]
      this.vertex(
        at,
        nn,
        typeof shade === 'function' ? shade(...at, nn) : shade,
        b,
        [1],
      )
    }
    if (g.index) for (const i of g.index.array) this.index.push(base + i)
    else for (let i = 0; i < p.count; i++) this.index.push(base + i)
    g.dispose()
  }
  // Swept, tapering tube through a spline: antlers, straps, cords.
  tube(
    points,
    radii,
    bone,
    shade,
    { sides = 9, steps = 18, knob = 0, flat = 1, face } = {},
  ) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const frames = curve.computeFrenetFrames(steps),
      base = this.p.length / 3,
      b = [this.names.get(bone)],
      v = new T.Vector3(),
      nrm = new T.Vector3()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        f = t * (radii.length - 1),
        j = min(floor(f), radii.length - 2),
        r = lerp(radii[j], radii[j + 1], f - j)
      curve.getPoint(t, v)
      if (face) {
        // Lay straps flat against whatever they are buckled to.
        const out = frames.binormals[i].set(...face(v.x, v.y, v.z))
        out
          .addScaledVector(frames.tangents[i], -out.dot(frames.tangents[i]))
          .normalize()
        frames.normals[i].crossVectors(frames.binormals[i], frames.tangents[i])
      }
      for (let q = 0; q <= sides; q++) {
        const a = (q / sides) * Math.PI * 2
        nrm
          .copy(frames.normals[i])
          .multiplyScalar(Math.cos(a))
          .addScaledVector(frames.binormals[i], sin(a) * flat)
        const R =
            r *
            (1 +
              knob * (noise(v.x * 90 + (q % sides), v.y * 60, v.z * 60) - 0.5)),
          at = [v.x + nrm.x * R, v.y + nrm.y * R, v.z + nrm.z * R]
        nrm.normalize()
        const n = nrm.toArray()
        this.vertex(
          at,
          n,
          typeof shade === 'function' ? shade(...at, n, t) : shade,
          b,
          [1],
        )
      }
    }
    for (let i = 0; i < steps; i++)
      for (let q = 0; q < sides; q++) {
        const a = base + i * (sides + 1) + q,
          c = a + sides + 1
        this.index.push(a, a + 1, c, c, a + 1, c + 1)
      }
  }
  // Surface nets over one region of a field. `keep` trims neighbours to a shared seam.
  carve(field, lo, hi, h, shade, { keep, occlude = 0.09 } = {}) {
    const B = 8
    const [nx, ny, nz] = lo.map((v, i) => ceil((hi[i] - v) / h / B) * B + 1)
    const grid = new Float32Array(nx * ny * nz).fill(1),
      cell = new Int32Array(nx * ny * nz).fill(-1)
    const at = (i, j, k) => i + nx * (j + ny * k)
    const blocks = [],
      half = h * B * 0.87
    for (let k = 0; k < nz; k += B)
      for (let j = 0; j < ny; j += B)
        for (let i = 0; i < nx; i += B) {
          const x = lo[0] + (i + B / 2) * h,
            y = lo[1] + (j + B / 2) * h,
            z = lo[2] + (k + B / 2) * h
          const d = field.sample(x, y, z),
            far = abs(d) > half * 1.7 + 0.012
          const list = far ? null : field.near(x, y, z, half * 2.4 + 0.02)
          for (let c = k; c < min(k + B, nz); c++)
            for (let b = j; b < min(j + B, ny); b++)
              for (let a = i; a < min(i + B, nx); a++)
                grid[at(a, b, c)] = far
                  ? d
                  : field.sample(
                      lo[0] + a * h,
                      lo[1] + b * h,
                      lo[2] + c * h,
                      list,
                    )
          if (!far) blocks.push([i, j, k, list])
        }
    const P = [],
      N = [],
      lists = []
    const e = h * 0.3
    for (const [bi, bj, bk, list] of blocks) {
      const f = (x, y, z) => field.sample(x, y, z, list)
      for (let k = max(bk - 1, 0); k < min(bk + B, nz - 1); k++)
        for (let j = max(bj - 1, 0); j < min(bj + B, ny - 1); j++)
          for (let i = max(bi - 1, 0); i < min(bi + B, nx - 1); i++) {
            const o = at(i, j, k)
            if (cell[o] >= 0) continue
            let mask = 0
            for (let c = 0; c < 8; c++)
              if (grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0)
                mask |= 1 << c
            if (!mask || mask === 255) continue
            let sx = 0,
              sy = 0,
              sz = 0,
              hits = 0
            for (let c = 0; c < 8; c++)
              for (let axis = 0; axis < 3; axis++) {
                const q = c | (1 << axis)
                if (q === c || ((mask >> c) & 1) === ((mask >> q) & 1)) continue
                const a =
                    grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))],
                  b = grid[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))],
                  t = a / (a - b)
                sx += (c & 1) + (axis === 0 ? t : 0)
                sy += ((c >> 1) & 1) + (axis === 1 ? t : 0)
                sz += (c >> 2) + (axis === 2 ? t : 0)
                hits++
              }
            let x = lo[0] + (i + sx / hits) * h,
              y = lo[1] + (j + sy / hits) * h,
              z = lo[2] + (k + sz / hits) * h,
              gx,
              gy,
              gz
            for (let step = 0; step < 3; step++) {
              gx = f(x + e, y, z) - f(x - e, y, z)
              gy = f(x, y + e, z) - f(x, y - e, z)
              gz = f(x, y, z + e) - f(x, y, z - e)
              const l = sqrt(gx * gx + gy * gy + gz * gz) || 1
              gx /= l
              gy /= l
              gz /= l
              if (step === 2) break
              const d = max(-h * 0.6, min(h * 0.6, f(x, y, z)))
              x -= gx * d
              y -= gy * d
              z -= gz * d
            }
            cell[o] = P.length
            P.push([x, y, z])
            N.push([gx, gy, gz])
            lists.push(list)
          }
    }
    const remap = new Int32Array(P.length).fill(-1)
    const emit = (v) => {
      if (remap[v] >= 0) return remap[v]
      const [x, y, z] = P[v],
        n = N[v],
        list = lists[v]
      let shut = 0
      for (let i = 1; i < 5; i++) {
        const r = (occlude * i) / 4
        shut +=
          max(
            0,
            r - field.sample(x + n[0] * r, y + n[1] * r, z + n[2] * r, list),
          ) /
          r /
          i
      }
      const ao = 1 - 0.62 * clamp01(shut * 0.62)
      const s = shade(x, y, z, n)
      s.c = s.c.map((c) => c * ao)
      // Bones claim skin in proportion to how close their volumes sit.
      const near = new Map(),
        soft = field.soft(x, y, z)
      let least = 9
      for (const p of list) {
        if (p.cut) continue
        const d = p.d(x, y, z)
        least = min(least, d)
        near.set(p.bone, min(near.get(p.bone) ?? 9, d))
      }
      const rank = [...near]
        .map(([b, d]) => [this.names.get(b), exp((least - d) / soft)])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
      const sum = rank.reduce((a, r) => a + r[1], 0)
      return (remap[v] = this.vertex(
        P[v],
        n,
        s,
        rank.map((r) => r[0]),
        rank.map((r) => r[1] / sum),
      ))
    }
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return
      if (keep) {
        const m = [0, 1, 2].map(
          (i) => (P[a][i] + P[b][i] + P[c][i] + P[d][i]) / 4,
        )
        if (!keep(...m)) return
      }
      const v = [emit(a), emit(b), emit(c), emit(d)]
      if (flip) v.reverse()
      this.index.push(v[0], v[1], v[2], v[0], v[2], v[3])
    }
    for (const [bi, bj, bk] of blocks)
      for (let k = max(bk, 1); k < min(bk + B, nz - 1); k++)
        for (let j = max(bj, 1); j < min(bj + B, ny - 1); j++)
          for (let i = max(bi, 1); i < min(bi + B, nx - 1); i++) {
            const o = at(i, j, k),
              s = grid[o] < 0
            if (s !== grid[o + 1] < 0)
              quad(
                cell[o - nx - nx * ny],
                cell[o - nx * ny],
                cell[o],
                cell[o - nx],
                !s,
              )
            if (s !== grid[o + nx] < 0)
              quad(
                cell[o - 1 - nx * ny],
                cell[o - 1],
                cell[o],
                cell[o - nx * ny],
                !s,
              )
            if (s !== grid[o + nx * ny] < 0)
              quad(cell[o - 1 - nx], cell[o - nx], cell[o], cell[o - 1], !s)
          }
  }
  geometry(shells, least = 0.0042) {
    const g = shells ? new T.InstancedBufferGeometry() : new T.BufferGeometry()
    const set = (name, Type, data, size) =>
      g.setAttribute(name, new Type(data, size))
    if (!shells) {
      set('position', T.Float32BufferAttribute, this.p, 3)
      set('normal', T.Float32BufferAttribute, this.n, 3)
      set('color', T.Float32BufferAttribute, this.c, 3)
      set('coat', T.Float32BufferAttribute, this.s, 4)
      set('skinIndex', T.Uint16BufferAttribute, this.i, 4)
      set('skinWeight', T.Float32BufferAttribute, this.w, 4)
      g.setIndex(
        Array.isArray(this.index)
          ? this.index
          : new T.BufferAttribute(this.index, 1),
      )
    } else {
      for (const [name, a] of Object.entries(shells.attributes))
        g.setAttribute(name, a)
      const hair = []
      for (let i = 0; i < this.index.length; i += 3) {
        const a = this.index[i],
          b = this.index[i + 1],
          c = this.index[i + 2]
        if (max(this.s[a * 4], this.s[b * 4], this.s[c * 4]) > least)
          hair.push(a, b, c)
      }
      g.setIndex(hair)
      // Bit-reversed order keeps the layers evenly spread however many are drawn.
      const layer = new Float32Array(16).map((_, i) => {
        let r = 0
        for (let b = 0; b < 4; b++) if (i & (1 << b)) r |= 8 >> b
        return (r + 1) / 16
      })
      g.setAttribute('shell', new T.InstancedBufferAttribute(layer, 1))
      g.instanceCount = 16
    }
    return g
  }
}
