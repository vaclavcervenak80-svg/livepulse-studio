import { bakedParts } from './geometry-file.js'
import { wolfSize } from './pack.js'
import { leap } from './moves.js'
import {
  carry,
  createForms,
  guardianBuild,
  guardianRegalia,
  guardianTime,
} from './forms.js'
import * as T from 'three'
import { hide } from './wildlife/fur.js'
import { prepared } from './prep.js'
import { height } from './sim.js'
import { wolf, wolfBones } from './wildlife/wolf.js'
import { airflow, guardHair, wolfHide } from './wildlife/wolf-fur.js'
import { mover } from './wildlife/wolf-gait.js'

const coarse = globalThis.matchMedia?.('(pointer:coarse)').matches
const at = Object.fromEntries(wolfBones.map((b) => [b.name, b.at]))
let shared, packModel
function model(pack) {
  if (pack && packModel) return packModel
  if (!pack && shared) return shared
  const body = prepared('Wolf', !pack) ?? wolf(!pack),
    skin = body.geometry()
  const assets = {
    skin,
    under: pack ? null : body.geometry(skin),
    guard: pack
      ? null
      : (bakedParts.get(coarse ? 'Tufts' : 'Guard')?.hair ??
        guardHair(body, coarse ? 5000 : 9500)),
    coat: wolfHide(),
    inverses: wolfBones.map((b) =>
      new T.Matrix4().makeTranslation(...b.at.map((v) => -v)),
    ),
  }
  if (pack) packModel = assets
  else shared = assets
  return assets
}

/**
 * The player's wolf. Faces -Z, feet at y = 0, 0.83 m at the withers.
 * Set the transform on this group or on a parent, then call animate().
 *
 * animate({ time, speed, steps, stalk, bite, howl, dig, mark, burrow, turn,
 *           backward, limp?, feed?, jump?, form? }, dt)
 *   turn is radians per second, positive to the right.
 *   limp (0..1) and feed (boolean) are optional extras.
 *   jump is { height, velocity } in metres; form is a formClock() state and
 *   needs a rig built with { forms: true }. drop is the height above the snow.
 */
export function createWolf({
  ground = height,
  pack = false,
  forms = false,
} = {}) {
  const m = model(pack),
    root = new T.Group(),
    bones = {},
    list = wolfBones.map((b) => {
      const o = (bones[b.name] = new T.Bone()),
        p = b.parent ? at[b.parent] : [0, 0, 0]
      o.name = b.name
      o.position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2])
      if (b.parent) bones[b.parent].add(o)
      return o
    }),
    skeleton = new T.Skeleton(list, m.inverses),
    bounds = new T.Sphere(new T.Vector3(0, 0.55, 0), 1.45),
    still = new T.Matrix4()
  root.name = 'wolf'
  root.add(list[0])
  const layer = (geometry, material, shadow) => {
    const o = new T.SkinnedMesh(geometry, material)
    o.bind(skeleton, still)
    o.boundingSphere = bounds
    o.castShadow = shadow
    o.receiveShadow = true
    root.add(o)
    return o
  }
  root.hideMesh = layer(m.skin, m.coat.skin, true)
  if (!pack) {
    const under = layer(m.under, m.coat.under, false),
      guard = layer(m.guard, m.coat.guard, false)
    // Fewer hair layers once individual strands blur together.
    const eye = new T.Vector3(),
      spot = new T.Vector3()
    under.onBeforeRender = (_r, _s, camera) => {
      const d = eye
        .setFromMatrixPosition(camera.matrixWorld)
        .distanceTo(spot.setFromMatrixPosition(root.matrixWorld))
      m.under.instanceCount =
        d > 15 ? 0 : d > 10 ? 4 : d > 5.5 || coarse ? 8 : d > 2.6 ? 12 : 16
    }
  }
  if (forms) root.forms = createForms(root, skeleton, m.skin)
  const pose = mover(root, bones, at, ground)
  root.animate = (state, dt) => {
    const c = state.bond
    pose(state, dt)
    if (c) {
      // Independent head tilts, muzzle rub and brush wag.
      const role = pack ? -1 : 1
      const rub = c.nuzzle || 0
      const nod = Math.sin(c.time * 6.2 + role * 0.6)
      bones.neck.rotation.y = 0.18 * rub * c.side
      bones.nape.rotation.y = 0.08 * rub * c.side
      bones.head.rotation.y = -0.21 * rub * c.side
      bones.head.rotation.z = role * 0.23 * rub
      bones.neck.rotation.x += rub * (0.07 * nod + 0.07 * role)
      bones.nape.rotation.x += rub * 0.045 * nod
      if (c.rise) {
        // A short paired pose behind the blur. Keep the rear paws grounded.
        const lift = c.rise * (0.34 + 0.065 * c.beat)
        bones.pelvis.rotation.x += pack ? -0.15 * lift : lift
        bones.neck.rotation.x -= pack ? 0.25 * lift : 0.88 * lift
        bones.head.rotation.z += role * lift * 0.34
        if (!pack) {
          bones.pelvis.position.y += lift * 0.14
          bones.pelvis.position.z -= lift * 0.36
        }
      }
      if (c.pups) {
        bones.neck.rotation.x -= 0.19
        bones.head.rotation.x -= 0.25
        bones.head.rotation.y = -role * c.side * 0.22
      }
      for (let i = 1; i <= 5; i++)
        bones['tail' + i].rotation.y +=
          0.16 * Math.sin(c.time * 8 - i * 0.34 + role)
    }
    if (state.form) carry(bones, state.form, +state.time || 0, state.bite)
    if (state.jump) leap(bones, state.jump)
    root.forms?.update(
      state.form || {},
      {
        time: +state.time || 0,
        speed: state.speed,
        air: Math.min(1, (state.jump?.height || 0) * 3),
        drop: state.drop,
      },
      dt,
    )
    airflow.value.set(
      (+state.time || 0) % 1000,
      Math.min(1, 0.12 + pose.speed / 12),
    )
  }
  // Paw state, for matching prints and powder to the real footfalls.
  root.paws = () =>
    pose.legs?.map((l) => ({
      hind: l.hind,
      side: l.s,
      planted: l.mode === 'plant',
      position: l.lock,
    })) ?? []
  root.bones = bones
  root.skeleton = skeleton
  root.dispose = () => {
    root.forms?.dispose()
    skeleton.dispose()
  }
  return root
}

