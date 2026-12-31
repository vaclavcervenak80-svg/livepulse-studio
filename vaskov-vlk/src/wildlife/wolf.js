// A grey timber wolf, 0.83 m at the withers, sculpted facing -Z with its feet at y = 0.
import { Body, Field, blend, noise, ramp, rgb } from './sculpt.js'
import * as T from 'three'

const { abs, hypot, max, min, sin, cos, sign, PI } = Math
const C = Object.fromEntries(
  Object.entries({
    char: 0x191c22,
    slate: 0x353a43,
    silver: 0x6a717c,
    pale: 0x90959b,
    cream: 0xb3b0a9,
    buff: 0x74685a,
    tawny: 0x55432f,
    white: 0xd0ccc3,
    skin: 0x0d0c0d,
    gum: 0x3a1517,
    tongue: 0xa44b4e,
    tooth: 0x9d937c,
    claw: 0x15120f,
  }).map(([k, v]) => [k, rgb(v)]),
)
const sides = [
  ['L', -1],
  ['R', 1],
]

export const wolfBones = [
  { name: 'pelvis', at: [0, 0.69, 0.37] },
  { name: 'loin', parent: 'pelvis', at: [0, 0.7, 0.21] },
  { name: 'back', parent: 'loin', at: [0, 0.7, 0.04] },
  { name: 'chest', parent: 'back', at: [0, 0.69, -0.13] },
  { name: 'neck', parent: 'chest', at: [0, 0.7, -0.33] },
  { name: 'nape', parent: 'neck', at: [0, 0.795, -0.465] },
  { name: 'head', parent: 'nape', at: [0, 0.885, -0.585] },
  { name: 'jaw', parent: 'head', at: [0, 0.868, -0.672] },
  { name: 'tongue', parent: 'jaw', at: [0, 0.854, -0.73] },
  { name: 'tail1', parent: 'pelvis', at: [0, 0.712, 0.475] },
  { name: 'tail2', parent: 'tail1', at: [0, 0.655, 0.537] },
  { name: 'tail3', parent: 'tail2', at: [0, 0.582, 0.588] },
  { name: 'tail4', parent: 'tail3', at: [0, 0.503, 0.626] },
  { name: 'tail5', parent: 'tail4', at: [0, 0.422, 0.65] },
]
for (const [n, s] of sides)
  wolfBones.push(
    { name: 'ear' + n, parent: 'head', at: [s * 0.041, 0.95, -0.628] },
    { name: 'lid' + n, parent: 'head', at: [s * 0.0382, 0.9115, -0.7215] },
    { name: 'blade' + n, parent: 'chest', at: [s * 0.062, 0.755, -0.235] },
    { name: 'arm' + n, parent: 'blade' + n, at: [s * 0.084, 0.585, -0.4] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.083, 0.445, -0.262] },
    { name: 'cannon' + n, parent: 'fore' + n, at: [s * 0.074, 0.158, -0.283] },
    { name: 'toe' + n, parent: 'cannon' + n, at: [s * 0.074, 0.046, -0.31] },
    { name: 'thigh' + n, parent: 'pelvis', at: [s * 0.072, 0.665, 0.39] },
    { name: 'gaskin' + n, parent: 'thigh' + n, at: [s * 0.085, 0.475, 0.272] },
    { name: 'shank' + n, parent: 'gaskin' + n, at: [s * 0.074, 0.212, 0.47] },
    { name: 'foot' + n, parent: 'shank' + n, at: [s * 0.073, 0.044, 0.436] },
  )

const lip = 0.8555
const eyes = (s) => [s * 0.0335, 0.9115, -0.7215]
// The visual axis: forward, a little out and a little up.
const gaze = (s) => new T.Vector3(s * 0.5, 0.06, -0.86).normalize()

