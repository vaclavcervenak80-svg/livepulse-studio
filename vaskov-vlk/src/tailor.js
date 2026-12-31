// Pattern cutting for the wolf's wardrobe: procedural cloth, and a small mesh
// builder that turns sheets, cords and stitches into one multi-material mesh.
import * as T from 'three'
import { seedRandom } from './sim.js'
import { winterLight } from './atmosphere.js'

const { sin, cos, PI, max, min, hypot, floor, abs } = Math
export const TAU = PI * 2
export const tint = (hex) => new T.Color(hex).toArray()
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
export const ramp = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function texture(data, W, H, { srgb, repeat } = {}) {
  const map = new T.DataTexture(data, W, H)
  map.wrapS = map.wrapT = T.RepeatWrapping
  if (repeat) map.repeat.set(...repeat)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 8
  if (srgb) map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  return map
}
/** color(x, y) returns display-space rgb from 0 to 1. */
export function dye(W, H, color, repeat) {
  const data = new Uint8Array(W * H * 4)
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 4) {
      const c = color(x, y)
      for (let k = 0; k < 3; k++) data[o + k] = 255 * min(1, max(0, c[k]))
      data[o + 3] = 255
    }
  return texture(data, W, H, { srgb: true, repeat })
}
/** Tangent-space normals from a wrapping height field, in texels. */
export function weave(W, H, height, repeat) {
  const h = new Float32Array(W * H),
    data = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) h[y * W + x] = height(x, y)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = h[y * W + ((x + 1) % W)] - h[y * W + ((x + W - 1) % W)],
        dy = h[((y + 1) % H) * W + x] - h[((y + H - 1) % H) * W + x],
        l = hypot(dx / 2, dy / 2, 1),
        o = (y * W + x) * 4
      data[o] = 127.5 - (63.75 * dx) / l
      data[o + 1] = 127.5 - (63.75 * dy) / l
      data[o + 2] = 127.5 + 127.5 / l
      data[o + 3] = 255
    }
  return texture(data, W, H, { repeat })
}
/** Smooth wrapping value noise, 0 to 1, over a W x H tile. */
export function mottle(W, H, nx, ny, seed) {
  const v = Float32Array.from({ length: nx * ny }, seedRandom(seed)),
    s = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    x = ((x / W) * nx + nx) % nx
    y = ((y / H) * ny + ny) % ny
    const i = floor(x),
      j = floor(y),
      u = s(x - i),
      w = s(y - j),
      at = (a, b) => v[(a % nx) + nx * (b % ny)]
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) +
      (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w
    )
  }
}

// A soft winter sky with one bright window, so metal has something to mirror.
let sky
function reflections() {
  if (sky) return sky
  const W = 512,
    H = 256,
    data = new Uint16Array(W * H * 4),
    half = T.DataUtils.toHalfFloat
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const e = (y + 0.5) / H - 0.5,
        a = (x + 0.5) / W
      let c = mix([0.34, 0.33, 0.34], [0.03, 0.035, 0.05], ramp(-0.3, -0.02, e))
      c = mix(c, [0.5, 0.62, 0.8], ramp(0, 0.1, e))
      c = mix(c, [0.16, 0.25, 0.42], ramp(0.12, 0.45, e))
      const box = (u, v, w, h) =>
        ramp(w, w * 0.6, abs(((a - u + 1.5) % 1) - 0.5)) *
        ramp(h, h * 0.6, abs(e - v))
      const key = box(0.2, 0.2, 0.07, 0.13),
        fill = box(0.72, 0.16, 0.05, 0.16)
      c = c.map((v, k) => v + key * [7, 5.6, 4][k] + fill * [2.6, 3.3, 4.2][k])
      const o = (y * W + x) * 4
      for (let k = 0; k < 3; k++) data[o + k] = half(c[k])
      data[o + 3] = half(1)
    }
  sky = new T.DataTexture(data, W, H, T.RGBAFormat, T.HalfFloatType)
  sky.mapping = T.EquirectangularReflectionMapping
  sky.magFilter = sky.minFilter = T.LinearFilter
  sky.needsUpdate = true
  return sky
}
export function cloth(options, before) {
  const { sheen, ...rest } = options
  const m = sheen
    ? new T.MeshPhysicalMaterial({
        sheen: 1,
        sheenRoughness: 0.45,
        sheenColor: new T.Color(sheen),
      })
    : new T.MeshStandardMaterial()
  m.setValues({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.85,
    ...rest,
  })
  before?.(m)
  winterLight(m)
  return m
}
export const metal = (roughness = 0.24, options) =>
  cloth({ metalness: 1, roughness, envMap: reflections(), ...options })

