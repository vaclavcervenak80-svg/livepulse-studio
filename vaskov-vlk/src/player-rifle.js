// The were-human's hunting rifle: one merged mesh, seen in the hands of the
// body from outside and along the barrel from behind the eyes.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp01, lerp } from './wildlife/sculpt.js'
import { hunterBones } from './wildlife/hunter.js'

const { PI, sin, cos, exp, min, max, sqrt } = Math
const recoilLength = 0.18
const at = Object.fromEntries(hunterBones.map((b) => [b.name, b.at]))

function paint(g, hex) {
  g = g.index ? g.toNonIndexed() : g
  g.deleteAttribute('uv')
  const c = new T.Color(hex),
    n = g.attributes.position.count,
    v = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(v, i * 3)
  return g.setAttribute('color', new T.BufferAttribute(v, 3))
}
const box = (w, h, l, x, y, z, tilt = 0) =>
  new T.BoxGeometry(w, h, l).rotateX(tilt).translate(x, y, z)
const tube = (r0, r1, l, x, y, z, n = 14) =>
  new T.CylinderGeometry(r1, r0, l, n).rotateX(-PI / 2).translate(x, y, z)
const limb = (a, b, r0, r1) => {
  const p = new T.Vector3(...a),
    d = new T.Vector3(...b).sub(p)
  return new T.CylinderGeometry(r1, r0, d.length(), 12)
    .applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        d.clone().normalize(),
      ),
    )
    .translate(...p.addScaledVector(d, 0.5).toArray())
}
let gun
/** Trigger grip at the origin, muzzle toward -z. */
export function rifleGeometry() {
  if (gun) return gun
  const walnut = 0x7d4320,
    dark = 0x4a2613,
    steel = 0x262a2f,
    bright = 0x9aa3aa
  // Butt, comb and wrist drawn as one side profile.
  const side = new T.Shape()
  side.moveTo(0.03, 0.028)
  side.lineTo(-0.09, 0.012)
  side.lineTo(-0.35, 0.004)
  side.lineTo(-0.35, -0.128)
  side.lineTo(-0.13, -0.054)
  side.quadraticCurveTo(-0.07, -0.1, -0.035, -0.088)
  side.quadraticCurveTo(-0.02, -0.03, 0.03, -0.022)
  const stock = new T.ExtrudeGeometry(side, {
    depth: 0.03,
    bevelSize: 0.007,
    bevelThickness: 0.007,
    bevelSegments: 2,
  })
    .translate(0, 0, -0.015)
    .rotateY(PI / 2)
  gun = mergeGeometries([
    paint(stock, walnut),
    paint(box(0.048, 0.136, 0.018, 0, -0.062, 0.358), 0x17130f),
    paint(box(0.042, 0.042, 0.42, 0, -0.006, -0.22), walnut),
    paint(box(0.046, 0.03, 0.05, 0, -0.008, -0.42), dark),
    paint(box(0.036, 0.042, 0.23, 0, 0.033, -0.085), steel),
    paint(box(0.026, 0.064, 0.078, 0, -0.05, -0.105, -0.12), steel),
    paint(tube(0.0155, 0.0105, 0.6, 0, 0.034, -0.49), steel),
    paint(tube(0.015, 0.015, 0.045, 0, 0.034, -0.785), 0x111316),
    paint(box(0.005, 0.026, 0.018, 0, 0.056, -0.755), 0xffa64a),
    // Bolt handle, trigger and guard.
    paint(
      limb([0.015, 0.035, -0.02], [0.066, 0.012, -0.006], 0.006, 0.006),
      bright,
    ),
    paint(
      new T.SphereGeometry(0.012, 10, 8).translate(0.07, 0.01, -0.005),
      bright,
    ),
    paint(
      new T.TorusGeometry(0.027, 0.004, 6, 16, PI)
        .rotateY(PI / 2)
        .rotateX(PI)
        .translate(0, -0.024, -0.035),
      steel,
    ),
    paint(box(0.006, 0.026, 0.006, 0, -0.033, -0.032, 0.25), bright),
    // Telescopic sight on two rings.
    paint(tube(0.0145, 0.0145, 0.2, 0, 0.092, -0.085), 0x15181c),
    paint(tube(0.0145, 0.025, 0.045, 0, 0.092, -0.205), 0x15181c),
    paint(tube(0.022, 0.0145, 0.04, 0, 0.092, 0.035), 0x15181c),
    paint(tube(0.0215, 0.0215, 0.003, 0, 0.092, -0.2285), 0x6db7e8),
    paint(box(0.014, 0.036, 0.014, 0, 0.07, -0.03), bright),
    paint(box(0.014, 0.036, 0.014, 0, 0.07, -0.14), bright),
  ])
  return gun
}
const metal = () =>
  new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.22,
  })
export const armed = (game) =>
  !!game.human && game.ammo > 0 && !(game.throwTime > 0)
const jolt = (game) => clamp01((game.recoil || 0) / recoilLength)

