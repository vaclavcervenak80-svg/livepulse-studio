import { shop } from './trade.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height, seedRandom } from './sim.js'
import { camp } from './survival.js'
const { sin, cos, PI } = Math
const materials = new Map()
function mat(c) {
  if (c.isMaterial) return c
  if (!materials.has(c))
    materials.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.74 }))
  return materials.get(c)
}
const lit = (c) => new T.MeshBasicMaterial({ color: c, toneMapped: false })
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent?.add(g)
  return g
}
function mesh(g, geo, c, x, y, z) {
  const o = new T.Mesh(geo, mat(c))
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = !o.material.isMeshBasicMaterial
  g.add(o)
  return o
}
export const oval = (g, c, x, y, z, a, b, d) =>
  mesh(g, new T.SphereGeometry(1, 20, 13).scale(a, b, d), c, x, y, z)
const box = (g, c, x, y, z, a, b, d, r = 0.035) =>
  mesh(g, new RoundedBoxGeometry(a, b, d, 2, r), c, x, y, z)
const cylinder = (g, c, x, y, z, r, h, r2 = r) =>
  mesh(g, new T.CylinderGeometry(r, r2, h, 24), c, x, y, z)
function beam(g, c, a, b, r = 0.023) {
  const v = new T.Vector3(...a),
    w = new T.Vector3(...b)
  const o = cylinder(
    g,
    c,
    ...v.clone().lerp(w, 0.5).toArray(),
    r,
    v.distanceTo(w),
  )
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), w.sub(v).normalize())
  return o
}
// Batch fixed details by finish so each prop takes only a few draw calls.
function bake(g) {
  const groups = new Map()
  for (const o of [...g.children]) {
    if (!o.isMesh) continue
    o.updateMatrix()
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    geo.applyMatrix4(o.matrix)
    if (!groups.has(o.material)) groups.set(o.material, [])
    groups.get(o.material).push(geo)
    g.remove(o)
  }
  for (const [m, geos] of groups) mesh(g, mergeGeometries(geos), m, 0, 0, 0)
  return g
}
const iron = 0x252934,
  chassis = 0x36434a,
  glass = new T.MeshStandardMaterial({
    color: 0x294556,
    roughness: 0.16,
    metalness: 0.37,
  }),
  steel = 0x818788,
  red = lit(0xff3517),
  gold = lit(0xffc06a),
  blue = lit(0x85faff)
