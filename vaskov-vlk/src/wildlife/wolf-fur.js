// The outer coat. Shells make the dense underfur; tapered cards of long guard
// hairs lie over it along the grain and break up the silhouette.
import * as T from 'three'
import { hide } from './fur.js'
import { blend, noise, ramp } from './sculpt.js'
import { seedRandom } from '../sim.js'

const { abs, hypot, max, min } = Math

// One tile holds four different locks of hair, roots at v = 0.
function locks() {
  const W = 256,
    H = 128,
    cover = new Float32Array(W * H),
    tone = new Float32Array(W * H),
    rand = seedRandom(4110)
  for (let tile = 0; tile < 4; tile++)
    for (let n = 0; n < 17; n++) {
      const root = 7 + rand() * 50,
        long = H * (0.55 + 0.45 * rand()) * (1 - (0.3 * abs(root - 32)) / 32),
        lean = (32 - root) * (0.1 + rand() * 0.45) + (rand() - 0.5) * 16,
        wide = 1.5 + rand() * 1.5,
        shade = rand()
      for (let y = 0; y < long; y++) {
        const t = y / long,
          x = root + lean * t * t,
          w = wide * (1 - t) ** 0.6
        for (let i = Math.floor(x - w - 1); i <= x + w + 1; i++) {
          if (i < 1 || i > 62) continue
          const a = min(1, max(0, w + 0.5 - abs(i - x))),
            o = y * W + tile * 64 + i
          if (a > cover[o]) {
            cover[o] = a
            tone[o] = shade * 0.75 + 0.25 * (1 - abs(i - x) / (w + 1))
          }
        }
      }
    }
  const data = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255 * tone[i]
    data[i * 4 + 3] = 255 * cover[i]
  }
  const map = new T.DataTexture(data, W, H)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// Which way the coat lies, before it is pressed onto the skin.
function grain(x, y, z, out) {
  if (z > 0.5) return out.set(x * 1.5, -0.72, 0.7)
  if (y < 0.44) return out.set(0, -1, 0.14)
  if (z < -0.6 && y > 0.8) return out.set(x * 5, -0.16, 1)
  const ruff = ramp(-0.2, -0.36, z)
  return out.set(
    x * 1.6 * ruff,
    -0.5 - 0.75 * ruff * ramp(0.8, 0.62, y),
    1 - 0.35 * ruff,
  )
}
// Guard hair length in metres, and how thickly it is planted.
function growth(x, y, z, n, fur) {
  if (fur < 0.011) return [0, 0]
  if (z > 0.5) return [0.078 - 0.018 * ramp(0.42, 0.36, y), 1.5]
  if (z < -0.6 && y > 0.8) {
    if (abs(x) > 0.024 && y > 0.94 && z < -0.6) return [0, 0]
    return [0.034 * ramp(-0.72, -0.65, z) + 0.006 * ramp(0.93, 0.87, y), 1.25]
  }
  if (y < 0.45) return [0.03 * ramp(0.32, 0.44, y), 0.7]
  const ruff = ramp(-0.17, -0.34, z),
    hackle = ramp(0.25, 0.9, n.y) * ramp(0.0, -0.2, z),
    seat = ramp(0.33, 0.45, z) * ramp(0.3, 0.8, n.z)
  return [
    0.046 + 0.026 * ruff + 0.012 * hackle + 0.016 * seat,
    0.85 + 0.45 * ruff + 0.3 * seat,
  ]
}

