import { bakedParts, readGeometry } from './geometry-file.js'
import { prebaked } from './rig-file.js'
import { Body } from './wildlife/sculpt.js'
const models = new Map()
async function batch(kinds) {
  kinds = await prebaked(kinds, models)
  if (!kinds.length) return
  return new Promise((resolve) => {
    if (typeof Worker === 'undefined') return resolve()
    let worker
    // A stalled module fetch must not leave the title screen locked.
    // The renderer can build any unfinished rigs on the main thread.
    const timer = setTimeout(done, 15000)
    function done() {
      clearTimeout(timer)
      worker?.terminate()
      resolve()
    }
    try {
      worker = new Worker(new URL('./sculpt.worker.js', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = ({ data }) => {
        if (!data) return done()
        data.body.index = Array.from(data.body.index)
        models.set(
          data.kind + data.detail,
          Object.assign(Object.create(Body.prototype), data.body),
        )
      }
      worker.onerror = worker.onmessageerror = done
      worker.postMessage(kinds)
    } catch {
      done()
    }
  })
}

export const modelsReady = Promise.all([
  prebaked(
    [
      'Animals',
      'Critters',
      globalThis.matchMedia?.('(pointer:coarse)').matches ? 'Tufts' : 'Guard',
    ],
    bakedParts,
    readGeometry,
  ),
  batch(['Wolf']),
  batch(['Bear', 'Human']),
  batch(['Stag', 'Hare']),
  batch(['Doe', 'Hunter']),
])
export function prepared(kind, detail) {
  const id = kind + detail
  const b = models.get(id)
  models.delete(id)
  return b
}
