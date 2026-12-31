import { bakedParts } from './geometry-file.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { height } from './sim.js'
import { critterReach } from './critters.js'
import { winterLight } from './atmosphere.js'
import { heatVision } from './field.js'

// Every animal is a handful of rigid parts from one BatchedMesh: one material
// and one draw call however many are near. Slots are refilled each frame.
const { sin, cos, PI, hypot, max, min, abs } = Math
const view = 75,
  swarmView = 45,
  slotCount = 224,
  warnings = 8

const colour = (hex) => new T.Color(hex)
const noise = (x, y, z) => {
  const n = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return n - Math.floor(n)
}
// `shade` is a colour, or a function writing one from a position.
function paint(geo, shade, grain = 0.12) {
  geo.deleteAttribute('uv')
  const p = geo.attributes.position,
    out = new Float32Array(p.count * 3),
    c = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    if (shade.isColor) c.copy(shade)
    else shade(c, x, y, z)
    c.multiplyScalar(1 - grain / 2 + grain * noise(x, y, z)).toArray(out, i * 3)
  }
  geo.setAttribute('color', new T.BufferAttribute(out, 3))
  return geo
}
function ball(shade, [x, y, z], [rx, ry, rz], turn = [0, 0, 0], detail = 10) {
  return paint(
    new T.SphereGeometry(1, detail, Math.ceil(detail * 0.7))
      .scale(rx, ry, rz)
      .rotateX(turn[0])
      .rotateY(turn[1])
      .rotateZ(turn[2])
      .translate(x, y, z),
    shade,
  )
}
// A tapering tube through [y, z, width, height] stations, nose to rump.
function loft(shade, stations, around = 12) {
  const curve = new T.CatmullRomCurve3(
    stations.map(([y, z]) => new T.Vector3(0, y, z)),
  )
  const size = new T.CatmullRomCurve3(
    stations.map(([, , w, h]) => new T.Vector3(w, h, 0)),
  )
  const rows = stations.length * 3,
    position = [],
    index = [],
    p = new T.Vector3(),
    s = new T.Vector3(),
    t = new T.Vector3()
  for (let i = 0; i <= rows; i++) {
    const u = i / rows
    curve.getPoint(u, p)
    size.getPoint(u, s)
    curve.getTangent(u, t)
    for (let j = 0; j < around; j++) {
      const a = (j / around) * 2 * PI,
        up = sin(a) * max(0.001, s.y)
      position.push(cos(a) * max(0.001, s.x), p.y + t.z * up, p.z - t.y * up)
      if (i === rows) continue
      const k = i * around + j,
        n = i * around + ((j + 1) % around)
      index.push(k, n, k + around, n, n + around, k + around)
    }
  }
  // Close both ends, or the inside shows wherever two parts meet.
  for (const last of [false, true]) {
    const [y, z, , h] = stations.at(last ? -1 : 0)
    curve.getTangent(last ? 1 : 0, t)
    const bulge = (last ? 0.55 : -0.55) * h,
      tip = position.length / 3,
      row = last ? rows * around : 0
    position.push(0, y + t.y * bulge, z + t.z * bulge)
    for (let j = 0; j < around; j++) {
      const k = row + j,
        n = row + ((j + 1) % around)
      if (last) index.push(k, n, tip)
      else index.push(k, tip, n)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return paint(geo, shade)
}
function spike(shade, [x, y, z], r, length, turn = [0, 0, 0]) {
  return paint(
    new T.ConeGeometry(r, length, 6)
      .rotateX(turn[0])
      .rotateY(turn[1])
      .rotateZ(turn[2])
      .translate(x, y, z),
    shade,
  )
}
const both = (make) => [make(-1), make(1)]
const black = colour('#0b0a0a')
const eyes = (x, y, z, r, shade = black) =>
  both((s) => ball(shade, [s * x, y, z], [r, r, r], undefined, 6))

function squirrel() {
  const rust = colour('#a5522a'),
    dark = colour('#6d3018'),
    cream = colour('#efdfc4')
  const coat = (c, x, y) =>
    c.copy(cream).lerp(rust, min(1, max(0, (y - 0.075) * 22)))
  return {
    squirrel: [
      loft(coat, [
        [0.2, -0.235, 0.012, 0.012],
        [0.21, -0.2, 0.035, 0.034],
        [0.222, -0.15, 0.05, 0.052],
        [0.185, -0.09, 0.046, 0.052],
        [0.145, 0, 0.063, 0.074],
        [0.135, 0.085, 0.072, 0.082],
        [0.13, 0.15, 0.03, 0.035],
      ]),
      ...both((s) => spike(dark, [s * 0.032, 0.292, -0.135], 0.017, 0.062)),
      ...eyes(0.043, 0.233, -0.168, 0.0115),
      ball(black, [0, 0.206, -0.24], [0.009, 0.007, 0.007], undefined, 6),
    ],
    squirrelTail: [
      loft(
        (c, x, y, z) =>
          c
            .copy(dark)
            .lerp(rust, min(1, abs(x) * 14))
            .lerp(cream, max(0, y - 0.24) * 1.3),
        [
          [0, 0, 0.022, 0.022],
          [0.05, 0.08, 0.05, 0.045],
          [0.17, 0.11, 0.07, 0.062],
          [0.29, 0.07, 0.074, 0.066],
          [0.36, 0.11, 0.055, 0.05],
          [0.35, 0.17, 0.012, 0.012],
        ],
      ),
    ],
    squirrelLeg: [
      ball(rust, [0, -0.03, 0], [0.024, 0.05, 0.031]),
      ball(dark, [0, -0.076, -0.016], [0.018, 0.013, 0.036], undefined, 7),
    ],
  }
}
function monkey() {
  const fur = colour('#5c4632'),
    dark = colour('#33261c'),
    face = colour('#c58f72'),
    pale = colour('#a48a68')
  return {
    monkey: [
      loft(
        (c, x, y, z) => c.copy(fur).lerp(pale, z < -0.06 ? 0.65 : 0),
        [
          [0.68, 0, 0.055, 0.05],
          [0.61, 0, 0.12, 0.09],
          [0.47, 0.01, 0.112, 0.1],
          [0.32, 0.01, 0.115, 0.108],
          [0.23, 0.01, 0.05, 0.05],
        ],
      ),
      ball(fur, [0, 0.79, 0], [0.112, 0.117, 0.112], undefined, 14),
      ball(face, [0, 0.782, -0.069], [0.083, 0.076, 0.055]),
      ball(face, [0, 0.747, -0.112], [0.052, 0.038, 0.042]),
      ball(dark, [0, 0.824, -0.098], [0.077, 0.014, 0.026]),
      ball(black, [0, 0.733, -0.149], [0.033, 0.009, 0.008], undefined, 7),
      ...both((s) =>
        ball(face, [s * 0.117, 0.79, -0.005], [0.022, 0.039, 0.028]),
      ),
      ...both((s) =>
        ball(
          colour('#f0e2c8'),
          [s * 0.033, 0.795, -0.118],
          [0.016, 0.014, 0.01],
          undefined,
          7,
        ),
      ),
      ...eyes(0.033, 0.795, -0.127, 0.0075),
      ...both((s) =>
        spike(colour('#fff6dc'), [s * 0.018, 0.722, -0.152], 0.007, 0.024, [
          PI,
          0,
          0,
        ]),
      ),
    ],
    monkeyArm: [
      loft(
        fur,
        [
          [0.02, 0, 0.034, 0.036],
          [-0.15, 0.015, 0.035, 0.036],
          [-0.36, -0.035, 0.026, 0.028],
        ],
        8,
      ),
      ball(dark, [0, -0.385, -0.045], [0.026, 0.042, 0.03], undefined, 8),
    ],
    monkeyLeg: [
      loft(
        fur,
        [
          [0.02, 0, 0.05, 0.052],
          [-0.12, -0.035, 0.044, 0.045],
          [-0.25, 0.01, 0.027, 0.03],
        ],
        8,
      ),
      ball(dark, [0, -0.262, -0.03], [0.032, 0.024, 0.07], undefined, 8),
    ],
    monkeyTail: [
      loft(
        dark,
        [
          [0, 0, 0.025, 0.025],
          [-0.1, 0.15, 0.021, 0.021],
          [-0.03, 0.34, 0.019, 0.019],
          [0.16, 0.42, 0.018, 0.018],
          [0.27, 0.34, 0.015, 0.015],
          [0.22, 0.27, 0.008, 0.008],
        ],
        8,
      ),
    ],
    branch: [
      paint(
        new T.CylinderGeometry(0.035, 0.065, 0.95, 7)
          .rotateX(-PI / 2 + 0.12)
          .translate(0, 0, -0.2),
        colour('#56402e'),
      ),
      ...both((s) =>
        ball(
          colour('#3d5b39'),
          [s * 0.09, 0.01, -0.63],
          [0.09, 0.03, 0.15],
          [0, s * -0.5, 0],
          7,
        ),
      ),
    ],
  }
}
function wing(side, span, chord, lead, tip, fingers) {
  const parts = [
    ball(
      lead,
      [side * span * 0.29, 0.004, -chord * 0.13],
      [span * 0.31, 0.024, chord * 0.23],
    ),
    ball(
      lead,
      [side * span * 0.6, 0.004, -chord * 0.13],
      [span * 0.16, 0.016, chord * 0.17],
    ),
  ]
  for (let i = 0; i < 13; i++) {
    const u = i / 12,
      outer = max(0, (u - 0.55) / 0.45)
    const length = chord * (0.62 + 0.25 * u + outer * fingers),
      yaw = side * outer * 1.25
    const x = side * span * (0.06 + 0.66 * u)
    parts.push(
      ball(
        (c, px, py, pz) =>
          c
            .copy(lead)
            .lerp(tip, min(1, 0.25 + max(0, hypot(px - x, pz) / length))),
        [
          x + (sin(yaw) * length) / 2,
          -0.006 - i * 0.0012,
          -chord * 0.1 + (cos(yaw) * length) / 2,
        ],
        [span * 0.052, 0.005, length * 0.53],
        [0, yaw, 0],
        6,
      ),
    )
  }
  return parts
}
function crow() {
  const coal = colour('#1c1f2a'),
    sheen = colour('#38436a'),
    beak = colour('#3a3b40')
  return {
    crow: [
      loft(
        (c, x, y) => c.copy(coal).lerp(sheen, max(0, y) * 4),
        [
          [0.05, -0.235, 0.03, 0.03],
          [0.055, -0.19, 0.055, 0.057],
          [0.03, -0.12, 0.056, 0.06],
          [0, 0, 0.082, 0.084],
          [0.005, 0.12, 0.056, 0.056],
          [0.015, 0.2, 0.027, 0.02],
        ],
      ),
      ball(coal, [0, 0.012, 0.28], [0.076, 0.009, 0.14]),
      spike(beak, [0, 0.043, -0.285], 0.022, 0.13, [-PI / 2, 0, 0]),
      ...eyes(0.043, 0.075, -0.212, 0.011, colour('#d3222a')),
      ...both((s) =>
        spike(beak, [s * 0.032, -0.105, 0.05], 0.014, 0.085, [PI - 0.5, 0, 0]),
      ),
    ],
    crowL: wing(-1, 0.56, 0.25, sheen, coal, 0.28),
    crowR: wing(1, 0.56, 0.25, sheen, coal, 0.28),
  }
}
function eagle() {
  const brown = colour('#4b3220'),
    deep = colour('#24170f'),
    white = colour('#f4efe3'),
    gold = colour('#f0b02c')
  return {
    eagle: [
      loft(
        (c, x, y, z) => c.copy(brown).lerp(white, z < -0.25 ? 1 : 0),
        [
          [0.1, -0.475, 0.05, 0.05],
          [0.115, -0.41, 0.09, 0.092],
          [0.085, -0.31, 0.088, 0.093],
          [0.01, -0.13, 0.145, 0.15],
          [0, 0.08, 0.14, 0.142],
          [0.01, 0.27, 0.075, 0.07],
          [0.015, 0.36, 0.03, 0.03],
        ],
        14,
      ),
      ...[-0.42, -0.21, 0, 0.21, 0.42].map((a) =>
        ball(
          white,
          [sin(a) * 0.22, 0.012, 0.31 + cos(a) * 0.2],
          [0.05, 0.009, 0.23],
          [0, a, 0],
          7,
        ),
      ),
      ball(gold, [0, 0.105, -0.5], [0.033, 0.036, 0.075]),
      spike(gold, [0, 0.077, -0.566], 0.021, 0.075, [PI - 0.35, 0, 0]),
      ...both((s) =>
        ball(
          brown,
          [s * 0.075, 0.158, -0.43],
          [0.022, 0.01, 0.05],
          [0.2, 0, 0],
          7,
        ),
      ),
      ...eyes(0.078, 0.138, -0.442, 0.0155, gold),
      ...both((s) =>
        ball(brown, [s * 0.075, -0.14, 0.04], [0.05, 0.09, 0.055]),
      ),
      ...both((s) =>
        ball(gold, [s * 0.075, -0.235, 0], [0.02, 0.05, 0.022], undefined, 7),
      ),
      ...both((s) =>
        [-0.035, 0, 0.035].map((x) =>
          spike(deep, [s * 0.075 + x, -0.283, -0.045], 0.013, 0.09, [
            PI + 0.85,
            0,
            0,
          ]),
        ),
      ).flat(),
    ],
    eagleL: wing(-1, 1.22, 0.43, brown, deep, 0.55),
    eagleR: wing(1, 1.22, 0.43, brown, deep, 0.55),
  }
}
function bee() {
  const yellow = colour('#ffb81c')
  return {
    bee: [
      ball(
        (c, x, y, z) => c.copy(sin(z * 118) > 0.1 ? black : yellow),
        [0, 0, 0.022],
        [0.03, 0.029, 0.052],
        undefined,
        10,
      ),
      ball(black, [0, 0.003, -0.041], [0.02, 0.02, 0.018], undefined, 6),
      ...both((s) =>
        ball(
          colour('#dcecf4'),
          [s * 0.041, 0.034, 0.004],
          [0.042, 0.003, 0.019],
          [0, s * 0.35, s * 0.4],
          6,
        ),
      ),
    ],
    hive: [
      ...[0, 1, 2, 3, 4].map((i) =>
        ball(
          (c, x, y) =>
            c
              .copy(colour('#b98645'))
              .multiplyScalar(0.75 + 0.3 * abs(sin(y * 55))),
          [0, 0.16 - i * 0.085, 0],
          [
            [0.1, 0.16, 0.185, 0.16, 0.1][i],
            0.065,
            [0.1, 0.16, 0.185, 0.16, 0.1][i],
          ],
          undefined,
          12,
        ),
      ),
      ball(black, [0, -0.06, -0.165], [0.035, 0.035, 0.022], undefined, 8),
    ],
  }
}
function badger() {
  const coal = colour('#17151a'),
    silver = colour('#cfcdc4'),
    claw = colour('#d8c9a8')
  const mantle = (edge) => (c, x, y) =>
    c.copy(coal).lerp(silver, min(1, max(0, (y - edge) * 45)))
  return {
    badger: [
      loft(
        mantle(0.315),
        [
          [0.3, -0.33, 0.075, 0.075],
          [0.285, -0.22, 0.115, 0.112],
          [0.265, -0.05, 0.135, 0.128],
          [0.27, 0.15, 0.15, 0.137],
          [0.265, 0.3, 0.12, 0.116],
          [0.27, 0.38, 0.045, 0.05],
        ],
        16,
      ),
    ],
    badgerHead: [
      loft(
        mantle(0.028),
        [
          [0, 0.05, 0.075, 0.075],
          [0.005, -0.06, 0.086, 0.079],
          [-0.005, -0.15, 0.063, 0.057],
          [-0.022, -0.225, 0.037, 0.035],
          [-0.024, -0.255, 0.014, 0.014],
        ],
        14,
      ),
      ball(black, [0, -0.012, -0.254], [0.022, 0.016, 0.014], undefined, 7),
      ...eyes(0.056, 0.011, -0.145, 0.0125, colour('#5a2410')),
      ...both((s) =>
        ball(
          coal,
          [s * 0.079, 0.018, -0.02],
          [0.013, 0.021, 0.023],
          undefined,
          7,
        ),
      ),
    ],
    badgerJaw: [
      ball(coal, [0, -0.012, -0.08], [0.04, 0.017, 0.092]),
      ...both((s) =>
        spike(colour('#fff4d8'), [s * 0.022, 0.017, -0.142], 0.008, 0.038),
      ),
      ...both((s) =>
        spike(colour('#fff4d8'), [s * 0.026, 0.02, -0.11], 0.006, 0.022),
      ),
    ],
    badgerLeg: [
      loft(
        coal,
        [
          [0.05, 0, 0.055, 0.062],
          [-0.08, 0.012, 0.047, 0.05],
          [-0.18, 0, 0.038, 0.04],
        ],
        9,
      ),
      ball(coal, [0, -0.187, -0.022], [0.045, 0.029, 0.066], undefined, 8),
      ...[-0.024, 0, 0.024].map((x) =>
        spike(claw, [x, -0.198, -0.112], 0.0085, 0.066, [-PI / 2 - 0.2, 0, 0]),
      ),
    ],
    badgerTail: [
      loft(
        coal,
        [
          [0, 0, 0.03, 0.03],
          [0.05, 0.1, 0.036, 0.034],
          [0.09, 0.21, 0.01, 0.01],
        ],
        8,
      ),
    ],
  }
}

export function critterParts() {
  return Object.fromEntries(
    Object.entries({
      ...squirrel(),
      ...monkey(),
      ...crow(),
      ...eagle(),
      ...bee(),
      ...badger(),
    }).map(([name, list]) => [name, mergeGeometries(list)]),
  )
}
export function critterArt(scene) {
  const parts = Object.entries(bakedParts.get('Critters') ?? critterParts())
  let vertices = 0,
    indices = 0
  for (const [, geo] of parts) {
    vertices += geo.attributes.position.count
    indices += geo.index.count
  }
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
  })
  winterLight(material)
  const herd = new T.BatchedMesh(slotCount, vertices, indices, material)
  herd.name = 'critters'
  herd.castShadow = herd.receiveShadow = true
  // Slots move every frame, so only the per-slot frustum test is reliable.
  herd.frustumCulled = false
  herd.sortObjects = false
  const id = {}
  for (const [name, geo] of parts) {
    id[name] = herd.addGeometry(geo)
    geo.dispose()
  }
  for (let i = 0; i < slotCount; i++)
    herd.setVisibleAt(herd.addInstance(id.bee), false)
  herd.visible = false

  const ring = new T.RingGeometry(0.86, 1, 40).rotateX(-PI / 2)
  const marks = new T.InstancedMesh(
    ring,
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    }),
    warnings,
  )
  marks.name = 'critter-warnings'
  marks.frustumCulled = false
  marks.setColorAt(0, colour('#ffffff'))
  marks.count = 0
  scene.add(herd, marks)

  const thermal = heatVision()
  const base = new T.Matrix4(),
    local = new T.Matrix4(),
    rotation = new T.Quaternion(),
    euler = new T.Euler(0, 0, 0, 'YXZ'),
    at = new T.Vector3(),
    size = new T.Vector3(),
    amber = colour('#ffc04a'),
    red = colour('#ff3b26')
  let used = 0,
    shown = 0
  function compose(m, x, y, z, rx, ry, rz, s) {
    rotation.setFromEuler(euler.set(rx, ry, rz))
    return m.compose(at.set(x, y, z), rotation, size.setScalar(s))
  }
  function put(name, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (used >= slotCount) return
    compose(local, x, y, z, rx, ry, rz, 1).premultiply(base)
    herd.setGeometryIdAt(used, id[name])
    herd.setMatrixAt(used, local)
    if (used >= shown) herd.setVisibleAt(used, true)
    used++
  }
  function stand(a, ground, y, scale, pitch = 0, roll = 0) {
    compose(base, a.x, ground + y, a.z, pitch, -a.yaw, roll, scale)
  }
  // A limb fixed to the home tree rather than to the animal.
  function fixed(name, a, y, out) {
    const { x, z, r = 0.15 } = a.home,
      turn = a.home.x * 3 + a.home.z
    compose(
      base,
      x + sin(turn) * (r + out),
      height(x, z) + y,
      z - cos(turn) * (r + out),
      0,
      -turn,
      0,
      1,
    )
    put(name)
  }

  const poses = {
    Squirrel(a, t, ground) {
      const flying = a.state === 'strike',
        treed = a.lift > 1 && !flying && !a.dead
      const beat = a.walk * 3,
        go = min(1, a.speed / 3),
        tense = a.state === 'warn' ? sin(t * 45) * 0.03 : 0
      stand(
        a,
        ground,
        a.lift + a.fall * 0.08 + abs(sin(beat)) * 0.04 * go,
        1.45,
        treed ? -1.25 : flying ? 0.15 : sin(beat) * 0.18 * go,
        a.fall * 1.5,
      )
      put('squirrel', tense)
      put(
        'squirrelTail',
        0,
        0.13,
        0.13,
        flying ? 0.9 : 0.1 * sin(t * 3 + a.orbit) + tense * 9,
      )
      for (const s of [-1, 1]) {
        put(
          'squirrelLeg',
          s * 0.045,
          0.1,
          -0.065,
          flying ? 1.4 : sin(beat) * go,
        )
        put(
          'squirrelLeg',
          s * 0.055,
          0.1,
          0.075,
          flying ? -1.3 : -sin(beat) * go,
        )
      }
    },
    Monkey(a, t, ground) {
      const flying = a.state === 'strike',
        treed = a.lift > 1 && !flying && !a.dead,
        warn = a.state === 'warn'
      if (treed) {
        stand(a, ground, a.lift - 0.03, 1)
        put('branch')
      }
      const beat = a.walk * 1.4,
        go = min(1, a.speed / 3)
      stand(
        a,
        ground,
        a.lift +
          (treed ? -0.19 : 0) +
          a.fall * 0.13 +
          (warn ? abs(sin(t * 13)) * 0.09 : 0),
        1.1,
        flying ? -0.5 : -0.35 * go,
        a.fall * 1.5,
      )
      put('monkey')
      put(
        'monkeyTail',
        0,
        0.27,
        0.09,
        0.12 * sin(t * 2.1 + a.orbit),
        0.25 * sin(t * 1.3),
      )
      for (const s of [-1, 1]) {
        put(
          'monkeyArm',
          s * 0.13,
          0.6,
          0,
          warn
            ? 2.6 + 0.35 * sin(t * 26 + s)
            : flying
              ? 1.7
              : treed
                ? 0.25
                : s * sin(beat) * 0.9 * go + 0.12,
          0,
          s * (warn ? 0.3 : 0.16),
        )
        put(
          'monkeyLeg',
          s * 0.07,
          0.29,
          0,
          flying ? 1 : treed ? 1.25 : -s * sin(beat) * 0.8 * go,
          0,
          s * 0.08,
        )
      }
    },
    Crow: (a, t, ground) => bird(a, t, ground, 'crow', 0.055, 15, 1.15),
    Eagle: (a, t, ground) => bird(a, t, ground, 'eagle', 0.1, 5.5, 1.15),
    Bees(a, t, ground, d) {
      if (a.home.r) fixed('hive', a, 2.1, 0.13)
      const count = d < 22 ? 14 : 7
      const angry = a.state === 'warn' || a.state === 'strike',
        spread = angry ? 0.36 : 0.62
      for (let i = 0; i < count; i++) {
        const q = i * 2.4 + a.orbit,
          v = t * (angry ? 7 : 3.4) * (0.7 + noise(i, 1, 2) * 0.6) + q
        const x = sin(v) * spread * (0.4 + noise(i, 3, 1)),
          z = cos(v * 0.83 + q) * spread * (0.4 + noise(i, 5, 7)),
          y = a.dead ? 0.03 : 0.85 + a.lift + sin(v * 1.31 + i) * spread * 0.7
        const settle = a.dead ? 1 - a.fall : 1
        compose(
          base,
          a.x + x,
          a.dead ? ground + 0.03 + settle * 0.8 : ground + y,
          a.z + z,
          0,
          a.dead ? q : -a.yaw + sin(v) * 0.8,
          a.dead ? PI * a.fall : 0,
          1.3,
        )
        put('bee')
      }
    },
    'Honey badger'(a, t, ground) {
      const beat = a.walk * 1.7,
        go = min(1, a.speed / 3),
        warn = a.state === 'warn',
        bite = a.state === 'strike',
        eat = a.feeding ? 0.5 + 0.12 * sin(t * 13) : 0
      const rear = warn ? 0.24 : 0
      stand(
        a,
        ground,
        a.lift + a.fall * 0.1 + abs(sin(beat)) * 0.022 * go,
        1.12,
        rear + sin(beat * 2) * 0.03 * go,
        a.fall * 1.55,
      )
      put('badger')
      put(
        'badgerHead',
        0,
        0.32,
        -0.36,
        (warn ? 0.1 : bite ? 0.2 : 0) - eat,
        warn ? sin(t * 24) * 0.06 : 0.12 * sin(t * 1.1 + a.orbit) * (1 - go),
      )
      put(
        'badgerJaw',
        0,
        0.29 - eat * 0.07,
        -0.41,
        -(warn || bite ? 0.55 : eat ? 0.25 + 0.2 * sin(t * 13) : 0.03) - eat,
      )
      put('badgerTail', 0, 0.3, 0.35, warn ? -1.1 : -0.2 + 0.12 * sin(beat))
      for (const s of [-1, 1]) {
        put(
          'badgerLeg',
          s * 0.1,
          0.21,
          -0.22,
          bite ? 1 : s * sin(beat) * 0.75 * go - rear,
        )
        put(
          'badgerLeg',
          s * 0.11,
          0.21,
          0.23,
          bite ? -0.7 : -s * sin(beat) * 0.75 * go - rear,
        )
      }
    },
  }
  function bird(a, t, ground, name, shoulder, rate, scale) {
    const dive = a.state === 'strike',
      warn = a.state === 'warn'
    const tuck = dive && a.gone < a.path * 0.85
    const down = a.dead && a.lift === 0
    const flap = down
      ? -0.12
      : a.dead
        ? 0.9
        : tuck
          ? 0.95
          : sin(t * rate * (warn ? 1.7 : 1) + a.orbit) *
            (name === 'eagle' && !warn && !dive ? 0.16 : 0.62)
    stand(
      a,
      ground,
      a.lift + (down ? 0.13 : 0.55),
      scale,
      down ? 0 : tuck ? -0.6 : warn ? 0.35 : 0,
      down ? 0.25 : a.state === 'idle' ? -0.24 : 0,
    )
    put(name)
    const sweep = tuck ? 0.65 : 0
    put(name + 'L', -shoulder, 0.035, -0.06, 0, sweep, -flap)
    put(name + 'R', shoulder, 0.035, -0.06, 0, -sweep, flap)
  }

  return (g) => {
    const w = g.wolf || { x: 0, z: 0 },
      t = g.time || 0
    used = 0
    let count = 0
    for (const a of g.strangers || []) {
      if (!a.critter || !poses[a.kind]) continue
      const d = hypot(a.x - w.x, a.z - w.z)
      if (d > (a.kind === 'Bees' ? swarmView : view)) continue
      poses[a.kind](a, t, height(a.x, a.z), d)
      if (a.dead || !a.aim || count >= warnings) continue
      if (a.state !== 'warn' && a.state !== 'strike') continue
      const { x, z } = a.aim,
        e = 0.4
      const reach = critterReach(a.kind) * (a.locked ? 1 : 1 + a.attack * 0.9)
      // Lie along the slope under the target.
      compose(
        local,
        x,
        height(x, z) + 0.09,
        z,
        Math.atan2(height(x, z - e) - height(x, z + e), 2 * e),
        0,
        Math.atan2(height(x + e, z) - height(x - e, z), 2 * e),
        reach,
      )
      marks.setMatrixAt(count, local)
      marks.setColorAt(count++, a.locked ? red : amber)
    }
    for (let i = used; i < shown; i++) herd.setVisibleAt(i, false)
    shown = used
    herd.visible = used > 0
    marks.count = count
    marks.visible = count > 0
    if (count)
      marks.instanceMatrix.needsUpdate = marks.instanceColor.needsUpdate = true
    thermal(herd, !!g.vision)
  }
}
