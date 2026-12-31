import { Body } from './wildlife/sculpt.js'
// A compact binary layout, preserving the exact values uploaded to WebGL.
const magic = 0x574c4601
function layout(vertices, indices) {
  return [
    ['p', Float32Array, vertices * 3],
    ['n', Float32Array, vertices * 3],
    ['c', Float32Array, vertices * 3],
    ['s', Float32Array, vertices * 4],
    ['w', Float32Array, vertices * 4],
    ['i', Uint16Array, vertices * 4],
    ['index', vertices >= 65535 ? Uint32Array : Uint16Array, indices],
  ]
}
export function packBody(body) {
  const v = body.p.length / 3,
    n = body.index.length
  const file = new ArrayBuffer(
    12 +
      layout(v, n).reduce(
        (sum, [, type, size]) => sum + type.BYTES_PER_ELEMENT * size,
        0,
      ),
  )
  new Uint32Array(file, 0, 3).set([magic, v, n])
  const view = unpackBody(file)
  for (const key of Object.keys(view)) view[key].set(body[key])
  return file
}
export function unpackBody(file) {
  const [version, v, n] = new Uint32Array(file, 0, 3)
  if (version !== magic || !v || n % 3) throw new Error('Invalid wolf model')
  let offset = 12
  const b = Object.create(Body.prototype)
  for (const [key, Type, count] of layout(v, n)) {
    b[key] = new Type(file, offset, count)
    offset += b[key].byteLength
  }
  if (offset !== file.byteLength) throw new Error('Unexpected model length')
  return b
}

export function unpackPair(file) {
  const [, v, n] = new Uint32Array(file, 0, 3)
  const split =
    12 +
    layout(v, n).reduce(
      (sum, [, type, size]) => sum + type.BYTES_PER_ELEMENT * size,
      0,
    )
  return [unpackBody(file.slice(0, split)), unpackBody(file.slice(split))]
}
let manifest
// Don't block the title indefinitely on a slow network or a stale deployment.
// The existing offline sculptors can regenerate each missing kind.
export async function prebaked(kinds, destination, decode) {
  if (
    typeof window === 'undefined' ||
    typeof DecompressionStream === 'undefined'
  )
    return kinds
  const controller = new AbortController()
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(
    window.location.hostname,
  )
  // On metered connections build on the device instead of downloading every rig.
  if (
    !local &&
    (navigator.connection?.saveData ||
      /^(slow-2g|2g|3g)$/.test(navigator.connection?.effectiveType))
  )
    return kinds
  const timer = setTimeout(() => controller.abort(), local ? 8000 : 1200)
  try {
    const index = await (manifest ??= fetch('/rigs/index.json', {
      cache: 'no-cache',
      signal: controller.signal,
    }).then((r) => r.json()))
    const missing = await Promise.all(
      kinds.map(async (kind) => {
        try {
          if (!index[kind]) throw new Error('Missing model entry')
          const response = await fetch('/rigs/' + index[kind], {
            signal: controller.signal,
            cache: 'force-cache',
          })
          if (!response.ok) throw new Error('HTTP ' + response.status)
          const file = await new Response(
            response.body.pipeThrough(new DecompressionStream('gzip')),
          ).arrayBuffer()
          if (decode) {
            destination.set(kind, decode(file))
            return
          }
          const [far, near] = unpackPair(file)
          destination.set(kind + false, far)
          destination.set(kind + true, near)
        } catch (e) {
          console.warn('Generating ' + kind + ' locally:', e.message)
          return kind
        }
      }),
    )
    return missing.filter(Boolean)
  } catch (e) {
    console.warn('Could not load model index:', e.message)
    return kinds
  } finally {
    clearTimeout(timer)
  }
}
