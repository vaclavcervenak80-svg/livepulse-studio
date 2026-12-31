import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height } from '../sim.js'
import { winterLight } from '../atmosphere.js'
import { ramp, rgb } from '../wildlife/sculpt.js'

const { sin, cos, PI, hypot } = Math
const steel = rgb(0x9fb0b8),
  dark = rgb(0x2b363d),
  plate = rgb(0xd3dde0),
  gold = rgb(0xd29a3c),
  cyan = [0.12, 0.9, 1],
  white = [0.7, 1, 1]
const paint = (g, c) => {
  g = g.index ? g.toNonIndexed() : g
  g.deleteAttribute('uv')
  const p = g.attributes.position,
    colors = []
  for (let i = 0; i < p.count; i++)
    colors.push(
      ...(typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i)) : c),
    )
  return g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
}

// A leaping mechanical wolf, nose toward -Z, split into metal and light.
export function robotWolf() {
  const metal = [],
    light = []
  const box = (list, c, [x, y, z], d, r = 0.012, rot = [0, 0, 0]) =>
    list.push(
      paint(
        new RoundedBoxGeometry(...d, 2, r)
          .rotateX(rot[0])
          .rotateY(rot[1])
          .rotateZ(rot[2])
          .translate(x, y, z),
        c,
      ),
    )
  const rod = (list, c, a, b, r, s = r, n = 8) => {
    const from = new T.Vector3(...a),
      way = new T.Vector3(...b).sub(from),
      l = way.length()
    list.push(
      paint(
        new T.CylinderGeometry(s, r, l, n)
          .translate(0, l / 2, 0)
          .applyQuaternion(
            new T.Quaternion().setFromUnitVectors(
              new T.Vector3(0, 1, 0),
              way.normalize(),
            ),
          )
          .translate(...a),
        c,
      ),
    )
  }
  // Bevelled side profiles, given as [forward, up] and centred across x.
  const hull = (c, points, width, x = 0, bevel = 0.012, list = metal) => {
    const s = new T.Shape(points.map((p) => new T.Vector2(...p)))
    list.push(
      paint(
        new T.ExtrudeGeometry(s, {
          depth: width - bevel * 2,
          bevelSize: bevel,
          bevelThickness: bevel,
          bevelSegments: 2,
          curveSegments: 1,
        })
          .translate(0, 0, -width / 2 + bevel)
          .rotateY(PI / 2)
          .translate(x, 0, 0),
        c,
      ),
    )
  }
  const joint = ([x, y, z], r, w = 0.05) => {
    rod(metal, dark, [x - w / 2, y, z], [x + w / 2, y, z], r, r, 14)
    const s = Math.sign(x)
    rod(
      light,
      cyan,
      [x + (s * w) / 2, y, z],
      [x + s * (w / 2 + 0.004), y, z],
      r * 0.48,
      r * 0.48,
      12,
    )
  }
  // Chassis: dark frame under layered shoulder, rib and hip armour.
  hull(
    dark,
    [
      [-0.4, 0.03],
      [-0.36, 0.13],
      [0.05, 0.14],
      [0.31, 0.16],
      [0.35, 0.02],
      [0.24, -0.11],
      [-0.06, -0.06],
      [-0.3, -0.03],
    ],
    0.17,
  )
  hull(
    steel,
    [
      [0.07, 0.17],
      [0.3, 0.19],
      [0.38, 0.06],
      [0.28, -0.12],
      [0.12, -0.08],
    ],
    0.235,
    0,
    0.022,
  )
  hull(
    plate,
    [
      [0.12, 0.2],
      [0.27, 0.215],
      [0.335, 0.11],
      [0.2, 0.07],
    ],
    0.255,
    0,
    0.014,
  )
  for (let i = 0; i < 3; i++) {
    const z = 0.02 - i * 0.085
    hull(
      i % 2 ? steel : plate,
      [
        [z - 0.03, 0.155],
        [z + 0.032, 0.16],
        [z + 0.05, -0.045],
        [z - 0.008, -0.03],
      ],
      0.207 - i * 0.008,
      0,
      0.01,
    )
    box(
      light,
      cyan,
      [0, 0.06, -(z - 0.036)],
      [0.196 - i * 0.008, 0.085, 0.009],
      0.003,
    )
  }
  hull(
    steel,
    [
      [-0.41, 0.03],
      [-0.37, 0.155],
      [-0.24, 0.165],
      [-0.2, 0.0],
      [-0.31, -0.05],
    ],
    0.215,
    0,
    0.018,
  )
  // Power core in the chest.
  light.push(
    paint(
      new T.IcosahedronGeometry(0.046, 1).translate(0, 0.01, -0.375),
      white,
    ),
  )
  metal.push(
    paint(
      new T.TorusGeometry(0.062, 0.015, 8, 22).translate(0, 0.01, -0.366),
      gold,
    ),
  )
  for (let i = 0; i < 6; i++) {
    const z = -0.24 + i * 0.105
    box(
      metal,
      dark,
      [0, 0.19 - (i > 1 ? 0.025 : 0), z],
      [0.05, 0.05, 0.052],
      0.008,
      [0.3, 0, 0],
    )
    box(
      light,
      cyan,
      [0, 0.219 - (i > 1 ? 0.025 : 0), z],
      [0.017, 0.006, 0.034],
      0.002,
      [0.3, 0, 0],
    )
  }
  // Raised neck and long armoured skull.
  rod(metal, dark, [0, 0.1, -0.29], [0, 0.3, -0.46], 0.075, 0.056, 10)
  for (let i = 0; i < 3; i++) {
    const t = 0.18 + i * 0.27
    box(
      metal,
      i === 1 ? plate : steel,
      [0, 0.135 + 0.2 * t, -0.275 - 0.17 * t],
      [0.15 - i * 0.013, 0.055, 0.13 - i * 0.01],
      0.014,
      [0.72, 0, 0],
    )
  }
  hull(
    steel,
    [
      [0.41, 0.31],
      [0.43, 0.425],
      [0.53, 0.435],
      [0.6, 0.385],
      [0.745, 0.35],
      [0.755, 0.31],
      [0.6, 0.288],
      [0.49, 0.275],
    ],
    0.092,
    0,
    0.014,
  )
  hull(
    plate,
    [
      [0.42, 0.37],
      [0.445, 0.445],
      [0.535, 0.448],
      [0.6, 0.4],
      [0.53, 0.35],
    ],
    0.135,
    0,
    0.016,
  )
  hull(
    dark,
    [
      [0.49, 0.265],
      [0.6, 0.272],
      [0.72, 0.262],
      [0.715, 0.238],
      [0.6, 0.232],
      [0.5, 0.235],
    ],
    0.068,
    0,
    0.008,
  )
  box(metal, dark, [0, 0.341, -0.756], [0.048, 0.03, 0.027], 0.009)
  for (const s of [-1, 1]) {
    box(
      light,
      white,
      [s * 0.066, 0.397, -0.57],
      [0.013, 0.017, 0.054],
      0.004,
      [0.32, 0, 0],
    )
    for (let i = 0; i < 4; i++)
      rod(
        metal,
        plate,
        [s * 0.031, 0.294, -0.62 - i * 0.028],
        [s * 0.031, 0.27, -0.625 - i * 0.028],
        0.0065,
        0.001,
        4,
      )
    // Folded ear plates.
    metal.push(
      paint(
        new T.ConeGeometry(0.041, 0.145, 4)
          .scale(1, 1, 0.55)
          .rotateY(0.2 * s)
          .rotateZ(-s * 0.2)
          .rotateX(0.24)
          .translate(s * 0.056, 0.505, -0.44),
        steel,
      ),
    )
    light.push(
      paint(
        new T.ConeGeometry(0.018, 0.088, 3)
          .scale(1, 1, 0.35)
          .rotateZ(-s * 0.2)
          .rotateX(0.24)
          .translate(s * 0.056, 0.493, -0.468),
        cyan,
      ),
    )
  }
  // Fore legs reach, hind legs drive.
  for (const s of [-1, 1]) {
    const k = s > 0 ? 0 : 0.055
    const legs = [
      [
        [s * 0.135, 0.04, -0.24],
        [s * 0.15, -0.16, -0.27 - k],
        [s * 0.15, -0.255, -0.44 - k],
        [s * 0.15, -0.265, -0.53 - k],
      ],
      [
        [s * 0.125, 0.045, 0.3],
        [s * 0.14, -0.13, 0.21 + k],
        [s * 0.14, -0.22, 0.4 + k],
        [s * 0.14, -0.36, 0.45 + k],
      ],
    ]
    legs.forEach(([a, b, c, d], hind) => {
      rod(metal, dark, a, b, 0.032, 0.025)
      rod(metal, dark, b, c, 0.023, 0.018)
      rod(metal, steel, c, d, 0.018, 0.019)
      const mid = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t)
      rod(
        metal,
        plate,
        mid(a, b, 0.05),
        mid(a, b, 0.82),
        hind ? 0.062 : 0.05,
        0.036,
        6,
      )
      rod(metal, steel, mid(b, c, 0.16), mid(b, c, 0.84), 0.036, 0.024, 6)
      rod(
        metal,
        gold,
        mid(a, b, 0.55).map((v, i) => v + [0, 0, 0.045][i]),
        mid(b, c, 0.45),
        0.007,
      )
      joint(a, 0.052, 0.07)
      joint(b, 0.034)
      joint(c, 0.026)
      box(
        metal,
        dark,
        [d[0], d[1] - 0.008, d[2] - 0.025],
        [0.057, 0.032, 0.085],
        0.011,
        [hind ? -0.5 : 0.1, 0, 0],
      )
      for (const i of [-1, 0, 1])
        rod(
          metal,
          plate,
          [d[0] + i * 0.018, d[1] - 0.012 - hind * 0.018, d[2] - 0.055],
          [d[0] + i * 0.02, d[1] - 0.034 - hind * 0.026, d[2] - 0.095],
          0.008,
          0.001,
          5,
        )
    })
  }
  // Segmented tail with a luminous tip.
  let a = [0, 0.1, 0.39]
  for (let i = 0; i < 6; i++) {
    const b = [0, a[1] + 0.012 + i * 0.011, a[2] + 0.066]
    rod(
      metal,
      i % 2 ? steel : plate,
      a,
      b,
      0.036 + 0.008 * sin(i * 0.7),
      0.025,
      7,
    )
    rod(light, cyan, b, [0, b[1] + 0.002, b[2] + 0.008], 0.02, 0.02, 7)
    a = b
  }
  rod(light, cyan, a, [0, a[1] + 0.035, a[2] + 0.12], 0.028, 0.001, 7)
  return { metal: mergeGeometries(metal), light: mergeGeometries(light) }
}