function anatomy() {
  const f = new Field({
    soft: (x, y, z) => {
      if (z > 0.5) return 0.022
      if (z < -0.6 && y > 0.8) return 0.012
      return y > 0.55 ? 0.042 : y > 0.44 ? 0.026 : 0.011
    },
    // Clumped winter coat and the faint shadow of ribs behind the elbow.
    warp: (x, y, z) =>
      ramp(0.42, 0.55, y) *
      ramp(-0.64, -0.5, z) *
      (0.0075 * (noise(x * 12, y * 11, z * 8) - 0.5) +
        0.0011 *
          sin(z * 92 + y * 20) *
          ramp(0.16, 0.02, abs(z + 0.02)) *
          ramp(0.7, 0.6, y)),
  })
  // Deep narrow keel, level back, tucked loin.
  f.ball('chest', [0, 0.622, -0.2], [0.112, 0.176, 0.24], 0.05)
  f.ball('chest', [0, 0.615, -0.375], [0.082, 0.112, 0.095], 0.08)
  f.ball('back', [0, 0.638, 0.02], [0.11, 0.148, 0.22], 0.08)
  f.ball('loin', [0, 0.668, 0.2], [0.09, 0.104, 0.18], 0.08)
  f.ball('pelvis', [0, 0.675, 0.37], [0.082, 0.096, 0.145], 0.08)
  f.cone('chest', [0, 0.772, -0.29], [0, 0.762, -0.13], 0.036, 0.036, 0.08)
  f.cone('back', [0, 0.762, -0.13], [0, 0.746, 0.05], 0.036, 0.036, 0.08)
  f.cone('loin', [0, 0.746, 0.05], [0, 0.748, 0.24], 0.036, 0.036, 0.08)
  f.cone('pelvis', [0, 0.748, 0.24], [0, 0.712, 0.455], 0.036, 0.03, 0.08)
  // Heavy muscular neck.
  f.cone('neck', [0, 0.69, -0.32], [0, 0.795, -0.465], 0.108, 0.093, 0.09)
  f.cone('nape', [0, 0.795, -0.465], [0, 0.885, -0.59], 0.092, 0.068, 0.06)
  f.cone('neck', [0, 0.61, -0.4], [0, 0.72, -0.51], 0.072, 0.062, 0.07)
  f.cone('nape', [0, 0.72, -0.51], [0, 0.848, -0.625], 0.062, 0.043, 0.06)
  // A full brush, thickest in its middle third.
  const tail = wolfBones.filter((b) => b.name.startsWith('tail'))
  const girth = [0.026, 0.029, 0.034, 0.036, 0.031, 0.011]
  tail.forEach((b, i) =>
    f.cone(
      b.name,
      b.at,
      tail[i + 1]?.at || [0, 0.345, 0.664],
      girth[i],
      girth[i + 1],
      0.025,
    ),
  )
  // Skull: broad cheeks, shallow stop, long straight nose.
  f.ball('head', [0, 0.912, -0.648], [0.058, 0.051, 0.08], 0.04)
  f.ball('head', [0, 0.92, -0.692], [0.043, 0.032, 0.046], 0.03)
  f.ball('head', [0, 0.872, -0.64], [0.044, 0.036, 0.045], 0.03)
  f.cone('head', [0, 0.893, -0.73], [0, 0.876, -0.845], 0.037, 0.0245, 0.03)
  f.cone('head', [0, 0.909, -0.725], [0, 0.889, -0.862], 0.0215, 0.0162, 0.018)
  f.ball('head', [0, 0.8835, -0.8735], [0.0178, 0.0138, 0.0145], 0.007)
  f.ball('head', [0, 0.868, -0.866], [0.0125, 0.012, 0.0115], 0.008)
  for (const [n, s] of sides) {
    f.ball('head', [s * 0.043, 0.889, -0.682], [0.024, 0.027, 0.042], 0.028)
    f.ball('head', [s * 0.04, 0.874, -0.662], [0.026, 0.034, 0.037], 0.028)
    f.cone(
      'head',
      [s * 0.0225, 0.866, -0.738],
      [s * 0.0128, 0.8615, -0.8525],
      0.0215,
      0.0145,
      0.015,
    )
    // Lid mound, brow ridge.
    f.ball('head', eyes(s), [0.0152, 0.0138, 0.0142], 0.012)
    f.cone(
      'head',
      [s * 0.017, 0.929, -0.72],
      [s * 0.043, 0.931, -0.697],
      0.0085,
      0.0075,
      0.014,
    )

    // Shoulder blade, upper arm, triceps.
    f.ball(
      'blade' + n,
      [s * 0.075, 0.668, -0.312],
      [0.034, 0.13, 0.066],
      0.05,
      {
        rot: [0.72, 0, 0],
      },
    )
    f.cone(
      'arm' + n,
      [s * 0.082, 0.585, -0.388],
      [s * 0.084, 0.455, -0.275],
      0.05,
      0.038,
      0.05,
    )
    f.ball('arm' + n, [s * 0.083, 0.525, -0.27], [0.03, 0.085, 0.055], 0.05, {
      rot: [-0.25, 0, 0],
    })
    f.cone(
      'fore' + n,
      [s * 0.083, 0.445, -0.265],
      [s * 0.075, 0.172, -0.283],
      0.0405,
      0.021,
      0.03,
      0.0035,
    )
    f.ball('fore' + n, [s * 0.083, 0.452, -0.237], [0.017, 0.028, 0.02], 0.025)
    f.ball(
      'cannon' + n,
      [s * 0.074, 0.158, -0.284],
      [0.0235, 0.029, 0.0235],
      0.02,
    )
    f.cone(
      'cannon' + n,
      [s * 0.074, 0.152, -0.283],
      [s * 0.074, 0.052, -0.306],
      0.0207,
      0.0235,
      0.02,
    )
    f.ball('cannon' + n, [s * 0.074, 0.13, -0.262], [0.008, 0.011, 0.008], 0.01)
    // Thigh, hamstring, second thigh, tendon, hock.
    f.ball('thigh' + n, [s * 0.07, 0.595, 0.365], [0.049, 0.14, 0.112], 0.05, {
      rot: [0.3, 0, 0],
    })
    f.cone(
      'thigh' + n,
      [s * 0.072, 0.64, 0.375],
      [s * 0.084, 0.49, 0.288],
      0.066,
      0.049,
      0.05,
    )
    f.cone(
      'thigh' + n,
      [s * 0.062, 0.64, 0.442],
      [s * 0.074, 0.475, 0.392],
      0.041,
      0.026,
      0.05,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.084, 0.482, 0.29],
      [s * 0.075, 0.24, 0.455],
      0.05,
      0.0205,
      0.04,
      0.005,
    )
    f.cone(
      'gaskin' + n,
      [s * 0.078, 0.49, 0.392],
      [s * 0.074, 0.245, 0.487],
      0.029,
      0.0085,
      0.04,
    )
    f.ball('shank' + n, [s * 0.074, 0.215, 0.47], [0.0195, 0.032, 0.024], 0.02)
    f.cone(
      'shank' + n,
      [s * 0.074, 0.238, 0.488],
      [s * 0.074, 0.195, 0.476],
      0.0115,
      0.015,
      0.015,
    )
    f.cone(
      'shank' + n,
      [s * 0.074, 0.205, 0.466],
      [s * 0.073, 0.05, 0.439],
      0.0192,
      0.0215,
      0.02,
    )
    // Broad snowshoe paws: arched toes around a single pad.
    for (const [bone, x, z, k] of [
      ['toe' + n, 0.074, -0.31, 1.1],
      ['foot' + n, 0.073, 0.436, 1],
    ]) {
      f.ball(
        bone,
        [s * x, 0.034, z - 0.012],
        [0.033 * k, 0.027, 0.036 * k],
        0.018,
      )
      for (const q of [-1.5, -0.5, 0.5, 1.5]) {
        const long = abs(q) < 1 ? 0.013 : 0
        f.cone(
          bone,
          [s * x + q * 0.0145 * k, 0.036, z - 0.028],
          [s * x + q * 0.0185 * k, 0.018, z - 0.058 * k - long],
          0.0142 * k,
          0.0138 * k,
          0.007,
        )
      }
    }
  }
  for (const [, s] of sides) {
    const g = gaze(s),
      e = eyes(s)
    // Slanted almond opening over an eyeball that stays whole inside.
    f.ball(
      'head',
      [e[0] + g.x * 0.0135, e[1] + g.y * 0.0135, e[2] + g.z * 0.0135],
      [0.0112, 0.0062, 0.0135],
      0.0035,
      { cut: true, rot: [0, s * -0.53, s * 0.3] },
    )
    f.ball(
      'head',
      [s * 0.0088, 0.8825, -0.8865],
      [0.0044, 0.0036, 0.0075],
      0.003,
      { cut: true, rot: [0, s * -0.45, 0] },
    )
  }
  f.cone(
    'head',
    [0, 0.878, -0.8885],
    [0, 0.8585, -0.878],
    0.0011,
    0.0011,
    0.003,
  )
  f.list.at(-1).cut = true
  // A real vaulted mouth. The lips hang past the separately sculpted jaw.
  f.cone('head', [0, 0.836, -0.69], [0, 0.838, -0.864], 0.0305, 0.0172, 0.004)
  f.list.at(-1).cut = true
  f.slice([0, 0.001, 0], [0, -1, 0], 0.004)
  return f
}

