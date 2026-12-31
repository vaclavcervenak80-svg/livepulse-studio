// Sculpts the hound and kangaroo off the render thread.
import { hound } from './wildlife/hound.js'
import { kangaroo } from './wildlife/kangaroo.js'

for (const [kind, make] of [
  ['Hound', hound],
  ['Kangaroo', kangaroo],
])
  for (const detail of [false, true]) {
    const b = make(detail)
    const body = {
      p: new Float32Array(b.p),
      n: new Float32Array(b.n),
      c: new Float32Array(b.c),
      s: new Float32Array(b.s),
      i: new Uint16Array(b.i),
      w: new Float32Array(b.w),
      index: new Uint32Array(b.index),
    }
    self.postMessage(
      { kind, detail, body },
      Object.values(body).map((a) => a.buffer),
    )
  }
self.postMessage(null)
