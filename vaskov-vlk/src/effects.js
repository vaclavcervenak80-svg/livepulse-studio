import { playerSize } from './player.js'
import * as T from 'three'
import { height } from './sim.js'
const { sin, cos } = Math
function glow() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d'),
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'white')
  r.addColorStop(0.3, '#ffffff96')
  r.addColorStop(1, '#ffffff00')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(c)
}
export function effects(scene) {
  const spot = glow()
  const cloud = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: spot,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      toneMapped: false,
    }),
    2048,
  )
  const shadow = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: spot,
      transparent: true,
      color: 0x121c29,
      opacity: 0.69,
      depthWrite: false,
    }),
    128,
  )
  const line = new T.InstancedMesh(
    new T.CylinderGeometry(0.011, 0.007, 1, 6),
    new T.MeshBasicMaterial({
      color: 0xffcf72,
      transparent: true,
      opacity: 0.82,
      toneMapped: false,
    }),
    24,
  )
  for (const o of [cloud, shadow, line]) {
    o.frustumCulled = false
    scene.add(o)
  }
  const dummy = new T.Object3D(),
    col = new T.Color(),
    up = new T.Vector3(0, 1, 0),
    dir = new T.Vector3()
  function add(mesh) {
    if (mesh.count >= mesh.instanceMatrix.count) return
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++, dummy.matrix)
  }
  function puff(cam, x, y, z, r, tint) {
    if (cloud.count >= cloud.instanceMatrix.count) return
    dummy.position.set(x, y, z)
    dummy.quaternion.copy(cam.quaternion)
    dummy.scale.setScalar(r)
    cloud.setColorAt(cloud.count, col.setHex(tint))
    add(cloud)
  }
  return (g, cam, bodyYaw, models) => {
    cloud.count = shadow.count = line.count = 0
    if (bodyYaw !== null && !g.hidden && g.lift < 0.4) {
      const { x, z } = g.wolf
      dummy.position.set(x, height(x, z) + 0.035, z)
      dummy.rotation.set(
        height(x, z - 0.5) - height(x, z + 0.5),
        -bodyYaw,
        height(x + 0.5, z) - height(x - 0.5, z),
        'ZXY',
      )
      dummy.scale.set(0.99, 1, g.human ? 1.04 : 1.94)
      if (!g.human && !g.courtship) dummy.scale.multiplyScalar(playerSize)
      add(shadow)
    }
    for (const wolf of g.wolves) {
      const { x, z, yaw } = wolf
      if (Math.hypot(x - g.wolf.x, z - g.wolf.z) > 32) continue
      const size = wolf.pup
        ? 0.46 + 0.54 * Math.min(1, (g.time - wolf.born) / 60)
        : 1
      dummy.position.set(x, height(x, z) + 0.031, z)
      dummy.rotation.set(
        height(x, z - 0.5) - height(x, z + 0.5),
        -yaw,
        height(x + 0.5, z) - height(x - 0.5, z),
        'ZXY',
      )
      dummy.scale.set(0.88 * size, 1, 1.69 * size)
      add(shadow)
    }
    for (const [index, a] of g.actors.entries()) {
      if (a.eaten || Math.hypot(a.x - g.wolf.x, a.z - g.wolf.z) > 38) continue
      const { x, z } = models[index].contact || a
      const sinceLanding = g.time - a.downAt - models[index].landing
      if (a.dead && sinceLanding >= 0 && sinceLanding < 0.55) {
        const f = sinceLanding / 0.55
        for (let j = 0; j < 24; j++) {
          const spread = f * (a.hare ? 0.32 : 1) * (0.66 + 0.4 * sin(j * 2.7))
          puff(
            cam,
            x + spread * cos(j * 2.4),
            height(x, z) + 0.05 + 0.88 * f * (1 - f),
            z + spread * sin(j * 2.4),
            0.31 * (1 - f),
            0xd5e8ff,
          )
        }
      }
      dummy.position.set(x, height(x, z) + 0.042, z)
      const sx = height(a.x + 0.5, a.z) - height(a.x - 0.5, a.z),
        sz = height(a.x, a.z + 0.5) - height(a.x, a.z - 0.5)
      dummy.rotation.set(-sz, -a.yaw, sx, 'ZXY')
      dummy.scale.set(
        a.bear ? 1.63 : a.hare ? 0.53 : 1.2,
        1,
        a.hare ? 0.72 : a.hunter ? 1.15 + (a.fall || 0) * 1.35 : 2.3,
      )
      add(shadow)
      if (g.scent && a.marked) {
        for (let j = 0; j < 9; j++) {
          const f = (g.time * 0.57 + j / 9) % 1
          const r = 0.24 * (1 - f)
          puff(
            cam,
            a.x + sin(7 * f + j) * r + sin(g.wind) * f * 0.43,
            height(a.x, a.z) + 0.34 + f * 0.96,
            a.z + cos(7 * f + j) * r - cos(g.wind) * f * 0.43,
            0.28 * (1 - f) + 0.04,
            0x58dfff,
          )
        }
      }
      if (a.hunter && a.alert > 0.35)
        puff(
          cam,
          a.x,
          1.49 + height(a.x, a.z),
          a.z,
          0.18 + a.alert * 0.25,
          0xff922d,
        )
    }
    if (g.scent)
      for (const c of g.claims) {
        if (c.home || cloud.count > 150) continue
        for (let j = 0; j < 4; j++) {
          const u = (g.time * 0.54 + j * 0.25) % 1
          puff(
            cam,
            c.x + sin(g.wind) * u * 0.46,
            height(c.x, c.z) + 0.026 + u * 0.74,
            c.z - cos(g.wind) * u * 0.46,
            0.3 * (1 - u) + 0.04,
            0x58dfff,
          )
        }
      }
    const w = g.wolf
    if ((g.shift > 0 && g.shift < 1) || g.dig || g.howl) {
      const morph = g.shift > 0 && g.shift < 1
      for (let j = 0; j < 36; j++) {
        const q = (g.time * (morph ? 0.98 : 1.85) + j * 0.137) % 1,
          a = j * 2.4 + g.time * 1.93
        const r = morph ? 0.51 : g.dig ? q * 1.3 : q * 2
        puff(
          cam,
          w.x + sin(a) * r,
          height(w.x, w.z) +
            (morph ? q * 2 : g.dig ? q * (1 - q) * 1.33 : 1.07 + q * 0.5),
          w.z + cos(a) * r,
          (1 - q) * (morph ? 0.68 : g.dig ? 0.25 : 0.105),
          morph ? 0x9ae4ff : 0xe7ecff,
        )
      }
    }
    // Powder kicked out by the grapple settles in less than half a second.
    if (g.burst && g.time - g.burst.time < 0.48) {
      const f = (g.time - g.burst.time) / 0.48
      const { x, z } = g.burst
      for (let i = 0; i < 24; i++) {
        const r = (0.16 + f * 0.62) * (0.6 + 0.4 * sin(8 * i))
        puff(
          cam,
          x + sin(i * 2.4) * r,
          height(x, z) + 0.045 + f * (1 - f) * (0.7 + sin(i * 8) * 0.5),
          z + cos(i * 2.4) * r,
          0.19 * (1 - f),
          0xe2f2ff,
        )
      }
    }
    if (g.scent)
      for (const a of g.tracks) {
        if (g.time - a.time > 21) continue
        for (let j = 0; j < 3; j++) {
          const f = (g.time * 0.45 + a.time * 37 + j / 3) % 1
          puff(
            cam,
            a.x + sin(g.wind) * f * 0.55,
            height(a.x, a.z) + 0.08 + f * 0.61,
            a.z - cos(g.wind) * f * 0.55,
            0.33 * (1 - f) + 0.04,
            a.hunter || a.bear ? 0xff4212 : 0xffb631,
          )
        }
      }
    for (const shot of g.shots) {
      const { x, z, tx, tz, hit } = shot,
        t = g.time - shot.time
      const sy = shot.y ?? height(x, z) + 1.47
      const ex = tx + (hit ? 0 : 1.4),
        ez = tz + (hit ? 0 : 0.6),
        ey = height(ex, ez) + (hit ? (shot.targetHeight ?? 0.62) : 0)
      if (t < 0.17) {
        puff(cam, x, sy, z, 2 - t * 9, 0xffba43)
        dummy.position.set((x + ex) / 2, (sy + ey) / 2, (z + ez) / 2)
        dir.set(ex - x, ey - sy, ez - z)
        dummy.scale.set(1, dir.length(), 1)
        dummy.quaternion.setFromUnitVectors(up, dir.normalize())
        add(line)
      }
      if (!hit)
        for (let i = 0; i < 15; i++)
          puff(
            cam,
            ex + sin(i * 19) * t,
            ey + t * (i % 5),
            ez + cos(i * 16) * t,
            0.4 - t,
            0xffffff,
          )
    }
    for (const o of [cloud, shadow, line]) {
      o.instanceMatrix.needsUpdate = true
      if (o.instanceColor) o.instanceColor.needsUpdate = true
    }
  }
}