export function guardHair(body, count = 9000) {
  const { p, n, c, s, i: bone, w, index } = body,
    rand = seedRandom(9917),
    tri = [],
    heap = []
  let total = 0
  const N = new T.Vector3(),
    P = new T.Vector3()
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      d = index[i + 2] * 3
    const fur = s[(a / 3) * 4]
    N.set(n[a], n[a + 1], n[a + 2])
    const [long, thick] = growth(p[a], p[a + 1], p[a + 2], N, fur)
    if (long < 0.012) continue
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[d] - p[a],
      vy = p[d + 1] - p[a + 1],
      vz = p[d + 2] - p[a + 2]
    total +=
      hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * thick
    tri.push(i)
    heap.push(total)
  }
  const steps = 3,
    out = { p: [], n: [], c: [], uv: [], coat: [], i: [], w: [], index: [] },
    flow = new T.Vector3(),
    side = new T.Vector3(),
    dir = new T.Vector3(),
    at = new T.Vector3(),
    face = new T.Vector3()
  let k = 0
  for (let q = 0; q < count; q++) {
    const goal = ((q + rand()) / count) * total
    while (k < heap.length - 1 && heap[k] < goal) k++
    const t = tri[k],
      u = Math.sqrt(rand()),
      v = rand(),
      f = [1 - u, u * (1 - v), u * v],
      id = [index[t], index[t + 1], index[t + 2]]
    P.set(0, 0, 0)
    N.set(0, 0, 0)
    let shade = [0, 0, 0]
    for (let j = 0; j < 3; j++) {
      const a = id[j] * 3
      P.x += p[a] * f[j]
      P.y += p[a + 1] * f[j]
      P.z += p[a + 2] * f[j]
      N.x += n[a] * f[j]
      N.y += n[a + 1] * f[j]
      N.z += n[a + 2] * f[j]
      for (let e = 0; e < 3; e++) shade[e] += c[a + e] * f[j]
    }
    N.normalize()
    const v0 = id[f.indexOf(max(...f))],
      fur = s[v0 * 4]
    let [long] = growth(P.x, P.y, P.z, N, fur)
    long *= 0.72 + 0.56 * rand()
    grain(P.x, P.y, P.z, flow)
    // Neighbouring hairs part around the same clumps.
    flow.x +=
      (noise(P.x * 26 + 3, P.y * 26, P.z * 19) - 0.5) * 0.75 +
      (rand() - 0.5) * 0.3
    flow.y +=
      (noise(P.x * 26, P.y * 26 + 9, P.z * 19) - 0.5) * 0.45 +
      (rand() - 0.5) * 0.2
    flow.addScaledVector(N, -flow.dot(N))
    if (flow.lengthSq() < 0.02) flow.set(0, -1, 0).addScaledVector(N, N.y)
    flow.normalize()
    side.crossVectors(flow, N).normalize()
    const twist = (rand() - 0.5) * 1.1,
      wide = (0.0062 + 0.0058 * rand()) * (0.65 + long * 7),
      lift = 0.52 + 0.34 * rand(),
      base = out.p.length / 3,
      tile = Math.floor(rand() * 4) / 4
    side
      .multiplyScalar(Math.cos(twist))
      .addScaledVector(N, Math.sin(twist))
      .normalize()
    // Banded hairs: pale at the root, dark at the tip along the back.
    const dark = ramp(0.28, 0.06, shade[1]),
      root = blend(shade, [0.27, 0.28, 0.3], 0.26),
      pale = rand() < 0.13 + 0.2 * (1 - dark),
      tip = blend(
        shade.map((x) => x * 1.12),
        pale ? [0.4, 0.42, 0.45] : [0.012, 0.013, 0.016],
        pale ? 0.5 : 0.2 + 0.55 * dark,
      )
    at.copy(P).addScaledVector(N, fur * 0.32)
    for (let j = 0; j <= steps; j++) {
      const h = j / steps
      const taper = 1 - 0.42 * h * h,
        tone = blend(root, tip, ramp(0.25, 0.95, h)).map(
          (x) => x * (0.6 + 0.5 * ramp(0, 0.6, h)),
        )
      face.copy(N).addScaledVector(flow, 0.18 * h)
      for (const e of [-1, 1]) {
        out.p.push(
          at.x + side.x * wide * taper * e,
          at.y + side.y * wide * taper * e,
          at.z + side.z * wide * taper * e,
        )
        out.n.push(
          face.x + side.x * e * 0.3,
          face.y + side.y * e * 0.3,
          face.z + side.z * e * 0.3,
        )
        out.c.push(...tone)
        out.uv.push(tile + (e + 1) * 0.125, h)
        out.coat.push(long * h * h, 0.9, 0, s[v0 * 4 + 3] * 0.8)
        for (let b = 0; b < 4; b++) {
          out.i.push(bone[v0 * 4 + b])
          out.w.push(w[v0 * 4 + b])
        }
      }
      dir.copy(flow).addScaledVector(N, lift * (1 - h * 1.15))
      dir.y -= 0.16 * h
      at.addScaledVector(dir.normalize(), long / steps)
      if (j < steps) {
        const o = base + j * 2
        out.index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3)
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [name, data, size, Type] of [
    ['position', out.p, 3, T.Float32BufferAttribute],
    ['normal', out.n, 3, T.Float32BufferAttribute],
    ['color', out.c, 3, T.Float32BufferAttribute],
    ['uv', out.uv, 2, T.Float32BufferAttribute],
    ['coat', out.coat, 4, T.Float32BufferAttribute],
    ['skinIndex', out.i, 4, T.Uint16BufferAttribute],
    ['skinWeight', out.w, 4, T.Float32BufferAttribute],
  ])
    g.setAttribute(name, new Type(data, size))
  g.setIndex(out.index)
  return g
}