const hemis = new WeakMap()
// Reflections dim with the ambient light, so gold does not glow at midnight.
export function glint(_r, scene, _c, _g, material) {
  if (!material?.envMap) return
  let light = hemis.get(scene)
  if (!light) {
    light = scene.children?.find((o) => o.isHemisphereLight)
    if (!light) return
    hemis.set(scene, light)
  }
  const c = light.color
  material.envMapIntensity =
    light.intensity * (0.3 * c.r + 0.55 * c.g + 0.15 * c.b) * 0.95
}

const A = new T.Vector3(),
  B = new T.Vector3(),
  N = new T.Vector3()
export class Pattern {
  constructor() {
    this.parts = []
  }
  /** A grid of cols x rows. at(u, v) gives a point; closed joins u = 0 and 1. */
  sheet(mat, cols, rows, at, options = {}) {
    const { closed, uv, color = [1, 1, 1], skip, sway } = options
    const pos = [],
      uvs = [],
      col = [],
      sw = [],
      index = [],
      n = cols + 1
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const u = j / cols,
          v = i / rows,
          p = at(closed && j === cols ? 0 : u, v)
        pos.push(p[0], p[1], p[2])
        const q = uv ? uv(u, v, p) : [u, v]
        uvs.push(q[0], q[1])
        const c = typeof color === 'function' ? color(u, v, p) : color
        col.push(c[0], c[1], c[2])
        sw.push(sway ? sway(u, v) : 0)
      }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = i * n + j
        if (skip) {
          const c = [0, 1, 2].map(
            (k) =>
              (pos[a * 3 + k] +
                pos[(a + 1) * 3 + k] +
                pos[(a + n) * 3 + k] +
                pos[(a + n + 1) * 3 + k]) /
              4,
          )
          if (skip(...c)) continue
        }
        index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n)
      }
    // Area-weighted normals, welded across the seam and at collapsed poles.
    const nor = new Float32Array(pos.length)
    for (let k = 0; k < index.length; k += 3) {
      const [a, b, c] = [index[k] * 3, index[k + 1] * 3, index[k + 2] * 3]
      A.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2])
      B.set(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2])
      A.cross(B)
      for (const o of [a, b, c]) {
        nor[o] += A.x
        nor[o + 1] += A.y
        nor[o + 2] += A.z
      }
    }
    const weld = (list) => {
      const s = [0, 0, 0]
      for (const i of list) for (let k = 0; k < 3; k++) s[k] += nor[i * 3 + k]
      for (const i of list) for (let k = 0; k < 3; k++) nor[i * 3 + k] = s[k]
    }
    if (closed) for (let i = 0; i <= rows; i++) weld([i * n, i * n + cols])
    for (const i of [0, rows]) {
      const row = Array.from({ length: n }, (_, j) => i * n + j),
        o = i * n * 3,
        far = row.reduce(
          (m, j) =>
            max(
              m,
              hypot(
                pos[j * 3] - pos[o],
                pos[j * 3 + 1] - pos[o + 1],
                pos[j * 3 + 2] - pos[o + 2],
              ),
            ),
          0,
        )
      if (far < 1e-6) weld(row)
    }
    for (let i = 0; i < nor.length; i += 3) {
      N.set(nor[i], nor[i + 1], nor[i + 2])
      if (N.lengthSq() < 1e-20) N.set(0, 1, 0)
      N.normalize().toArray(nor, i)
    }
    this.parts.push({ mat, pos, nor, uv: uvs, col, sway: sw, index })
    return this
  }
  /** Any three.js geometry, moved into place. */
  add(mat, geo, color, matrix, flat) {
    if (flat && geo.index) {
      geo = geo.toNonIndexed()
      geo.computeVertexNormals()
    }
    if (matrix) geo.applyMatrix4(matrix)
    const { position, normal, uv } = geo.attributes,
      n = position.count,
      col = []
    for (let i = 0; i < n; i++) col.push(...color)
    this.parts.push({
      mat,
      pos: position.array,
      nor: normal.array,
      uv: uv ? uv.array : new Float32Array(n * 2),
      col,
      sway: new Float32Array(n),
      index: geo.index
        ? geo.index.array
        : Array.from({ length: n }, (_, i) => i),
    })
    return this
  }
  /** A cord through points. radius may vary along t; twist gives rope lay. */
  cord(mat, points, radius, color, options = {}) {
    const { sides = 7, closed, twist = 0, lay = 3, uv, sway } = options
    const p = points.map((q) => new T.Vector3(...q)),
      n = p.length,
      frames = []
    let up = new T.Vector3(0, 1, 0)
    for (let i = 0; i < n; i++) {
      const a = p[closed ? (i + n - 1) % n : max(0, i - 1)],
        b = p[closed ? (i + 1) % n : min(n - 1, i + 1)],
        d = b.clone().sub(a).normalize()
      let side = up.clone().addScaledVector(d, -up.dot(d))
      if (side.lengthSq() < 1e-5) side = new T.Vector3(1, 0, 0).cross(d)
      side.normalize()
      up = side
      frames.push([p[i], side, d.cross(side).normalize()])
    }
    const rows = closed ? n : n - 1
    this.sheet(
      mat,
      sides,
      rows,
      (u, v) => {
        const [o, s, t] = frames[Math.round(v * rows) % n],
          a = u * TAU,
          r =
            (typeof radius === 'function' ? radius(v) : radius) *
            (twist ? 1 + 0.2 * cos(lay * a + v * twist * TAU) : 1)
        return [
          o.x + (s.x * cos(a) + t.x * sin(a)) * r,
          o.y + (s.y * cos(a) + t.y * sin(a)) * r,
          o.z + (s.z * cos(a) + t.z * sin(a)) * r,
        ]
      },
      { closed: true, color, uv, sway: sway && ((_, v) => sway(v)) },
    )
    return this
  }
  /** Raised thread dashes along a path(t). */
  stitches(mat, path, count, color, size = 0.0009, fill = 0.62, sway) {
    for (let i = 0; i < count; i++) {
      const pts = [0.02, 0.3, 0.7, 0.98].map((k) =>
        path((i + 0.5 + (k - 0.5) * fill) / count),
      )
      this.cord(
        mat,
        pts,
        (v) => size * (v < 0.1 || v > 0.9 ? 0.35 : 1),
        color,
        {
          sides: 4,
          sway: sway && (() => sway((i + 0.5) / count)),
        },
      )
    }
    return this
  }
  /** Soft tapering fibres standing on seeds of { at, dir, color, long }. */
  fibres(mat, seeds, width) {
    const pos = [],
      nor = [],
      uv = [],
      col = [],
      index = []
    for (const { at, dir, color, long, droop = 0 } of seeds) {
      A.set(...dir).normalize()
      B.set(at[1] * 7 + 0.3, at[2] * 9 - 0.2, at[0] * 8 + 0.1)
        .cross(A)
        .normalize()
      const o = pos.length / 3
      for (let i = 0; i < 3; i++) {
        const h = i / 2,
          w = width * [1, 0.85, 0.12][i]
        for (const e of [-1, 1]) {
          pos.push(
            at[0] + A.x * long * h + B.x * w * e,
            at[1] + A.y * long * h + B.y * w * e - droop * h * h,
            at[2] + A.z * long * h + B.z * w * e,
          )
          nor.push(
            A.x + B.x * e * 0.4,
            A.y + B.y * e * 0.4,
            A.z + B.z * e * 0.4,
          )
          uv.push(0, h)
          const k = 0.5 + 0.55 * h
          col.push(color[0] * k, color[1] * k, color[2] * k)
        }
        if (i < 2) {
          const q = o + i * 2
          index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
        }
      }
    }
    for (let i = 0; i < nor.length; i += 3)
      N.set(nor[i], nor[i + 1], nor[i + 2])
        .normalize()
        .toArray(nor, i)
    this.parts.push({
      mat,
      pos,
      nor,
      uv,
      col,
      sway: new Float32Array(pos.length / 3),
      index,
    })
    return this
  }
  /** One geometry with a group per material; skin(x, y, z) -> [i, j, w]. */
  sew(skin) {
    const mats = [...new Set(this.parts.map((p) => p.mat))],
      out = { pos: [], nor: [], uv: [], col: [], sway: [], index: [] },
      geo = new T.BufferGeometry()
    mats.forEach((mat, m) => {
      const start = out.index.length
      for (const p of this.parts) {
        if (p.mat !== mat) continue
        const base = out.pos.length / 3
        for (const k of ['pos', 'nor', 'uv', 'col', 'sway'])
          for (let i = 0; i < p[k].length; i++) out[k].push(p[k][i])
        for (let i = 0; i < p.index.length; i++)
          out.index.push(p.index[i] + base)
      }
      geo.addGroup(start, out.index.length - start, m)
    })
    const set = (name, data, size) =>
      geo.setAttribute(name, new T.Float32BufferAttribute(data, size))
    set('position', out.pos, 3)
    set('normal', out.nor, 3)
    set('uv', out.uv, 2)
    set('color', out.col, 3)
    if (out.sway.some(Boolean)) set('sway', out.sway, 1)
    if (skin) {
      const joint = [],
        weight = []
      for (let i = 0; i < out.pos.length; i += 3) {
        const [a, b, w] = skin(out.pos[i], out.pos[i + 1], out.pos[i + 2])
        joint.push(a, b, 0, 0)
        weight.push(1 - w, w, 0, 0)
      }
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joint, 4))
      set('skinWeight', weight, 4)
    }
    geo.setIndex(out.index)
    geo.computeBoundingSphere()
    this.parts = []
    return { geometry: geo, materials: mats }
  }
}
export const place = (
  x,
  y,
  z,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = sx,
  sz = sx,
) =>
  new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')),
    new T.Vector3(sx, sy, sz),
  )

// Everyday trims shared by several pieces, made on first use.
const trims = {}
export const trim = (name) => (trims[name] ||= make[name]())
const make = {
  thread: () => cloth({ roughness: 0.75 }),
  gold: () => metal(0.23),
  steel: () => metal(0.3),
  leather() {
    const a = mottle(256, 256, 42, 42, 31),
      b = mottle(256, 256, 91, 91, 32),
      grain = (x, y) => a(x, y) * 1.6 + b(x, y) * 1.1
    return cloth({
      roughness: 0.52,
      map: dye(
        256,
        256,
        (x, y) => {
          const k = 0.8 + 0.13 * a(x, y) + 0.09 * b(x, y)
          return [k, k, k]
        },
        [14, 14],
      ),
      normalMap: weave(256, 256, grain, [14, 14]),
    })
  },
  webbing: () =>
    cloth({
      roughness: 0.8,
      normalMap: weave(
        64,
        64,
        (x, y) =>
          2 *
          abs(sin((x * PI) / 8)) *
          abs(sin(((y + (floor(x / 8) % 2) * 4) * PI) / 8)),
        [90, 90],
      ),
    }),
  plastic: () => cloth({ roughness: 0.38 }),
}
