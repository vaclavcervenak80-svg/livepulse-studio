import { figure } from './figures.js'

// Send distant models first so a stranger on the horizon can appear early.
self.onmessage = ({ data: kinds }) => {
  for (const detail of [false, true])
    for (const kind of kinds) {
      const b = figure(kind, detail)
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
}
