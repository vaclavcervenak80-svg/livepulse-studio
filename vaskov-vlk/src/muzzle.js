import * as T from 'three'

// Project the coat onto a curved bridge in eye space. The nose sits farther
// from the eyes than the cheeks, so the jaw can lift naturally into a bite.
export function muzzle(camera, manager) {
  const coat = new T.TextureLoader(manager).load('/muzzle.png')
  coat.colorSpace = T.SRGBColorSpace
  coat.anisotropy = 4
  const surface = new T.PlaneGeometry(1, 1, 64, 44)
  const { position, uv, normal } = surface.attributes
  const n = new T.Vector3()
  for (let i = 0; i < position.count; i++) {
    const x = uv.getX(i) - 0.49,
      t = 1 - uv.getY(i)
    const side = T.MathUtils.clamp(x / (0.133 + 0.37 * t), -1, 1)
    const crown = Math.sqrt(1 - side * side)
    const pad = 1 - T.MathUtils.smoothstep(t, 0.067, 0.153)
    const depth = 0.23 / (1 + 1.58 * t) + 0.014 * pad * crown
    position.setXYZ(i, 0.53 * x * depth, -(0.49 + 0.53 * t) * depth, -depth)
    n.set(side, crown, 0.1 + pad * (t - 0.073) * 11).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  const hide = new T.MeshStandardMaterial({
    map: coat,
    bumpMap: coat,
    bumpScale: 0.0004,
    roughness: 0.91,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    emissiveMap: coat,
    emissive: 0x676974,
  })
  hide.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      'float roughnessFactor = mix(roughness, .47, smoothstep(.85,.92,vMapUv.y));',
    )
  }
  const snout = new T.Mesh(surface, hide)
  snout.receiveShadow = true
  snout.renderOrder = 20
  camera.add(snout)
  return (t, steps, sway, bite, visible) => {
    snout.visible = visible
    const lens = Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)) / 0.7265
    const size = T.MathUtils.clamp(camera.aspect * 1.18, 0.45, 1)
    snout.scale.set(lens * size, lens * size, 1)
    snout.position.x = 0.0023 * sway * Math.sin(steps)
    snout.position.y =
      lens * (0.00084 * Math.sin(t * 2) + 0.0019 * Math.cos(steps * 2) * sway)
    // Tilt about the eyes on narrow screens to preserve the round nose.
    const rest = 0.49 + 0.245 * (1 - size)
    snout.rotation.x =
      Math.atan(0.49 * lens * size) -
      Math.atan(rest * lens) +
      0.078 * bite * size
    snout.rotation.z = 0.015 * sway * Math.sin(steps)
  }
}
