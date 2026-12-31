// Leg-hold traps, carved boomerangs and thrown stones. Every prop shares its
// geometry and materials, with colour baked into the vertices.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height } from './sim.js'
import { winterLight } from './atmosphere.js'
import { blend, noise, ramp, rgb } from './wildlife/sculpt.js'

const { sin, cos, PI, abs, exp, atan, hypot, max } = Math
const standard = (o) =>
  winterLight(new T.MeshStandardMaterial({ vertexColors: true, ...o }))
let iron, wood, stone
const metal = () => (iron ||= standard({ roughness: 0.46, metalness: 0.42 }))

function paint(g, shade) {
  if (g.index) g = g.toNonIndexed()
  const p = g.attributes.position,
    n = g.attributes.normal,
    c = []
  for (let i = 0; i < p.count; i++)
    c.push(...shade(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.deleteAttribute('uv')
  return g
}
const steel = rgb(0x5b5a58),
  worn = rgb(0xa9a7a0),
  rust = rgb(0x6f351a),
  soil = rgb(0x3a2c22),
  snow = rgb(0xd5dde3)
const rusty =
  (bright = 0) =>
  (x, y, z) => {
    const m = noise(x * 42, y * 42, z * 42),
      f = noise(x * 170 + 9, y * 170, z * 170)
    return blend(
      blend(steel, worn, bright + f * 0.25),
      rust,
      ramp(0.42, 0.72, m) * (1 - bright * 0.7),
    )
  }

const R = 0.185
let trapParts
function trapGeometry() {
  if (trapParts) return trapParts
  const parts = []
  const add = (g, shade = rusty()) => parts.push(paint(g, shade))
  const bar = (x, y, z, w, h, d, turn = 0) =>
    new T.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z)
  // Riveted cross frame, hinge posts and the baited pan with its trigger dog.
  add(bar(0, 0.014, 0, R * 2 + 0.07, 0.009, 0.034))
  add(bar(0, 0.012, 0, 0.03, 0.008, R * 1.65))
  for (const s of [-1, 1]) {
    add(bar(s * (R + 0.012), 0.034, 0, 0.012, 0.048, 0.036))
    add(
      new T.CylinderGeometry(0.0085, 0.0085, 0.06, 12)
        .rotateX(PI / 2)
        .translate(s * (R + 0.003), 0.038, 0),
      rusty(0.5),
    )
    add(
      new T.SphereGeometry(0.0085, 10, 6, 0, PI * 2, 0, PI / 2).translate(
        s * 0.1,
        0.0185,
        0,
      ),
      rusty(0.3),
    )
    // Coil springs hug both hinges and drive the jaws.
    for (const z of [-1, 1]) {
      const helix = Array.from({ length: 73 }, (_, i) => {
        const a = (i / 72) * PI * 2 * 5
        return new T.Vector3(
          s * (R - 0.028) + cos(a) * 0.0165,
          0.037 + sin(a) * 0.0165,
          z * (0.026 + (i / 72) * 0.046),
        )
      })
      add(
        new T.TubeGeometry(new T.CatmullRomCurve3(helix), 100, 0.0034, 6),
        rusty(0.35),
      )
    }
  }
  add(
    new T.CylinderGeometry(0.052, 0.048, 0.006, 28).translate(0, 0.036, 0),
    rusty(0.42),
  )
  add(new T.CylinderGeometry(0.009, 0.012, 0.02, 10).translate(0, 0.024, 0))
  add(bar(0.012, 0.045, 0.085, 0.011, 0.005, 0.12, 0.08), rusty(0.3))
  // Interlocked chain sagging to a driven stake.
  const link = (at, along, flip) => {
    const g = new T.TorusGeometry(0.0125, 0.0036, 6, 14).scale(1.55, 1, 1)
    if (flip) g.rotateX(PI / 2)
    return g.rotateY(-along).translate(...at)
  }
  for (let i = 0; i < 16; i++) {
    const u = i / 15,
      a = 0.6 + 0.35 * sin(u * 5)
    add(
      link(
        [
          R + 0.03 + u * 0.3,
          0.015 + 0.004 * sin(i * 2),
          0.02 + u * 0.17 + 0.035 * sin(u * 6),
        ],
        a * 0.8,
        i % 2,
      ),
      rusty(0.12),
    )
  }
  const sx = R + 0.345,
    sz = 0.19
  add(
    new T.CylinderGeometry(0.0115, 0.0085, 0.11, 10).translate(sx, 0.03, sz),
    rusty(0.1),
  )
  add(
    new T.CylinderGeometry(0.02, 0.018, 0.013, 14).translate(sx, 0.088, sz),
    rusty(0.5),
  )
  add(
    new T.TorusGeometry(0.021, 0.0045, 7, 18)
      .rotateX(PI / 2.3)
      .translate(sx, 0.05, sz),
  )
  // Scuffed earth and kicked snow give it away to a careful eye.
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4,
      r = 0.215 + 0.13 * noise(i * 3.1, 0, 0),
      size = 0.008 + 0.021 * noise(i * 1.7, 4, 0) ** 2,
      clod = new T.IcosahedronGeometry(size, 1),
      p = clod.attributes.position
    for (let j = 0; j < p.count; j++) {
      const k =
        0.6 +
        0.8 * noise(p.getX(j) * 75 + i, p.getY(j) * 75, p.getZ(j) * 75 + i)
      p.setXYZ(j, p.getX(j) * k * 1.4, p.getY(j) * k * 0.7, p.getZ(j) * k)
    }
    clod.computeVertexNormals()
    add(clod.rotateY(a).translate(cos(a) * r, -0.008, sin(a) * r), (x, y, z) =>
      i % 3 ? snow : blend(soil, rust, noise(x * 60, y * 60, z * 60) * 0.4),
    )
  }
  // One half-hoop jaw standing upright with its teeth facing -z.
  const jaw = [
    paint(
      new T.TorusGeometry(R, 0.0105, 8, 40, PI).scale(1, 1, 1.25),
      rusty(0.2),
    ),
  ]
  for (let i = 0; i < 9; i++) {
    const a = PI * (0.12 + (0.76 * i) / 8)
    jaw.push(
      paint(
        new T.ConeGeometry(0.0105, 0.036, 7)
          .rotateX(-PI / 2)
          .translate(cos(a) * R, sin(a) * R, -0.021),
        rusty(0.85),
      ),
    )
  }
  return (trapParts = {
    base: mergeGeometries(parts),
    jaw: mergeGeometries(jaw),
  })
}