export function companions(scene, light) {
  let alienHide
  const models = [],
    materials = new Set()
  const prepare = (o) => {
    if (o.material && !materials.has(o.material)) {
      light(o.material)
      materials.add(o.material)
    }
  }
  return (game, dt) => {
    let i = 0
    guardianTime(game.time)
    for (const a of game.wolves) {
      if (Math.hypot(a.x - game.wolf.x, a.z - game.wolf.z) > 54) continue
      if (!models[i]) {
        const m = createWolf({ pack: true })
        m.traverse(prepare)
        models.push(m)
        scene.add(m)
      }
      const root = models[i++]
      root.visible = true
      if (a.alien && !alienHide) {
        alienHide = light(hide({ scale: 1 }))
        alienHide.color.setHex(0x45d8fa)
        alienHide.emissive.setHex(0x114362)
      }
      root.hideMesh.material = a.alien ? alienHide : packModel.coat.skin
      const size = wolfSize(game, a)
      // Guardians carry more shoulder than height, and wear their rank.
      const build = guardianBuild(a)
      if (a.guardian && !root.regalia) {
        root.add((root.regalia = guardianRegalia(root.skeleton)))
        root.regalia.traverse(prepare)
      }
      if (root.regalia) root.regalia.visible = !!a.guardian
      const bond = game.courtship?.partner === a ? game.courtship : null
      const dx = 0.5 * Math.sin(a.yaw),
        dz = -0.5 * Math.cos(a.yaw)
      root.position.set(a.x, height(a.x, a.z), a.z)
      root.scale.set(size * build.x, size * build.y, size * build.z)
      root.rotation.set(
        Math.atan(height(a.x + dx, a.z + dz) - height(a.x - dx, a.z - dz)),
        -a.yaw,
        0,
        'YXZ',
      )
      root.animate(
        {
          time: game.time + (game.courtship?.time || 0),
          bond,
          limp: a.wound ? 0.7 + 0.3 * Math.sin(a.steps * 2) : 0,
          steps: a.steps / (size * build.z),
          speed: a.speed / (size * build.z),
          feed: !!a.feeding,
          mark: a.mark || 0,
          turn: a.turn,
          bite: a.bite ? 1 - a.bite / 0.35 : 0,
        },
        dt,
      )
      root.bones.head.scale.setScalar(1 + (0.94 - size) * 0.68)
    }
    for (; i < models.length; i++) models[i].visible = false
  }
}
