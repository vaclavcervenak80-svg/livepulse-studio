import * as T from 'three'
import { height } from './sim.js'

// Track shapes use the same world-space history used by the scent system.
function printTexture(kind) {
  const paper = document.createElement('canvas')
  paper.width = paper.height = 128
  const pen = paper.getContext('2d')
  pen.shadowColor = '#ecf7ff'
  pen.shadowBlur = 5
  pen.shadowOffsetY = 4
  pen.fillStyle = '#ffffff'
  const pad = (x, y, w, h, angle = 0) => {
    pen.beginPath()
    pen.ellipse(x, y, w, h, angle, 0, 2 * Math.PI)
    pen.fill()
  }
  if (kind === 'blood') {
    pad(62, 60, 18, 16)
    for (let i = 0; i < 8; i++)
      pad(
        64 + 42 * Math.sin(i * 7),
        62 + 36 * Math.cos(i * 5),
        i + 1,
        3 + i * 0.5,
      )
  } else if (kind === 'wolf') {
    pad(64, 84, 28, 17)
    pad(64, 74, 17, 16)
    for (let i = 0; i < 4; i++) {
      const side = i - 1.5,
        dy = Math.abs(side) * 16
      pad(64 + side * 22, 28 + dy, 10, 14, -side * 0.35)
      pad(64 + side * 18, 10 + dy, 2.5, 5, -side * 0.31)
    }
  } else if (kind === 'hunter') {
    pad(64, 42, 27, 36)
    pen.fillRect(41, 50, 46, 24)
    pen.fillRect(43, 82, 42, 25)
    pad(64, 106, 21, 11)
    for (let y = 22; y < 110; y += 13) pen.clearRect(31, y, 66, 4)
  } else if (kind === 'hare') {
    pad(64, 75, 16, 27)
    for (let i = -1; i <= 1; i++)
      pad(64 + 10 * i, 39 + 5 * Math.abs(i), 5, 13, -i * 0.21)
  } else {
    for (const sign of [-1, 1]) {
      pad(64 + sign * 16, 56, 12, 37, -sign * 0.2)
      pad(64 + sign * 22, 101, 5, 8)
    }
  }
  const tex = new T.CanvasTexture(paper)
  tex.anisotropy = 4
  return tex
}

export function footprints(scene) {
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const matrix = new T.Object3D(),
    color = new T.Color()
  const sets = {}
  for (const name of ['hare', 'deer', 'hunter', 'wolf', 'blood']) {
    const m = new T.InstancedMesh(
      plane,
      new T.MeshBasicMaterial({
        map: printTexture(name),
        color: name === 'blood' ? 0xa51320 : 0xffffff,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
      768,
    )
    m.frustumCulled = false
    scene.add(m)
    sets[name] = m
  }
  return (game) => {
    for (const m of Object.values(sets)) m.count = 0
    for (const list of [game.tracks, game.wolfTracks])
      for (const a of list) {
        const kind =
          a.wolf || a.bear
            ? 'wolf'
            : a.hunter
              ? 'hunter'
              : a.hare
                ? 'hare'
                : 'deer'
        const m = sets[kind]
        const scale =
          (a.bear
            ? 0.37
            : a.wolf
              ? 0.21
              : a.hunter
                ? 0.34
                : a.hare
                  ? 0.146
                  : 0.19) * (game.scent ? 1.34 : 1)
        const tint =
          a.player || !game.scent
            ? 0x526779
            : a.hunter || a.bear
              ? 0xff4021
              : 0xffad24
        color.setHex(tint)
        const dx = Math.sin(a.yaw),
          dz = -Math.cos(a.yaw)
        for (const s of [-1, 1]) {
          const spacing = a.hare ? 0.04 : 0.15
          const x = a.x + s * (-dz * 0.104 + dx * spacing),
            z = a.z + s * (dx * 0.104 + dz * spacing)
          matrix.position.set(x, height(x, z) + 0.018, z)
          matrix.rotation.set(
            height(x, z - 0.5) - height(x, z + 0.5),
            -a.yaw,
            height(x + 0.5, z) - height(x - 0.5, z),
            'ZXY',
          )
          matrix.scale.set(scale, 1, scale)
          matrix.updateMatrix()
          m.setMatrixAt(m.count, matrix.matrix)
          m.setColorAt(m.count++, color)
        }
      }
    const blood = sets.blood
    for (const a of game.blood) {
      matrix.position.set(a.x, height(a.x, a.z) + 0.038, a.z)
      matrix.rotation.set(
        height(a.x, a.z - 0.5) - height(a.x, a.z + 0.5),
        a.time * 3,
        height(a.x + 0.5, a.z) - height(a.x - 0.5, a.z),
        'ZXY',
      )
      matrix.scale.setScalar(0.34 + 0.09 * Math.sin(a.time * 17))
      matrix.updateMatrix()
      blood.setMatrixAt(blood.count++, matrix.matrix)
    }
    for (const m of Object.values(sets)) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  }
}