let glow
function scentMaterials() {
  if (glow) return glow
  const make = (color) => ({
    // Drawn over the snow and scrub so nothing hides a live trap.
    ghost: new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
    haze: new T.ShaderMaterial({
      uniforms: { tint: { value: new T.Color(color) }, time: { value: 0 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 tint;uniform float time;varying vec2 vUv;
void main(){
  // Curling ribbons of scent thin out as they climb.
  float curl=.5+.5*sin(vUv.x*25.13+sin(vUv.y*7.-time*2.1)*1.7);
  float rise=.55+.45*sin(vUv.y*16.-time*4.);
  float a=pow(1.-vUv.y,1.7)*mix(.25,1.,curl*rise)*.62;
  gl_FragColor=vec4(tint,a);
  #include <colorspace_fragment>
}`,
    }),
  })
  return (glow = { live: make(0xff4212), spent: make(0x6b7f8c) })
}
let hoop, plume
const OPEN = PI / 2 - 0.13
export function trap() {
  const { base, jaw } = trapGeometry(),
    looks = scentMaterials()
  const root = new T.Group()
  root.name = 'trap'
  const solid = (g, parent) => {
    const o = new T.Mesh(g, metal())
    o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  solid(base, root)
  const scent = new T.Group()
  scent.name = 'trap-scent'
  root.add(scent)
  const over = (g, order = 30) => {
    const o = new T.Mesh(g, looks.live.ghost)
    o.renderOrder = order
    scent.add(o)
    return o
  }
  const jaws = [1, -1].map((s) => {
    const pivot = new T.Group(),
      shine = over(jaw)
    pivot.name = s > 0 ? 'jawA' : 'jawB'
    pivot.position.y = 0.04
    if (s < 0) pivot.rotation.y = PI
    // YXZ applies the half turn first, so both jaws open on the same angle.
    pivot.rotation.order = shine.rotation.order = 'YXZ'
    shine.position.copy(pivot.position)
    shine.rotation.y = pivot.rotation.y
    solid(jaw, pivot)
    root.add(pivot)
    return { pivot, shine }
  })
  hoop ||= new T.RingGeometry(0.37, 0.4, 64).rotateX(-PI / 2)
  plume ||= new T.CylinderGeometry(0.46, 0.34, 1.35, 40, 1, true).translate(
    0,
    0.69,
    0,
  )
  const ring = over(hoop),
    wave = over(hoop),
    haze = over(plume, 31)
  ring.position.y = wave.position.y = 0.03
  let open, rattle
  root.begin = (t) => {
    open = t.armed && !t.triggered ? 1 : 0
    rattle = 9
  }
  root.pose = (t, dt, g, time) => {
    const live = !!t.armed && !t.triggered
    if (!live && open > 0.5 && rattle > 1) rattle = 0
    rattle += dt
    if (live) rattle = 9
    open += ((live ? 1 : 0) - open) * (1 - exp(-dt * (live ? 5 : 48)))
    const shake = rattle < 1 ? exp(-rattle * 8) * sin(rattle * 62) : 0
    const angle = open * OPEN + (1 - open) * (0.075 + 0.09 * max(0, shake))
    root.position.set(
      t.x,
      height(t.x, t.z) + 0.02 + 0.05 * abs(shake) * (rattle < 1 ? 1 : 0),
      t.z,
    )
    root.rotation.set(
      atan((height(t.x, t.z - 0.25) - height(t.x, t.z + 0.25)) * 2),
      0,
      atan((height(t.x + 0.25, t.z) - height(t.x - 0.25, t.z)) * 2) +
        shake * 0.12,
    )
    for (const { pivot, shine } of jaws)
      pivot.rotation.x = shine.rotation.x = angle
    scent.visible = !!g.scent
    if (!g.scent) return
    const look = live ? looks.live : looks.spent
    for (const o of scent.children)
      o.material = o === haze ? look.haze : look.ghost
    look.ghost.opacity = live ? 0.62 + 0.3 * sin(time * 5) : 0.3
    look.haze.uniforms.time.value = time
    haze.scale.y = live ? 1 : 0.4
    const u = (time * 0.7) % 1
    wave.visible = live
    wave.scale.setScalar(0.45 + u * 1.35)
  }
  return root
}

let wing
function boomerangGeometry() {
  if (wing) return wing
  // Two swept wings meet at a broad elbow; the profile is flat beneath and
  // rounded on top like a carved hardwood original.
  const curve = new T.CatmullRomCurve3(
    [
      [-0.31, 0, 0.15],
      [-0.2, 0, 0.055],
      [-0.075, 0, -0.045],
      [0, 0, -0.075],
      [0.075, 0, -0.045],
      [0.2, 0, 0.055],
      [0.31, 0, 0.15],
    ].map((p) => new T.Vector3(...p)),
  )
  const rows = 48,
    sides = 14,
    pos = [],
    index = [],
    color = []
  const grainy = rgb(0x8a4d24),
    dark = rgb(0x3a1d10),
    ochre = rgb(0xd39a3a),
    chalk = rgb(0xdccfb4)
  for (let i = 0; i <= rows; i++) {
    const u = i / rows,
      p = curve.getPoint(u),
      t = curve.getTangent(u),
      e = abs(u - 0.5) * 2,
      half = 0.04 * (1 - 0.18 * sin(e * PI)) * Math.sqrt(max(0.004, 1 - e ** 9))
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * PI * 2,
        across = cos(a) * half,
        up = sin(a) > 0 ? sin(a) * 0.0145 : sin(a) * 0.0055
      pos.push(p.x - t.z * across, up * (1 - 0.25 * e), p.z + t.x * across)
      const g = noise(p.x * 16 + 5, across * 230, p.z * 16)
      let c = blend(grainy, dark, 0.2 + 0.5 * g)
      const band = (at, w) => ramp(w, w * 0.6, abs(e - at))
      c = blend(c, ochre, band(0.62, 0.035))
      c = blend(c, chalk, max(band(0.54, 0.014), band(0.7, 0.014)))
      c = blend(c, dark, ramp(0.84, 0.9, e) * 0.9)
      color.push(...c)
    }
  }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides)
      index.push(a, b, a + sides, b, b + sides, a + sides)
    }
  for (const [row, flip] of [
    [0, false],
    [rows * sides, true],
  ])
    for (let j = 1; j < sides - 1; j++)
      index.push(row, row + (flip ? j : j + 1), row + (flip ? j + 1 : j))
  wing = new T.BufferGeometry()
  wing.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  wing.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  wing.setIndex(index)
  wing.computeVertexNormals()
  return wing
}
export function boomerang() {
  wood ||= standard({ roughness: 0.5, side: T.DoubleSide })
  const o = new T.Mesh(boomerangGeometry(), wood)
  o.castShadow = o.receiveShadow = true
  return o
}

let blur
function blurDisc() {
  blur ||= {
    geometry: new T.CircleGeometry(0.35, 48).rotateX(-PI / 2),
    material: new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 p;
void main(){
  // Each wing tip drags a fading smear around the disc.
  float r=length(p)/.35,a=atan(p.y,p.x);
  float sweep=exp(-mod(a-.45,6.28319)*1.6)+exp(-mod(a-2.69,6.28319)*1.6);
  float alpha=smoothstep(.12,.7,r)*(1.-smoothstep(.93,1.,r))*sweep*.38;
  gl_FragColor=vec4(.15,.05,.014,alpha);
  #include <colorspace_fragment>
}`,
    }),
  }
  return new T.Mesh(blur.geometry, blur.material)
}

const stones = []
function rockGeometry(i) {
  if (stones[i]) return stones[i]
  const g = new T.IcosahedronGeometry(1, 4),
    p = g.attributes.position,
    o = i * 11.3
  for (let j = 0; j < p.count; j++) {
    let x = p.getX(j),
      y = p.getY(j),
      z = p.getZ(j)
    // Fracture planes chip flat facets into a weathered cobble.
    let r = 0.88 + 0.26 * noise(x * 1.6 + o, y * 1.6, z * 1.6)
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4 + i,
        h = 1 - (2 * (k + 0.5)) / 7,
        q = Math.sqrt(1 - h * h),
        d = x * cos(a) * q + y * h + z * sin(a) * q
      if (d > 0.1) r = Math.min(r, (0.76 + 0.1 * sin(k * 5 + i)) / d)
    }
    r += 0.035 * (noise(x * 9 + o, y * 9, z * 9) - 0.5)
    p.setXYZ(j, x * r * 0.118, y * r * 0.09, z * r * 0.102)
  }
  // Icosahedra are split per face; weld by position for smooth shoulders.
  const sums = new Map(),
    key = (j) =>
      [p.getX(j), p.getY(j), p.getZ(j)].map((v) => v.toFixed(5)).join()
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let j = 0; j < p.count; j++) {
    const s = sums.get(key(j)) || [0, 0, 0]
    s[0] += n.getX(j)
    s[1] += n.getY(j)
    s[2] += n.getZ(j)
    sums.set(key(j), s)
  }
  for (let j = 0; j < p.count; j++) {
    const s = sums.get(key(j)),
      l = hypot(...s)
    n.setXYZ(j, s[0] / l, s[1] / l, s[2] / l)
  }
  const grey = rgb(0x77777a),
    dark = rgb(0x3f4147),
    lichen = rgb(0x9a9a72)
  return (stones[i] = paint(g, (x, y, z, up) => {
    const m = noise(x * 34 + o, y * 34, z * 34),
      f = noise(x * 190, y * 190, z * 190)
    let c = blend(dark, grey, 0.25 + 0.75 * m).map((v) => v * (0.75 + 0.5 * f))
    c = blend(
      c,
      lichen,
      ramp(0.66, 0.8, noise(x * 26 + 40, y * 26, z * 26)) * 0.7,
    )
    return blend(c, snow, ramp(0.6, 0.9, up + (m - 0.5) * 0.5) * 0.75)
  }))
}

export function projectile(kind) {
  const root = new T.Group(),
    spin = new T.Group()
  root.name = kind
  spin.name = 'spin'
  root.add(spin)
  if (kind === 'Boomerang') {
    spin.add(boomerang(), blurDisc())
    root.pose = (p) => {
      root.position.set(p.x, p.y, p.z)
      // Flies banked, levelling out as it loses speed.
      root.rotation.set(-0.12, -p.yaw, -0.62 * exp(-(p.age || 0) * 0.7), 'YXZ')
      spin.rotation.y = (p.age || 0) * 23
    }
  } else {
    stone ||= standard({ roughness: 0.93 })
    const o = new T.Mesh(rockGeometry(0), stone)
    o.castShadow = o.receiveShadow = true
    spin.add(o)
    root.begin = (p) => {
      o.geometry = rockGeometry(Math.floor(abs(p.x * 7 + p.z * 13)) % 3)
    }
    root.pose = (p) => {
      root.position.set(p.x, p.y, p.z)
      root.rotation.set(0, -p.yaw, 0)
      spin.rotation.set(-(p.age || 0) * 8.5, 0.4, (p.age || 0) * 2.7)
    }
  }
  return root
}
