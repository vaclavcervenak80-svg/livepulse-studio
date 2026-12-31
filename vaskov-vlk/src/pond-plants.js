import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height, seedRandom } from './sim.js'
import { winterLight } from './atmosphere.js'
import { waterLift } from './pond-water.js'
const { sin, cos, PI, abs, min, max } = Math

const tone = (hex) => new T.Color(hex)
// Every part carries the same attributes so a plant can merge into one draw.
function paint(geo, color) {
  geo.deleteAttribute('uv')
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    c = new T.Color(),
    out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++)
    color(c, p.getX(i), p.getY(i), p.getZ(i), n.getY(i)).toArray(out, i * 3)
  geo.setAttribute('color', new T.BufferAttribute(out, 3))
  return geo
}

const root = tone(0x3d4424),
  leaf = tone(0x89834b),
  straw = tone(0xd2b677),
  velvet = tone(0x432512)
// Rooted at zero and one unit tall: the shared breeze bends it by height.
function reeds() {
  const random = seedRandom(8812),
    parts = [],
    position = [],
    index = []
  for (let b = 0; b < 19; b++) {
    const a = random() * PI * 2,
      r = 0.17 * Math.sqrt(random()),
      face = random() * PI,
      tall = 0.5 + random() * 0.46,
      lean = 0.04 + random() * 0.21,
      wide = 0.009 + random() * 0.007
    const start = position.length / 3
    for (let k = 0; k <= 4; k++) {
      const t = k / 4,
        out = r + lean * t * t,
        y = tall * (t - (lean * t ** 3) / 2),
        w = wide * (1 - t ** 2 * 0.96)
      for (const s of [-1, 1])
        position.push(
          cos(a) * out + cos(face) * w * s,
          y,
          sin(a) * out + sin(face) * w * s,
        )
      if (k) {
        const i = start + k * 2
        index.push(i - 2, i - 1, i, i, i - 1, i + 1)
      }
    }
  }
  const blades = new T.BufferGeometry()
  blades.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  blades.setIndex(index)
  blades.computeVertexNormals()
  parts.push(
    paint(blades, (c, x, y) =>
      y < 0.35
        ? c.copy(root).lerp(leaf, y / 0.35)
        : c.copy(leaf).lerp(straw, min(1, (y - 0.35) / 0.5)),
    ),
  )
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + random(),
      r = 0.05 + random() * 0.1,
      tall = 0.79 + random() * 0.16
    const place = (geo, y) =>
      geo
        .translate(0, y, 0)
        .rotateZ(0.05 * cos(a))
        .rotateX(0.05 * sin(a))
        .translate(cos(a) * r, 0, sin(a) * r)
    parts.push(
      paint(
        place(new T.CylinderGeometry(0.003, 0.006, tall, 4, 3, true), tall / 2),
        (c, x, y) => c.copy(root).lerp(straw, y),
      ),
      paint(
        place(new T.CapsuleGeometry(0.0165, 0.095, 3, 7), tall - 0.09),
        (c, x, y) =>
          c.copy(velvet).multiplyScalar(0.8 + 0.4 * abs(sin(y * 90))),
      ),
    )
  }
  return mergeGeometries(parts)
}
function pads() {
  const position = [0, 0, 0],
    index = [],
    n = 22
  for (let ring = 0; ring < 2; ring++)
    for (let i = 0; i <= n; i++) {
      const a = 0.17 + (i / n) * (PI * 2 - 0.34),
        r = ring ? 1 + 0.025 * sin(i * 2.4) : 0.55
      position.push(cos(a) * r, ring ? 0.045 : 0.006, sin(a) * r)
      if (i < n) {
        const k = 1 + i,
          o = k + n + 1
        if (!ring) index.push(0, k + 1, k, k, k + 1, o, o, k + 1, o + 1)
      }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const rib = tone(0x8a9a4e),
    green = tone(0x36511f),
    rust = tone(0x6c4b25)
  return paint(geo, (c, x, y, z) => {
    const r = Math.hypot(x, z)
    return c.copy(rib).lerp(r > 0.8 ? rust : green, r > 0.8 ? 0.72 : r * 1.6)
  })
}
const snow = tone(0xdfe9ee)
function stones() {
  const geo = new T.SphereGeometry(1, 13, 9),
    p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const k = 1 + 0.12 * sin(x * 4.3 + z * 2) * cos(y * 3.7) + 0.06 * sin(z * 8)
    p.setXYZ(i, x * k, max(y * k, -0.6) * 0.62, z * k)
  }
  geo.computeVertexNormals()
  const wet = tone(0x252a29),
    dry = tone(0x777a74)
  return paint(geo, (c, x, y, z, up) => {
    c.copy(wet).lerp(dry, min(1, max(0, y + 0.42) * 1.5))
    return up > 0.83 ? c.lerp(snow, 0.85) : c
  })
}
function driftwood() {
  const parts = []
  const wood = (geo) => {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) + 0.018 * sin(p.getX(i) * 9 + p.getZ(i) * 21))
    geo.computeVertexNormals()
    const bark = tone(0x4b3829),
      pale = tone(0x8d7b63),
      moss = tone(0x5c6b2d)
    return paint(geo, (c, x, y, z, up) => {
      c.copy(bark).lerp(pale, 0.5 + 0.5 * sin(x * 3 + z * 43 + y * 31))
      if (up > 0.45) c.lerp(sin(x * 5.1) > 0.1 ? snow : moss, 0.8)
      return c
    })
  }
  parts.push(
    wood(new T.CylinderGeometry(0.115, 0.175, 2.5, 12, 14).rotateZ(PI / 2)),
    wood(
      new T.CylinderGeometry(0.018, 0.055, 0.58, 7, 4)
        .translate(0, 0.29, 0)
        .rotateX(0.7)
        .translate(0.52, 0.06, 0.02),
    ),
    wood(
      new T.CylinderGeometry(0.014, 0.04, 0.42, 7, 4)
        .translate(0, 0.21, 0)
        .rotateX(-0.9)
        .rotateY(0.4)
        .translate(-0.3, 0.05, 0),
    ),
  )
  return mergeGeometries(parts)
}

