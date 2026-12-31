import { regionAt, span } from './land.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seedRandom, height } from './sim.js'
import { winterLight } from './atmosphere.js'
import { fern, mulga, saltbush, spinifex } from './flora.js'

const { sin, cos, PI } = Math
// A dry-grass tuft including fine stems and seed heads. Shared by all patches.
function tussock(rand) {
  const pts = [],
    rgb = []
  const bases = [0x654c35, 0x93724b, 0x73512f],
    tips = [0xc1a06a, 0xffd799, 0xe0bf88]
  for (let i = 0; i < 52; i++) {
    const a = i * 2.4,
      w = 0.004 + rand() * 0.009,
      h = 0.21 + rand() ** 2 * 0.73
    const x = 0.25 * (rand() - 0.5),
      z = 0.25 * (rand() - 0.5),
      dx = cos(a) * h * 0.54,
      dz = sin(a) * h * 0.54
    const q = x + dx * 0.34,
      b = z + dz * 0.34
    pts.push(
      x - w,
      0,
      z + w,
      x + w,
      0,
      z - w,
      q,
      h * 0.63,
      b,
      q,
      h * 0.63,
      b,
      q + w * 1.4,
      h * 0.63,
      b - w,
      x + dx,
      h,
      z + dz,
    )
    const base = new T.Color(bases[i % 3]),
      tip = new T.Color(tips[i % 3])
    for (const c of [base, base, tip, tip, base, tip]) rgb.push(...c.toArray())
    if (i % 5 === 0) {
      pts.push(
        x + dx - w * 2,
        h * 0.96,
        z + dz,
        x + dx + w * 2,
        h,
        z + dz,
        x + dx * 1.1,
        h + 0.06,
        z + dz * 1.1,
      )
      for (let j = 0; j < 3; j++) rgb.push(...tip.toArray())
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.computeVertexNormals()
  return g
}
function fir(rand) {
  const layers = []
  for (let i = 0; i < 30; i++) {
    const g = new T.PlaneGeometry(1, 1, 3, 2),
      uv = g.attributes.uv,
      p = g.attributes.position
    const h = i / 30,
      w = 0.39 * (1 - h) + 0.112
    for (let j = 0; j < p.count; j++) {
      const u = uv.getX(j),
        v = uv.getY(j)
      p.setXYZ(
        j,
        w * u,
        h * 0.9 + 0.15 + (0.7 - v) * w * -0.65 + u * u * w * (0.75 * h - 0.32),
        (0.5 - v) * u * w * 0.62,
      )
      uv.setXY(j, (550 + 696 * u) / 1254, 1 - (182 + (1 - v) * 356) / 1254)
    }
    g.rotateY(i * 2.4 + 0.25 * sin(i * 7.3))
    layers.push(g)
  }
  return mergeGeometries(layers)
}
const names = [
  'tussock',
  'fir',
  'bed',
  'sapling',
  'spinifex',
  'saltbush',
  'mulga',
  'gibber',
  'fern',
]
const [SPINIFEX, SALTBUSH, MULGA, GIBBER, FERN] = [4, 5, 6, 7, 8]
const shade = (hex, k) => new T.Color(hex).multiplyScalar(k)

export function undergrowth(scene, maps, atlas) {
  const rand = seedRandom(402)
  const seedling = winterLight(
    new T.MeshLambertMaterial({
      map: atlas,
      side: T.DoubleSide,
      alphaTest: 0.37,
      alphaToCoverage: true,
    }),
    true,
  )
  const tuft = winterLight(
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    true,
  )
  const bed = winterLight(
    new T.MeshLambertMaterial({ map: maps.snow, color: 0xdce3ea }),
  )
  const saplingBark = winterLight(
    new T.MeshLambertMaterial({ color: 0x5e4a32 }),
  )
  const stone = winterLight(new T.MeshLambertMaterial())
  const types = [
    [tussock(rand), tuft, 22],
    [fir(rand), seedling, 46],
    [new T.IcosahedronGeometry(1, 1), bed, 42],
    [
      new T.CylinderGeometry(0.005, 0.029, 1, 6).translate(0, 0.5, 0),
      saplingBark,
      46,
    ],
    [spinifex(rand), tuft, 56],
    [saltbush(rand), tuft, 60],
    [mulga(rand), tuft, 70],
    [new T.IcosahedronGeometry(1, 0), stone, 32],
    [fern(rand), tuft, 38],
  ]
  return (tile, chunks) => {
    const rand = seedRandom(tile.id ^ 402),
      objects = tile.objects
    const batches = new Map(),
      obj = new T.Object3D()
    // Basins always lie wholly inside their own tile. Pad by the plant's
    // reach so leaves do not hang over the water or into the cave mouth.
    const { pond, cave } = tile
    const open = (x, z, pad) =>
      !(pond && Math.hypot(x - pond.x, z - pond.z) < pond.radius + pad) &&
      !(cave && Math.hypot(x - cave.x, z - cave.z + 3) < 8 + pad)
    function put(type, x, z, w, h, d, sink, tint, turn) {
      if (!open(x, z, 0.12 + Math.min(1.2, w * 0.6))) return
      if (!batches.has(type)) batches.set(type, { type, items: [] })
      obj.position.set(x, height(x, z) - sink, z)
      obj.rotation.set(0, turn * PI * 2, 0)
      obj.scale.set(w, h, d)
      obj.updateMatrix()
      batches.get(type).items.push([obj.matrix.clone(), tint])
    }
    function add(type, x, z, w, h, d, sink, tint) {
      const zone = regionAt(tile.seed, x, z)
      if (zone && type === 2) return
      if (zone >= 2 && type !== 0) return
      if (zone === 1)
        tint = new T.Color(type === 0 ? 0x77ca48 : 0x7db765).multiplyScalar(
          tint * 1.5,
        )
      put(type, x, z, w, h, d, sink, tint, rand())
    }
    function clump(x, z, size) {
      const wide = size * (0.82 + rand() * 0.36)
      add(1, x, z, wide, size, wide, 0.08, 0.62 + rand() * 0.47)
      add(3, x, z, wide * 0.68, size * 0.96, wide * 0.68, 0.08, 0.78)
      add(2, x, z, size * 0.4, size * 0.1, size * 0.41, 0.035, 0.63)
    }
    function dry(x, z, w) {
      add(0, x, z, w, w, w, 0.045, 0.7 + rand() * 0.54)
    }
    for (const o of objects) {
      const { x, z, r } = o
      if (!o.rock) {
        add(
          2,
          x,
          z,
          r * 2.3,
          0.17 + r * 0.5,
          r * 2.52,
          0.13,
          0.72 + rand() * 0.17,
        )
        if (rand() < 0.37)
          clump(x + 1.65 * cos(x), z + 1.65 * sin(x), 0.58 + rand() ** 2 * 2.14)
      }
      for (let i = 0; i < 6; i++) {
        const dir = rand() * PI * 2,
          offset = r + 0.36 + rand() * 2.4
        const sx = x + offset * cos(dir),
          sz = z + offset * sin(dir)
        if (i < 3) dry(sx, sz, 0.13 + rand() ** 2 * 0.65)
        if (i === 4) add(2, sx, sz, 0.36, 0.12, 0.26, 0.063, 0.92)
      }
    }
    for (let i = 0; i < 56; i++) {
      const x = (tile.i + rand() - 0.5) * span,
        z = (tile.j + rand() - 0.5) * span
      if (Math.abs(x) < 2 && z < 5 && z > -16) continue
      for (let j = 0; j < 3; j++)
        dry(x + rand() - 0.5, z + rand() - 0.5, 0.2 + rand() * 0.55)
    }
    if (!tile.i && !tile.j) {
      // Frame the first clearing, keeping an open line of sight to the stag.
      for (const args of [
        [5.8, -6.24, 2.48],
        [4.4, -6.2, 1.3],
        [6.4, -5.4, 1.68],
        [-5.7, -8.3, 1.8],
        [-3.81, -6, 0.92],
        [-4.2, -6.4, 1.55],
      ])
        clump(...args)
      for (const sign of [-1, 1])
        for (let i = 0; i < 24; i++) {
          const x = sign * (1.3 + rand() * 4.4)
          dry(x, -Math.abs(x) * (0.8 + rand() * 1.48), 0.13 + rand() * 0.54)
        }
    }
    // Region plants use their own stream, leaving the authored winter woods
    // exactly where they were.
    const wild = seedRandom(tile.id ^ 7741)
    const blocked = (x, z) =>
      objects.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.25)
    function plant(type, x, z, size, ratio, tint) {
      const w = size * (0.88 + wild() * 0.24)
      put(type, x, z, w, size * ratio, w, 0.04, tint, wild())
    }
    function gibber(x, z, size) {
      const k = 0.75 + wild() * 0.6
      put(
        GIBBER,
        x,
        z,
        size,
        size * (0.45 + wild() * 0.3),
        size * (0.65 + wild() * 0.5),
        size * 0.12,
        shade(wild() < 0.2 ? 0xd58a55 : 0x9c3f22, k),
        wild(),
      )
    }
    function outback(x, z, lush) {
      const pick = wild()
      if (pick < 0.64) {
        // Hummocks spread into loose colonies with bare red sand between.
        plant(
          SPINIFEX,
          x,
          z,
          0.42 + wild() * 0.62,
          0.72,
          shade(0xffffff, 0.75 + wild() * 0.4),
        )
        if (wild() < lush)
          plant(
            SPINIFEX,
            x + 0.5 + wild(),
            z + wild() - 0.5,
            0.28 + wild() * 0.36,
            0.74,
            shade(0xfff0c8, 0.8 + wild() * 0.35),
          )
      } else if (pick < 0.84)
        plant(
          SALTBUSH,
          x,
          z,
          0.55 + wild() * 0.6,
          0.85,
          shade(0xffffff, 0.78 + wild() * 0.36),
        )
      else
        plant(
          MULGA,
          x,
          z,
          0.85 + wild() * 0.6,
          0.94,
          shade(0xffffff, 0.8 + wild() * 0.4),
        )
      for (let k = 0; k < 2; k++)
        gibber(
          x + (wild() - 0.5) * 3,
          z + (wild() - 0.5) * 3,
          0.035 + wild() ** 3 * 0.16,
        )
    }
    for (let i = 0; i < 135; i++) {
      const x = (tile.i + wild() - 0.5) * span,
        z = (tile.j + wild() - 0.5) * span
      const zone = regionAt(tile.seed, x, z)
      if (!zone || blocked(x, z)) continue
      const lush =
        0.5 + 0.5 * sin(x * 0.13 + 1.7 * sin(z * 0.06)) * cos(z * 0.12)
      if (zone === 3) {
        if (wild() < 0.5 + lush * 0.5) outback(x, z, lush)
      } else if (zone === 1) {
        if (wild() < lush * 0.85)
          plant(
            FERN,
            x,
            z,
            0.4 + wild() * 0.6,
            0.95,
            shade(0xffffff, 0.75 + wild() * 0.45),
          )
      } else if (wild() < lush * 0.3)
        // Autumn heath reuses the bush under a russet tint.
        plant(
          SALTBUSH,
          x,
          z,
          0.4 + wild() * 0.45,
          0.8,
          shade(wild() < 0.5 ? 0xff7a35 : 0xffb84a, 0.9 + wild() * 0.3),
        )
    }
    // Scrub gathers in the shade and run-off around desert boulders.
    for (const { x, z, r, zone } of objects)
      if (zone === 3)
        for (let k = 0; k < 5; k++) {
          const a = wild() * PI * 2,
            d = r + 0.3 + wild() * 0.8
          const u = x + d * cos(a),
            v = z + d * sin(a)
          if (k > 1) gibber(u, v, 0.05 + wild() ** 2 * 0.2)
          else if (!blocked(u, v))
            plant(
              k ? SALTBUSH : SPINIFEX,
              u,
              v,
              0.4 + wild() * 0.4,
              0.8,
              shade(0xffffff, 0.75 + wild() * 0.35),
            )
        }
    if (pond) {
      // Reeds grow in stands, leaving open approaches to the water.
      const zone = regionAt(tile.seed, pond.x, pond.z)
      const phase = wild() * PI * 2
      for (let k = 0; k < 64; k++) {
        const a = wild() * PI * 2,
          d = pond.radius + 0.65 + wild() * 1.5
        if (sin(a * 3 + phase) < 0.1) continue
        const x = pond.x + d * cos(a),
          z = pond.z + d * sin(a)
        if (!blocked(x, z))
          plant(
            0,
            x,
            z,
            0.5 + wild() * 0.35,
            1.25,
            shade(zone ? 0x9fce5c : 0xc9c39a, 0.8 + wild() * 0.5),
          )
      }
    }
    for (const { type, items } of batches.values()) {
      const [geo, mat, range] = types[type]
      const mesh = new T.InstancedMesh(geo, mat, items.length)
      items.forEach(([m, t], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, t.isColor ? t : new T.Color(t, t, t))
      })
      mesh.receiveShadow = true
      mesh.castShadow = type === 1 || (type >= SPINIFEX && type <= MULGA)
      mesh.name = names[type]
      mesh.computeBoundingSphere()
      mesh.userData.range = range + mesh.boundingSphere.radius
      scene.add(mesh)
      chunks.push(mesh)
    }
  }
}