function mandible() {
  const f = new Field({ soft: () => 0.01 })
  f.cone('jaw', [0, 0.852, -0.665], [0, 0.839, -0.835], 0.025, 0.0138, 0.02)
  for (const s of [-1, 1])
    f.cone(
      'jaw',
      [s * 0.0185, 0.846, -0.668],
      [s * 0.0074, 0.8425, -0.845],
      0.0225,
      0.0112,
      0.012,
    )
  f.ball('jaw', [0, 0.843, -0.8505], [0.0135, 0.0115, 0.0112], 0.008)
  f.slice([0, lip - 0.0008, 0], [0, 1, 0], 0.003)
  return f
}

// Where the ruff, cape and brush carry their longest hair.
const mane = (y, z) =>
  ramp(-0.17, -0.32, z) * ramp(-0.655, -0.575, z) * ramp(0.5, 0.58, y)

export function coat(x, y, z, n) {
  const ax = abs(x),
    m = noise(x * 21, y * 21, z * 14),
    g = noise(x * 62, y * 62, z * 34),
    b = noise(x * 6 + 7, y * 6, z * 4.5),
    wob = (b - 0.5) * 0.09 + (m - 0.5) * 0.035,
    out = n[0] * sign(x)
  // Agouti: charcoal saddle over silver flanks, fading to cream underneath.
  const top = y + wob - 0.012 * ramp(0.1, 0.4, z)
  let c = blend(C.pale, C.silver, ramp(0.5, 0.63, top))
  c = blend(c, C.buff, 0.22 * ramp(0.45, 0.85, b) * ramp(0.72, 0.6, y))
  c = blend(c, C.slate, 0.88 * ramp(0.585, 0.71, top))
  c = blend(c, C.char, 0.85 * ramp(0.69, 0.775, top))
  // The pale harness band behind the shoulder, under a dark cape.
  const harness =
    1 - min(1, abs(z + 0.075 + (y - 0.62) * 0.42 + wob * 0.6) / 0.062)
  c = blend(
    c,
    C.pale,
    0.62 * harness * ramp(0.52, 0.6, y) * ramp(0.76, 0.69, y),
  )
  const cape = 1 - min(1, abs(z + 0.215 + (y - 0.62) * 0.35 + wob) / 0.075)
  c = blend(c, C.char, 0.55 * cape * ramp(0.55, 0.66, y))
  const under = ramp(-0.25, -0.85, n[1]) * ramp(0.42, 0.47, y)
  c = blend(c, C.cream, under * 0.85)

  let fur = 0.026 + 0.008 * ramp(0.7, 0.78, y) - 0.006 * under,
    lie = 0,
    rough = 0.92,
    frost = 0.035 * ramp(0.72, 0.8, y)
  // Ruff.
  const ruff = mane(y, z)
  if (ruff > 0) {
    const throat = ramp(0.35, -0.45, n[1] - n[2] * 0.55)
    let r = blend(C.silver, C.slate, 0.8 * ramp(0.35, 0.75, g * 0.4 + b * 0.6))
    r = blend(r, C.char, 0.72 * ramp(0.25, 0.85, n[1] + wob * 3))
    r = blend(r, C.buff, 0.22 * ramp(0.35, -0.1, n[1]) * ramp(0.4, 0.75, m))
    r = blend(r, C.cream, 0.72 * throat)
    c = blend(c, r, ruff * 0.9)
    fur += ruff * (0.014 + 0.006 * throat)
    lie = max(lie, 0.35 * throat * ruff)
  }
  // Pale breeches behind the thigh.
  if (z > 0.3 && z < 0.53 && y > 0.4)
    c = blend(c, C.cream, 0.7 * ramp(0.35, 0.85, n[2]) * ramp(0.7, 0.62, y))
  // Brush: dark along the top, black at the tip.
  if (z > 0.47) {
    const t = ramp(0.47, 0.53, z),
      over = ramp(-0.35, 0.65, n[2] * 0.75 + n[1] * 0.66)
    let r = blend(C.pale, C.slate, 0.35 + 0.6 * over)
    r = blend(r, C.char, over * 0.6 * ramp(0.35, 0.7, m))
    r = blend(r, C.char, 0.7 * over * ramp(0.05, 0.02, abs(y - 0.64)))
    r = blend(r, C.char, 0.94 * ramp(0.455, 0.4, y + wob * 0.4))
    c = blend(c, r, t)
    fur = fur * (1 - t) + t * (0.03 + 0.012 * ramp(0.66, 0.55, y))
    frost *= 0.5
  }
  // Legs: buff and cream, with the dark stroke down the front of the forearm.
  if (y < 0.56 && z < 0.52) {
    const down =
      ramp(0.5, 0.33, y + wob * 0.6) * ramp(-0.1, 0.3, abs(out) + 0.35)
    let r = blend(
      C.cream,
      C.buff,
      0.22 + 0.4 * ramp(0.3, 0.8, m) * ramp(-0.4, 0.6, out),
    )
    r = blend(r, C.silver, 0.55 * ramp(0.12, 0.45, y))
    if (z < 0)
      r = blend(
        r,
        C.slate,
        0.62 *
          ramp(0.35, 0.9, -n[2]) *
          ramp(0.15, 0.25, y) *
          ramp(0.46, 0.38, y),
      )
    else r = blend(r, C.tawny, 0.4 * ramp(0.4, 0.9, n[2]) * ramp(0.3, 0.2, y))
    r = blend(r, C.white, 0.45 * ramp(0.1, 0.04, y))
    c = blend(c, r, down)
    const thin = ramp(0.46, 0.24, y)
    fur = fur * (1 - thin) + thin * (0.0085 + 0.004 * ramp(0.2, 0.8, n[2]))
    if (y < 0.07) fur = 0.0085 * ramp(0.004, 0.022, y)
    lie = max(lie, ramp(0.52, 0.38, y))
    frost = 0.45 * ramp(0.2, 0.03, y) * ramp(0.35, 0.65, m)
    // Leathery pads, one heel and four toes, with hair between them.
    if (n[1] < -0.55 && y < 0.03) {
      const px = ax - 0.0735,
        pz = z - (z < 0 ? -0.31 : 0.436),
        k = z < 0 ? 1.1 : 1
      let near = hypot(px * 0.85, pz + 0.008) - 0.0185
      for (const q of [-1.5, -0.5, 0.5, 1.5])
        near = min(
          near,
          hypot(
            px - q * 0.0185 * k,
            (pz + 0.056 * k + (abs(q) < 1 ? 0.012 : 0)) * 0.8,
          ) - 0.0085,
        )
      c = blend(blend(C.slate, C.pale, 0.35), C.skin, ramp(0.002, -0.002, near))
    }
  }
  // Face.
  if (z < -0.58 && y > 0.8) {
    const t = ramp(-0.58, -0.635, z),
      e = eyes(1),
      d = (px, py, pz) => hypot(ax - px, y - py, z - pz),
      ball = d(...e)
    let h = blend(C.silver, C.slate, 0.55 * ramp(0.3, 0.75, g) + 0.2)
    h = blend(h, C.char, 0.6 * ramp(0.2, 0.85, n[1]) * ramp(-0.74, -0.68, z))
    // Warm bridge of the nose, white cheeks, lips and chin.
    h = blend(
      h,
      blend(C.buff, C.slate, 0.55),
      0.85 *
        ramp(0.2, 0.75, n[1]) *
        ramp(-0.7, -0.75, z) *
        ramp(0.03, 0.012, ax),
    )
    const cheek =
      ramp(0.904, 0.884, y + (ax - 0.04) * 0.15) *
      ramp(0.018, 0.034, ax + (0.9 - y) * 0.6)
    h = blend(h, C.white, 0.88 * cheek)
    h = blend(h, C.white, 0.8 * ramp(-0.79, -0.83, z) * ramp(0.884, 0.872, y))
    // Dark stroke running back from the outer corner, pale spots over the eyes.
    const stroke = hypot(
      (ax - 0.05) * 0.5,
      y - 0.9 + (z + 0.69) * 0.25,
      (z + 0.68) * 0.3,
    )
    h = blend(h, C.slate, 0.75 * ramp(0.016, 0.006, stroke))
    h = blend(h, C.cream, 0.8 * ramp(0.0125, 0.005, d(0.024, 0.9345, -0.716)))
    h = blend(h, C.white, 0.6 * ramp(0.014, 0.006, d(0.036, 0.8945, -0.728)))
    h = blend(
      h,
      C.skin,
      ramp(0.0175, 0.0145, ball) *
        ramp(
          -0.4,
          0.05,
          ((ax - e[0]) * 0.5 + (y - e[1]) * 0.06 - (z - e[2]) * 0.86) /
            (ball || 1) -
            0.62,
        ),
    )
    h = blend(
      h,
      C.skin,
      0.8 * ramp(0.008, 0.003, hypot(ax - 0.0215, y - 0.9055, z + 0.7335)),
    )
    const pad = ramp(
      0.0225,
      0.0192,
      hypot(ax * 0.9, (y - 0.8835) * 1.1, z + 0.8745),
    )
    h = blend(h, C.skin, pad)
    h = blend(
      h,
      C.skin,
      0.92 * ramp(0.8518, 0.8472, y) * ramp(-0.695, -0.72, z),
    )
    const within = 0.0305 - (0.0133 * (-0.69 - z)) / 0.174
    const vault =
      z < -0.692 && hypot(x, y - 0.837) < within + 0.0022 && y < 0.87
    if (vault) h = C.gum
    c = blend(c, h, t)
    const front = ramp(-0.665, -0.745, z)
    let f = 0.021 * (1 - front) + 0.0052 * front
    f += 0.006 * cheek * ramp(-0.72, -0.66, z)
    f *= 1 - pad
    if (ball < 0.02) f *= ramp(0.0135, 0.02, ball) * 0.7
    if (vault) f = 0
    fur = fur * (1 - t) + f * t
    lie = lie * (1 - t)
    frost = frost * (1 - t) + 0.16 * t * (1 - pad)
    if (pad > 0.5) rough = 0.34
  }
  const v = 0.8 + 0.42 * g
  return { c: c.map((q) => q * v), fur, lie, rough, frost }
}

