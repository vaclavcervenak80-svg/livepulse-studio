import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height, seedRandom } from '../sim.js'
import { winterLight } from '../atmosphere.js'
import { blend, lerp, noise, ramp, rgb } from '../wildlife/sculpt.js'

const { sin, cos, abs, max, min, PI, hypot, sign, round } = Math
const reach = 95
const rock = rgb(0x73716c),
  deep = rgb(0x3f3b38),
  warm = rgb(0x8a7258),
  snow = rgb(0xe6f0f7),
  earth = rgb(0x5d4b3b),
  moss = rgb(0x55603c),
  ochre = rgb(0x8f3a1c),
  soot = rgb(0x1b1715),
  timber = rgb(0x54361f),
  iron = rgb(0x2c3034),
  ice = rgb(0xb5dcec),
  bone = rgb(0xcfc3a4)

// One continuous sheet runs from the back wall, out along the tunnel, around
// the mouth and back over the hill. Rows are [z, half width, height, power].
const inner = []
for (let i = 0; i <= 16; i++) {
  const t = max(0.006, i / 16)
  inner.push([-6.75 + 0.55 * t ** 7, 3.52 * t, 4.32 * t, lerp(2, 4.6, t)])
}
const face = inner.length
for (let i = 1; i <= 22; i++)
  inner.push([-6.2 + (i * 6.3) / 22, 3.55, 4.35, 4.6])
const hill = [
  [0.45, 3.6, 4.4, 4.4],
  [0.72, 3.72, 4.5, 4.2],
  [0.92, 3.95, 4.7, 3.8],
  [0.96, 4.25, 4.98, 3.4],
  [0.86, 4.6, 5.3, 3.1],
  [0.6, 4.85, 5.5, 2.9],
  [0.2, 5.0, 5.6, 2.7],
  [-0.4, 5.15, 5.75, 2.6],
  [-1.1, 5.3, 5.85, 2.5],
  [-1.9, 5.42, 5.9, 2.45],
  [-2.8, 5.45, 5.86, 2.4],
  [-3.7, 5.4, 5.72, 2.35],
  [-4.6, 5.25, 5.45, 2.3],
  [-5.5, 5.0, 5.05, 2.2],
  [-6.4, 4.6, 4.5, 2.15],
  [-7.2, 4.0, 3.75, 2.1],
  [-7.9, 3.2, 2.8, 2],
  [-8.5, 2.1, 1.65, 2],
  [-8.85, 0.02, 0.02, 2],
]
// Extra rows between the authored profiles carry the finer rock relief.
const outer = hill.flatMap((row, i) =>
  i ? [row.map((v, k) => (v + hill[i - 1][k]) / 2), row] : [row],
)
const rows = [...inner, ...outer]
const cols = 72
const profile = ([z, w, h, p], a) => {
  const c = cos(a),
    s = sin(a)
  return [sign(c) * w * abs(c) ** (2 / p), h * max(0, s) ** (2 / p), z]
}
const ridge = (x, y, z) => 1 - abs(noise(x, y, z) * 2 - 1)
// Tunnel displacement only pushes away from the walkway.
const hollow = (x, y, z) =>
  0.2 * noise(x * 0.9 + 3, y * 0.9, z * 0.9) +
  0.14 * ridge(x * 2.1, y * 2.6, z * 2.1)
