// Compact archive for named, non-interleaved parts with custom shader attributes.
import { BufferGeometry, BufferAttribute } from 'three'
const types = { Uint32Array, Uint16Array, Float32Array, Uint8Array }
const aligned = (n) => (n + 3) & ~3
export function packGeometry(parts) {
  const arrays = [],
    layout = []
  let size = 0
  for (const [name, geo] of Object.entries(parts)) {
    const attributes = { ...geo.attributes }
    if (geo.index) attributes.index = geo.index
    for (const [key, a] of Object.entries(attributes)) {
      const type = a.array.constructor.name
      if (!Object.hasOwn(types, type) || a.isInterleavedBufferAttribute)
        throw Error('Unsupported geometry attribute ' + key)
      layout.push([name, key, type, a.itemSize, a.normalized, a.array.length])
      arrays.push(
        new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength),
      )
      size += aligned(a.array.byteLength)
    }
  }
  const header = new TextEncoder().encode(JSON.stringify(layout))
  let offset = 4 + aligned(header.length)
  const file = new Uint8Array(offset + size)
  new DataView(file.buffer).setUint32(0, header.length, true)
  file.set(header, 4)
  for (const a of arrays) {
    file.set(a, offset)
    offset += aligned(a.byteLength)
  }
  return file.buffer
}
export function readGeometry(file) {
  const n = new DataView(file).getUint32(0, true)
  const layout = JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 4, n)),
  )
  let offset = 4 + aligned(n)
  const parts = Object.create(null)
  for (const [name, key, type, size, normalized, length] of layout) {
    const geo = (parts[name] ??= new BufferGeometry())
    if (!Object.hasOwn(types, type)) throw Error('Invalid geometry type')
    const array = new types[type](file, offset, length)
    offset += aligned(array.byteLength)
    const a = new BufferAttribute(array, size, normalized)
    if (key === 'index') geo.setIndex(a)
    else geo.setAttribute(key, a)
  }
  if (offset !== file.byteLength) throw Error('Invalid geometry length')
  return parts
}
export const bakedParts = new Map()