// Thick, upright, round-tipped ear: a cupped shell with a furred inside.
function ear(body, bone, s, res) {
  const base = new T.Vector3(s * 0.04, 0.942, -0.63),
    D = new T.Vector3(s * 0.3, 1, 0.06).normalize(),
    F = new T.Vector3(s * 0.34, 0.02, -1)
  F.addScaledVector(D, -F.dot(D)).normalize()
  const S = new T.Vector3().crossVectors(D, F),
    rows = Math.round(16 * res),
    cols = Math.round(12 * res),
    len = 0.094,
    N = cols + 1,
    pos = [],
    index = [],
    meta = []
  for (const inner of [0, 1])
    for (let i = 0; i <= rows; i++) {
      const t = i / rows,
        w = 0.0375 * (1 - 0.28 * t) * max(0, 1 - t ** 3.2) ** 0.55 + 0.0004,
        deep = 1.05 - 0.6 * t
      for (let j = 0; j <= cols; j++) {
        const u = (j / cols) * 2 - 1,
          a = u * PI * 0.47,
          rim = 1 - u ** 4
        const p = base
          .clone()
          .addScaledVector(D, t * len)
          .addScaledVector(S, sin(a) * w)
          .addScaledVector(
            F,
            -cos(a) * w * deep +
              (inner ? 0.0065 * rim * (1 - t * 0.7) : 0) +
              0.012,
          )
        pos.push(p.x, p.y, p.z)
        meta.push([t, inner, abs(u)])
      }
    }
  const half = (rows + 1) * N
  for (const inner of [0, 1])
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = inner * half + i * N + j,
          q = [a, a + N, a + 1, a + 1, a + N, a + N + 1]
        if (inner) q.reverse()
        index.push(...q)
      }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  let k = 0
  body.add(geo, bone, (x, y, z) => {
    const [t, inner, edge] = meta[k++],
      m = 0.8 + 0.4 * noise(x * 90, y * 60, z * 90)
    const c = inner
      ? blend(
          blend(C.pale, C.slate, 0.35 + 0.45 * (1 - edge) + 0.15 * t),
          C.char,
          0.8 * edge ** 4,
        )
      : blend(
          blend(C.buff, C.slate, 0.45),
          C.char,
          0.12 + 0.6 * max(t ** 4, edge ** 5),
        )
    return {
      c: c.map((q) => q * m),
      fur: inner ? 0.013 * (1 - edge * 0.75) * (1 - t * 0.5) : 0.0065,
      frost: 0.1,
    }
  })
}

