import * as T from 'three'
import { createWolf } from './wolf.js'
import { cuts, tailor } from './coats.js'
import { fits, frame, hats } from './hats.js'
import { glint } from './tailor.js'
const { sin, cos, PI } = Math
function mesh(parent, geo, color, x = 0, y = 0, z = 0) {
  const mat = new T.MeshStandardMaterial({ color, roughness: 0.7 })
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  m.castShadow = true
  return m
}
const pieces = new Map()
// Patterns, cloth and textures are cut once and worn by every rig.
function piece(id, make) {
  if (!pieces.has(id)) pieces.set(id, make())
  return pieces.get(id)
}
function finish(o) {
  o.castShadow = o.receiveShadow = true
  o.onBeforeRender = glint
  return o
}
function hat(id) {
  const { geometry, materials } = piece(id, hats[id])
  const o = finish(new T.Mesh(geometry, materials))
  o.position.set(...fits[id].at)
  o.rotation.x = fits[id].tilt
  return o
}
// Textile weighted to the same joints as the fur. Sleeves hang from the
// jacket, so a single visibility flag dresses or undresses the wolf.
function jacket(root, id) {
  const body = root.children.find((o) => o.isSkinnedMesh)
  const [first, ...rest] = piece(id, () => tailor(id, body)).map(
    ({ geometry, materials }) => {
      const o = finish(new T.SkinnedMesh(geometry, materials))
      o.bind(body.skeleton, new T.Matrix4())
      o.frustumCulled = false
      return o
    },
  )
  if (rest.length) first.add(...rest)
  return first
}

// Press the fur flat under whatever is worn: hair, and the hide beneath it, is
// discarded inside the hems instead of growing through the cloth.
const pressed = `
uniform vec4 tuckHem,tuckSide,tuckOval;uniform vec3 tuckHaunch;uniform mat4 tuckHat;
bool tucked(){
  float a=atan(abs(vRest.x),vRest.y-.666),c=cos(a);
  if(tuckSide.x>0.&&a<(vRest.z<-.17?tuckSide.x:tuckSide.y)
    &&vRest.z>tuckHem.x+tuckHem.y*c+tuckSide.z&&vRest.z<tuckHem.z+tuckHem.w*c-tuckSide.z-.018)return true;
  if(tuckSide.w>0.&&vRest.z>-.455&&vRest.z<-.155&&vRest.y>tuckSide.w&&vRest.y<.64)return true;
  if(tuckHaunch.z>0.&&vRest.z>tuckHaunch.x&&vRest.z<tuckHaunch.y&&vRest.y>tuckHaunch.z)return true;
  if(tuckOval.x<=0.)return false;
  vec3 q=(tuckHat*vec4(vRest-vec3(0.,.885,-.585),1.)).xyz;
  float top=q.z>.03?.1:tuckOval.w;
  if(q.z>0.)q.z/=tuckOval.z;
  return length(q.xz/tuckOval.xy)<.97&&q.y>-.03&&q.y<top;
}
void main(){
  if(tucked())discard;`
