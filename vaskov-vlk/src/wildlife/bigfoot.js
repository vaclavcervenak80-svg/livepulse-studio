import * as T from 'three'
import { height, seedRandom } from '../sim.js'

const { sin, cos, PI, max, min } = Math

// A tall, heavy silhouette with a conical crown, high shoulders and
// long swinging forearms. Coarse tapered locks break up the outline.
function build(scene) {
  const random = seedRandom(545)
  const fur = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    alphaHash: true,
  })
  const russet = new T.Color(0x694635),
    dark = new T.Color(0x211c19)
  function joint(parent, x, y, z) {
    const g = new T.Group()
    parent.add(g)
    g.position.set(x, y, z)
    return g
  }
  function mass(parent, x, y, z, w, h, d, hair = 0.065, tilt = 0, tint = 0.45) {
    const geometry = new T.SphereGeometry(1, 24, 18)
    const p = geometry.attributes.position
    const colors = []
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i),
        u = Math.atan2(p.getX(i), p.getZ(i))
      const stripe = 0.5 + 0.5 * cos(19 * u + v * 1.4)
      const shag =
        hair * random() * (0.4 + 0.6 * stripe) * Math.sqrt(max(0, 1 - v * v))
      p.setXYZ(
        i,
        p.getX(i) * (w + shag * 0.35),
        v * h - shag,
        p.getZ(i) * (d + shag * 0.35),
      )
      const color = dark
        .clone()
        .lerp(
          russet,
          min(1, tint * (0.35 + 0.28 * v + 0.27 * stripe + 0.38 * random())),
        )
      colors.push(color.r, color.g, color.b)
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    const part = new T.Mesh(geometry, fur)
    part.position.set(x, y, z)
    part.rotation.x = tilt
    part.castShadow = part.receiveShadow = true
    parent.add(part)
    return part
  }
  const root = joint(scene, 0, 0, 0),
    hips = joint(root, 0, 1.15, 0),
    chest = joint(hips, 0, 0.23, 0)
  mass(hips, 0, 0.04, 0.02, 0.37, 0.38, 0.31)
  mass(chest, 0, 0.17, 0, 0.407, 0.51, 0.326, 0.1, -0.14)
  mass(chest, 0, 0.47, -0.052, 0.522, 0.39, 0.35, 0.1, -0.22, 0.63)
  mass(chest, 0, 0.63, -0.145, 0.365, 0.338, 0.286, 0.093, -0.38, 0.7)
  const head = joint(chest, 0, 0.75, -0.24)
  mass(head, 0, 0.129, 0, 0.208, 0.3, 0.21, 0.047, -0.28, 0.68)
  mass(head, 0, 0.02, -0.124, 0.187, 0.196, 0.176, 0.049, -0.19, 0.23)
  mass(head, 0, 0.037, -0.244, 0.127, 0.093, 0.089, 0, 0, 0.64)
  mass(head, 0, 0.162, -0.185, 0.19, 0.064, 0.094, 0.02, 0, 0.27)
  const limbs = [-1, 1].map((side) => {
    const arm = joint(chest, 0.47 * side, 0.49, 0),
      elbow = joint(arm, 0.057 * side, -0.53, 0.024)
    mass(arm, 0.027 * side, -0.164, 0, 0.187, 0.36, 0.209, 0.092, 0, 0.65)
    mass(arm, 0.05 * side, -0.375, 0, 0.134, 0.238, 0.147)
    mass(elbow, 0, -0.208, -0.03, 0.143, 0.333, 0.167, 0.1, 0.08, 0.62)
    mass(elbow, 0, -0.51, -0.064, 0.107, 0.17, 0.132, 0.03, 0.21, 0.18)
    const thigh = joint(hips, 0.194 * side, 0, 0),
      knee = joint(thigh, 0, -0.535, 0),
      ankle = joint(knee, 0, -0.51, 0)
    mass(thigh, 0, -0.21, 0, 0.19, 0.38, 0.219, 0.085)
    mass(knee, 0, -0.17, 0.021, 0.142, 0.322, 0.171, 0.08)
    mass(knee, 0, -0.381, 0.017, 0.108, 0.188, 0.113)
    mass(ankle, 0, -0.026, -0.106, 0.145, 0.094, 0.263, 0.018, 0, 0.19)
    return { arm, elbow, thigh, knee, ankle, side }
  })
  return {
    root,
    pose(s) {
      const phase = (s.walk * PI) / 0.965
      const y = height(s.x, s.z)
      root.position.set(s.x, y, s.z)
      root.rotation.y = -s.yaw
      fur.opacity = s.fade
      hips.position.set(0.041 * sin(phase), 1.131 + 0.031 * cos(phase * 2), 0)
      hips.rotation.y = 0.135 * sin(phase)
      chest.rotation.set(
        -0.13 + 0.035 * cos(phase * 2),
        -0.29 * sin(phase) - 0.18 * s.glance,
        0.066 * sin(phase),
      )
      head.rotation.set(
        0.12 + 0.042 * cos(phase * 2 - 0.36),
        -0.56 * s.glance + 0.14 * sin(phase),
        0,
      )
      for (const { arm, elbow, thigh, knee, ankle, side } of limbs) {
        const swing = sin(phase) * side
        const flex = max(0, cos(phase) * side)
        const bend = 0.24 + 0.61 * flex
        arm.rotation.set(-0.54 * swing - 0.12, 0, side * 0.102)
        elbow.rotation.x = 0.32 - 0.12 * swing
        thigh.rotation.x = 0.416 * swing + bend * 0.5
        knee.rotation.x = -bend
        ankle.rotation.x = bend * 0.5 - 0.416 * swing - 0.34 * flex
      }
    },
  }
}
export function sightings(scene) {
  let model
  return (g) => {
    if (!g.bigfoot) {
      if (model) model.root.visible = false
      return
    }
    model ??= build(scene)
    model.root.visible = true
    model.pose(g.bigfoot)
  }
}