function surface(row, a, i) {
  const [x, y, z] = profile(row, a)
  const l = hypot(x, y - 1) || 1
  if (i < inner.length) {
    const d = hollow(x, y, z)
    const back = i < face - 2 ? 1 : 0
    return [x + (x / l) * d, y + (max(0, y - 1) / l) * d, z - back * d * 1.3]
  }
  // Strata, broad bulges and separate stones around the mouth.
  const lip = ramp(0.0, 0.7, z)
  const strata =
    0.16 * ridge(x * 0.25, y * 1.7 + 0.5 * noise(x * 0.6, 1, z * 0.6), z * 0.25)
  const bulge = 0.62 * (noise(x * 0.55 + 9, y * 0.55, z * 0.55) - 0.35)
  const stone = (a / PI) * 13 + 0.28 * sin(a * 9)
  const cut = ramp(0.16, 0, abs((stone % 1) - 0.5) - 0.34)
  const block = 0.34 * noise(Math.floor(stone) * 3.7, 5, 2) + 0.12
  const near = (i - inner.length) / 2
  const free = ramp(0, 3.5, near)
  const d =
    free * (strata + bulge * (1 - lip * 0.65)) +
    lip * free * (block - 0.36 * (1 - cut))
  return [
    x + (x / l) * max(d, near < 3 ? 0 : -0.35),
    y + ((y > 0.4 ? y - 0.4 : 0) / l) * d,
    z + lip * (0.14 + block * 0.9 - 0.34 * (1 - cut)) * ramp(-1, 2.5, near),
  ]
}
function paint(x, y, z, n, inside) {
  const grain = noise(x * 7, y * 9, z * 7),
    layer = noise(x * 0.5, y * 3.4, z * 0.5)
  let c = blend(
    rock,
    layer > 0.55 ? warm : deep,
    0.2 + 0.55 * abs(layer - 0.5) + 0.35 * grain,
  )
  if (inside) {
    // Baked depth: daylight reaches a few metres and the crown is sooty.
    const light = lerp(0.27, 0.95, ramp(-6, 0.8, z))
    c = blend(c, soot, 0.45 * ramp(3.1, 4.3, y))
    return c.map((v) => v * light * (0.55 + 0.45 * ramp(0, 1.4, y)))
  }
  c = blend(
    c,
    moss,
    0.55 * ramp(0.5, 0.75, noise(x * 1.7, y * 1.7, z * 1.7)) * ramp(3, 0.6, y),
  )
  const cover = ramp(
    0.42,
    0.66,
    n.y + 0.28 * (noise(x * 2.4, y * 2.4, z * 2.4) - 0.5),
  )
  return blend(
    c.map((v) => v * (0.62 + 0.38 * ramp(0, 1, y))),
    snow,
    cover,
  )
}

function sheet() {
  const p = [],
    index = [],
    wide = cols + 3
  rows.forEach((row, i) => {
    for (let j = -1; j <= cols + 1; j++) {
      const a = (max(0, min(cols, j)) / cols) * PI
      const q = surface(row, a, i)
      // Skirts run below the ground on uneven land.
      if (j < 0 || j > cols) q[1] = -1.1
      p.push(...q)
    }
  })
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < wide - 1; j++) {
      const a = i * wide + j,
        b = a + wide
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = new T.Vector3(),
    c = []
  for (let k = 0; k < p.length / 3; k++) {
    n.fromBufferAttribute(g.attributes.normal, k)
    const i = Math.floor(k / wide)
    const x = p[k * 3],
      y = p[k * 3 + 1],
      z = p[k * 3 + 2]
    if (i >= inner.length + 6 && n.y > 0.5) {
      const depth = 0.16 * ramp(0.5, 0.8, n.y)
      g.attributes.position.setY(k, y + depth)
    }
    c.push(...paint(x, y, z, n, i <= inner.length))
  }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  return g
}