function press(root) {
  const layers = root.children.filter((o) => o.isSkinnedMesh)
  const hem = { value: new T.Vector4() },
    hatFrame = { value: new T.Matrix4() }
  // Ears held by a hat keep to their openings however hard the wolf runs.
  let flick = 1
  const still = new T.Quaternion(),
    turned = new T.Quaternion()
  for (const n of ['earL', 'earR']) {
    const ear = root.bones[n]
    if (!ear) continue
    ear.updateMatrix = function () {
      turned.slerpQuaternions(still, this.quaternion, flick)
      this.matrix.compose(this.position, turned, this.scale)
      this.matrixWorldNeedsUpdate = true
    }
  }
  const worn = layers.map((o, i) => {
    const side = { value: new T.Vector4() },
      oval = { value: new T.Vector4() },
      haunch = { value: new T.Vector3() },
      loose = o.material,
      tight = loose.clone()
    tight.onBeforeCompile = function (s, r) {
      loose.onBeforeCompile.call(this, s, r)
      Object.assign(s.uniforms, {
        tuckHem: hem,
        tuckSide: side,
        tuckOval: oval,
        tuckHaunch: haunch,
        tuckHat: hatFrame,
      })
      s.fragmentShader = s.fragmentShader.replace(
        /void main\(\)\s*\{/,
        () => pressed,
      )
    }
    tight.customProgramCacheKey = () =>
      loose.customProgramCacheKey() + '-tucked'
    return { o, side, oval, haunch, loose, tight, hide: i === 0 }
  })
  return ({ hat, coat }) => {
    const cut = cuts[coat],
      fit = fits[hat]
    if (cut) hem.value.set(...cut.hem)
    if (fit) hatFrame.value.copy(frame(hat)).invert()
    for (const { o, side, oval, haunch, loose, tight, hide } of worn) {
      o.material = cut || fit ? tight : loose
      if (cut)
        side.value.set(
          hide ? Math.min(1.45, cut.hide[0]) : cut.hide[0],
          hide ? Math.min(1.45, cut.hide[1]) : cut.hide[1],
          hide ? 0.035 : 0.006,
          hide ? 0 : cut.sleeves || 0,
        )
      else side.value.set(0, 0, 0, 0)
      haunch.value.set(...((!hide && cut?.haunch) || [0, 0, 0]))
      // The skull itself always stays; only its hair is pressed.
      if (fit && !hide) oval.value.set(...fit.oval, fit.back, 0.05)
      else oval.value.set(0, 0, 0, 0)
    }
    flick = fit ? fit.flick : 1
    for (const n of ['earL', 'earR'])
      root.bones[n]?.scale.setScalar(fit ? fit.ears : 1)
  }
}

export function dress(root, gear) {
  const data = root.userData
  data.press ||= press(root)
  const wardrobe = (data.wardrobe ||= new Map())
  for (const [id, o] of wardrobe)
    o.visible = id === gear.hat || id === gear.coat
  for (const slot of ['hat', 'coat']) {
    const id = gear[slot]
    if (!id || wardrobe.has(id)) continue
    const o = slot === 'hat' ? hat(id) : jacket(root, id)
    const parent = slot === 'hat' ? root.bones.head : root
    parent.add(o)
    wardrobe.set(id, o)
  }
  if (data.hat === gear.hat && data.coat === gear.coat) return
  data.hat = gear.hat
  data.coat = gear.coat
  data.press(gear)
}
export function fittingRoom(renderer) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.01, 25)
  const wolf = createWolf({ ground: () => 0 })
  scene.background = new T.Color(0x10252e)
  scene.add(wolf, new T.HemisphereLight(0xf1faff, 0xaeb4cb, 1.35))
  const rim = new T.DirectionalLight(0x83ccff, 3.6),
    key = new T.DirectionalLight(0xffdec0, 3.1)
  key.position.set(-2, 3, -4)
  rim.position.set(1, 2, 4)
  // Brims, collars and hems cast real shadows on the wolf and the podium.
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {
    left: -1.4,
    right: 1.4,
    top: 1.4,
    bottom: -1.4,
    near: 2,
    far: 9,
  })
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.006
  key.shadow.radius = 2
  scene.add(key, rim)
  const plinth = [
    [1.18, 1.16, 0.05, 0x48616a, -0.036],
    [1.17, 1.17, 0.008, 0xe0a558, -0.064],
    [1.16, 1.13, 0.12, 0x172f39, -0.127],
  ]
  for (const [top, base, h, color, y] of plinth) {
    const o = mesh(scene, new T.CylinderGeometry(top, base, h, 96), color, 0, y)
    o.receiveShadow = true
  }
  const shadow = mesh(scene, new T.CircleGeometry(0.6, 40), 0x061419, 0, 0.002)
  shadow.rotation.x = -PI / 2
  shadow.scale.y = 0.4
  shadow.castShadow = false
  shadow.material.transparent = true
  shadow.material.opacity = 0.34
  for (const s of [-1, 1])
    for (const z of [-0.33, 0.44]) {
      const pad = shadow.clone()
      pad.scale.set(0.145, 0.092, 1)
      pad.position.set(s * 0.091, 0.003, z)
      scene.add(pad)
    }
  shadow.rotation.z = PI / 2
  let time = 0,
    close
  return (display, dt) => {
    const rect = document.getElementById('turntable').getBoundingClientRect()
    camera.aspect = rect.width / rect.height
    camera.updateProjectionMatrix()
    // Step in to the head for hats, back to the full profile for outfits.
    const near = display.slot === 'hat' ? 1 : 0
    close =
      close === undefined
        ? near
        : close + (near - close) * (1 - Math.exp(-dt * 6))
    const lerp = T.MathUtils.lerp
    const range = lerp(
      Math.max(2.8, 3.75 / camera.aspect),
      Math.max(1.5, 1.62 / camera.aspect),
      close,
    )
    const a = display.angle,
      y = lerp(0.54, 0.87, close),
      z = lerp(-0.06, -0.55, close)
    camera.position.set(
      -range * sin(a),
      y + lerp(0.04 + 0.18 * range, 0.3, close),
      z - range * cos(a),
    )
    camera.lookAt(0, y, z)
    dress(wolf, display.gear)
    wolf.animate({ time: (time += dt) }, dt)
    renderer.setViewport(
      rect.left,
      innerHeight - rect.bottom,
      rect.width,
      rect.height,
    )
    renderer.render(scene, camera)
    renderer.setViewport(0, 0, innerWidth, innerHeight)
  }
}
