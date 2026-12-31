import * as T from 'three'
import { Body, Field, noise, rgb, blend, ramp } from './sculpt.js'
import { deerBones } from './deer.js'

const joints = {
  pelvis: [0, 0.86, 0.49],
  spine: [0, 0.92, 0],
  chest: [0, 0.97, -0.4],
  neck: [0, 1, -0.62],
  nape: [0, 1, -0.78],
  head: [0, 1.01, -0.96],
  jaw: [0, 0.922, -1.04],
  tail: [0, 0.88, 0.84],
}
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
]) {
  for (const [joint, x, y, z] of [
    ['ear', 0.15, 1.16, -0.89],
    ['arm', 0.22, 0.87, -0.46],
    ['fore', 0.24, 0.61, -0.33],
    ['cannon', 0.25, 0.29, -0.48],
    ['toe', 0.25, 0.1, -0.5],
    ['thigh', 0.218, 0.88, 0.48],
    ['gaskin', 0.227, 0.55, 0.33],
    ['shank', 0.24, 0.32, 0.62],
    ['foot', 0.24, 0.1, 0.56],
  ])
    joints[joint + n] = [s * x, y, z]
}
export const bearBones = deerBones.map((b) => ({ ...b, at: joints[b.name] }))
export function bear(detail) {
  const b = new Body(bearBones),
    f = new Field({
      soft: () => 0.064,
      warp: (x, y, z) => 0.011 * (noise(x * 13, y * 12, z * 13) - 0.5),
    })
  const dark = rgb(0x211712),
    rust = rgb(0x795138),
    tip = rgb(0xb98d63)
  const ball = (name, at, r, k) => f.ball(name, at, r, k)
  ball('pelvis', [0, 0.81, 0.43], [0.38, 0.42, 0.466], 0.13)
  ball('spine', [0, 0.812, 0.018], [0.39, 0.426, 0.52], 0.15)
  ball('chest', [0, 0.86, -0.353], [0.404, 0.491, 0.48], 0.13)
  ball('neck', [0, 1.07, -0.54], [0.32, 0.306, 0.36], 0.124)
  ball('nape', [0, 0.993, -0.729], [0.282, 0.336, 0.327], 0.132)
  ball('head', [0, 1, -0.968], [0.234, 0.245, 0.233], 0.076)
  f.cone('head', [0, 0.977, -1.057], [0, 0.921, -1.269], 0.16, 0.093, 0.052)
  ball('jaw', [0, 0.85, -1.13], [0.114, 0.075, 0.163], 0.03)
  const part = (bone, x, y, z, a, c, d, col, rough = 0.73) => {
    b.add(
      new T.SphereGeometry(1, detail ? 18 : 10, detail ? 12 : 6)
        .scale(a, c, d)
        .translate(x, y, z),
      bone,
      { c: rgb(col), rough },
    )
  }
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    ball('ear' + n, [s * 0.166, 1.19, -0.915], [0.086, 0.101, 0.057], 0.025)
    part('ear' + n, s * 0.172, 1.2, -0.949, 0.058, 0.068, 0.029, 0x35231c)
    part('head', s * 0.124, 1.037, -1.155, 0.031, 0.023, 0.021, 0x120b08, 0.13)
    part('head', s * 0.13, 1.044, -1.173, 0.006, 0.005, 0.004, 0xc7ad91, 0.2)
    for (const parts of [
      ['thigh', 'gaskin', 'shank', 'foot'],
      ['arm', 'fore', 'cannon', 'toe'],
    ]) {
      const [a, h, j, k] = parts.map((name) => name + n)
      f.cone(a, joints[a], joints[h], 0.19, 0.15, 0.097, 0.023)
      f.cone(h, joints[h], joints[j], 0.15, 0.105, 0.068, 0.013)
      f.cone(j, joints[j], joints[k], 0.11, 0.107, 0.045)
      const [x, , z] = joints[k]
      ball(k, [x, 0.084, z - 0.05], [0.13, 0.09, 0.175], 0.053)
      for (let i = -2; i < 3; i++) {
        const l = z - 0.196 + 0.013 * i * i
        ball(k, [x + 0.045 * i, 0.068, l], [0.037, 0.057, 0.061], 0.015)
        part(k, x + 0.045 * i, 0.05, l - 0.052, 0.012, 0.016, 0.042, 0x897762)
      }
    }
  }
  part('head', 0, 0.957, -1.345, 0.085, 0.055, 0.044, 0x151212, 0.21)
  part('jaw', 0, 0.875, -1.265, 0.091, 0.008, 0.051, 0x170e0c)
  f.slice([0, 0.005, 0], [0, -1, 0], 0.01)
  b.carve(
    f,
    [-0.52, -0.05, -1.42],
    [0.52, 1.52, 1],
    detail ? 0.017 : 0.036,
    (x, y, z) => {
      const grain = noise(8 * x, 7 * y, 10 * z),
        back = ramp(0.54, 1.34, y)
      const face = ramp(-1.084, -1.31, z)
      return {
        c: blend(
          blend(dark, rust, 0.09 + back * (grain * 0.58 + 0.3)),
          tip,
          face * 0.78,
        ),
        fur: 0.008 + 0.067 * back * (1 - face),
        frost: 0.3 * back,
        lie: ramp(0.64, 0.23, y),
      }
    },
  )
  return b
}