const tinted = (g, shade) => {
  g = g.index ? g.toNonIndexed() : g
  g.deleteAttribute('uv')
  const { position: p, normal: n } = g.attributes,
    v = new T.Vector3(),
    c = []
  for (let i = 0; i < p.count; i++)
    c.push(
      ...(typeof shade === 'function'
        ? shade(p.getX(i), p.getY(i), p.getZ(i), v.fromBufferAttribute(n, i))
        : shade),
    )
  return g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
}
function boulder(r, [x, y, z], seed, squash = 0.75) {
  const g = new T.IcosahedronGeometry(1, 3),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i),
      b = p.getY(i),
      c = p.getZ(i)
    // Quantized directions leave broad broken faces.
    const d =
      0.72 +
      0.34 * noise(round(a * 1.7) + seed, round(b * 1.7), round(c * 1.7)) +
      0.16 * noise(a * 3 + seed, b * 3, c * 3)
    p.setXYZ(i, a * d * r, b * d * r * squash, c * d * r)
  }
  g.rotateY(seed * 2.1).translate(x, y, z)
  g.computeVertexNormals()
  return tinted(g, (a, b, c, n) => paint(a, b, c, n, false))
}
function rod(a, b, r, s, shade, sides = 8) {
  const from = new T.Vector3(...a),
    way = new T.Vector3(...b).sub(from)
  const g = new T.CylinderGeometry(s, r, way.length(), sides, 1)
  g.translate(0, way.length() / 2, 0)
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      way.normalize(),
    ),
  )
  return tinted(g.translate(...a), shade)
}
// Flame origins in cave space, shared with the fire and the light.
export const torches = [
  [-3.98, 2.55, 1.62],
  [3.98, 2.55, 1.62],
  [3.2, 2.35, -3.6],
]
function furnish() {
  const parts = [],
    random = seedRandom(77)
  for (const [x, z, r] of [
    [-5.0, 1.0, 0.95],
    [5.1, 0.9, 1.05],
    [-5.9, 0.0, 0.8],
    [6.0, -0.4, 0.75],
    [-4.35, 1.75, 0.48],
    [4.5, 1.85, 0.42],
    [-5.7, -3.2, 0.9],
    [5.8, -4.1, 0.95],
    [-5.0, 2.0, 0.3],
    [5.3, 2.05, 0.34],
    [-3.6, -8.1, 0.9],
    [3.4, -8.3, 0.8],
  ])
    parts.push(boulder(r, [x, r * 0.2, z], x + z + 11, 0.7 + random() * 0.4))
  // Stalactites, icicles and stalagmites clear of the walkway.
  for (let i = 0; i < 20; i++) {
    const x = -2.7 + random() * 5.4,
      z = -0.5 - random() * 5.4,
      l = 0.22 + random() * 0.6
    parts.push(
      rod(
        [x, 4.5, z],
        [x, max(3.2, 4.25 - l), z],
        0.13 + l * 0.12,
        0.012,
        deep.map((v) => v * 0.6),
        7,
      ),
    )
  }
  for (let i = 0; i < 26; i++) {
    const x = -3.05 + (i / 25) * 6.1 + random() * 0.1,
      l = 0.14 + 0.66 * random() ** 2
    parts.push(
      rod(
        [x, 4.6, 0.8],
        [x, max(3.35, 4.36 - l), 0.82],
        0.055 + 0.05 * l,
        0.004,
        (_, y) => blend(ice, snow, ramp(3.8, 4.4, y)),
        7,
      ),
    )
  }
  for (const [x, z, h] of [
    [-3.3, -5.7, 0.7],
    [-3.38, -5.1, 0.42],
    [3.32, -5.75, 0.9],
    [3.4, -2.2, 0.4],
    [-3.4, -1.6, 0.46],
  ])
    parts.push(
      rod(
        [x, -0.2, z],
        [x, h, z],
        0.16,
        0.025,
        deep.map((v) => v * 0.7),
        8,
      ),
    )
  // Iron-bracketed torches.
  torches.forEach(([x, y, z], i) => {
    const s = sign(x),
      out = i < 2
    const foot = out
      ? [x + s * 0.08, y - 0.82, z - 0.25]
      : [x + 0.26, y - 0.72, z]
    parts.push(
      rod(foot, [x, y - 0.03, z], 0.036, 0.047, timber, 9),
      rod(
        [x + (foot[0] - x) * 0.2, y - 0.15, z + (foot[2] - z) * 0.2],
        [x, y + 0.03, z],
        0.062,
        0.074,
        soot,
        10,
      ),
    )
    const wall = out ? [0, 0, -0.75] : [0.42, 0, 0]
    for (const t of [0.3, 0.72]) {
      const c = foot.map((v, k) => lerp(v, [x, y, z][k], t))
      parts.push(
        rod(
          c,
          c.map((v, k) => v + wall[k]),
          0.02,
          0.026,
          iron,
          6,
        ),
        tinted(
          new T.TorusGeometry(0.056, 0.014, 6, 14)
            .rotateX(PI / 2)
            .translate(...c),
          iron,
        ),
      )
    }
  })
  // Old bones swept against the wall.
  for (let i = 0; i < 8; i++) {
    const x = 3.18 + random() * 0.18,
      z = -4.9 + random() * 1.0,
      a = random() * 0.5 - 0.25
    parts.push(
      rod(
        [x, 0.05 + i * 0.012, z],
        [x + a * 0.3, 0.07 + i * 0.012, z + 0.34],
        0.022,
        0.018,
        bone.map((v) => v * 0.6),
        6,
      ),
    )
  }
  return parts
}
// Hunting scenes in red ochre, wrapped to the side walls.
function mural() {
  const parts = []
  const on = (side, z, y) => {
    const s = min(1, y / 4.35) ** (4.6 / 2)
    const a = side > 0 ? Math.asin(s) : PI - Math.asin(s)
    const p = profile([z, 3.55, 4.35, 4.6], a)
    const q = [p[0] + side * hollow(...p) * 0.92 - side * 0.014, y, z]
    q[0] = side * max(3.02, abs(q[0]))
    return q
  }
  const stroke = (side, z, y, size, points, r = 0.026) => {
    const v = points.map(
      ([a, b]) => new T.Vector3(...on(side, z + a * size, y + b * size)),
    )
    parts.push(
      tinted(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(v),
          points.length * 4,
          r * size * 0.62,
          5,
        ),
        (_x, b, c) =>
          blend(ochre, soot, 0.2 + 0.35 * noise(b * 14, c * 14, 1)).map(
            (v) => v * lerp(0.34, 0.66, ramp(-6, 0, c)),
          ),
      ),
    )
  }
  const beast = (side, z, y, s, antlers) => {
    stroke(
      side,
      z,
      y,
      s,
      [
        [-0.42, 0.02],
        [-0.15, 0.09],
        [0.15, 0.04],
        [0.4, 0.1],
      ],
      0.085,
    )
    stroke(
      side,
      z,
      y,
      s,
      [
        [0.36, 0.09],
        [0.54, 0.26],
        [0.7, 0.22],
      ],
      0.05,
    )
    for (const x of [-0.4, -0.27, 0.26, 0.38])
      stroke(side, z, y, s, [
        [x, 0],
        [x + 0.05, -0.2],
        [x - 0.02, -0.42],
      ])
    if (antlers)
      for (const x of [0, 0.09]) {
        stroke(
          side,
          z,
          y,
          s,
          [
            [0.55 + x, 0.28],
            [0.5 + x, 0.5],
            [0.62 + x, 0.7],
          ],
          0.018,
        )
        stroke(
          side,
          z,
          y,
          s,
          [
            [0.51 + x, 0.46],
            [0.42 + x, 0.62],
          ],
          0.016,
        )
      }
    else
      stroke(
        side,
        z,
        y,
        s,
        [
          [-0.42, 0.04],
          [-0.62, 0.14],
          [-0.76, 0.05],
        ],
        0.032,
      )
  }
  beast(-1, -1.5, 1.75, 0.8, true)
  beast(-1, -3.0, 1.65, 0.64, false)
  beast(-1, -4.2, 1.9, 0.6, false)
  beast(1, -1.6, 1.75, 0.72, false)
  const hunter = (side, z, y, s) => {
    stroke(
      side,
      z,
      y,
      s,
      [
        [0, 0.5],
        [0.02, 0.25],
        [0, 0],
      ],
      0.05,
    )
    stroke(side, z, y, s, [
      [0, 0],
      [-0.13, -0.2],
      [-0.16, -0.42],
    ])
    stroke(side, z, y, s, [
      [0, 0],
      [0.13, -0.2],
      [0.1, -0.42],
    ])
    stroke(side, z, y, s, [
      [-0.26, 0.24],
      [0, 0.4],
      [0.28, 0.44],
    ])
    stroke(
      side,
      z,
      y,
      s,
      [
        [-0.3, 0.38],
        [0.2, 0.45],
        [0.7, 0.5],
      ],
      0.014,
    )
    stroke(
      side,
      z,
      y,
      s,
      [
        [-0.025, 0.6],
        [0.025, 0.62],
      ],
      0.075,
    )
  }
  hunter(-1, -5.35, 1.8, 0.65)
  hunter(1, -2.8, 1.8, 0.6)
  return parts
}
function ground() {
  const g = new T.PlaneGeometry(8, 8.7, 32, 34)
    .rotateX(-PI / 2)
    .translate(0, 0, -3)
  const p = g.attributes.position,
    c = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      n = noise(x * 1.6, 3, z * 1.6),
      fine = noise(x * 9, 3, z * 9)
    // Sink the front edge below the trail instead of leaving a visible step.
    const lip = ramp(0, 1.05, z + (n - 0.5) * 1.5)
    p.setY(i, 0.034 + 0.016 * fine - 0.16 * lip)
    const drift = ramp(0.52, 0.86, n * 0.5 + ramp(-1.8, 0.6, z) * 0.62)
    const dirt = blend(earth, deep, 0.6 * fine).map(
      (v) => v * lerp(0.3, 0.8, ramp(-6, 0, z)),
    )
    c.push(
      ...blend(
        dirt,
        snow.map((v) => v * 0.9),
        drift,
      ),
    )
  }
  g.computeVertexNormals()
  g.deleteAttribute('uv')
  return g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
}