function eye(body, n, s, res) {
  const g = gaze(s),
    at = eyes(s),
    turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), g),
    r = 0.0122
  // Concentric rings around the visual axis give a crisp pupil and iris.
  const rings = [0, 0.13, 0.2, 0.215, 0.3, 0.42, 0.52, 0.56, 0.63, 0.8, 1.2, PI]
  const geo = new T.SphereGeometry(r, Math.round(26 * res), rings.length - 1),
    p = geo.attributes.position,
    nn = geo.attributes.normal,
    across = Math.round(26 * res) + 1,
    v = new T.Vector3(),
    ring = []
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / across),
      a = ((i % across) / (across - 1)) * PI * 2,
      th = rings[row]
    v.set(sin(th) * cos(a), cos(th), sin(th) * sin(a)).applyQuaternion(turn)
    nn.setXYZ(i, v.x, v.y, v.z)
    p.setXYZ(i, at[0] + v.x * r, at[1] + v.y * r, at[2] + v.z * r)
    ring.push([th, a])
  }
  const idx = []
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < across - 1; j++) {
      const a = i * across + j
      idx.push(a, a + 1, a + across, a + 1, a + across + 1, a + across)
    }
  geo.setIndex(idx)
  let k = 0
  const amber = [0.62, 0.235, 0.022],
    gold = [0.86, 0.46, 0.07],
    dark = [0.09, 0.03, 0.008]
  body.add(geo, 'head', () => {
    const [th, a] = ring[k++]
    let c = [0.002, 0.002, 0.002]
    if (th > 0.205) {
      c = blend(gold, amber, ramp(0.22, 0.48, th))
      c = c.map(
        (q) => q * (0.8 + 0.4 * noise(cos(a) * 9 + 20, sin(a) * 9 + 20, 1)),
      )
      c = blend(c, dark, ramp(0.5, 0.57, th))
      c = blend(c, [0.02, 0.012, 0.01], ramp(0.6, 0.7, th))
    }
    return { c, rough: 0.05 }
  })
  // An upper lid that slides down over the cornea to blink.
  const lid = new T.SphereGeometry(r * 1.07, 14, 7, 0, PI * 2, 0, PI * 0.5)
  lid.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      new T.Vector3(g.x * -0.25, 1, g.z * -0.25).normalize(),
    ),
  )
  lid.translate(...at)
  body.add(lid, 'lid' + n, { c: C.skin, rough: 0.8 })
}

