import * as T from 'three'
import { height } from './sim.js'
import { heatVision } from './field.js'
import { winterLight } from './atmosphere.js'
import { alligator } from './alligator.js'
import { plantKit } from './pond-plants.js'
import {
  waterGeometry,
  waterMaterial,
  waterLift,
  wakes,
  wakeCount,
  pondTime,
} from './pond-water.js'
const { hypot, max, min, sin, cos, PI } = Math
const smooth = T.MathUtils.smoothstep

const sight = 82,
  buildAt = 98,
  keepTo = 132
const nothing = []
// 1 swimming, 0 on the bank.
const wetness = (p, a) =>
  p ? 1 - smooth(hypot(a.x - p.x, a.z - p.z), p.radius * 0.8, p.radius) : 0

function spray(scene) {
  const size = 72,
    drops = new T.InstancedMesh(
      new T.IcosahedronGeometry(0.024, 1),
      winterLight(
        new T.MeshStandardMaterial({ color: 0xcfe3e6, roughness: 0.12 }),
      ),
      size,
    )
  drops.name = 'spray'
  drops.count = 0
  drops.frustumCulled = false
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(drops)
  const live = [],
    dummy = new T.Object3D()
  return {
    burst(x, y, z, count) {
      for (let i = 0; i < count && live.length < size; i++) {
        const a = Math.random() * PI * 2,
          out = 0.5 + Math.random() * 2
        live.push({
          x: x + cos(a) * 0.25,
          y,
          z: z + sin(a) * 0.25,
          vx: cos(a) * out,
          vy: 1.5 + Math.random() * 2.7,
          vz: sin(a) * out,
          floor: y - 0.03,
          size: 0.4 + Math.random() * 1.1,
        })
      }
    },
    tick(dt) {
      let n = 0
      for (const d of live) {
        d.vy -= 9.8 * dt
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.z += d.vz * dt
        if (d.y < d.floor) continue
        live[n] = d
        dummy.position.set(d.x, d.y, d.z)
        dummy.scale.set(
          d.size,
          d.size * (1 + min(1, Math.abs(d.vy) * 0.18)),
          d.size,
        )
        dummy.updateMatrix()
        drops.setMatrixAt(n++, dummy.matrix)
      }
      live.length = n
      if (n || drops.count) drops.instanceMatrix.needsUpdate = true
      drops.count = n
      drops.visible = n > 0
    },
  }
}

export function pondArt(scene) {
  const water = waterMaterial(),
    plant = plantKit(),
    ponds = new Map(),
    gators = new Map(),
    spare = [],
    thermal = heatVision(),
    splash = spray(scene),
    paddle = { x: NaN, z: NaN, force: 0 }
  const stirred = Array.from({ length: wakeCount }, () => ({ d: 0 }))
  let frame = 0,
    used = 0

  function build(p) {
    const o = new T.Group(),
      geometry = waterGeometry(p),
      surface = new T.Mesh(geometry, water)
    o.name = 'pond'
    o.position.set(p.x, 0, p.z)
    surface.name = 'water'
    surface.receiveShadow = true
    // Draw the pond before snow, spray and other transparent effects.
    surface.renderOrder = -1
    o.add(surface)
    const clear = plant(o, p)
    scene.add(o)
    return {
      o,
      dispose() {
        scene.remove(o)
        geometry.dispose()
        clear()
      },
    }
  }
  // Keep the nearest disturbances, since each one costs the shader a loop.
  function stir(x, z, force, eye) {
    if (force < 0.01) return
    const d = hypot(x - eye.x, z - eye.z)
    let slot = used
    if (used < wakeCount) used++
    else {
      slot = 0
      for (let i = 1; i < wakeCount; i++)
        if (stirred[i].d > stirred[slot].d) slot = i
      if (stirred[slot].d <= d) return
    }
    stirred[slot].d = d
    wakes.value[slot].set(x, z, min(1.5, force), 0)
  }

  return (g, dt = 0) => {
    dt = min(max(dt, 0), 0.1)
    frame++
    used = 0
    pondTime.value = (pondTime.value + dt) % 3600
    const list = g.ponds || nothing,
      eye = g.wolf || list[0] || { x: 0, z: 0 }
    let bathing
    for (const p of list) {
      const d = hypot(p.x - eye.x, p.z - eye.z) - p.radius
      if (d > keepTo) continue
      if (d < 0) bathing = p
      const key = p.x + ':' + p.z + ':' + p.radius
      let entry = ponds.get(key)
      if (!entry) {
        if (d > buildAt) continue
        ponds.set(key, (entry = build(p)))
      }
      entry.frame = frame
      entry.o.visible = d < sight
    }
    for (const [key, entry] of ponds)
      if (entry.frame !== frame) {
        entry.dispose()
        ponds.delete(key)
      }

    if (dt > 0) {
      const step = hypot(eye.x - paddle.x, eye.z - paddle.z),
        force = bathing && step < 2 ? min(1, step / dt / 4) : 0
      paddle.force += (force - paddle.force) * (1 - Math.exp(-dt * 5))
      paddle.x = eye.x
      paddle.z = eye.z
    }
    stir(eye.x, eye.z, paddle.force * 0.8, eye)

    for (const a of g.strangers || nothing) {
      if (a.kind !== 'Alligator' || a.eaten) continue
      if (hypot(a.x - eye.x, a.z - eye.z) > sight) continue
      let entry = gators.get(a)
      if (!entry) {
        const root = spare.pop() || alligator()
        root.reset()
        scene.add(root)
        entry = { root, attack: a.attack || 0, fell: !!a.dead, surge: 0 }
        gators.set(a, entry)
      }
      entry.frame = frame
      let wet = wetness(a.home, a)
      if (!wet) for (const p of list) wet = max(wet, wetness(p, a))
      entry.root.pose(a, wet, g.wolf, dt)
      thermal(entry.root, !!g.vision && !a.dead)
      // Water erupts with the snap, halfway through the attack.
      const struck = entry.attack > 0.5 && a.attack <= 0.5 && !a.dead,
        fell = !!a.dead && !entry.fell
      entry.attack = a.attack || 0
      entry.fell = !!a.dead
      if ((struck || fell) && wet > 0.2) {
        const reach = struck ? 1.3 : 0
        const x = a.x + sin(a.yaw) * reach,
          z = a.z - cos(a.yaw) * reach
        splash.burst(x, height(x, z) + waterLift, z, struck ? 34 : 24)
        entry.surge = 1.2
      }
      entry.surge *= Math.exp(-dt * 1.8)
      stir(
        a.x,
        a.z,
        wet * (a.dead ? 0.06 : 0.13 + 0.55 * min(1, (a.speed || 0) / 2.5)) +
          entry.surge,
        eye,
      )
    }
    for (const [a, entry] of gators)
      if (entry.frame !== frame) {
        scene.remove(entry.root)
        gators.delete(a)
        // Rigs are identical, so later alligators take over retired ones.
        if (spare.length < 4) spare.push(entry.root)
        else entry.root.dispose()
      }
    for (let i = used; i < wakeCount; i++) wakes.value[i].z = 0
    splash.tick(dt)
  }
}