// Snow caps are painted near white, which nothing else is. Let desert heat
// turn them to dust using the climate shared by winterLight.
function thaw(m) {
  m.customProgramCacheKey = () => 'pond-thaw'
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.21,.12),outback*smoothstep(.36,.55,vColor.b));`,
    )
  }
  return m
}

export function plantKit() {
  const material = (options, foliage) =>
    winterLight(
      thaw(new T.MeshStandardMaterial({ vertexColors: true, ...options })),
      foliage,
    )
  const kit = {
    reeds: [reeds(), material({ roughness: 0.86, side: T.DoubleSide }, true)],
    pads: [pads(), material({ roughness: 0.38, side: T.DoubleSide })],
    stones: [stones(), material({ roughness: 0.72 })],
    log: [driftwood(), material({ roughness: 0.9 })],
  }
  return (parent, pond) => plant(kit, parent, pond)
}
function plant(kit, parent, { x, z, radius }) {
  const random = seedRandom(
      (Math.imul(Math.round(x * 10), 73856093) ^
        Math.imul(Math.round(z * 10), 19349663)) >>>
        0,
    ),
    dummy = new T.Object3D(),
    shade = new T.Color(),
    made = []
  for (let i = 0; i < 4; i++) random()
  const scatter = (name, count, place) => {
    const o = new T.InstancedMesh(...kit[name], count)
    for (let i = 0; i < count; i++) {
      dummy.rotation.set(0, random() * PI * 2, 0)
      shade.setScalar(0.8 + random() * 0.34)
      const [a, r, lift] = place(i)
      const px = cos(a) * r * radius,
        pz = sin(a) * r * radius
      dummy.position.set(px, height(x + px, z + pz) + lift, pz)
      dummy.updateMatrix()
      o.setMatrixAt(i, dummy.matrix)
      o.setColorAt(i, shade)
    }
    o.computeBoundingSphere()
    o.castShadow = name !== 'pads'
    o.receiveShadow = true
    o.name = name
    parent.add(o)
    made.push(o)
  }
  // Reeds gather in a few stands and leave open water to drink from.
  const first = random() * PI * 2
  const stands = [0, 1.25, 2.5, 3.9].map((a) => first + a + random() * 0.4)
  scatter('reeds', Math.round(min(46, 13 + radius * 3)), (i) => {
    const tall = 0.95 + random() * 0.85
    dummy.scale.set(tall * 1.1, tall, tall * 1.1)
    dummy.rotation.x = (random() - 0.5) * 0.12
    const spread = (random() + random() - 1) * 0.42
    return [stands[i % 4] + spread, 0.85 + random() * 0.17, -0.03]
  })
  scatter('pads', Math.round(min(30, 6 + radius * 2)), (i) => {
    const s = 0.12 + random() * 0.17
    dummy.scale.set(s, s, s)
    shade.multiply(leafTint.setRGB(1, 0.86 + random() * 0.2, 0.85))
    return [
      stands[(i % 2) * 2] + (random() - 0.5) * 1.1,
      0.5 + random() * 0.27,
      waterLift + 0.008,
    ]
  })
  scatter('stones', Math.round(min(24, 8 + radius * 1.4)), () => {
    const s = 0.09 + random() ** 3 * 0.34
    dummy.scale.set(s * (0.8 + random() * 0.6), s, s)
    return [random() * PI * 2, 0.92 + random() * 0.13, s * 0.2]
  })
  const log = new T.Mesh(...kit.log),
    a = first + 5.15,
    lx = cos(a) * radius * 0.87,
    lz = sin(a) * radius * 0.87
  log.position.set(lx, height(x + lx, z + lz) + 0.12, lz)
  log.rotation.set(0, -a + 0.45, 0.055)
  log.scale.setScalar(min(1, radius / 5))
  log.castShadow = log.receiveShadow = true
  log.name = 'log'
  parent.add(log)
  return () => made.forEach((o) => o.dispose())
}
const leafTint = new T.Color()