let template
export function caveTemplate() {
  if (template) return template
  const shell = sheet()
  shell.computeVertexNormals()
  const floor = ground()
  const props = mergeGeometries([...furnish(), ...mural()])
  // Indexed sheets keep each cave's own copy of the vertices small.
  props.setIndex(
    Array.from({ length: props.attributes.position.count }, (_, i) => i),
  )
  template = {
    shell: mergeGeometries([shell, props]),
    floor,
  }
  template.all = mergeGeometries([template.shell, floor])
  return template
}

// Triplanar grain and relief add close-up detail without image assets.
function stone() {
  const S = 128,
    data = new Uint8Array(S * S * 4)
  const wrap = (x, y, f, k) => {
    // Blend opposing edges so the tile repeats without a seam.
    const n = (a, b) => noise(a * f + k, b * f, k)
    const u = x / S,
      v = y / S
    return lerp(
      lerp(n(u, v), n(u - 1, v), u),
      lerp(n(u, v - 1), n(u - 1, v - 1), u),
      v,
    )
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const crack = abs(wrap(x, y, 7, 5) - 0.5) * 2
      const h =
        0.4 * wrap(x, y, 5, 1) +
        0.25 * wrap(x, y, 15, 2) +
        0.2 * wrap(x, y, 38, 3) +
        0.35 * min(1, crack * 3.4)
      const i = (y * S + x) * 4
      data[i] = data[i + 1] = data[i + 2] = 255 * min(1, h)
      data[i + 3] = 255
    }
  const map = new T.DataTexture(data, S, S)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
  m.onBeforeCompile = (s) => {
    s.uniforms.stone = { value: map }
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vRock;varying vec3 vRockN;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRock=position;vRockN=normal;',
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D stone;varying vec3 vRock;varying vec3 vRockN;
float relief(float f){
  vec3 w=pow(abs(normalize(vRockN)),vec3(4.));w/=w.x+w.y+w.z;
  return texture2D(stone,vRock.zy*f).r*w.x+texture2D(stone,vRock.xz*f).r*w.y+texture2D(stone,vRock.xy*f).r*w.z;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float rough1=relief(.42),rough2=relief(1.7);
float chalk=smoothstep(.55,.8,min(diffuseColor.r,diffuseColor.b));
float bumps=(rough1*.05+rough2*.013)*(1.-.75*chalk);
diffuseColor.rgb*=mix(.48+.78*rough1*(.62+.55*rough2),1.,chalk*.85);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 a=cross(dy,normal),b=cross(normal,dx);float det=dot(dx,a);
  vec3 slope=sign(det)*(dFdx(bumps)*a+dFdy(bumps)*b);
  normal=normalize(max(abs(det),1e-9)*normal-slope);
}`,
      )
  }
  m.customProgramCacheKey = () => 'frontier-stone'
  return winterLight(m)
}

// Every flame and ember in view shares one instanced draw.
function fire(scene) {
  const parts = []
  const tongue = (r, h, x, z, phase, hot, cool) => {
    const g = new T.LatheGeometry(
      [
        [0.001, -0.05],
        [r * 0.72, 0],
        [r, h * 0.2],
        [r * 0.74, h * 0.48],
        [r * 0.32, h * 0.76],
        [0.001, h],
      ].map((p) => new T.Vector2(...p)),
      8,
    ).translate(x, 0, z)
    const out = tinted(g, (_x, y) => blend(hot, cool, ramp(0, h * 0.95, y)))
    out.setAttribute(
      'ember',
      new T.Float32BufferAttribute(
        new Float32Array(out.attributes.position.count * 2).map((_, i) =>
          i % 2 ? 0 : phase,
        ),
        2,
      ),
    )
    parts.push(out)
  }
  tongue(0.09, 0.42, 0, 0, 0, [1.0, 0.33, 0.04], [0.55, 0.05, 0.0])
  tongue(0.055, 0.31, 0.035, 0.02, 1.7, [1.0, 0.5, 0.09], [0.85, 0.14, 0.01])
  tongue(0.05, 0.25, -0.035, -0.015, 3.1, [1.0, 0.62, 0.2], [0.95, 0.23, 0.03])
  tongue(0.036, 0.16, 0, 0.0, 4.4, [1.0, 0.86, 0.5], [1.0, 0.6, 0.16])
  for (let i = 0; i < 9; i++) {
    const g = tinted(new T.TetrahedronGeometry(0.009), [1, 0.4, 0.07])
    g.setAttribute(
      'ember',
      new T.Float32BufferAttribute(
        new Float32Array(g.attributes.position.count * 2).map((_, k) =>
          k % 2 ? 1 : i / 9,
        ),
        2,
      ),
    )
    parts.push(g)
  }
  const clock = { value: 0 }
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  material.onBeforeCompile = (s) => {
    s.uniforms.clock = clock
    s.vertexShader =
      'uniform float clock;attribute vec2 ember;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float seat=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;
if(ember.y>.5){
  float life=fract(clock*.45+ember.x+seat);
  transformed*=1.-life;
  transformed+=vec3(sin(life*7.+ember.x*40.)*.13*life,.15+life*1.15,cos(life*6.+ember.x*31.)*.13*life);
}else{
  float up=max(0.,position.y);
  transformed.y*=1.+.2*sin(clock*11.+ember.x+seat)+.1*sin(clock*23.+ember.x*3.);
  transformed.x+=up*up*(1.1*sin(clock*8.+ember.x-up*9.+seat));
  transformed.z+=up*up*(.9*cos(clock*6.7+ember.x*2.-up*8.+seat));
}`,
      )
  }
  material.customProgramCacheKey = () => 'frontier-fire'
  const mesh = new T.InstancedMesh(mergeGeometries(parts), material, 48)
  mesh.name = 'fire'
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  scene.add(mesh)
  return { mesh, clock }
}