// Air moving over the coat: x time, y strength.
export const airflow = { value: new T.Vector2() }
const ripple = (reach) => `
{ float gust=sin(airflow.x*(5.+airflow.y*9.)-position.z*17.+position.x*21.+position.y*9.);
  float flick=sin(airflow.x*(13.+airflow.y*11.)+position.z*61.+position.y*47.);
  transformed+=${reach}*(.05+.30*airflow.y)*(normal*(gust*.62+flick*.3)+vec3(.35*flick,.1*gust,.2*airflow.y)); }
`
function extend(m, key, edit) {
  const before = m.onBeforeCompile
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r)
    s.uniforms.airflow = airflow
    s.vertexShader = 'uniform vec2 airflow;\n' + s.vertexShader
    // Dark guard hair passes little light: keep a thin rim, not a golden back.
    s.fragmentShader = s.fragmentShader
      .replace(
        'reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*furry*',
        'vec3 rim=mix(directLight.color,vec3(dot(directLight.color,vec3(.3,.6,.1))),.35);\nreflectedLight.directDiffuse+=rim*RECIPROCAL_PI*furry*',
      )
      .replace(
        '(diffuseColor.rgb+.02)*(edge*through*3.8+wrap*wrap*.16)',
        '(diffuseColor.rgb+.004)*(edge*edge*through*2.6+wrap*wrap*.1)',
      )
    edit(s)
  }
  m.customProgramCacheKey = () => key
  return m
}

export function wolfHide() {
  const grainSize = 0.8
  const skin = extend(hide({ scale: grainSize }), 'wolf-skin', () => {})
  const under = extend(
    hide({ scale: grainSize, shells: true }),
    'wolf-under',
    (s) => {
      s.vertexShader = s.vertexShader.replace(
        'if(grow<.0008)vShell=9.;',
        ripple('grow*shell*shell') + 'if(grow<.0008)vShell=9.;',
      )
    },
  )
  const guard = hide({ scale: grainSize })
  Object.assign(guard, {
    alphaToCoverage: true,
    side: T.DoubleSide,
    map: locks(),
  })
  // As with the shells, alpha only drives coverage.
  Object.assign(guard, {
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.ZeroFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  })
  extend(guard, 'wolf-guard', (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n' + ripple('coat.x'),
    )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec4 lock=texture2D(map,vMapUv);
diffuseColor.a=clamp((lock.a-.32)/max(fwidth(lock.a),.12)+.5,0.,1.);
if(diffuseColor.a<.1)discard;
diffuseColor.rgb*=.72+.6*lock.r;`,
      )
      // The strands carry the grain here, so skip the skin's combing and bump.
      .replace('vec3 hair=comb();', 'vec3 hair=vec3(.5,lock.r,.5);')
      .replace(/diffuseColor\.rgb\*=mix\(1\.,mix\(\.6[^;]*;/, '')
      .replace(/normal=ruffle\(normal[^;]*;/, 'normal*=faceDirection;')
      .replace('float furry=smoothstep(.0008,.004,vCoat.x);', 'float furry=1.;')
  })
  return { skin, under, guard }
}
