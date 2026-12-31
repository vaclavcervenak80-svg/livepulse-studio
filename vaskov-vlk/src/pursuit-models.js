// Shared geometry and materials for the pursuers. A worker sculpts them while
// the title screen is up; without one they are built on first use.
import { prebaked } from './rig-file.js'
import * as T from 'three'
import { winterLight } from './atmosphere.js'
import { Body } from './wildlife/sculpt.js'
import { hide } from './wildlife/fur.js'
import { hound, houndBones } from './wildlife/hound.js'
import { kangaroo, kangarooBones } from './wildlife/kangaroo.js'

const kinds = {
  Hound: {
    bones: houndBones,
    build: hound,
    grain: 0.5,
    far: 13,
    tall: 0.5,
    reach: 1.25,
  },
  Kangaroo: {
    bones: kangarooBones,
    build: kangaroo,
    grain: 0.8,
    far: 17,
    tall: 0.8,
    reach: 2.1,
  },
}
const bodies = new Map(),
  cache = new Map()
let worker,
  timer,
  loading = false

function finish() {
  clearTimeout(timer)
  worker?.terminate()
  worker = undefined
}
// Called when the scene is created, well before the first pursuer appears.
export async function prepareModels() {
  if (
    loading ||
    worker ||
    cache.size ||
    bodies.size ||
    typeof Worker === 'undefined'
  )
    return
  loading = true
  const missing = await prebaked(Object.keys(kinds), bodies)
  loading = false
  if (!missing.length) return
  try {
    worker = new Worker(new URL('./pursuit.worker.js', import.meta.url), {
      type: 'module',
    })
    timer = setTimeout(finish, 15000)
    worker.onmessage = ({ data }) => {
      if (!data) return finish()
      data.body.index = Array.from(data.body.index)
      bodies.set(
        data.kind + data.detail,
        Object.assign(Object.create(Body.prototype), data.body),
      )
    }
    worker.onerror = worker.onmessageerror = finish
  } catch {
    finish()
  }
}

// Returns nothing while the worker is still sculpting this kind.
export function model(kind) {
  if (cache.has(kind)) return cache.get(kind)
  if (
    (loading || worker) &&
    !(bodies.has(kind + true) && bodies.has(kind + false))
  )
    return
  const k = kinds[kind],
    take = (detail) => {
      const body = bodies.get(kind + detail) ?? k.build(detail)
      bodies.delete(kind + detail)
      return body
    }
  const fine = take(true),
    near = fine.geometry()
  const m = {
    ...k,
    near,
    shells: fine.geometry(near, 0.0025),
    distant: take(false).geometry(),
    skin: winterLight(hide({ scale: k.grain })),
    fur: winterLight(hide({ scale: k.grain, shells: true })),
    inverses: k.bones.map((b) =>
      new T.Matrix4().makeTranslation(...b.at.map((v) => -v)),
    ),
    at: Object.fromEntries(k.bones.map((b) => [b.name, b.at])),
  }
  cache.set(kind, m)
  return m
}
