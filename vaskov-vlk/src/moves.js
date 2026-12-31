// Airborne and throwing poses, laid over whatever the gait has already solved.
import * as T from 'three'
import { clamp01, lerp, ramp } from './wildlife/sculpt.js'
import { hunterBones } from './wildlife/hunter.js'

const { sin, PI, max, min } = Math
const sides = ['L', 'R']
export const throwLength = 0.45

/** Extension on the way up, a tuck at the top and a reach for the landing. */
export function leapShape(height = 0, velocity = 0) {
  const air = ramp(0, 0.28, height),
    up = air * clamp01(velocity / 3.2),
    down = air * clamp01(-velocity / 3.2)
  return { air, up, down, tuck: max(0, air - up - down) }
}
export function leap(bones, { height, velocity }) {
  const { air, up, down, tuck } = leapShape(height, velocity)
  if (!air) return
  const pitch = 0.34 * up - 0.26 * down
  bones.pelvis.rotation.x += pitch
  bones.loin.rotation.x += 0.1 * up - 0.12 * tuck
  bones.back.rotation.x += 0.08 * up - 0.12 * tuck
  // The gaze stays on the landing while the trunk pitches under it.
  bones.neck.rotation.x -= pitch * 0.55
  bones.head.rotation.x -= pitch * 0.35
  for (const n of sides) {
    bones['arm' + n].rotation.x += 0.5 * up + 0.3 * tuck + 0.62 * down
    bones['fore' + n].rotation.x += 0.65 * up + 0.55 * tuck - 0.12 * down
    bones['cannon' + n].rotation.x -= 0.55 * up + 0.5 * tuck - 0.35 * down
    bones['thigh' + n].rotation.x += -0.62 * up + 0.35 * tuck + 0.42 * down
    bones['gaskin' + n].rotation.x += 0.3 * up - 0.35 * tuck
    bones['shank' + n].rotation.x -= 0.3 * up - 0.25 * tuck
  }
  for (let i = 1; i <= 5; i++)
    bones['tail' + i].rotation.x += (i === 1 ? 0.5 : 0.08) * (down - 0.6 * up)
}

/**
 * u runs 0..1 through the throw. The simulation looses its stone on the first
 * frame, so the cock is a flick and most of the time is follow-through.
 */
export function throwShape(u) {
  const cock = ramp(0, 0.1, u),
    whip = ramp(0.1, 0.36, u),
    settle = ramp(0.58, 1, u)
  const hold = cock * (1 - settle)
  return {
    hold,
    arm: lerp(3.7, 0.75, whip),
    elbow: lerp(1.45, 0.12, whip),
    twist: lerp(-0.68, 0.62, whip),
    bow: lerp(0.16, -0.36, whip),
    stone: u < 0.2,
  }
}
export const throwing = (time) =>
  time > 0 ? 1 - min(1, time / throwLength) : null

const pebble = () =>
  new T.Mesh(
    new T.IcosahedronGeometry(0.062, 1).scale(1.12, 0.86, 1),
    new T.MeshStandardMaterial({
      color: 0x77787a,
      roughness: 0.94,
      flatShading: true,
    }),
  )

/** Gives the were-human an overhand throw, seen from outside. */
export function thrower(man) {
  let skeleton
  man.traverse((o) => (skeleton ||= o.skeleton))
  const bones = Object.fromEntries(
    hunterBones.map((b, i) => [b.name, skeleton.bones[i]]),
  )
  const stone = pebble()
  stone.position.set(0.07, -0.3, -0.055)
  stone.castShadow = true
  stone.visible = false
  bones.foreR.add(stone)
  return (time) => {
    const u = throwing(time)
    stone.visible = u !== null && throwShape(u).stone
    if (u === null) return
    const p = throwShape(u),
      k = p.hold
    bones.chest.rotation.y += p.twist * k
    bones.chest.rotation.x += p.bow * k
    bones.head.rotation.y -= p.twist * k * 0.9
    const arm = bones.armR.rotation,
      fore = bones.foreR.rotation
    arm.x = lerp(arm.x, p.arm, k)
    arm.z = lerp(arm.z, 0.12, k)
    fore.x = lerp(fore.x, p.elbow, k)
    // The free arm points at the target, then is pulled in as the hips turn.
    const guide = bones.armL.rotation
    guide.x = lerp(guide.x, lerp(1.35, -0.45, ramp(0.1, 0.4, u)), k)
    guide.z = lerp(guide.z, -0.3, k)
  }
}

/** The same throw from behind the eyes. */
export function throwingArm(camera, light) {
  const arm = new T.Group(),
    skin = light(
      new T.MeshStandardMaterial({ color: 0xa8765a, roughness: 0.8 }),
    )
  const part = (geometry, x, y, z) => {
    const o = new T.Mesh(geometry, skin)
    o.position.set(x, y, z)
    arm.add(o)
  }
  part(
    new T.CylinderGeometry(0.034, 0.052, 0.4, 14)
      .rotateX(-PI / 2)
      .translate(0, 0, 0.2),
    0,
    0,
    0,
  )
  part(new T.SphereGeometry(0.047, 14, 10).scale(1, 0.72, 1.15), 0, 0, -0.03)
  for (let i = 0; i < 4; i++)
    part(
      new T.CapsuleGeometry(0.0115, 0.036, 3, 8).rotateX(PI / 2 - 0.5),
      -0.031 + i * 0.021,
      0.012,
      -0.083,
    )
  const stone = pebble()
  light(stone.material)
  stone.position.set(0, 0.045, -0.082)
  arm.add(stone)
  arm.visible = false
  camera.add(arm)
  return (time, visible) => {
    const u = visible ? throwing(time) : null
    arm.visible = u !== null
    if (u === null) return
    const p = throwShape(u),
      whip = ramp(0.1, 0.36, u),
      away = 1 - p.hold
    stone.visible = p.stone
    arm.position.set(
      lerp(0.34, 0.02, whip),
      lerp(0.2, -0.2, whip) - 0.45 * away,
      lerp(-0.34, -0.62, sin((PI / 2) * whip)) + 0.15 * away,
    )
    arm.rotation.set(lerp(0.95, -0.35, whip), lerp(-0.2, 0.42, whip), 0)
  }
}
