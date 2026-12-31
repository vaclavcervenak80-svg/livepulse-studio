import { playerSize } from './player.js'
import * as T from 'three'
import { height } from './sim.js'

const { sin, cos } = Math
const smooth = T.MathUtils.smoothstep

export function territory(scene) {
  const drops = new T.InstancedMesh(
    new T.SphereGeometry(1, 6, 5),
    new T.MeshStandardMaterial({
      color: 0xffce53,
      emissive: 0x603400,
      roughness: 0.22,
      transparent: true,
      opacity: 0.73,
      depthWrite: false,
    }),
    100,
  )
  drops.frustumCulled = false
  scene.add(drops)
  const up = new T.Vector3(0, 1, 0),
    side = new T.Vector3(),
    start = new T.Vector3(),
    impact = new T.Vector3(),
    delta = new T.Vector3(),
    vel = new T.Vector3(),
    dummy = new T.Object3D()
  const aim = new T.Camera(),
    look = new T.Vector3()
  let mix = 0,
    previous
  function bead(r, l) {
    dummy.scale.set(r, l, r)
    dummy.quaternion.setFromUnitVectors(up, vel.normalize())
    dummy.updateMatrix()
    drops.setMatrixAt(drops.count++, dummy.matrix)
  }
  return (game, actors, camera, dt, bodyYaw) => {
    const third = bodyYaw !== null
    drops.count = 0
    const f = game.markProgress,
      t = game.time
    if (previous !== game) {
      mix = 0
      previous = game
    }
    if (f) {
      const model = actors[game.actors.indexOf(game.markSpot)]
      if (model) model.markPoint(impact)
      else {
        const p = game.groundMark
        impact.set(p.x, height(p.x, p.z) + 0.025, p.z)
      }
      look.copy(impact)
      look.y -= 0.075
      mix = smooth(f, 0, 0.18) * (1 - smooth(f, 0.91, 1))
    } else mix = Math.max(0, mix - dt * 6)
    if (!mix) return
    // Turn the wolf's head toward the vest while leaving player aim intact.
    aim.position.copy(camera.position)
    aim.lookAt(look)
    if (!third) camera.quaternion.slerp(aim.quaternion, mix)
    if (f < 0.14 || f > 0.94) return

    side.set(1, 0, 0).applyQuaternion(camera.quaternion)
    start.copy(camera.position).addScaledVector(side, 0.23)
    start.y -= game.human ? 1 : 0.44 * playerSize
    if (third) {
      const p = game.wolf
      const back = game.human ? -0.12 : 0.27 * playerSize
      const flank = game.human ? 0 : 0.138 * playerSize
      start.set(
        p.x - back * sin(bodyYaw) + flank * cos(bodyYaw),
        height(p.x, p.z) + (game.human ? 0.86 : 0.48 * playerSize),
        p.z + back * cos(bodyYaw) + flank * sin(bodyYaw),
      )
    }
    impact.addScaledVector(side, 0.032 * sin(13 * t))
    delta.subVectors(impact, start)
    // Trace a short ballistic arc from beneath the wolf's flank. The stream
    // reaches the coat after the first drops, then breaks up at the end.
    const length = delta.length()
    const rise = Math.min(0.84, 0.28 + length * 0.26)
    const head = Math.min(1, (f - 0.14) / 0.12),
      tail = Math.max(0, (f - 0.82) / 0.12)
    for (let i = 0; i < 66; i++) {
      const u = (i + 0.5) / 66
      if (u > head || u < tail) continue
      dummy.position.copy(start).addScaledVector(delta, u)
      dummy.position.y += rise * u * (1 - u)
      dummy.position.addScaledVector(side, 0.004 * sin(u * 24 - t * 38) * u)
      vel.copy(delta)
      vel.y += rise * (1 - 2 * u)
      const r = (0.0055 + 0.0015 * sin(52 * u - t * 39)) * (1 - 0.35 * u)
      bead(r, (vel.length() / 66) * (0.86 - 0.26 * u))
    }
    if (head === 1) {
      for (let i = 0; i < 28; i++) {
        const u = (t * 5.6 + 0.618 * i) % 1,
          a = i * 2.4
        dummy.position.copy(impact)
        vel.set(cos(a) * 0.14, 0.54 * (1 - 2 * u), sin(a) * 0.14)
        dummy.position.x += vel.x * u
        dummy.position.z += vel.z * u
        dummy.position.y += 0.54 * u * (1 - u) - 0.036 * u
        bead(0.0035, 0.009 * (1 - u) + 0.003)
      }
    }
    drops.instanceMatrix.needsUpdate = true
  }
}