export function cores(scene) {
  const limit = 32,
    reach = 75
  const temp = new T.Object3D()
  let parts
  function build() {
    const wolf = robotWolf()
    const metal = winterLight(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.32,
        metalness: 0.42,
        emissive: 0x0a2b33,
      }),
    )
    const lit = new T.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    })
    const haze = new T.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    })
    const ring = [paint(new T.TorusGeometry(0.72, 0.009, 6, 64), cyan)]
    for (let i = 0; i < 12; i++)
      ring.push(
        paint(
          new T.BoxGeometry(i % 3 ? 0.03 : 0.075, 0.035, 0.035)
            .translate(0.72, 0, 0)
            .rotateZ((i * PI) / 6),
          i % 3 ? cyan : white,
        ),
      )
    // Black is invisible under additive blending, so the column fades upward.
    const column = paint(
      new T.CylinderGeometry(0.43, 0.6, 1.35, 28, 5, true).translate(0, 0.7, 0),
      (_x, y) => {
        const v = 0.3 * (1 - ramp(0, 1.25, y))
        return [0.05 * v, 0.62 * v, 0.85 * v]
      },
    )
    const halo = [0.6, 0.47].map((r) =>
      paint(
        new T.RingGeometry(r - 0.018, r, 44)
          .rotateX(-PI / 2)
          .translate(0, 0.055, 0),
        [0.04, 0.5, 0.66],
      ),
    )
    const mesh = (name, geometry, material) => {
      const o = new T.InstancedMesh(geometry, material, limit)
      o.name = name
      o.count = 0
      // The set is already limited by distance; bounds would go stale.
      o.frustumCulled = false
      o.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(o)
      return o
    }
    parts = {
      body: mesh('cores', wolf.metal, metal),
      light: mesh('core lights', wolf.light, lit),
      ring: mesh('core rings', mergeGeometries(ring), lit),
      base: mesh('core beams', mergeGeometries([column, ...halo]), haze),
    }
    parts.body.castShadow = true
    parts.base.renderOrder = 6
  }
  return (g) => {
    const list = g.cores || []
    if (!list.length && !parts) return
    if (!parts) build()
    const t = g.time || 0
    let n = 0
    for (const c of list) {
      if (n >= limit) break
      if (g.wolf && hypot(c.x - g.wolf.x, c.z - g.wolf.z) > reach) continue
      const seed = c.x * 0.73 + c.z * 1.19,
        y = height(c.x, c.z),
        bob = 0.075 * sin(t * 1.9 + seed)
      temp.position.set(c.x, y + 1.08 + bob, c.z)
      temp.rotation.set(
        0.06 * sin(t * 1.4 + seed),
        t * 0.75 + seed,
        0.05 * cos(t * 1.7 + seed),
        'YXZ',
      )
      temp.scale.setScalar(0.9)
      temp.updateMatrix()
      parts.body.setMatrixAt(n, temp.matrix)
      parts.light.setMatrixAt(n, temp.matrix)
      temp.rotation.set(
        PI / 2 + 0.34 * sin(t * 0.8 + seed),
        0.3 * cos(t * 0.63 + seed),
        -t * 1.3,
        'XYZ',
      )
      temp.scale.setScalar(1 + 0.025 * sin(t * 3.8 + seed))
      temp.updateMatrix()
      parts.ring.setMatrixAt(n, temp.matrix)
      // Lay the base on the slope.
      temp.position.set(c.x, y, c.z)
      temp.rotation.set(
        Math.atan(height(c.x, c.z - 0.5) - height(c.x, c.z + 0.5)),
        0,
        Math.atan(height(c.x + 0.5, c.z) - height(c.x - 0.5, c.z)),
      )
      temp.scale.setScalar(1 + 0.05 * sin(t * 2.6 + seed))
      temp.updateMatrix()
      parts.base.setMatrixAt(n++, temp.matrix)
    }
    for (const o of Object.values(parts)) {
      o.count = n
      if (n) o.instanceMatrix.needsUpdate = true
    }
  }
}