function mouth(body, res) {
  const tooth = { c: C.tooth, rough: 0.3 },
    spike = (bone, x, y, z, r, len, lean = 0) =>
      body.add(
        new T.ConeGeometry(r, abs(len), 7, 2)
          .scale(0.8, 1, 1)
          .rotateX(len < 0 ? PI + lean : -lean)
          .translate(x, y + len / 2, z),
        bone,
        tooth,
      )
  for (const [, s] of sides) {
    spike('head', s * 0.0125, lip + 0.003, -0.8475, 0.0029, -0.0145, 0.12)
    spike('jaw', s * 0.0095, lip - 0.003, -0.8525, 0.0025, 0.0115, 0.12)
    for (let i = 0; i < 3; i++) {
      spike(
        'head',
        s * (0.0022 + i * 0.0033),
        lip + 0.002,
        -0.863 + i * 0.0018,
        0.0015,
        -0.0042,
      )
      spike(
        'jaw',
        s * (0.0018 + i * 0.0026),
        lip - 0.002,
        -0.8585 + i * 0.0014,
        0.0013,
        0.0032,
      )
    }
    for (let i = 0; i < 6; i++) {
      const z = -0.828 + i * 0.0165,
        big = i === 3 || i === 4 ? 1.5 : 1
      spike(
        'head',
        s * (0.0155 + i * 0.0028),
        lip + 0.002,
        z,
        0.0048,
        -0.0058 * big,
      )
      spike(
        'jaw',
        s * (0.0125 + i * 0.0028),
        lip - 0.002,
        z + 0.005,
        0.0046,
        0.0045 * big,
      )
    }
  }
  const tongue = new T.SphereGeometry(
    1,
    Math.round(14 * res),
    Math.round(12 * res),
  )
  const p = tongue.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    p.setXYZ(
      i,
      x * 0.0125,
      lip - 0.0025 + (y - 0.35 * (1 - x * x)) * 0.0042,
      -0.775 + z * 0.062,
    )
  }
  tongue.computeVertexNormals()
  body.add(tongue, 'tongue', { c: C.tongue, rough: 0.36 })
}

