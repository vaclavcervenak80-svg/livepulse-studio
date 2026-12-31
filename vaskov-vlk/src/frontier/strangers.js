import { prebaked } from '../rig-file.js'
import { heatVision } from '../field.js'
import * as T from 'three'
import { height } from '../sim.js'
import { winterLight } from '../atmosphere.js'
import { hide } from '../wildlife/fur.js'
import { Body } from '../wildlife/sculpt.js'
import { figure, figures, lantern } from './figures.js'
import { poser } from './gait.js'

const coarse = globalThis.matchMedia?.('(pointer:coarse)').matches
const known = (kind) => Object.hasOwn(figures, kind)
const reach = 74
const eyeAt = new T.Vector3()

// Sculpt in a worker during the title screen. Without one (tests, old
// browsers, a failed load) each body is built when it is first needed.
const ready = new Map()
let waiting = false
async function prepare() {
  if (waiting || ready.size || typeof Worker === 'undefined') return
  waiting = true
  const missing = await prebaked(Object.keys(figures), ready)
  if (!missing.length) {
    waiting = false
    return
  }
  let worker
  const done = () => {
    clearTimeout(timer)
    worker?.terminate()
    waiting = false
  }
  const timer = setTimeout(done, 15000)
  try {
    worker = new Worker(new URL('./figures.worker.js', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = ({ data }) => {
      if (!data) return done()
      data.body.index = Array.from(data.body.index)
      ready.set(
        data.kind + data.detail,
        Object.assign(Object.create(Body.prototype), data.body),
      )
    }
    worker.onerror = worker.onmessageerror = done
    worker.postMessage(missing)
  } catch {
    done()
  }
}

const models = new Map()
function model(kind) {
  if (models.has(kind)) return models.get(kind)
  if (waiting && !(ready.has(kind + true) && ready.has(kind + false))) return
  const spec = figures[kind]
  const take = (detail) => {
    const body = ready.get(kind + detail) ?? figure(kind, detail)
    ready.delete(kind + detail)
    return body
  }
  const fine = take(true),
    near = fine.geometry()
  const m = {
    spec,
    near,
    shells: fine.geometry(near),
    distant: take(false).geometry(),
    skin: winterLight(hide({ scale: spec.grain })),
    fur: winterLight(hide({ scale: spec.grain, shells: true })),
    inverses: spec.bones.map((b) =>
      new T.Matrix4().makeTranslation(...b.at.map((v) => -v)),
    ),
  }
  models.set(kind, m)
  return m
}

let flame, stare
function glow(kind, bones, spec) {
  // Small lights sit on a bone, so they follow every pose for one draw call.
  const at = (p, bone) => p.map((v, i) => v - spec.at[bone][i])
  if (spec.dealer) {
    flame ||= {
      geometry: new T.LatheGeometry(
        [
          [0.001, -0.07],
          [0.03, -0.045],
          [0.036, -0.015],
          [0.018, 0.03],
          [0.001, 0.068],
        ].map((p) => new T.Vector2(...p)),
        10,
      ),
      material: new T.MeshBasicMaterial({ color: 0xffb648, toneMapped: false }),
    }
    const o = new T.Mesh(flame.geometry, flame.material)
    o.position.set(...at(lantern, 'chest'))
    bones.chest.add(o)
    return o
  }
  if (kind !== 'Rabid human') return
  if (!stare) {
    const geometry = new T.BufferGeometry()
    const p = [],
      index = []
    for (const s of [-1, 1]) {
      const ball = new T.SphereGeometry(0.0062, 10, 7).translate(
        s * 0.032,
        1.698,
        -0.0925,
      )
      const base = p.length / 3
      p.push(...ball.attributes.position.array)
      for (const i of ball.index.array) index.push(base + i)
      ball.dispose()
    }
    geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    geometry.setIndex(index)
    stare = {
      geometry,
      material: new T.MeshBasicMaterial({ color: 0xff2a12, toneMapped: false }),
    }
  }
  const o = new T.Mesh(stare.geometry, stare.material)
  o.position.set(...at([0, 0, 0], 'head'))
  bones.head.add(o)
  return o
}

function create(kind, m) {
  const { spec } = m
  const root = new T.Group(),
    tilt = new T.Group(),
    frame = new T.Group(),
    bones = {}
  root.name = 'stranger'
  root.add(tilt)
  tilt.scale.setScalar(spec.scale)
  tilt.add(frame)
  const at = Object.fromEntries(spec.bones.map((b) => [b.name, b.at]))
  const list = spec.bones.map((b) => {
    const o = (bones[b.name] = new T.Bone()),
      p = b.parent ? at[b.parent] : [0, 0, 0]
    o.position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2])
    ;(b.parent ? bones[b.parent] : frame).add(o)
    return o
  })
  const skeleton = new T.Skeleton(list, m.inverses)
  // One generous sphere covers raised weapons and the fallen pose.
  const bounds = new T.Sphere(
      new T.Vector3(0, spec.tall * 0.5, 0),
      spec.tall * 0.95 + 0.5,
    ),
    still = new T.Matrix4()
  const skinned = (name, geometry, material, shadow) => {
    const o = new T.SkinnedMesh(geometry, material)
    o.name = name
    o.bind(skeleton, still)
    o.boundingSphere = bounds
    o.castShadow = shadow
    o.receiveShadow = true
    return o
  }
  const close = new T.Group(),
    fur = skinned('fur', m.shells, m.fur, false)
  // Fewer hair layers with distance; none once the skin texture carries it.
  fur.onBeforeRender = (_r, _s, camera) => {
    const d = eyeAt
      .setFromMatrixPosition(camera.matrixWorld)
      .distanceTo(root.position)
    m.shells.instanceCount =
      d > 15 ? 0 : d > 11 ? 4 : d > 5.5 || coarse ? 8 : 16
  }
  close.add(skinned('near', m.near, m.skin, true), fur)
  const lod = new T.LOD()
  lod.addLevel(close, 0, 0)
  lod.addLevel(skinned('far', m.distant, m.skin, true), spec.far, 0.08)
  root.add(lod)
  root.bones = bones
  root.glow = glow(kind, bones, spec)
  root.reset = () => {
    root.pose = poser(kind, spec, bones, tilt, frame)
  }
  return root
}

