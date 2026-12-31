import * as T from 'three'
import { Field, blend, noise, ramp, rgb } from './sculpt.js'

const { abs, sin, cos, PI } = Math
const leather = rgb(0x502f21),
  hide = rgb(0x97643b),
  edge = rgb(0xbf9356)

// A closed wrap over an opaque, hip-weighted base. The side slits allow
// the thighs to swing freely while the longer panels cover front and back.
function wrap(body, k) {
  const sides = 64 / k,
    rows = 16
  const positions = [],
    indices = []
  for (let row = 0; row <= rows; row++)
    for (let i = 0; i < sides; i++) {
      const a = (2 * PI * i) / sides,
        t = row / rows
      const hem =
        0.77 + 0.075 * sin(a) ** 2 + 0.012 * sin(9 * a) + 0.009 * cos(13 * a)
      const fold = t * (0.008 * sin(12 * a) + 0.004 * cos(21 * a))
      const r = 0.16 + 0.039 * ramp(0, 0.4, t) + 0.014 * t + fold
      const depth = 0.119 + 0.041 * ramp(0, 0.4, t) + 0.023 * t + fold
      positions.push(sin(a) * r, 1.069 + (hem - 1.069) * t, cos(a) * depth)
      if (row) {
        const j = row * sides + i,
          l = row * sides + ((i + 1) % sides)
        indices.push(j - sides, j, l, l, l - sides, j - sides)
      }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  body.add(geo, 'pelvis', (x, y, z) => {
    const a = Math.atan2(x, z)
    const trim =
      0.77 + 0.075 * sin(a) ** 2 + 0.012 * sin(9 * a) + 0.009 * cos(13 * a)
    const grain = noise(x * 58, y * 23, z * 58)
    return {
      c:
        y > 1.008
          ? leather
          : y < trim + 0.019
            ? edge
            : blend(leather, hide, 0.25 + 0.56 * grain),
      rough: 0.92,
    }
  })
  for (const y of [1.012, 1.059])
    body.add(
      new T.TorusGeometry(1, 0.022, 7, sides)
        .rotateX(PI / 2)
        .scale(y > 1.04 ? 0.164 : 0.193, 0.2, y > 1.04 ? 0.122 : 0.15)
        .translate(0, y, 0),
      'pelvis',
      { c: edge },
    )
  body.add(
    new T.TorusGeometry(0.023, 0.006, 8, 22).translate(0, 1.036, -0.14),
    'pelvis',
    { c: edge, rough: 0.38 },
  )
}

// Barefoot adult moon form. Only joint positions and facial features are
// shared with the hunter. Build the body without any of the hunting gear.
export function moonwalker(body, k, colors) {
  const { skin, flush, beard } = colors
  const shade = (x, y, z) => {
    const warm =
      0.19 * noise(x * 9, y * 8, z * 9) + 0.1 * noise(x * 137, y * 137, z * 137)
    const c = blend(skin, flush, warm)
    const spine =
      z > 0
        ? ramp(0.027, 0, abs(x)) * ramp(1.09, 1.25, y) * ramp(1.52, 1.42, y)
        : 0
    return { c: c.map((v) => v * (1.07 - 0.22 * spine)), rough: 0.68 }
  }
  const f = new Field({ soft: () => 0.042 })
  f.ball('pelvis', [0, 1.042, 0], [0.143, 0.128, 0.102], 0.04)
  f.ball('chest', [0, 1.185, 0.004], [0.143, 0.2, 0.101], 0.056)
  f.ball('chest', [0, 1.335, 0.008], [0.188, 0.157, 0.105], 0.045)
  f.cone('chest', [0, 1.433, 0.012], [0, 1.575, 0.009], 0.077, 0.056, 0.044)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    f.cone(
      'chest',
      [s * 0.016, 1.473, 0.01],
      [s * 0.183, 1.415, 0.005],
      0.056,
      0.052,
      0.039,
    )
    f.ball('chest', [s * 0.089, 1.363, -0.066], [0.087, 0.065, 0.051], 0.023)
    f.ball('chest', [s * 0.094, 1.376, 0.078], [0.072, 0.108, 0.044], 0.025)
    f.cone(
      'chest',
      [s * 0.13, 1.348, 0.049],
      [s * 0.096, 1.186, 0.043],
      0.06,
      0.043,
      0.036,
    )
    f.ball('arm' + n, [s * 0.19, 1.411, 0.004], [0.069, 0.079, 0.066], 0.038)
    f.cone(
      'arm' + n,
      [s * 0.209, 1.4, 0.005],
      [s * 0.3, 1.157, 0.021],
      0.051,
      0.038,
      0.028,
      0.014,
    )
    f.cone(
      'fore' + n,
      [s * 0.3, 1.156, 0.02],
      [s * 0.375, 0.929, -0.02],
      0.042,
      0.026,
      0.023,
      0.009,
    )
    f.ball('fore' + n, [s * 0.321, 1.096, 0.01], [0.048, 0.061, 0.044], 0.014)
  }
  body.carve(f, [-0.46, 0.86, -0.18], [0.46, 1.66, 0.19], 0.012 * k, shade, {
    occlude: 0.038,
  })
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    const l = new Field({ soft: () => 0.034 })
    const thigh = 'thigh' + n,
      shin = 'shin' + n,
      foot = 'foot' + n,
      fore = 'fore' + n
    l.cone(
      thigh,
      [s * 0.093, 0.92, 0.005],
      [s * 0.108, 0.51, -0.021],
      0.092,
      0.05,
      0.02,
      0.017,
    )
    l.ball(thigh, [s * 0.108, 0.507, -0.052], [0.047, 0.053, 0.04], 0.014)
    l.cone(
      shin,
      [s * 0.108, 0.492, -0.017],
      [s * 0.112, 0.092, 0.018],
      0.051,
      0.029,
      0.022,
      0.009,
    )
    l.ball(shin, [s * 0.112, 0.358, 0.022], [0.053, 0.11, 0.054], 0.016)
    l.ball(foot, [s * 0.112, 0.064, 0.024], [0.04, 0.064, 0.052], 0.025)
    l.cone(
      foot,
      [s * 0.112, 0.062, 0],
      [s * 0.113, 0.035, -0.121],
      0.039,
      0.032,
      0.018,
    )
    l.ball(foot, [s * 0.112, 0.032, -0.116], [0.053, 0.029, 0.048], 0.021)
    l.slice([0, 0.009, 0], [0, -1, 0], 0.003)
    body.carve(
      l,
      [-0.24, -0.012, -0.209],
      [0.24, 1.05, 0.144],
      0.011 * k,
      (x, y, z) => (y > 0.817 ? { c: leather } : shade(x, y, z)),
      { occlude: 0.035 },
    )
    const oval = (bone, x, y, z, w, h, d, tilt = 0) =>
      body.add(
        new T.SphereGeometry(1, 12, 9)
          .scale(w, h, d)
          .rotateZ(tilt)
          .translate(s * x, y, z),
        bone,
        shade,
      )
    for (let i = 0; i < 5; i++)
      oval(
        foot,
        0.075 + i * 0.019,
        0.026,
        -0.152 + 0.006 * i,
        0.013,
        0.015,
        0.027 - i * 0.002,
      )
    oval(fore, 0.382, 0.891, -0.027, 0.027, 0.066, 0.039, s * 0.23)
    oval(fore, 0.366, 0.883, -0.063, 0.016, 0.042, 0.016, s * 0.33)
    for (let i = 0; i < 4; i++)
      oval(
        fore,
        0.391,
        0.835 + 0.006 * abs(i - 1),
        -0.054 + 0.017 * i,
        0.011,
        0.042,
        0.01,
        -s * 0.18,
      )
    oval('head', 0.073, 1.671, 0.008, 0.014, 0.032, 0.019)
  }
  // Swept-back hair follows the head through the sprint cycle.
  const hair = new Field({ soft: () => 0.018 })
  hair.ball('head', [0, 1.751, 0.019], [0.086, 0.063, 0.104], 0.018)
  hair.ball('head', [0, 1.69, 0.071], [0.078, 0.109, 0.056], 0.022)
  for (let i = -3; i <= 3; i++)
    hair.cone(
      'head',
      [i * 0.019, 1.703, 0.058],
      [i * 0.018, 1.562 + abs(i) * 0.012, 0.098 + 0.009 * sin(i * 4)],
      0.031,
      0.011,
      0.011,
    )
  body.carve(
    hair,
    [-0.13, 1.51, -0.12],
    [0.13, 1.84, 0.156],
    0.007 * k,
    (x, y, z) => ({
      c: beard.map((v) => v * (0.54 + noise(x * 215, y * 19, z * 87))),
      fur: 0.016,
      lie: 1,
    }),
    { occlude: 0.021 },
  )
  wrap(body, k)
}