/** Puts the rifle in the traveler's hands. Run after the gait is solved. */
export function carriedRifle(man) {
  let skeleton
  man.traverse((o) => (skeleton ||= o.skeleton))
  const bones = Object.fromEntries(
    hunterBones.map((b, i) => [b.name, skeleton.bones[i]]),
  )
  const mesh = new T.Mesh(rifleGeometry(), metal())
  mesh.name = 'player-rifle'
  mesh.castShadow = true
  mesh.visible = false
  bones.chest.add(mesh)
  const vec = (p, q) => new T.Vector3(...p).sub(new T.Vector3(...q))
  const arms = [
    ['L', -1],
    ['R', 1],
  ].map(([n, s]) => {
    const upper = vec(at['fore' + n], at['arm' + n]),
      lower = vec([s * 0.372, 0.925, -0.02], at['fore' + n])
    return {
      n,
      root: vec(at['arm' + n], at.chest),
      l1: upper.length(),
      l2: lower.length(),
      d1: upper.normalize(),
      d2: lower.normalize(),
      grip:
        s > 0
          ? new T.Vector3(0.03, -0.075, 0.075)
          : new T.Vector3(-0.03, -0.06, -0.2),
      pole: new T.Vector3(s * (s > 0 ? 0.75 : 0.35), -1, 0.25).normalize(),
    }
  })
  const body = new T.Quaternion(),
    hold = new T.Quaternion(),
    q1 = new T.Quaternion(),
    q2 = new T.Quaternion(),
    euler = new T.Euler(),
    [spot, wrist, line, pole, upper, lower] = Array.from(
      { length: 6 },
      () => new T.Vector3(),
    )
  let aim = 0,
    ready = 0
  /** True while the body should square up to the player's view. */
  const update = (game, dt) => {
    mesh.visible = armed(game)
    if (!mesh.visible) {
      aim = ready = 0
      return
    }
    const kick = jolt(game)
    ready = kick ? 1.1 : max(0, ready - dt)
    // A shot is instant, so the stock is already at the shoulder when it goes.
    aim = kick ? max(aim, 0.9) : aim
    aim += ((ready ? 1 : 0) - aim) * (1 - exp(-dt * (ready ? 16 : 5)))
    bones.chest.rotation.y -= 0.42 * aim
    bones.chest.rotation.x += 0.09 * kick
    bones.head.rotation.y += 0.42 * aim
    body.copy(bones.pelvis.quaternion).multiply(bones.chest.quaternion).invert()
    spot
      .set(
        lerp(0.12, 0.075, aim),
        lerp(1.23, 1.535, aim) - at.chest[1] + 0.02 * kick,
        lerp(-0.27, -0.36, aim) + 0.075 * kick,
      )
      .applyQuaternion(body)
    hold
      .setFromEuler(
        euler.set(
          lerp(-0.2, 0, aim) + 0.16 * kick,
          lerp(0.3, 0, aim),
          0,
          'YXZ',
        ),
      )
      .premultiply(body)
    mesh.position.copy(spot)
    mesh.quaternion.copy(hold)
    for (const l of arms) {
      wrist.copy(l.grip).applyQuaternion(hold).add(spot)
      line.copy(wrist).sub(l.root)
      const far = min(line.length(), (l.l1 + l.l2) * 0.999)
      line.normalize()
      pole.copy(l.pole).applyQuaternion(body)
      pole.addScaledVector(line, -pole.dot(line)).normalize()
      const c = clamp01((l.l1 ** 2 + far ** 2 - l.l2 ** 2) / (2 * l.l1 * far))
      upper
        .copy(line)
        .multiplyScalar(c)
        .addScaledVector(pole, sqrt(1 - c * c))
      lower
        .copy(line)
        .multiplyScalar(far)
        .addScaledVector(upper, -l.l1)
        .normalize()
      q1.setFromUnitVectors(l.d1, upper)
      q2.setFromUnitVectors(l.d2, lower)
      bones['arm' + l.n].quaternion.copy(q1)
      bones['fore' + l.n].quaternion.copy(q1).invert().multiply(q2)
    }
  }
  update.facing = (game) => armed(game) && (jolt(game) > 0 || ready > 0)
  return update
}

/** The same rifle from behind the eyes. */
export function heldRifle(camera, light) {
  const group = new T.Group(),
    skin = light(
      new T.MeshStandardMaterial({ color: 0xa8765a, roughness: 0.8 }),
    )
  group.name = 'view-rifle'
  group.add(new T.Mesh(rifleGeometry(), light(metal())))
  const fist = (x, y, z, s) => {
    const parts = [
      new T.SphereGeometry(0.036, 14, 10)
        .scale(0.9, 0.75, 1.15)
        .translate(x, y, z),
    ]
    for (let i = 0; i < 4; i++)
      parts.push(
        new T.CapsuleGeometry(0.0105, 0.034, 3, 8)
          .rotateZ(s * 0.35)
          .translate(x - s * 0.026, y + 0.018, z - 0.032 + i * 0.021),
      )
    return parts
  }
  const hands = mergeGeometries([
    ...fist(0.026, -0.06, 0.035, 1),
    ...fist(-0.026, -0.042, -0.3, -1),
    limb([0.032, -0.066, 0.05], [0.1, -0.2, 0.36], 0.031, 0.043),
    limb([-0.032, -0.052, -0.29], [-0.27, -0.27, 0.06], 0.031, 0.045),
  ])
  group.add(new T.Mesh(hands, skin))
  group.visible = false
  camera.add(group)
  const update = (game, visible, motion = 1) => {
    group.visible = visible && armed(game)
    if (!group.visible) return
    const kick = jolt(game) * (motion ? 1 : 0.4),
      go = motion * min(1, (game.speed || 0) / 5),
      beat = game.steps || 0
    group.position.set(
      0.15 + 0.009 * go * sin(beat),
      -0.17 + 0.007 * go * cos(beat * 2) + 0.018 * kick,
      -0.4 + 0.085 * kick,
    )
    group.rotation.set(0.025 + 0.13 * kick, 0.055, -0.03 * kick)
  }
  update.skin = skin
  return update
}