export function sled() {
  const g = group()
  box(g, iron, 0, 0.23, 0.4, 0.52, 0.42, 1.54, 0.17)
  box(g, chassis, 0, 0.47, 0.16, 0.79, 0.17, 2.01)
  box(g, iron, 0, 0.635, 0.4, 0.47, 0.22, 1.16, 0.1)
  box(g, 0xbd391b, 0, 0.68, -0.66, 0.82, 0.51, 0.91, 0.19).rotation.x = -0.22
  box(g, glass, 0, 1.014, -0.54, 0.66, 0.44, 0.08).rotation.x = 0.51
  beam(g, iron, [-0.39, 1, -0.37], [0.39, 1, -0.37])
  for (const s of [-1, 1]) {
    box(g, iron, s * 0.46, 0.074, -0.89, 0.137, 0.074, 1.13)
    beam(g, iron, [s * 0.46, 0.081, -1.45], [s * 0.46, 0.235, -1.65], 0.051)
    beam(g, steel, [s * 0.45, 0.1, -0.83], [s * 0.21, 0.52, -0.63], 0.055)
    box(g, gold, s * 0.2, 0.727, -1.099, 0.21, 0.11, 0.058)
    box(g, red, s * 0.25, 0.49, 1.18, 0.17, 0.055, 0.04)
  }
  for (let i = 0; i < 13; i++)
    box(g, steel, 0, 0.075, i * 0.106 - 0.2, 0.574, 0.065, 0.064)
  return bake(g)
}
function helicopter(scene) {
  const g = group(scene)
  oval(g, chassis, 0, 0.06, -0.32, 1.31, 1.29, 2.8)
  oval(g, glass, 0, 0.28, -1.6, 1.21, 1.08, 1.67)
  oval(g, iron, 0, 0.96, 0.47, 0.94, 0.67, 1.59)
  beam(g, chassis, [0, 0.35, 1.44], [0, 1.18, 7.6], 0.276)
  box(g, chassis, 0, 1.84, 7.15, 0.17, 2.28, 0.89).rotation.x = 0.47
  box(g, 0xc7a050, 0, 1.41, 6.52, 2.55, 0.1, 0.52)
  oval(g, red, 0, 2.94, 7.55, 0.14, 0.14, 0.14)
  for (const s of [-1, 1]) {
    beam(g, iron, [s * 0.98, -1.56, -2.15], [s * 0.98, -1.56, 1.82], 0.089)
    for (const z of [-1, 0.94])
      beam(g, steel, [s * 0.98, -1.56, z], [s * 0.67, -0.52, z], 0.076)
    box(g, glass, s * 1.236, 0.27, -0.08, 0.08, 1.01, 1.19)
    beam(g, iron, [0, -0.12, -3.28], [s * 0.72, 1.15, -2.2], 0.05)
    oval(g, s < 0 ? red : blue, s * 1.32, 0.06, 0.78, 0.07, 0.08, 0.115)
  }
  cylinder(g, iron, 0, 1.68, 0, 0.13, 1)
  oval(g, gold, 0, -1.13, -1.35, 0.34, 0.18, 0.34)
  const rotor = group(g, 0, 2.13),
    tail = group(g, 0.27, 1.45, 7.43)
  for (let i = 0; i < 2; i++) {
    box(rotor, iron, 0, 0, 0, 0.26, 0.049, 12.7).rotation.y = (i * PI) / 2
    box(tail, iron, 0, 0, 0, 0.046, 0.12, 2.38).rotation.x = (i * PI) / 2
  }
  bake(g)
  return (h, time) => {
    g.visible = !!h
    if (!h) return
    g.position.set(h.x, h.y, h.z)
    g.rotation.y = -h.yaw
    rotor.rotation.y = time * 27
    tail.rotation.x = time * 43
  }
}
function shaft(color, width, length) {
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { c: { value: new T.Color(color) } },
    vertexShader:
      'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 v;uniform vec3 c;void main(){gl_FragColor=vec4(c,.04+.19*pow(v.y,2.)+.09*pow(.5+.5*sin(v.x*138.23),6.));}',
  })
  return new T.Mesh(
    new T.CylinderGeometry(0.72, width, length, 64, 1, true).translate(
      0,
      -length * 0.5,
      0,
    ),
    m,
  )
}
function saucer(scene) {
  const craft = group(scene),
    g = group(craft)
  oval(g, iron, 0, 0, 0, 5.32, 0.84, 5.32)
  cylinder(g, steel, 0, -0.08, 0, 5.3, 0.31, 5.38)
  oval(g, glass, 0, 0.63, 0, 2.58, 1.22, 2.58)
  cylinder(g, blue, 0, -0.824, 0, 1.85, 0.12)
  for (let i = 0; i < 26; i++) {
    const a = (i * PI) / 13
    oval(
      g,
      i % 4 === 0 ? gold : blue,
      5.32 * cos(a),
      -0.09,
      5.32 * sin(a),
      0.17,
      0.093,
      0.17,
    )
  }
  bake(g)
  const ray = shaft(0x52f0ff, 5.65, 13)
  const glow = new T.PointLight(0x33dfff, 95, 15, 1.65)
  craft.add(ray, glow)
  return (u) => {
    craft.visible = !!u
    if (!u) return
    craft.position.set(u.x, u.y, u.z)
    g.rotation.y = u.age * 0.87
    const active = u.age > 1.5 && !u.exit
    ray.visible = glow.visible = active
    ray.rotation.y = u.age * 0.23
    glow.position.y = -11
  }
}
function barbecue(scene) {
  const g = group(scene, camp.x, height(camp.x, camp.z), camp.z)
  const wood = 0x795234,
    edge = 0x583923,
    ember = lit(0xff491b)
  const rand = seedRandom(16)
  for (const s of [-1, 1]) {
    for (const z of [-0.35, 0.35])
      beam(g, iron, [s * 0.49, -0.19, z], [s * 0.36, 0.74, z * 0.8], 0.031)
    beam(g, wood, [s * 1.93, -0.5, -1.2], [s * 1.93, 2.71, -1.2], 0.078)
    box(g, wood, s * 0.86, 0.86, 0, 0.43, 0.067, 0.77)
    const z = s * 1.65
    box(g, wood, 0, 0.35, z, 2.13, 0.19, 0.42)
    for (const x of [-0.78, 0.78]) box(g, edge, x, -0.03, z, 0.22, 0.67, 0.32)
  }
  for (let j = 0; j < 12; j++) {
    const x = (j / 11 - 0.5) * 3.86
    const y = 2.19 + 0.119 * x * x
    if (j)
      beam(
        g,
        iron,
        [x - 0.351, 2.19 + 0.119 * (x - 0.351) ** 2, -1.2],
        [x, y, -1.2],
        0.011,
      )
    oval(g, gold, x, y - 0.07, -1.2, 0.055, 0.085, 0.055)
  }
  cylinder(g, iron, 0, 0.663, 0, 0.672, 0.36, 0.421)
  cylinder(g, ember, 0, 0.819, 0, 0.618, 0.04)
  for (let i = 0; i < 32; i++)
    oval(
      g,
      rand() < 0.36 ? ember : iron,
      (rand() - 0.5) * 0.8,
      0.855,
      (rand() - 0.5) * 0.8,
      0.095,
      0.049,
      0.069,
    )
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.077,
      d = Math.sqrt(0.45 - x * x)
    beam(g, steel, [x, 0.913, -d], [x, 0.913, d], 0.012)
  }
  for (let i = 0; i < 3; i++) {
    const x = i * 0.294 - 0.3
    oval(g, 0x923315, x, 0.956, 0, 0.133, 0.06, 0.206)
    for (const z of [-0.084, 0, 0.084])
      box(g, edge, x, 1.009, z, 0.18, 0.008, 0.027)
  }
  bake(g)
  const fire = new T.PointLight(0xff7928, 14, 6)
  fire.position.y = 1.37
  g.add(fire)
  const sparks = []
  for (let i = 0; i < 25; i++)
    sparks.push(
      oval(
        g,
        i % 3 ? gold : ember,
        rand() - 0.5,
        1,
        rand() - 0.5,
        0.009,
        0.027,
        0.009,
      ),
    )
  const smoke = new T.InstancedMesh(
    new T.SphereGeometry(1, 9, 7),
    new T.MeshBasicMaterial({
      color: 0xc7c7c7,
      transparent: true,
      opacity: 0.076,
      depthWrite: false,
    }),
    14,
  )
  smoke.frustumCulled = false
  g.add(smoke)
  const dummy = new T.Object3D()
  return (t, near) => {
    g.visible = near
    if (!near) return
    fire.intensity = 13 + 2 * sin(17 * t)
    sparks.forEach((o, i) => {
      const f = (t * (0.57 + i * 0.016) + i * 0.632) % 1
      o.position.y = 0.86 + 1.12 * f
      o.scale.setScalar(1 - f)
    })
    for (let i = 0; i < 14; i++) {
      const f = (t * 0.22 + i / 14) % 1
      dummy.position.set(
        f * f * 1.04 + 0.13 * sin(i + t),
        0.97 + f * 2.7,
        0.19 * cos(i * 7 + t),
      )
      dummy.scale.setScalar(0.058 + 0.26 * sin(PI * f))
      dummy.updateMatrix()
      smoke.setMatrixAt(i, dummy.matrix)
    }
    smoke.instanceMatrix.needsUpdate = true
  }
}
export function landmarks(scene) {
  tradingPost(scene)
  const grill = barbecue(scene),
    fly = helicopter(scene),
    visit = saucer(scene)
  return (g) => {
    grill(g.time, Math.hypot(g.wolf.x - camp.x, g.wolf.z - camp.z) < 58)
    fly(g.heli, g.time)
    visit(g.ufo)
  }
}

