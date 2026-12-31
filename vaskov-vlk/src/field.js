import * as T from 'three'
import { height } from './sim.js'
import { group, oval } from './objects.js'
const { cos, sin, PI } = Math
export function fieldDetails(scene, ground) {
  const hole = { value: new T.Vector3(0, 0, 0) }
  const prev = ground.onBeforeCompile
  ground.onBeforeCompile = function (shader, r) {
    prev.call(this, shader, r)
    shader.uniforms.pit = hole
    shader.fragmentShader =
      'uniform vec3 pit;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
     vec2 ridge=(vMapUv/83.-.5)*vec2(320.,-320.);
     if(distance(ridge,pit.xy)<pit.z)discard;
     #include <map_fragment>`,
      )
  }
  const pit = group(scene)
  const wall = new T.Mesh(
    new T.CylinderGeometry(0.875, 0.54, 1.24, 24, 1, true),
    new T.MeshStandardMaterial({
      map: ground.map,
      color: 0x483327,
      side: T.DoubleSide,
    }),
  )
  wall.position.y = -0.529
  pit.add(wall)
  const rim = wall.geometry.attributes.position
  const baseRim = Array.from(rim.array)
  oval(pit, 0x191615, 0, -0.81, 0, 0.78, 0.15, 0.78)
  const chunks = []
  for (let i = 0; i < 21; i++) {
    const a = i * 2.4
    const o = oval(
      pit,
      i % 5 ? 0xdde4e8 : 0x685444,
      0.925 * cos(a),
      0,
      0.925 * sin(a),
      0.23,
      0.106 + 0.06 * cos(a * 5),
      0.22,
    )
    chunks.push(o)
  }
  const stains = new T.InstancedMesh(
    new T.CircleGeometry(1, 16).rotateX(-PI / 2),
    new T.MeshBasicMaterial({
      color: 0xb88b23,
      transparent: true,
      opacity: 0.57,
      depthWrite: false,
    }),
    128,
  )
  stains.frustumCulled = false
  scene.add(stains)
  const dummy = new T.Object3D()
  return (g) => {
    const a = g.dig ? g.wolf : g.hole
    pit.visible = !!a
    hole.value.z = 0
    if (a) {
      const y = height(a.x, a.z),
        r = g.dig || 1
      hole.value.set(a.x, a.z, r * 0.86)
      pit.position.set(a.x, y, a.z)
      pit.scale.set(r, 1, r)
      // Fit the rim to the hillside so the downhill side never floats.
      for (let i = 0; i < rim.count; i++) {
        const offset = height(a.x + rim.getX(i) * r, a.z + rim.getZ(i) * r) - y
        rim.setY(i, baseRim[3 * i + 1] + offset)
      }
      rim.needsUpdate = true
      for (const o of chunks)
        o.position.y =
          height(a.x + o.position.x * r, a.z + o.position.z * r) - y
    }
    stains.count = 0
    for (const m of g.claims) {
      if (m.home || stains.count >= 128) continue
      dummy.position.set(m.x, height(m.x, m.z) + 0.019, m.z)
      dummy.rotation.set(
        height(m.x, m.z - 0.5) - height(m.x, m.z + 0.5),
        m.x,
        height(m.x + 0.5, m.z) - height(m.x - 0.5, m.z),
        'ZXY',
      )
      dummy.scale.set(0.128, 1, 0.193)
      dummy.updateMatrix()
      stains.setMatrixAt(stains.count++, dummy.matrix)
    }
    stains.instanceMatrix.needsUpdate = true
  }
}

export function heatVision() {
  const heat = new T.MeshNormalMaterial()
  heat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );',
      `
     float warmth=abs(normal.z)*.68+.21+normal.y*.12;
     vec3 hot=mix(vec3(.53,.01,.23),vec3(1.,.22,.024),smoothstep(.08,.62,warmth));
     hot=mix(hot,vec3(1.,1.,.54),smoothstep(.51,.86,warmth));
     hot=mix(hot,vec3(1.),smoothstep(.84,.99,warmth));
     gl_FragColor=vec4(hot,1.);`,
    )
  }
  return (o, on) => {
    if (!!o.userData.heat === on) return
    o.userData.heat = on
    o.traverse((m) => {
      if (!m.isMesh) return
      if (m.geometry.isInstancedBufferGeometry) {
        m.visible = !on
        return
      }
      if (on) {
        m.userData.cold = m.material
        m.material = heat
      } else m.material = m.userData.cold
    })
  }
}