export function caves(scene) {
  const live = new Map(),
    seen = new Set(),
    at = new T.Matrix4()
  let material
  const flames = fire(scene)
  // Always present, so approaching a cave never changes the light count.
  const light = new T.PointLight(0xff8738, 0, 10.5, 1.55)
  light.name = 'cave torch'
  scene.add(light)
  function build(c) {
    const { all } = caveTemplate()
    material ||= stone()
    const g = new T.BufferGeometry()
    const p = all.attributes.position.clone()
    // Settle every column on the terrain that the actors walk over.
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) + height(c.x + p.getX(i), c.z + p.getZ(i)))
    g.setAttribute('position', p)
    g.setAttribute('normal', all.attributes.normal.clone())
    g.setAttribute('color', all.attributes.color.clone())
    g.setIndex(all.index.clone())
    g.computeBoundingSphere()
    const mesh = new T.Mesh(g, material)
    mesh.name = 'cave'
    mesh.position.set(c.x, 0, c.z)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  return (g) => {
    const t = g.time || 0,
      w = g.wolf
    seen.clear()
    flames.clock.value = t % 1000
    let nearest,
      best = 42,
      n = 0
    for (const c of g.caves || []) {
      const d = w ? hypot(c.x - w.x, c.z - w.z) : 0
      if (d > reach) continue
      const id = c.x + ':' + c.z
      if (seen.has(id)) continue
      seen.add(id)
      if (!live.has(id)) live.set(id, build(c))
      if (d < best) {
        best = d
        nearest = c
      }
      if (d < 70)
        for (const [x, y, z] of torches) {
          if (n >= flames.mesh.instanceMatrix.count) break
          at.makeTranslation(c.x + x, y + height(c.x + x, c.z + z), c.z + z)
          flames.mesh.setMatrixAt(n++, at)
        }
    }
    flames.mesh.count = n
    if (n) flames.mesh.instanceMatrix.needsUpdate = true
    for (const [id, mesh] of live)
      if (!seen.has(id)) {
        scene.remove(mesh)
        mesh.geometry.dispose()
        live.delete(id)
      }
    light.intensity = 0
    if (nearest) {
      const { x, z } = nearest
      light.position.set(
        x + 1.9 + 0.03 * sin(t * 13),
        height(x + 1.9, z - 2.9) + 2.45 + 0.03 * sin(t * 17),
        z - 2.9,
      )
      const flicker =
        1 + 0.09 * sin(t * 11) + 0.07 * sin(t * 17.3) + 0.05 * sin(t * 29.7)
      light.intensity = 17 * flicker * ramp(42, 32, best)
    }
  }
}