// A shared bottle model for the hunter's hand and the dropped pickup.
let template
export function flask() {
  if (!template) {
    const g = group()
    const amber = new T.MeshStandardMaterial({
      color: 0xa8490f,
      roughness: 0.14,
      metalness: 0.19,
      emissive: 0x431900,
    })
    box(g, amber, 0, 0, 0, 0.124, 0.198, 0.078, 0.023)
    cylinder(g, amber, 0, 0.127, 0, 0.022, 0.085)
    cylinder(g, amber, 0, 0.097, 0, 0.026, 0.035, 0.056)
    cylinder(g, 0xb99549, 0, 0.169, 0, 0.026, 0.027)
    box(g, 0xf2d598, 0, -0.005, 0, 0.126, 0.105, 0.081, 0.009)
    for (const s of [-1, 1]) {
      box(g, 0x3d2018, 0, -0.002, 0.042 * s, 0.087, 0.052, 0.004, 0.001)
      box(
        g,
        gold,
        0,
        -0.002,
        0.045 * s,
        0.025,
        0.025,
        0.004,
        0.001,
      ).rotation.z = 0.785
    }
    template = bake(g)
  }
  return template.clone()
}
function fin(g, pts, c) {
  const shape = new T.Shape(pts.map(([z, y]) => new T.Vector2(-z, y)))
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 3,
  }).rotateY(PI / 2)
  return mesh(g, geo, c, -0.018, 0, 0)
}
function shark(parent) {
  const root = group(parent),
    hull = group(root),
    jaw = group(hull, 0, -0.09, -0.68),
    tail = group(hull, 0, 0, 0.94)
  const top = 0x364f65,
    pale = 0xc4d1cf
  // Unequal cross sections leave a flat shelf for the mouth under the snout.
  const rings = [
    [-1.56, 0.025, 0.062, 0.048],
    [-1.48, 0.17, 0.085, 0.096],
    [-1.28, 0.297, 0.118, 0.134],
    [-1, 0.376, 0.144, 0.169],
    [-0.74, 0.406, 0.083, 0.263],
    [-0.47, 0.421, 0, 0.387],
    [0, 0.424, 0, 0.397],
    [0.46, 0.337, 0.002, 0.313],
    [0.93, 0.195, 0, 0.202],
    [1.35, 0.074, 0.01, 0.102],
    [1.58, 0.041, 0.024, 0.051],
  ]
  const p = [],
    colors = [],
    ix = []
  for (const [j, [z, r, y, h]] of rings.entries()) {
    for (let i = 0; i < 32; i++) {
      const a = (PI * i) / 16
      p.push(sin(a) * r, y + h * cos(a), z)
      const col = new T.Color(top).lerp(
        new T.Color(pale),
        T.MathUtils.smoothstep(-cos(a), 0.19, 0.53),
      )
      colors.push(...col.toArray())
      if (j) {
        const k = j * 32 + i,
          n = j * 32 + ((i + 1) % 32)
        ix.push(k - 32, k, n, n, n - 32, k - 32)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(ix)
  geo.computeVertexNormals()
  mesh(
    hull,
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.29,
      side: T.DoubleSide,
    }),
    0,
    0,
    0,
  )
  fin(
    hull,
    [
      [-0.29, 0.33],
      [-0.124, 0.59],
      [0.19, 1.04],
      [0.274, 1.061],
      [0.208, 0.762],
      [0.274, 0.495],
      [0.438, 0.277],
    ],
    top,
  )
  fin(
    tail,
    [
      [0.348, 0.006],
      [0.98, 0.737],
      [0.869, 0.33],
      [0.698, 0.042],
      [0.886, -0.421],
      [0.64, -0.308],
    ],
    top,
  )
  oval(hull, 0x35141a, 0, -0.045, -1.063, 0.292, 0.073, 0.392)
  oval(jaw, pale, 0, -0.047, -0.352, 0.308, 0.096, 0.409)
  oval(jaw, 0x54202c, 0, 0.022, -0.363, 0.265, 0.052, 0.37)
  for (const s of [-1, 1]) {
    const wing = oval(hull, top, s * 0.62, -0.081, -0.267, 0.59, 0.044, 0.189)
    wing.rotation.set(0, -s * 0.53, -s * 0.29)
    oval(hull, 0x0b1118, s * 0.326, 0.135, -1.177, 0.047, 0.051, 0.057)
    oval(hull, 0xffffff, s * 0.353, 0.153, -1.212, 0.012, 0.011, 0.012)
    for (let i = 0; i < 4; i++)
      oval(
        hull,
        0x192a36,
        s * (0.404 + i * 0.004),
        0.02,
        -0.7 + i * 0.079,
        0.013,
        0.126,
        0.012,
      ).rotation.x = -0.14
    for (let i = 0; i < 10; i++) {
      const x = s * 0.267 * sin(0.08 + i * 0.15),
        z = -0.357 - 0.363 * cos(0.08 + i * 0.15)
      cylinder(hull, 0xfffee1, x, -0.079, z - 0.68, 0.029, 0.104, 0.002)
      cylinder(jaw, 0xfffee1, x, 0.078, z, 0.002, 0.083, 0.023)
    }
  }
  bake(hull)
  bake(jaw)
  bake(tail)
  root.swim = (t, open) => {
    jaw.rotation.x = -0.08 - open * 0.55
    tail.rotation.y = 0.41 * sin(t * 11)
    hull.rotation.z = 0.073 * sin(t * 4)
    hull.rotation.y = 0.056 * cos(t * 8)
  }
  return root
}
export function encounters(scene) {
  const bones = []
  const ivory = new T.MeshStandardMaterial({
    color: 0xffedc8,
    emissive: 0x614321,
  })
  function token() {
    const b = group(scene)
    cylinder(b, ivory, 0, 0, 0, 0.031, 0.25)
    for (const s of [-1, 1])
      for (const side of [-1, 1])
        oval(b, ivory, side * 0.031, s * 0.125, 0, 0.043, 0.05, 0.04)
    return bake(b)
  }
  const pack = [shark(scene), shark(scene)],
    drops = []
  const snow = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    mat(0xe4f3ff),
    140,
  )
  snow.frustumCulled = false
  scene.add(snow)
  const temp = new T.Object3D()
  return (g) => {
    const t = g.time
    let n = 0
    for (const a of g.actors) {
      if (
        !a.hunter ||
        !a.dead ||
        a.eaten ||
        (!a.looted && t - a.downAt < 0.85) ||
        Math.hypot(g.wolf.x - a.x, g.wolf.z - a.z) > 22
      )
        continue
      const u = a.looted ? Math.min(1, (t - a.lootedAt) / 0.32) : 0
      if (u >= 1) continue
      const b = (bones[n] ||= token())
      n++
      b.visible = true
      b.scale.setScalar(1 - u)
      b.position.set(
        a.x + (g.wolf.x - a.x) * u,
        height(a.x, a.z) + 0.67 + 0.05 * sin(t * 3) + 0.3 * sin(u * PI),
        a.z + (g.wolf.z - a.z) * u,
      )
      b.rotation.set(0, -g.wolf.yaw, 0.88 + 0.14 * sin(t * 2), 'YXZ')
    }
    for (; n < bones.length; n++) bones[n].visible = false
    snow.count = 0
    pack.forEach((obj, i) => {
      const s = g.sharks[i]
      obj.visible = !!s
      if (!s) return
      const leap = s.phase === 'breach' ? sin(PI * minOne(s.age / 0.84)) : 0
      const lift =
        s.phase === 'dive'
          ? -sin(PI * minOne(s.age / 1.25)) * 0.81
          : leap * 1.09
      const y = height(s.x, s.z)
      obj.position.set(s.x, y - 0.36 + lift + 0.025 * sin(t * 11), s.z)
      obj.rotation.set(leap * 0.57 * cos((s.age * PI) / 0.84), -s.yaw, 0, 'YXZ')
      obj.swim(t, leap)
      for (let j = 0; j < 64; j++) {
        const u = (t * 2.6 + j * 0.618) % 1,
          side = j % 2 ? 1 : -1,
          r = side * (0.13 + u * (0.49 + leap * 0.9)),
          z = 1.67 * u
        const x = s.x + cos(s.yaw) * r - sin(s.yaw) * z,
          zz = s.z + sin(s.yaw) * r + cos(s.yaw) * z
        temp.position.set(
          x,
          height(x, zz) + u * (1 - u) * (0.36 + leap * 3 + sin(j) * 0.29),
          zz,
        )
        temp.scale.setScalar((1 - u) * (0.066 + 0.04 * cos(33 * j)))
        temp.updateMatrix()
        snow.setMatrixAt(snow.count++, temp.matrix)
      }
    })
    snow.instanceMatrix.needsUpdate = true
    while (drops.length < g.bottles.length) {
      const o = group(scene)
      o.add(flask())
      const ring = new T.Mesh(new T.TorusGeometry(0.24, 0.012, 6, 32), gold)
      ring.rotation.x = PI * 0.5
      o.add(ring)
      drops.push(o)
    }
    drops.forEach((o, i) => {
      const b = g.bottles[i]
      o.visible = !!b
      if (!b) return
      const u = minOne((t - b.time) / 0.55)
      o.position.set(
        b.fromX + (b.x - b.fromX) * u,
        height(b.x, b.z) + 0.054 + (1 - u) * 1.1 + 1.38 * u * (1 - u),
        b.fromZ + (b.z - b.fromZ) * u,
      )
      const bottle = o.children[0]
      bottle.rotation.set(0, 0.9 + u * PI, (1 - u) * PI * 2 + 0.17)
      bottle.position.y = 0.167 + 0.036 * sin(t * 4)
      bottle.scale.setScalar(1.46)
      o.children[1].visible = u === 1
    })
  }
}
const minOne = (n) => Math.min(1, n)