export function strangers(scene) {
  prepare()
  const thermal = heatVision()
  const live = new Map(),
    spare = new Map(),
    seen = new Set()
  return (g, dt) => {
    const t = g.time || 0
    seen.clear()
    for (const a of g.strangers || []) {
      if (!known(a.kind)) continue
      if (g.wolf && Math.hypot(a.x - g.wolf.x, a.z - g.wolf.z) > reach) continue
      let root = live.get(a)
      if (!root) {
        const m = model(a.kind)
        if (!m) continue
        root = spare.get(a.kind)?.pop()
        if (!root) {
          root = create(a.kind, m)
          root.kind = a.kind
          scene.add(root)
        }
        root.seed =
          Math.abs(Math.sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1
        root.reset()
        root.visible = true
        live.set(a, root)
      }
      seen.add(a)
      root.position.set(a.x, height(a.x, a.z), a.z)
      root.rotation.y = -(a.yaw || 0)
      thermal(root, !!g.vision && !a.dead)
      root.pose(a, t, dt, root.seed)
      if (root.glow) {
        if (figures[a.kind].dealer)
          root.glow.scale.set(
            1 + 0.08 * Math.sin(t * 13 + root.seed * 9),
            1 + 0.15 * Math.sin(t * 9.1 + root.seed * 5),
            1,
          )
        else root.glow.visible = !a.dead
      }
    }
    for (const [a, root] of live)
      if (!seen.has(a)) {
        root.visible = false
        live.delete(a)
        if (!spare.has(root.kind)) spare.set(root.kind, [])
        spare.get(root.kind).push(root)
      }
  }
}