const short = (z) => (z < -0.735 ? -0.735 + (z + 0.735) * 0.86 : z)

export function wolf(detail) {
  const body = new Body(wolfBones),
    f = anatomy(),
    k = detail ? 1 : 2,
    res = detail ? 1 : 0.6
  const seam = 0.43,
    brush = 0.522,
    lap = 0.009 * k
  const inHead = (y, z) => (y - 0.86) * 0.3 - (z + 0.612) * 0.954
  body.carve(f, [-0.17, 0.39, -0.7], [0.17, 1.0, 0.56], 0.0145 * k, coat, {
    keep: (x, y, z) => y > seam - lap && z < brush + lap && inHead(y, z) < lap,
    occlude: 0.1,
  })
  body.carve(f, [-0.08, 0.32, 0.49], [0.08, 0.72, 0.72], 0.0118 * k, coat, {
    keep: (x, y, z) => z > brush - lap,
    occlude: 0.05,
  })
  body.carve(f, [-0.09, 0.79, -0.905], [0.09, 0.995, -0.57], 0.0042 * k, coat, {
    keep: (x, y, z) => inHead(y, z) > -lap,
    occlude: 0.028,
  })
  body.carve(
    mandible(),
    [-0.06, 0.815, -0.875],
    [0.06, 0.88, -0.635],
    0.0042 * k,
    (x, y, z, n) => {
      const inside = n[1] > 0.6 && y > lip - 0.004,
        edge = ramp(lip - 0.005, lip - 0.002, y),
        g = 0.85 + 0.35 * noise(x * 80, y * 80, z * 50)
      return {
        c: inside
          ? C.gum
          : blend(
              blend(C.white, C.silver, 0.45 * ramp(-0.8, -0.72, z)),
              C.skin,
              edge * 0.92,
            ).map((q) => q * g * 0.9),
        fur: inside
          ? 0
          : 0.0052 * (1 - edge) + 0.007 * ramp(-0.74, -0.68, z) * (1 - edge),
        rough: inside ? 0.4 : 0.92,
      }
    },
    { occlude: 0.02 },
  )
  for (const [z, w] of [
    [-0.42, 0.26],
    [0.2, 0.34],
  ])
    for (const s of [0, 1])
      body.carve(
        f,
        [s ? 0.012 : -0.15, -0.02, z],
        [s ? 0.15 : -0.012, seam + 0.05, z + w],
        0.0072 * k,
        coat,
        {
          keep: (x, y, zz) => y < seam + lap && zz < brush + lap,
          occlude: 0.04,
        },
      )
  for (const [n, s] of sides) {
    ear(body, 'ear' + n, s, res)
    eye(body, n, s, res)
    for (const [bone, x, z, q] of [
      ['toe' + n, 0.074, -0.31, 1.1],
      ['foot' + n, 0.073, 0.436, 1],
    ])
      for (const i of [-1.5, -0.5, 0.5, 1.5])
        body.add(
          new T.ConeGeometry(0.0046, 0.021, 6, 1)
            .rotateX(-PI / 2 - 0.42)
            .translate(
              s * x + i * 0.0188 * q,
              0.0135,
              z - 0.0775 * q - (abs(i) < 1 ? 0.0135 : 0),
            ),
          bone,
          { c: C.claw, rough: 0.42 },
        )
  }
  mouth(body, res)
  if (detail)
    for (const [, s] of sides)
      for (let i = 0; i < 9; i++) {
        const row = i % 3,
          a = (Math.floor(i / 3) - 1) * 0.5
        body.tube(
          [
            [
              s * (0.0165 + row * 0.0022),
              0.8685 + a * 0.006,
              -0.846 + row * 0.012,
            ],
            [
              s * (0.043 + row * 0.003),
              0.869 + a * 0.024,
              -0.838 + row * 0.014,
            ],
            [
              s * (0.071 + row * 0.004),
              0.857 + a * 0.046,
              -0.812 + row * 0.016,
            ],
          ],
          [0.0005, 0.00032, 0.0001],
          'head',
          { c: i % 2 ? [0.6, 0.58, 0.54] : [0.03, 0.03, 0.03], rough: 0.6 },
          { sides: 3, steps: 6 },
        )
      }
  // Final proportions: a wolf's broad face and blunt muzzle.
  const p = body.p
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] > -0.58 || p[i + 1] < 0.78) continue
    p[i] *= 1 + 0.14 * ramp(-0.58, -0.66, p[i + 2])
    p[i + 2] = short(p[i + 2])
  }
  return body
}
