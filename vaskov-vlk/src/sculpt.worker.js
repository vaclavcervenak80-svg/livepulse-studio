import { wolf } from './wildlife/wolf.js'
import { bear } from './wildlife/bear.js'
// Generate the rigs while the title screen is visible. Transfer the vertex
// buffers to the render thread without copying or serializing each vertex.
import { deer } from './wildlife/deer.js'
import { hare } from './wildlife/hare.js'
import { hunter } from './wildlife/hunter.js'

self.onmessage = ({ data: kinds }) => {
  for (const kind of kinds) {
    const make = {
      Wolf: wolf,
      Bear: bear,
      Human: (d) => hunter(d, true),
      Hare: hare,
      Hunter: hunter,
      Stag: (d) => deer(true, d),
      Doe: (d) => deer(false, d),
    }[kind]
    for (const detail of [false, true]) {
      const b = make(detail)
      const body = {
        p: new Float32Array(b.p),
        n: new Float32Array(b.n),
        c: new Float32Array(b.c),
        s: new Float32Array(b.s),
        i: new Uint16Array(b.i),
        w: new Float32Array(b.w),
        index: new (b.p.length / 3 >= 65535 ? Uint32Array : Uint16Array)(
          b.index,
        ),
      }
      self.postMessage(
        { kind, detail, body },
        Object.values(body).map((a) => a.buffer),
      )
    }
  }
  self.postMessage(null)
}