// A snow-capped trading stall with a walk-up counter facing the glade.
function tradingPost(scene) {
  const x = shop.x,
    z = shop.z - 1.6
  const g = group(scene, x, height(x, z), z)
  const pine = 0x6e3921,
    trim = 0x402a23,
    moss = 0x133f40,
    snow = 0xe0effa
  for (let i = 0; i < 13; i++) {
    beam(
      g,
      i % 2 ? pine : 0x824b2a,
      [-1.92, i * 0.18 - 0.5, -1],
      [1.92, i * 0.18 - 0.5, -1],
      0.106,
    )
  }
  for (const s of [-1, 1]) {
    for (const depth of [-0.92, 0.96])
      cylinder(g, trim, s * 1.74, 0.89, depth, 0.136, 3.02)
    for (let i = 0; i < 7; i++)
      beam(
        g,
        pine,
        [s * 1.72, i * 0.18 - 0.4, -1],
        [s * 1.72, i * 0.18 - 0.4, 1],
        0.105,
      )
    const pitch = -s * 0.36
    box(g, trim, s * 1.04, 2.52, 0, 2.31, 0.17, 2.95).rotation.z = pitch
    box(g, snow, s * 1.04, 2.64, 0, 2.36, 0.15, 3.04, 0.068).rotation.z = pitch
    for (let j = 0; j < 4; j++)
      oval(
        g,
        snow,
        s * (j + 0.3) * 0.56,
        2.94 - j * 0.2,
        1.45,
        0.35,
        0.125,
        0.15,
      )
    beam(g, iron, [s * 1.49, 2.18, 1], [s * 1.49, 1.69, 1], 0.022)
    cylinder(g, gold, s * 1.49, 1.55, 1, 0.104, 0.29)
    for (const y of [1.4, 1.7]) cylinder(g, iron, s * 1.49, y, 1, 0.143, 0.064)
    for (const y of [1.1, 1.58]) {
      box(g, pine, s * 0.89, y, -0.78, 1.65, 0.075, 0.43)
      for (let i = 0; i < 3; i++)
        box(
          g,
          [0xb9301a, moss, 0xb68444][i],
          s * (0.42 + i * 0.42),
          y + 0.14,
          -0.78,
          0.39,
          0.21,
          0.37,
          0.05,
        )
    }
  }
  box(g, moss, 0, 0.07, 1, 3.46, 1.42, 0.22)
  for (let i = -6; i <= 6; i++)
    box(g, pine, i * 0.26, 0.17, 1.13, 0.236, 1.08, 0.052)
  box(g, trim, 0, 0.8, 1, 3.87, 0.14, 0.64)
  box(g, snow, 0, 0.88, 1.22, 3.8, 0.066, 0.18)
  box(g, trim, 0, 2.27, 1.33, 2.7, 0.69, 0.16)
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 174
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#113739'
  ctx.fillRect(0, 0, 768, 174)
  ctx.strokeStyle = '#ddb466'
  ctx.lineWidth = 6
  ctx.strokeRect(7, 7, 754, 160)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff2c8'
  ctx.font = 'bold 94px Georgia'
  ctx.fillText('WOLF SHOP', 384, 119)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  mesh(
    g,
    new T.PlaneGeometry(2.58, 0.59),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
    0,
    2.27,
    1.42,
  )
  // A wool cap and a ranger hat on the counter.
  oval(g, 0xbd311b, -0.95, 1.035, 1, 0.228, 0.21, 0.226)
  cylinder(g, 0x9d2110, -0.95, 0.944, 1, 0.24, 0.095)
  oval(g, snow, -0.95, 1.256, 1, 0.073, 0.073, 0.073)
  cylinder(g, 0xac753f, 0.9, 0.916, 1, 0.34, 0.045)
  cylinder(g, 0xab784e, 0.9, 1.038, 1, 0.185, 0.213, 0.233)
  cylinder(g, trim, 0.9, 0.975, 1, 0.23, 0.055)
  for (let i = -6; i <= 6; i++)
    oval(
      g,
      gold,
      i * 0.28,
      1.97 - 0.18 * Math.cos(i * 0.23),
      1.14,
      0.033,
      0.045,
      0.033,
    )
  bake(g)
}
