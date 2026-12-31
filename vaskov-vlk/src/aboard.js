import { bakedParts } from './geometry-file.js'
import * as T from 'three'
import { animal } from './animals.js'
import { chargeLength, crew, scanLength, swingLength } from './boarding.js'
import { dress } from './gear.js'
import { seedRandom } from './sim.js'
import { hide } from './wildlife/fur.js'
import { Body, Field, blend, noise, ramp, rgb } from './wildlife/sculpt.js'
import { wolfHide } from './wildlife/wolf-fur.js'
import { createWolf } from './wolf.js'

const { sin, cos, PI, min, max, exp, abs, hypot, acos, tan, atan } = Math
const mix = T.MathUtils.lerp
// Rises from 0 to 1 across a..b, holds, then falls across c..d.
const during = (t, a, b, c, d) => ramp(a, b, t) * (1 - ramp(c, d, t))
const UP = new T.Vector3(0, 1, 0)
const ICE = 0x7df3ff,
  VIOLET = 0x9a6bff,
  AMBER = 0xffb765

// Shared clocks for every shader aboard.
const uniforms = {
  time: { value: 0 },
  open: { value: 1 },
  beam: { value: 1 },
  charge: { value: 0 },
  scan: { value: -2 },
  marks: { value: 0 },
  gaze: { value: 0 },
}

/** Adds procedural detail to a lit material. `at` is the undeformed vertex. */
function etch(material, key, { head = '', move = '', paint = '', glow = '' }) {
  material.customProgramCacheKey = () => 'aboard-' + key
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, material.userData.uniforms)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vAt;uniform float time;\n' +
          (move.includes('coat')
            ? 'attribute vec4 coat;varying vec4 vCoat;'
            : ''),
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAt=position;\n' + move,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vAt;uniform float time,open,beam,charge;
float line(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d)*1.5,.004),abs(d));}
${head}`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' + paint,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' + glow,
      )
  }
  return material
}

/** Unlit, additive light: beams, holograms and halos. */
function light(vertex, fragment, own = {}, options = {}) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { ...uniforms, ...own },
    vertexShader: 'uniform float time,open,beam,charge;\n' + vertex,
    fragmentShader: `uniform float time,open,beam,charge;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
${fragment.replace(/\}\s*$/, '')}
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    ...options,
  })
}
const passUv = `varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`

// A tiny painted light rig for reflections. Three prefilters it on first use.
function reflections() {
  const W = 128,
    H = 64,
    data = new Uint16Array(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = y / (H - 1),
        u = x / W,
        ring = exp(-(((v - 0.72) / 0.022) ** 2)) * 5,
        lamp = ramp(0.93, 0.99, v) * 14,
        panes =
          exp(-(((v - 0.57) / 0.05) ** 2)) *
          ramp(0.1, 0.35, abs(sin(u * PI * 14))),
        warm =
          exp(-(((v - 0.4) / 0.05) ** 2)) *
          ramp(0.75, 1, sin(u * PI * 6)) *
          2.2,
        o = (y * W + x) * 4
      ;[
        0.018 + ring * 0.24 + lamp * 0.65 + panes * 0.24 + warm,
        0.03 + ring * 0.85 + lamp * 0.95 + panes * 0.3 + warm * 0.5,
        0.05 + ring + lamp + panes * 0.95 + warm * 0.16,
        1,
      ].forEach((c, i) => (data[o + i] = T.DataUtils.toHalfFloat(c)))
    }
  const map = new T.DataTexture(data, W, H, T.RGBAFormat, T.HalfFloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.magFilter = map.minFilter = T.LinearFilter
  map.wrapS = T.RepeatWrapping
  map.needsUpdate = true
  return map
}

// Section through the hull: radius and height, floor to ceiling.
const sill = [
    [6.5, 0],
    [6.72, 0.18],
    [6.95, 0.85],
    [6.86, 1.04],
    [7.1, 1.1],
  ],
  vault = [
    [7.02, 2.42],
    [6.7, 2.46],
    [6.55, 2.72],
    [5.6, 3.6],
    [4.1, 4.26],
    [2.45, 4.52],
    [2.3, 4.38],
    [1.6, 4.4],
    [1.45, 4.62],
    [0.01, 4.7],
  ]
function cabin(scene) {
  const add = (geometry, material, y = 0) => {
    const o = new T.Mesh(geometry, material)
    o.position.y = y
    o.receiveShadow = true
    scene.add(o)
    return o
  }
  const metal = (color, roughness, extra) =>
    new T.MeshStandardMaterial({ color, roughness, metalness: 0.82, ...extra })
  const glow = (color, power = 1) =>
    new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) })
  const polar = 'float r=length(vAt.xz),a=atan(vAt.x,vAt.z)/6.2831853;'

  add(
    new T.RingGeometry(1.12, 6.6, 112, 6).rotateX(-PI / 2),
    etch(metal(0x35434f, 0.3), 'floor', {
      paint: `${polar}
        float spoke=(.5-abs(fract(a*28.)-.5))*6.2831853*r/28.;
        float wide=(.5-abs(fract(a*7.)-.5))*6.2831853*r/7.;
        float seam=max(line(r-1.94,.008),max(line(r-3.3,.01),line(r-4.9,.01)));
        seam=max(seam,line(spoke,.006)*step(1.94,r));
        diffuseColor.rgb*=(1.-.82*seam)*(.82+.3*fract(sin(floor(a*28.)*9.1+step(3.3,r)*4.)*43.7));`,
      glow: `float run=pow(.5+.5*sin(r*2.6+time*3.4),10.);
        totalEmissiveRadiance+=vec3(.12,.85,1.)*line(wide,.009)*step(1.94,r)*(.35+run*(1.4+4.*charge));
        totalEmissiveRadiance+=vec3(.3,.9,1.)*.09*beam*exp(-(r-1.1)*2.1);`,
    }),
  )
  const panel = {
    paint: `${polar}
      float rib=(.5-abs(fract(a*42.)-.5))*6.2831853*r/42.;
      float seam=max(line(rib,.007),max(line(vAt.y-.52,.007),line(fract(vAt.y*1.9)-.5,.01)*step(2.5,vAt.y)));
      diffuseColor.rgb*=(1.-.75*seam)*(.75+.4*fract(sin(floor(a*42.)*7.3+floor(vAt.y*1.9))*91.7));`,
    glow: `float cell=fract(sin(floor(a*84.)*12.9+floor(vAt.y*24.)*78.2)*4375.5);
      float lamps=step(.86,cell)*step(.6,vAt.y)*step(vAt.y,.8)*step(.3,fract(a*84.))*step(.35,fract(vAt.y*24.));
      totalEmissiveRadiance+=mix(vec3(1.,.5,.16),vec3(.2,.9,1.),step(.93,cell))*lamps*(.8+.5*sin(time*2.+cell*90.));`,
  }
  const hull = etch(metal(0x2c3745, 0.4, { side: T.DoubleSide }), 'hull', panel)
  for (const section of [sill, vault])
    add(
      new T.LatheGeometry(
        section.map((p) => new T.Vector2(...p)),
        112,
      ),
      hull,
    )

  // Fourteen vertebrae carry the vault, each with a vein of light.
  const spine = new T.CatmullRomCurve3(
    [
      [6.55, 0],
      [6.7, 0.9],
      [6.72, 1.75],
      [6.3, 2.75],
      [5.35, 3.55],
      [4, 4.1],
      [2.3, 4.36],
    ].map(([r, y]) => new T.Vector3(0, y, r)),
  )
  const vein = new T.CatmullRomCurve3(
    spine.getPoints(16).map((p) => {
      p.z -= 0.13
      p.y -= 0.05
      return p
    }),
  )
  const spin = new T.Matrix4()
  for (const [curve, radius, material, squash] of [
    [spine, 0.125, metal(0x43505f, 0.32), 1.3],
    [vein, 0.013, glow(ICE, 1.5), 1],
  ]) {
    const o = new T.InstancedMesh(
      new T.TubeGeometry(curve, 36, radius, 8).scale(squash, 1, 1),
      material,
      14,
    )
    for (let i = 0; i < 14; i++)
      o.setMatrixAt(i, spin.makeRotationY(((i + 0.5) / 14) * PI * 2))
    o.frustumCulled = false
    scene.add(o)
  }
  const hoop = (r, tube, y, material) =>
    add(new T.TorusGeometry(r, tube, 8, 112).rotateX(PI / 2), material, y)
  hoop(1.19, 0.07, 0.035, metal(0x65727e, 0.24))
  hoop(1.31, 0.014, 0.03, glow(ICE, 1.7))
  hoop(6.42, 0.02, 0.07, glow(ICE, 1.1))
  hoop(6.72, 0.045, 1.09, metal(0x74818c, 0.25))
  hoop(6.62, 0.022, 2.5, glow(VIOLET, 1.6))
  hoop(2.38, 0.03, 4.36, glow(ICE, 1.8))
  hoop(1.5, 0.05, 4.4, metal(0x74818c, 0.2))
  hoop(1.05, 0.035, 4.5, glow(0xd8fbff, 2.4))

  // The well under the floor, and the iris that seals it.
  add(
    new T.CylinderGeometry(1.13, 0.98, 2.6, 64, 1, true),
    light(
      passUv,
      `varying vec2 vUv;void main(){
        float bands=.55+.45*smoothstep(.3,.5,abs(fract(vUv.y*9.-time*.8)-.5));
        gl_FragColor=vec4(mix(vec3(.75,1.,1.),vec3(.02,.2,.34),pow(vUv.y,.55))*bands*(.3+1.1*beam),1.);}`,
      {},
      { side: T.BackSide, blending: T.NormalBlending, depthWrite: true },
    ),
    -1.3,
  )
  add(new T.CircleGeometry(1, 48).rotateX(-PI / 2), glow(0xd5fbff, 1.6), -2.55)
  add(
    new T.CircleGeometry(1.13, 72).rotateX(-PI / 2),
    etch(metal(0x53626f, 0.27), 'iris', {
      head: 'float blade,gap;',
      paint: `{ float hole=open*1.06,best=-9.;blade=0.;gap=9.;
        // Nine leaves: each covers the outside of one side of the aperture.
        for(int i=0;i<9;i++){
          float q=(float(i)/9.+open*.13)*6.2831853;
          float d=dot(vAt.xz,vec2(cos(q),sin(q)))-hole*.94;
          if(d>best){gap=d-best;best=d;blade=float(i);}else gap=min(gap,best-d);
        }
        if(best<0.)discard;
        diffuseColor.rgb*=(.68+.4*fract(blade*.37))*(1.-.85*line(gap,.008));
        gap=best;}`,
      glow: 'totalEmissiveRadiance+=vec3(.3,.95,1.)*exp(-gap*42.)*(.25+1.3*beam)*step(.01,open);',
    }),
    0.012,
  )

  // Night outside: the snowbound world falling away beneath the saucer.
  const outside = new T.Mesh(
    new T.SphereGeometry(40, 32, 20),
    light(
      `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      `varying vec3 ray;
      float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 d=normalize(ray);float az=atan(d.x,-d.z);
        float limb=-.13+.19*cos(az*.9-.15);
        float h=d.y-limb;
        vec2 cell=floor(vec2(az*150.,d.y*150.));float s=hash(cell);
        vec2 q=fract(vec2(az*150.,d.y*150.))-.5;
        vec3 c=vec3(.004,.007,.02)+vec3(.8,.9,1.)*step(.985,s)*(1.-smoothstep(.04,.32,length(q)))*(.4+90.*(s-.985));
        c+=vec3(.11,.04,.22)*pow(soft(vec2(az*2.,d.y*7.)+3.),2.)*.55;
        float veil=soft(vec2(az*9.+time*.12,1.))*soft(vec2(az*31.-time*.2,4.));
        c+=vec3(.1,.95,.55)*veil*exp(-abs(h-.07)*24.)*.75*step(0.,h);
        float cloud=soft(vec2(az*13.,h*46.))*.6+soft(vec2(az*37.,h*110.))*.4;
        vec3 land=mix(vec3(.02,.045,.09),vec3(.3,.4,.54),smoothstep(.42,.75,cloud))*(.35+.65*exp(h*9.));
        c=mix(land,c,smoothstep(-.002,.003,h));
        c+=vec3(.16,.52,1.)*(h>0.?exp(-h*34.):exp(h*70.))*1.1;
        gl_FragColor=vec4(c,1.);}`,
      {},
      { side: T.BackSide, blending: T.NoBlending, transparent: false },
    ),
  )
  scene.add(outside)
}

// ---- The observers -------------------------------------------------------
// Tall, wading, cuttle-skinned scholars: a swept skull with four eyes, a crest
// of luminous filaments and a bell-shaped living mantle in place of legs.
const bones = [
  { name: 'hips', at: [0, 1, 0] },
  { name: 'chest', parent: 'hips', at: [0, 1.22, 0] },
  { name: 'neck', parent: 'chest', at: [0, 1.5, -0.01] },
  { name: 'head', parent: 'neck', at: [0, 1.76, 0.02] },
]
for (const [n, s] of [
  ['L', -1],
  ['R', 1],
])
  bones.push(
    { name: 'arm' + n, parent: 'chest', at: [s * 0.165, 1.425, 0] },
    { name: 'fore' + n, parent: 'arm' + n, at: [s * 0.27, 1.13, -0.03] },
    { name: 'hand' + n, parent: 'fore' + n, at: [s * 0.215, 1.03, 0.25] },
  )
const eyeAt = [0.077, 1.888, 0.124],
  eyeSize = [0.054, 0.035, 0.034],
  eyeTilt = 0.42

export function observer() {
  const body = new Body(bones)
  const deep = rgb(0x1b2a4a),
    pearl = rgb(0x8ba7b9),
    plum = rgb(0x4a2f68)
  // Soft countershading: pearl faces and palms, inky backs.
  const skin = (x, y, z, n) => {
    const spots = noise(x * 60, y * 46, z * 60)
    return {
      c: blend(
        blend(deep, plum, ramp(1.95, 1.2, y) * 0.7),
        pearl,
        ramp(-0.35, 0.85, n[2] - 0.15 * n[1]) * (0.62 + 0.38 * spots),
      ),
      rough: 0.3 + 0.16 * spots,
      lie:
        ramp(0.7, 0.86, noise(x * 34 + 7, y * 34, z * 34)) *
        ramp(0.35, -0.25, n[2]),
    }
  }
  const f = new Field({ soft: (x, y) => (y > 1.7 ? 0.025 : 0.035) })
  f.ball('chest', [0, 1.35, 0], [0.155, 0.185, 0.1], 0.06)
  f.cone('hips', [0, 1.22, 0], [0, 0.96, 0], 0.092, 0.1, 0.07)
  f.cone('neck', [0, 1.47, -0.01], [0, 1.78, 0.015], 0.056, 0.041, 0.055)
  for (const s of [-1, 1])
    f.cone(
      'neck',
      [s * 0.03, 1.49, 0.03],
      [s * 0.022, 1.74, 0.035],
      0.017,
      0.012,
      0.03,
    )
  f.ball('head', [0, 1.905, 0.02], [0.128, 0.128, 0.14], 0.05)
  f.cone('head', [0, 1.94, -0.03], [0, 2.075, -0.33], 0.118, 0.026, 0.09)
  f.cone('head', [0, 1.86, 0.075], [0, 1.77, 0.112], 0.068, 0.024, 0.05)
  f.ball('head', [0, 1.945, 0.14], [0.026, 0.055, 0.022], 0.04)
  for (const [n, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    f.ball('head', [s * 0.082, 1.93, 0.115], [0.05, 0.016, 0.028], 0.025, {
      rot: [0, 0, s * eyeTilt],
    })
    f.cone(
      'arm' + n,
      [s * 0.1, 1.445, 0],
      [s * 0.17, 1.42, 0],
      0.056,
      0.05,
      0.05,
    )
    f.cone(
      'arm' + n,
      [s * 0.17, 1.42, 0],
      [s * 0.27, 1.13, -0.03],
      0.043,
      0.027,
      0.03,
      0.005,
    )
    f.cone(
      'fore' + n,
      [s * 0.27, 1.13, -0.03],
      [s * 0.215, 1.03, 0.24],
      0.031,
      0.019,
      0.02,
      0.006,
    )
    f.ball('hand' + n, [s * 0.212, 1.027, 0.278], [0.032, 0.015, 0.045], 0.02)
    for (const [dx, long] of [
      [-0.027, 0.16],
      [0, 0.19],
      [0.027, 0.165],
    ]) {
      const a = [s * 0.212 + dx * 0.7, 1.027, 0.305],
        b = [s * 0.212 + dx * 1.5, 1.04, 0.305 + long * 0.5],
        c = [s * 0.212 + dx * 1.8, 1.012, 0.305 + long]
      f.cone('hand' + n, a, b, 0.0115, 0.0092, 0.012)
      f.cone('hand' + n, b, c, 0.0095, 0.0078, 0.008)
      f.ball('hand' + n, c, [0.011, 0.01, 0.013], 0.008)
    }
    f.cone(
      'hand' + n,
      [s * 0.19, 1.025, 0.265],
      [s * 0.135, 1.015, 0.335],
      0.012,
      0.008,
      0.012,
    )
  }
  const seam = 1.66
  body.carve(f, [-0.36, 0.93, -0.15], [0.36, 1.7, 0.52], 0.0125, skin, {
    keep: (x, y) => y < seam + 0.006,
    occlude: 0.05,
  })
  body.carve(f, [-0.18, 1.62, -0.4], [0.18, 2.14, 0.2], 0.0088, skin, {
    keep: (x, y) => y > seam - 0.006,
    occlude: 0.035,
  })
  for (const s of [-1, 1]) {
    // frost > 0 marks an eye for the shader.
    body.add(
      new T.SphereGeometry(1, 26, 18)
        .scale(...eyeSize)
        .rotateZ(s * eyeTilt)
        .translate(s * eyeAt[0], eyeAt[1], eyeAt[2]),
      'head',
      { c: [0.012, 0.02, 0.035], rough: 0.06, frost: 1 },
    )
    body.add(
      new T.SphereGeometry(0.0125, 14, 10).translate(s * 0.038, 1.984, 0.119),
      'head',
      { c: [0.02, 0.03, 0.04], rough: 0.08, frost: 0.5 },
    )
  }
  // The crest: long filaments that brighten toward their beaded tips.
  for (let i = -3; i <= 3; i++) {
    const q = i / 3,
      tall = 1 - 0.32 * q * q,
      tip = [q * 0.36, 2.04 + 0.33 * tall, -0.36 - 0.16 * tall]
    body.tube(
      [
        [q * 0.06, 1.99, -0.12],
        [q * 0.15, 2.13 + 0.05 * tall, -0.19],
        [q * 0.27, 2.03 + 0.24 * tall, -0.3],
        tip,
      ],
      [0.011, 0.008, 0.005, 0.0035],
      'head',
      (x, y, z, n, t) => ({
        c: blend(deep, pearl, t),
        rough: 0.35,
        lie: t * t,
      }),
      { sides: 6, steps: 14 },
    )
    body.add(new T.SphereGeometry(0.0135, 10, 8).translate(...tip), 'head', {
      c: pearl,
      lie: 1.9,
    })
  }
  // Mantle: a long inner bell, a petalled outer one and a folded collar.
  const drape = (bone, profile, folds, depth, tint, lobes = 0) => {
    const rows = 26,
      sides = 84,
      at = new T.CatmullRomCurve3(
        profile.map(([r, y]) => new T.Vector3(r, y, 0)),
      ),
      p = [],
      index = [],
      point = new T.Vector3()
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= sides; i++) {
        const v = j / rows,
          a = (i / sides) * PI * 2
        at.getPoint(v, point)
        const r =
          point.x * (1 + depth * v * cos(a * folds) + 0.03 * v * sin(a * 3 + 1))
        p.push(
          r * sin(a),
          point.y + lobes * v ** 3 * cos(a * 6),
          r * cos(a) * 0.88,
        )
        if (i < sides && j < rows) {
          const o = j * (sides + 1) + i
          index.push(
            o,
            o + sides + 1,
            o + 1,
            o + 1,
            o + sides + 1,
            o + sides + 2,
          )
        }
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    const from = profile[0][1],
      to = profile.at(-1)[1]
    body.add(g, bone, (x, y, z) => {
      const v = (y - from) / (to - from),
        thread = noise(x * 90, y * 7, z * 90)
      return {
        c: blend(tint, plum, 0.75 * v).map((c) => c * (0.6 + 0.6 * thread)),
        rough: 0.55,
        lie: 0.9 * ramp(0.955, 1, v) + 0.25 * ramp(0.72, 0.9, thread) * v,
        fur: bone === 'hips' ? max(0, 1.05 - y) : 0,
      }
    })
  }
  drape(
    'hips',
    [
      [0.098, 1.07],
      [0.15, 0.9],
      [0.2, 0.5],
      [0.33, 0.13],
    ],
    14,
    0.1,
    deep,
  )
  drape(
    'hips',
    [
      [0.106, 1.1],
      [0.2, 0.96],
      [0.27, 0.72],
      [0.34, 0.54],
    ],
    6,
    0.07,
    rgb(0x27516b),
    0.07,
  )
  drape(
    'chest',
    [
      [0.1, 1.5],
      [0.176, 1.43],
      [0.168, 1.24],
      [0.142, 1],
    ],
    12,
    0.03,
    deep,
  )
  drape(
    'chest',
    [
      [0.064, 1.585],
      [0.12, 1.53],
      [0.215, 1.46],
      [0.262, 1.32],
    ],
    9,
    0.05,
    rgb(0x2b5a72),
    0.045,
  )
  return body.geometry()
}

function observers(scene) {
  const geometry = bakedParts.get('Special')?.Observer ?? observer(),
    at = Object.fromEntries(bones.map((b) => [b.name, b.at])),
    inverses = bones.map((b) =>
      new T.Matrix4().makeTranslation(...b.at.map((v) => -v)),
    )
  // [tint, iris colour, phase] for each of the crew.
  const cast = [
    [0xffffff, 0xffb14f, 0],
    [0xd3c4ff, 0x6ff5e0, 1.9],
    [0xb7f0e6, 0x8ec5ff, 4.1],
    [0xffd9ce, 0xffd36a, 5.3],
  ]
  return cast.map(([tint, iris, phase], index) => {
    const { x, z, size } = crew[index]
    const material = new T.MeshStandardMaterial({
      color: tint,
      vertexColors: true,
      roughness: 1,
      side: T.DoubleSide,
    })
    const own = (material.userData.uniforms = {
      iris: { value: new T.Color(iris) },
      blink: { value: 0 },
      wonder: { value: 0 },
      phase: { value: phase },
      hurt: { value: 0 },
      gone: { value: 0 },
    })
    etch(material, 'observer', {
      move: `vCoat=coat;
        float wave=coat.x*coat.x;
        transformed.x+=wave*.05*sin(time*1.7+position.y*5.+position.z*6.);
        transformed.z+=wave*.05*cos(time*1.4+position.y*6.+position.x*7.);`,
      head: 'varying vec4 vCoat;uniform vec3 iris;uniform float blink,wonder,phase,hurt,gone;float lid,ash;',
      paint: `lid=0.;
        // The fallen come apart into light, from the hem upward.
        ash=1.;
        if(gone>0.){
          vec3 g=fract(floor(vAt*46.)*vec3(.1031,.103,.0973));g+=dot(g,g.yzx+33.33);
          ash=fract((g.x+g.y)*g.z)*.55+vAt.y*.24-gone*1.12;
          if(ash<0.)discard;
        }
        vec3 eye=vec3(abs(vAt.x),vAt.yz)-vec3(${eyeAt.join()});
        eye.xy=mat2(${cos(eyeTilt)},${-sin(eyeTilt)},${sin(eyeTilt)},${cos(eyeTilt)})*eye.xy;
        eye/=vec3(${eyeSize.join()});
        if(vCoat.w>.75){
          // Membranes close from above and below, meeting under the middle.
          lid=smoothstep(-.04,.04,blink*1.4-.06-(eye.y>-.2?1.-eye.y:1.5+eye.y*1.5));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.15,.22),lid);
        }`,
      glow: `float facing=saturate(dot(normalize(vViewPosition),normal));
        float rim=pow(1.-facing,3.)*(1.-vCoat.w);
        // Structural colour slides from teal to violet as the skin turns away.
        vec3 sheen=.5+.5*cos(6.2831853*(vec3(.52,.3,.14)+facing*.75+vAt.y*.35));
        totalEmissiveRadiance+=sheen*vec3(.35,.6,1.)*rim*.42;
        float beat=.55+.45*sin(time*2.3-vAt.y*7.+vAt.z*9.+phase);
        totalEmissiveRadiance+=mix(vec3(.08,.8,1.),iris,.35)*vCoat.z*beat*(.55+1.7*wonder);
        if(vCoat.w>.75){
          float d=length(eye.xy*vec2(.72,1.));
          float ring=smoothstep(.2,.3,d)*(1.-smoothstep(.3,.74,d));
          float rays=.72+.28*sin(atan(eye.y,eye.x)*26.);
          totalEmissiveRadiance+=iris*ring*rays*(.62+.8*wonder)*(1.-lid);
        }else if(vCoat.w>.25)totalEmissiveRadiance+=iris*.4*pow(facing,3.);
        totalEmissiveRadiance+=hurt*vec3(1.,.5,.28)*(.35+1.5*rim);
        totalEmissiveRadiance+=vec3(.3,1.,.95)*2.4*gone*(1.-smoothstep(0.,.07,ash));`,
    })
    // Roughness is sculpted per vertex, and the lids are drier than the eyes.
    const compile = material.onBeforeCompile
    material.onBeforeCompile = (s, r) => {
      compile(s, r)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(vCoat.y,.4,lid);',
      )
    }
    const rig = {},
      list = bones.map((b) => {
        const o = (rig[b.name] = new T.Bone()),
          p = b.parent ? at[b.parent] : [0, 0, 0]
        o.position.set(...b.at.map((v, i) => v - p[i]))
        if (b.parent) rig[b.parent].add(o)
        return o
      }),
      root = new T.Group(),
      mesh = new T.SkinnedMesh(geometry, material)
    root.name = 'observer'
    root.add(list[0], mesh)
    mesh.bind(new T.Skeleton(list, inverses), new T.Matrix4())
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    root.position.set(x, 0, z)
    root.scale.setScalar(size)
    root.rotation.y = Math.atan2(-x, -z)
    scene.add(root)

    const down = atan((1.86 * size - 1.35) / hypot(x, z))
    function study(t) {
      root.visible = mesh.castShadow = true
      root.position.set(x, 0, z)
      root.rotation.set(0, Math.atan2(-x, -z), 0)
      own.hurt.value = own.gone.value = 0
      const c = t + phase,
        // Each notices the change in turn, the little one last.
        awe = during(t, 4.2 + index * 0.18, 5.1 + index * 0.18, 6.6, 7.5),
        look = during(t, 2.4 + index * 0.3, 3.2 + index * 0.3, 6.2, 6.8),
        farewell = index ? 0 : during(t, 6.2, 6.75, 7.9, 8.4),
        lean = 0.1 * look - 0.13 * awe
      root.position.y = 0.045 * sin(c * 1.5) + (index === 3 ? 0.13 * awe : 0)
      rig.hips.rotation.set(
        0.04 + lean * 0.5,
        0.05 * sin(c * 0.7),
        0.025 * sin(c * 0.9),
      )
      rig.chest.rotation.set(0.06 + lean + 0.014 * sin(c * 2), 0, 0)
      rig.neck.rotation.set(
        down * 0.4 - lean * 0.6,
        0.07 * sin(c * 0.8),
        0.1 * sin(c * 0.6) * look,
      )
      // A curious, birdlike tilt that snaps to a new angle now and then.
      const curious = sin(c * 1.15 + sin(c * 2.3) * 0.7)
      rig.head.rotation.set(
        down * 0.6 - lean * 0.9 - 0.07 * awe,
        0.09 * sin(c * 0.8 - 0.4),
        curious * mix(0.13, 0.22, look) * (1 - awe * 0.7),
      )
      for (const [n, s] of [
        ['L', -1],
        ['R', 1],
      ]) {
        const lead = index === 0 && s > 0,
          work = look * (index === 3 ? 0.2 : 1),
          wave = lead ? farewell : 0
        rig['arm' + n].rotation.set(
          -0.12 -
            0.42 * work -
            0.35 * awe -
            1.25 * wave +
            0.04 * sin(c * 1.6 + s),
          0,
          s * (0.05 + 0.22 * awe + 0.22 * wave),
        )
        rig['fore' + n].rotation.set(
          0.12 - 0.22 * work + 0.13 * work * sin(c * 3.1 + s) - 0.75 * wave,
          -s * 0.25 * (1 - awe) * (1 - wave),
          0,
        )
        rig['hand' + n].rotation.set(
          0.15 + 0.2 * sin(c * 4.3 + s * 2) * work - 0.5 * awe - 0.75 * wave,
          s * 0.2 * sin(c * 2.7) * work,
          wave * 0.22 * sin(t * 5),
        )
      }
      const wink = (c * 0.43) % 1
      own.blink.value = during(wink, 0.9, 0.94, 0.95, 1) * (1 - awe)
      own.wonder.value = awe
    }
    // On its feet and frightened: hands up, or one levelled to fire.
    function fight(t, a) {
      root.visible = a.fall < 1
      if (!root.visible) return
      const c = t + phase,
        fall = ramp(0, 0.75, a.fall),
        aim = min(1, a.charge / (chargeLength * 0.45)),
        stagger = max(a.hurt, 2 * a.stun * a.hurt),
        ahead = sin(a.yaw) * a.vx - cos(a.yaw) * a.vz
      mesh.castShadow = a.fall < 0.35
      root.position.set(a.x, 0.045 * sin(c * 2.6) * (1 - fall), a.z)
      // The rig faces +z; the simulation's bearings start from -z.
      root.rotation.set(-1.2 * fall, PI - a.yaw, 0, 'YXZ')
      rig.hips.rotation.set(0.12 * ahead, 0, 0.05 * sin(c * 2.2))
      rig.chest.rotation.set(-0.34 * stagger - 0.1 * aim, 0.25 * aim, 0)
      rig.neck.rotation.set(-0.2 * stagger, 0, 0.05 * sin(c * 5))
      rig.head.rotation.set(
        0.1 - 0.35 * stagger + 0.1 * aim,
        -0.25 * aim,
        0.1 * sin(c * 2.1) + 0.3 * fall,
      )
      for (const [n, s] of [
        ['L', -1],
        ['R', 1],
      ]) {
        const point = s > 0 ? aim : 0,
          tremble = 0.05 * sin(c * 13 + s)
        rig['arm' + n].rotation.set(
          mix(-0.75, -1.2, point) + tremble - 0.5 * stagger,
          0,
          s * mix(0.4, 0.02, point) + s * 0.5 * stagger,
        )
        rig['fore' + n].rotation.set(mix(-0.75, 0.1, point), 0, 0)
        rig['hand' + n].rotation.set(mix(-0.7, 0.1, point), 0, 0)
      }
      own.blink.value = max(0.8 * a.hurt, fall)
      own.wonder.value = aim * (0.8 + 0.2 * sin(t * 9))
      own.hurt.value = a.hurt * a.hurt
      own.gone.value = ramp(0.2, 1, a.fall)
    }
    return { study, fight }
  })
}

// ---- The wolf ------------------------------------------------------------
function subject(scene) {
  // Out of the paws' reach while the wolf hangs in the beam.
  let floor = -20,
    man
  // Fresh materials: the shared hides carry the ridge's weather and fog.
  const coat = wolfHide(),
    wolf = createWolf({ ground: () => floor })
  for (const m of Object.values(coat)) {
    const before = m.onBeforeCompile,
      key = m.customProgramCacheKey()
    m.customProgramCacheKey = () => key + '-aboard'
    m.onBeforeCompile = function (s, r) {
      before.call(this, s, r)
      Object.assign(s.uniforms, uniforms)
      s.fragmentShader =
        'uniform float scan,marks,gaze,time;\n' +
        s.fragmentShader
          // No sunlit snow in here to bounce light up under the belly.
          .replace(
            'vec3(.50,.56,.66)*(.62-.38*up)',
            'vec3(.10,.2,.27)*(.6-.4*up)',
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
{ float front=vRest.z-scan;
  float grit=.35+.9*hair.r;
  // The seam of the scan, then the constellation it leaves in the coat.
  vec3 write=vec3(.35,.95,1.)*exp(-abs(front)*46.)*2.2*grit;
  float sweep=vRest.z*13.+3.2*sin(vRest.y*9.+vRest.z*4.);
  float vein=exp(-abs(sin(sweep))*13.)*smoothstep(.36,.62,vRest.y);
  float rib=exp(-abs(sin(vRest.y*34.+sin(vRest.z*11.)*2.))*11.)*exp(-abs(sin(sweep*.5))*5.);
  float settled=(1.-smoothstep(-.12,0.,front))*marks;
  float pulse=.66+.34*sin(time*5.+vRest.z*12.);
  write+=mix(vec3(.05,.9,1.),vec3(.62,.25,1.),.5+.5*sin(vRest.z*6.+1.))*(vein+.7*rib)*settled*pulse*grit*1.6;
  float eye=length(vec3(abs(vRest.x),vRest.yz)-vec3(.0335,.9115,-.7215));
  float wet=1.-smoothstep(.1,.45,vCoat.y);
  write+=vec3(.25,1.,.92)*gaze*(1.-smoothstep(.011,.016,eye))*wet*3.2;
  totalEmissiveRadiance+=write; }`,
          )
    }
  }
  const layers = wolf.children.filter((o) => o.isSkinnedMesh)
  layers.forEach((o, i) => {
    o.material = [coat.skin, coat.under, coat.guard][i]
    o.frustumCulled = false
  })
  scene.add(wolf)
  // Abducted in human shape: the traveler from the ridge, under fresh skins.
  const guise = {
    kind: 'Human',
    player: true,
    x: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    walk: 0,
    alert: 0,
    bite: 0,
  }
  function cast(game) {
    const human = !!game.aboard?.human
    if (human && !man) {
      man = animal(guise)
      man.name = 'human'
      // Its own skins, free of the ridge's fog and weather.
      const skin = hide({ scale: 0.64 }),
        hair = hide({ scale: 0.64, shells: true })
      man.traverse((o) => {
        if (!o.isMesh) return
        o.material = o.material.alphaToCoverage ? hair : skin
        o.frustumCulled = false
      })
      scene.add(man)
    }
    wolf.visible = !human
    if (man) man.visible = human
    if (!human && game.account) dress(wolf, game.account)
    return human
  }
  function fight(game, dt) {
    const s = game.aboard,
      human = cast(game),
      swing = s.swing ? 1 - s.swing / swingLength : 0,
      home = s.phase === 'return' ? ramp(0.7, 1.5, s.time) : 0,
      sink = s.phase === 'return' ? ramp(1.6, 2.6, s.time) : 0,
      y = 0.5 * home + 0.05 * home * sin(s.time * 3) - 3 * sink * sink,
      size = 1.2
    floor = home ? -20 : 0
    // A bolt rocks the body back; a blow carries it forward.
    const lunge = 0.22 * sin(PI * swing),
      rock = 0.16 * s.shock
    const x = s.x + sin(s.body) * lunge,
      z = s.z - cos(s.body) * lunge
    if (human) {
      Object.assign(guise, {
        x,
        z,
        yaw: s.body,
        speed: s.speed,
        walk: (s.steps * 1.65) / 1.36,
        bite: sin(PI * swing),
      })
      man.updatePose(y, s.time)
      man.rotation.x += rock
      man.updateMatrixWorld(true)
      return man
    }
    wolf.position.set(x, y, z)
    wolf.rotation.set(rock, -s.body, 0, 'YXZ')
    wolf.scale.setScalar(size)
    wolf.animate(
      {
        time: s.time,
        speed: s.speed / size,
        steps: s.steps / size,
        bite: swing,
      },
      dt,
    )
    wolf.updateMatrixWorld(true)
    return wolf
  }
  function float(game, t, dt) {
    const human = cast(game)
    floor = -20
    wolf.scale.setScalar(1)
    // Six seconds in, the restraints fail and the captive drops to the deck.
    const rise = 1 - (1 - ramp(0, 2, t)) ** 2,
      loose = ramp(6.5, 7.15, t),
      arch = during(t, 4.3, 5.2, 5.7, 6.6)
    wolf.position.set(
      0,
      mix(-2, 0.6 * (1 - loose * loose), rise) +
        0.035 * sin(t * 1.9) * (1 - loose) +
        0.16 * arch,
      0,
    )
    wolf.rotation.set(
      0.05 * sin(t * 1.1) + 0.1 * arch,
      -1.25 - 0.75 * ramp(0, 5, t) - 0.25 * ramp(6.2, 8, t),
      0.06 * sin(t * 1.4),
      'YXZ',
    )
    wolf.animate({ time: t, speed: 0 }, dt)
    // Slack in the beam at first; the charge draws the whole spine taut.
    const b = wolf.bones,
      limp = 1 - arch
    b.neck.rotation.x += 0.26 * arch - 0.2 * limp
    b.nape.rotation.x += 0.1 * arch - 0.12 * limp
    b.head.rotation.x += -0.04 * arch - 0.12 * limp
    b.jaw.rotation.x -= 0.2 * arch
    b.loin.rotation.x -= 0.09 * arch
    b.back.rotation.x += 0.12 * arch
    for (const n of ['L', 'R']) b['lid' + n].rotation.x = mix(0.22, 0.55, arch)
    for (let i = 1; i <= 5; i++) {
      b['tail' + i].rotation.x += 0.2 * arch
      b['tail' + i].rotation.y += 0.09 * sin(t * 2.2 - i * 0.7)
    }
    wolf.updateMatrixWorld(true)
    if (human) {
      Object.assign(guise, { x: 0, z: 0, speed: 0, walk: 0, bite: 0 })
      guise.yaw = -wolf.rotation.y
      man.updatePose(wolf.position.y - 0.25 * rise * (1 - loose), t)
      man.rotation.x += 0.2 * arch - 0.12 * (1 - loose)
      man.updateMatrixWorld(true)
    }
    return wolf
  }
  return { float, fight }
}

// ---- Instruments ---------------------------------------------------------
function machinery(scene, halo) {
  const shell = new T.MeshStandardMaterial({
      color: 0x8c9aa6,
      roughness: 0.22,
      metalness: 0.9,
    }),
    dark = new T.MeshStandardMaterial({
      color: 0x1c242d,
      roughness: 0.4,
      metalness: 0.8,
    }),
    lamp = new T.MeshBasicMaterial({
      color: new T.Color(ICE).multiplyScalar(1.8),
    })
  const lengths = [1.75, 1.6]
  const limb = (long, r) =>
    new T.LatheGeometry(
      [
        [0, -0.09],
        [r * 1.7, -0.06],
        [r * 1.9, 0.02],
        [r * 1.25, 0.12],
        [r, 0.2],
        [r * 1.15, long * 0.45],
        [r * 0.62, long * 0.88],
        [r * 1.05, long * 0.93],
        [0, long],
      ].map((p) => new T.Vector2(...p)),
      16,
    )
  const geometries = lengths.map((l, i) => limb(l, 0.055 - i * 0.017)),
    knuckle = new T.SphereGeometry(0.082, 18, 12),
    collar = new T.TorusGeometry(0.084, 0.011, 6, 28),
    petal = new T.ConeGeometry(0.018, 0.2, 5).translate(0, 0.1, 0),
    ray = new T.CylinderGeometry(0.004, 0.05, 1, 14, 1, true).translate(
      0,
      0.5,
      0,
    )
  const rays = light(
    passUv,
    `varying vec2 vUv;uniform float power;void main(){
      float flow=.65+.35*sin(vUv.y*46.-time*24.);
      gl_FragColor=vec4(vec3(.36,.95,1.)*flow*power*(1.-.75*vUv.y),1.);}`,
    { power: { value: 0 } },
    { side: T.DoubleSide },
  )
  const mesh = (geometry, material, parent = scene) => {
    const o = new T.Mesh(geometry, material)
    o.castShadow = material !== lamp && material !== rays
    parent.add(o)
    return o
  }
  // Azimuth about the dais, and the part of the wolf each arm attends to.
  const arms = [
    [2.5, 0.42, 0.25],
    [-2.35, -0.42, 0.2],
    [-0.95, 0.02, 0.42],
  ].map(([az, along, high], i) => {
    const tip = new T.Group()
    mesh(new T.SphereGeometry(0.055, 16, 12), dark, tip)
    mesh(new T.SphereGeometry(0.026, 12, 8).translate(0, 0.052, 0), lamp, tip)
    const petals = Array.from({ length: 5 }, (_, k) => {
      const hinge = new T.Group()
      hinge.rotation.y = (k / 5) * PI * 2
      mesh(petal, shell, hinge).position.set(0, 0.02, 0.045)
      tip.add(hinge)
      return hinge.children[0]
    })
    scene.add(tip)
    return {
      i,
      az,
      along,
      high,
      tip,
      petals,
      root: new T.Vector3(sin(az) * 1.9, 4.32, cos(az) * 1.9),
      parts: geometries.map((g) => mesh(g, shell)),
      joints: [mesh(knuckle, dark), mesh(knuckle, dark)],
      collars: [mesh(collar, lamp), mesh(collar, lamp)],
      ray: mesh(ray, rays),
      glow: halo(ICE, 0.4),
    }
  })
  const goal = new T.Vector3(),
    aim = new T.Vector3(),
    dir = new T.Vector3(),
    out = new T.Vector3(),
    elbow = new T.Vector3()
  function moveArms(t, wolf) {
    const reach = during(t, 2.3, 3.7, 6.05, 6.9),
      fire = during(t, 3.55, 3.95, 5.75, 6.15)
    rays.uniforms.power.value = fire * 1.25
    for (const o of arms) {
      const { root, az } = o,
        drift = sin(t * 1.7 + o.i * 2.1)
      aim
        .set(0.02, 0.62 + 0.1 * o.high, o.along + 0.14 * drift)
        .applyMatrix4(wolf.matrixWorld)
      aim.y = max(aim.y, 0.5)
      goal.set(sin(az) * 1.75, 3.3 + 0.05 * drift, cos(az) * 1.75)
      out.set(sin(az) * 0.95, 1.62 + o.high + 0.09 * drift, cos(az) * 0.95)
      goal.lerp(out, reach)
      // Two-bone reach with the elbow held out toward the wall.
      dir.subVectors(goal, root)
      const far = min(dir.length(), lengths[0] + lengths[1] - 0.02)
      dir.normalize()
      const bend = acos(
        T.MathUtils.clamp(
          (lengths[0] ** 2 + far ** 2 - lengths[1] ** 2) /
            (2 * lengths[0] * far),
          -1,
          1,
        ),
      )
      out
        .set(sin(az), 0.25, cos(az))
        .addScaledVector(dir, -out.dot(dir))
        .normalize()
      elbow
        .copy(root)
        .addScaledVector(dir, cos(bend) * lengths[0])
        .addScaledVector(out, sin(bend) * lengths[0])
      ;[
        [root, elbow],
        [elbow, goal],
      ].forEach(([from, to], i) => {
        dir.subVectors(to, from).normalize()
        o.parts[i].position.copy(from)
        o.parts[i].quaternion.setFromUnitVectors(UP, dir)
        o.joints[i].position.copy(from)
        o.collars[i].position.copy(from)
        out.set(cos(az), 0, -sin(az))
        o.collars[i].quaternion.setFromUnitVectors(dir.set(0, 0, 1), out)
      })
      dir.subVectors(aim, goal)
      const range = dir.length()
      o.tip.position.copy(goal)
      o.tip.quaternion.setFromUnitVectors(UP, dir.normalize())
      o.tip.rotateY(t * (0.5 + 3 * fire))
      for (const p of o.petals) p.rotation.x = mix(0.06, 0.62, reach)
      o.ray.position.copy(goal)
      o.ray.quaternion.setFromUnitVectors(UP, dir)
      o.ray.scale.y = range
      o.ray.visible = fire > 0.01
      o.glow.position.copy(goal).addScaledVector(dir, 0.07)
      o.glow.material.opacity = 0.18 + 0.6 * fire
    }
  }

  // A pair of counter-turning hoops reads the wolf from nose to tail.
  const hoops = [0, 1].map((i) => {
    const o = new T.Group()
    mesh(
      new T.TorusGeometry(0.74 + i * 0.1, 0.018 - i * 0.004, 8, 80),
      i ? shell : lamp,
      o,
    )
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * PI * 2,
        block = mesh(
          new T.BoxGeometry(0.1, 0.045, 0.06),
          k % 2 ? shell : dark,
          o,
        )
      block.position.set(
        cos(a) * (0.79 + i * 0.05),
        sin(a) * (0.79 + i * 0.05),
        0,
      )
      block.rotation.z = a + PI / 2
    }
    scene.add(o)
    return o
  })
  function moveHoops(t, wolf, scan) {
    const shown = during(t, 2.9, 3.5, 5.9, 6.4)
    hoops.forEach((o, i) => {
      o.visible = shown > 0.01
      o.position
        .set(0, 0.68, scan + (i ? 0.05 : 0))
        .applyMatrix4(wolf.matrixWorld)
      o.quaternion.copy(wolf.quaternion)
      o.rotateZ((i ? -1 : 1) * t * 0.9)
      o.scale.setScalar(shown)
    })
  }

  // Lecterns, each a sweep of glyphs under the observers' hands.
  const glyphs = light(
    passUv,
    `varying vec2 vUv;void main(){
      vec2 p=vUv*vec2(34.,5.),i=floor(p),f=fract(p)-.5;
      float n=hash(i+floor(time*(.4+hash(i.yy)))*vec2(0.,7.)*step(.7,hash(i)));
      vec2 q=n>.5?f.yx:f;
      float ink=(1.-smoothstep(.05,.1,abs(length(q)-.24)))*step(.35,n)*step(q.x*(n-.6),.03);
      ink+=(1.-smoothstep(.03,.07,abs(q.x+.1*(n-.5))))*step(abs(q.y),.32)*step(n,.75);
      float edge=smoothstep(.0,.04,vUv.x)*(1.-smoothstep(.96,1.,vUv.x))*smoothstep(0.,.08,vUv.y)*(1.-smoothstep(.92,1.,vUv.y));
      vec3 tint=mix(vec3(.12,.85,1.),vec3(1.,.55,.2),step(.8,hash(i.xx+3.)));
      gl_FragColor=vec4(tint*(ink*(.7+.9*charge)+.06)*edge,1.);}`,
    {},
    { side: T.DoubleSide },
  )
  for (const [centre, width] of [
    [PI + 0.16, 0.62],
    [PI - 0.46, 0.44],
    [PI + 0.85, 0.5],
  ]) {
    const turn = (points, material) => {
      const o = mesh(
        new T.LatheGeometry(
          points.map((p) => new T.Vector2(...p)),
          30,
          centre - width / 2,
          width,
        ),
        material,
      )
      o.receiveShadow = true
      o.castShadow = false
      return o
    }
    turn(
      [
        [2.02, 0.78],
        [1.96, 0.8],
        [1.94, 0.76],
        [2.06, 0.6],
        [2.16, 0.1],
        [2.1, 0],
      ],
      dark,
    ).material.side = T.DoubleSide
    turn(
      [
        [2.24, 0.9],
        [1.96, 0.8],
      ],
      dark,
    )
    turn(
      [
        [2.225, 0.905],
        [1.975, 0.816],
      ],
      glyphs,
    )
    turn(
      [
        [1.955, 0.812],
        [1.945, 0.79],
      ],
      lamp,
    )
  }

  // The specimen's code, rewritten from amber to teal as the charge builds.
  const pairs = 26,
    helix = new T.Group(),
    beads = new T.InstancedMesh(
      new T.SphereGeometry(0.017, 10, 8),
      new T.MeshBasicMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
      pairs * 2,
    ),
    rungs = new T.InstancedMesh(
      new T.CylinderGeometry(0.004, 0.004, 0.24, 5).rotateZ(PI / 2),
      beads.material,
      pairs,
    )
  const matrix = new T.Matrix4(),
    before = new T.Color(AMBER),
    after = new T.Color(0x36ffe0),
    hue = new T.Color()
  for (let i = 0; i < pairs; i++) {
    const a = i * 0.42,
      y = (i / (pairs - 1) - 0.5) * 1.15
    for (const s of [0, 1])
      beads.setMatrixAt(
        i * 2 + s,
        matrix.makeTranslation(
          cos(a + s * PI) * 0.12,
          y,
          sin(a + s * PI) * 0.12,
        ),
      )
    rungs.setMatrixAt(i, matrix.makeRotationY(-a).setPosition(0, y, 0))
  }
  beads.frustumCulled = rungs.frustumCulled = false
  helix.add(beads, rungs)
  helix.position.set(0.5, 1.8, -2.5)
  helix.name = 'helix'
  scene.add(helix)
  const helixGlow = halo(ICE, 1.5)
  helixGlow.position.copy(helix.position)
  function moveHelix(t) {
    const shown = during(t, 1.5, 2.3, 6.5, 7.2),
      done = ramp(3.7, 5.4, t) * (pairs + 3)
    helix.rotation.y = t * 1.15
    helix.scale.setScalar(max(0.001, shown))
    helixGlow.material.opacity = 0.11 * shown
    for (let i = 0; i < pairs; i++) {
      const edge = done - (pairs - 1 - i),
        flare = 1 + 2.4 * exp(-((edge - 1) ** 2) * 0.6)
      hue
        .lerpColors(before, after, ramp(0, 2, edge))
        .multiplyScalar(0.9 * flare)
      beads.setColorAt(i * 2, hue)
      beads.setColorAt(i * 2 + 1, hue)
      rungs.setColorAt(i, hue.multiplyScalar(0.45))
    }
    beads.instanceColor.needsUpdate = rungs.instanceColor.needsUpdate = true
  }
  return (t, wolf, scan) => {
    moveArms(t, wolf)
    moveHoops(t, wolf, scan)
    moveHelix(t)
  }
}

function rays(scene, scale) {
  const column = new T.Mesh(
    new T.CylinderGeometry(0.84, 1.02, 7.1, 56, 1, true).translate(0, 1, 0),
    light(
      `varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;
        vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);
        gl_Position=projectionMatrix*p;}`,
      `varying vec2 vUv;varying vec3 vN,vV;void main(){
        // Densest through the middle, vanishing at the silhouette.
        float body=pow(abs(dot(normalize(vN),normalize(vV))),1.6);
        float strands=.6+.25*sin(vUv.x*75.4+time*.7)+.15*sin(vUv.x*188.5-time*1.3);
        float rise=.78+.22*sin(vUv.y*42.-time*7.);
        float ends=(1.-smoothstep(.9,1.,vUv.y));
        vec3 c=mix(vec3(.62,.97,1.),vec3(.2,.56,1.),vUv.y);
        gl_FragColor=vec4(c*body*strands*rise*ends*(.015+.24*beam),1.);}`,
      {},
      { side: T.DoubleSide },
    ),
  )
  column.renderOrder = 5
  const random = seedRandom(5150),
    seeds = []
  for (let i = 0; i < 620; i++)
    seeds.push(random(), random(), random(), random())
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(new Float32Array(620 * 3), 3),
  )
  geometry.setAttribute('seed', new T.Float32BufferAttribute(seeds, 4))
  const motes = new T.Points(
    geometry,
    light(
      `attribute vec4 seed;uniform float scale;varying float fade;void main(){
        float inside=step(seed.w,.62);
        float h=fract(seed.y+time*mix(.012,.16+.2*seed.z,inside));
        float a=seed.x*6.2831853+time*mix(.03,.55,inside)*(.4+seed.z);
        float r=mix(1.4+4.6*sqrt(seed.z),.93*sqrt(seed.z),inside);
        vec4 p=modelViewMatrix*vec4(sin(a)*r,h*4.5-inside*.4,cos(a)*r,1.);
        gl_Position=projectionMatrix*p;
        fade=sin(h*3.14159)*mix(.2,.35+beam,inside)*smoothstep(.25,1.,-p.z);
        gl_PointSize=clamp((.008+.015*seed.w)*scale/max(.3,-p.z),1.,22.);}`,
      `varying float fade;void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(.6,.95,1.)*fade*(1.-smoothstep(.04,.5,d)),1.);}`,
      { scale },
    ),
  )
  motes.frustumCulled = false
  motes.renderOrder = 6
  scene.add(column, motes)
}

// Everything the fight needs to read clearly: whose turn it is to fall, where
// the next bolt will land, and what just connected.
function combat(scene, halo) {
  const disc = new T.PlaneGeometry(1.7, 1.7).rotateX(-PI / 2),
    add = (geometry, material, order = 4) => {
      const o = new T.Mesh(geometry, material)
      o.frustumCulled = o.visible = false
      o.renderOrder = order
      scene.add(o)
      return o
    }
  // A ring underfoot is each alien's remaining strength, amber once in reach.
  const rings = crew.map(() =>
    add(
      disc,
      light(
        passUv,
        `varying vec2 vUv;uniform float life,lock,ready;void main(){
          vec2 p=(vUv-.5)*1.7;float d=length(p),a=atan(p.x,p.y)/6.2831853+.5;
          float band=1.-smoothstep(.018,.034,abs(d-.56));
          float dash=smoothstep(.02,.05,abs(fract(a*12.)-.5));
          float left=1.-smoothstep(life-.004,life+.004,a);
          vec3 c=mix(vec3(.2,.85,1.),vec3(1.,.62,.16),lock);
          c=mix(c,vec3(1.,.16,.22),ready);
          float in_=(1.-smoothstep(.2,.56,d))*(.1+.12*lock+.4*ready);
          gl_FragColor=vec4(c*(band*dash*mix(.12,1.5,left)+in_)*step(d,.62),1.);}`,
        { life: { value: 1 }, lock: { value: 0 }, ready: { value: 0 } },
      ),
    ),
  )
  // The same strength overhead, where no lectern can hide it.
  const bar = new T.PlaneGeometry(0.62, 0.075),
    bars = crew.map((_, i) =>
      add(
        bar,
        light(
          `varying vec2 vUv;void main(){vUv=uv;
            vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}`,
          `varying vec2 vUv;uniform float life,lock,ready,cells;void main(){
            float x=vUv.x*cells,cell=min(fract(x),1.-fract(x))/cells;
            float ink=step(.012,cell)*step(.12,vUv.y)*step(vUv.y,.88);
            vec3 c=mix(vec3(.12,.75,1.),vec3(1.,.5,.08),lock);
            c=mix(c,vec3(1.,.08,.12),ready);
            float on=step(vUv.x,life);
            gl_FragColor=vec4(mix(vec3(.02,.03,.05),c*1.3,on*ink),mix(.65,1.,on*ink));}`,
          { ...rings[i].material.uniforms, cells: { value: crew[i].hp } },
          { blending: T.NormalBlending },
        ),
        9,
      ),
    )
  // The warning: a lane on the deck that fills before the bolt follows it.
  const lane = add(
    new T.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0, 0, -0.5),
    light(
      passUv,
      `varying vec2 vUv;uniform float fill;void main(){
        float side=abs(vUv.x-.5)*2.;
        float edge=smoothstep(.8,.9,side)*(1.-smoothstep(.95,1.,side));
        float run=step(vUv.y,fill);
        float chevron=step(.5,fract(vUv.y*14.-side*.6-time*2.));
        gl_FragColor=vec4(vec3(1.,.035,.06)*(edge*.8+run*(.1+.26*chevron))*(1.-smoothstep(.9,1.,vUv.y)),1.);}`,
      { fill: { value: 0 } },
    ),
  )
  const bolt = add(
    new T.CylinderGeometry(0.075, 0.075, 1, 12, 1, true)
      .rotateX(-PI / 2)
      .translate(0, 0, -0.5),
    light(
      passUv,
      `varying vec2 vUv;uniform float age;void main(){
        float k=1.-smoothstep(0.,.3,age);
        gl_FragColor=vec4(mix(vec3(1.,.3,.3),vec3(1.,.95,.85),k)*k*(1.2+.8*sin(vUv.y*60.-age*90.)),1.);}`,
      { age: { value: 0 } },
      { side: T.DoubleSide },
    ),
    8,
  )
  // The arc of a claw or a fist.
  const slash = add(
    new T.RingGeometry(0.72, 1.3, 32, 1, PI / 2 - 1, 2).rotateX(-PI / 2),
    light(
      `varying vec2 at;void main(){at=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      `varying vec2 at;uniform float swing;void main(){
        float a=atan(at.x,-at.y),r=length(at);
        float head=mix(-1.1,1.5,smoothstep(.1,.62,swing));
        float trail=smoothstep(0.,.28,head-a)*exp(-max(0.,head-a)*2.6);
        float claws=.08+.92*smoothstep(.45,.95,abs(sin((r-.72)*16.2)));
        gl_FragColor=vec4(vec3(.3,.95,.85)*trail*claws*(1.-smoothstep(.55,.95,swing))*smoothstep(.72,.95,r),1.);}`,
      { swing: { value: 0 } },
      { side: T.DoubleSide },
    ),
    8,
  )
  // Sparks fly on the GPU from a single clock.
  const random = seedRandom(77),
    count = 72,
    seeds = Float32Array.from({ length: count * 4 }, random),
    geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.BufferAttribute(new Float32Array(count * 3), 3),
  )
  geometry.setAttribute('seed', new T.BufferAttribute(seeds, 4))
  const sparks = new T.Points(
    geometry,
    light(
      `attribute vec4 seed;uniform float age,big,scale;varying float fade;void main(){
        float a=seed.x*6.2831853,k=1.-exp(-age*5.);
        vec3 p=vec3(sin(a),seed.y*1.5-.35,cos(a))*k*(.35+seed.z*.95)*(1.+.5*big);
        p.y+=mix(-3.2*age*age,1.6*age,big);
        fade=(1.-smoothstep(.2+.4*seed.w,.35+.35*seed.w,age));
        vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;
        gl_PointSize=clamp((.02+.03*seed.w)*scale/max(.3,-q.z),1.,26.);}`,
      `varying float fade;uniform float big;void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(mix(vec3(1.,.72,.35),vec3(.4,1.,.95),big)*1.8*fade*(1.-smoothstep(.05,.5,d)),1.);}`,
      { age: { value: 0 }, big: { value: 0 }, scale: { value: 900 } },
    ),
  )
  sparks.frustumCulled = sparks.visible = false
  sparks.renderOrder = 8
  scene.add(sparks)
  const muzzle = halo(0xff5a5f, 0.9),
    effects = [...rings, ...bars, lane, bolt, slash, sparks]
  let warm = false

  return (s, height) => {
    if (!warm) {
      // Compile under the opening flash, not at the first blow.
      warm = true
      for (const o of effects) {
        o.visible = true
        o.position.y = -8
      }
      return
    }
    const fighting = s?.phase === 'fight'
    let charging
    rings.forEach((o, i) => {
      const a = s?.aliens[i]
      o.visible = bars[i].visible = !!fighting && !a.dead
      if (!o.visible) return
      if (a.charge) charging = a
      const u = o.material.uniforms
      o.position.set(a.x, 0.035, a.z)
      bars[i].position.set(a.x, 2.36 * crew[i].size + 0.12, a.z)
      u.life.value = a.hp / a.max
      u.lock.value = +(s.target === i)
      u.ready.value = a.charge ? 0.35 + (0.65 * a.charge) / chargeLength : 0
    })
    lane.visible = !!charging
    muzzle.material.opacity = 0
    if (charging) {
      const { x, z, aim, charge } = charging
      lane.position.set(x, 0.03, z)
      lane.rotation.y = -aim
      // Stop at the hull: solve for where the lane leaves the deck.
      const along = x * sin(aim) - z * cos(aim)
      lane.scale.set(
        1,
        1,
        Math.sqrt(max(0.1, along * along + 6.4 ** 2 - x * x - z * z)) - along,
      )
      lane.material.uniforms.fill.value = charge / chargeLength
      muzzle.position.set(x + sin(aim) * 0.7, 1.25, z - cos(aim) * 0.7)
      muzzle.material.opacity = (0.9 * charge) / chargeLength
    }
    const shot = s?.shot
    bolt.visible = !!shot && shot.age < 0.3
    if (bolt.visible) {
      bolt.position.set(shot.x, 1.15, shot.z)
      bolt.rotation.y = -shot.yaw
      bolt.scale.z = shot.range
      bolt.material.uniforms.age.value = shot.age
    }
    slash.visible = !!fighting && s.swing > 0
    if (slash.visible) {
      slash.position.set(s.x, 0.95, s.z)
      slash.rotation.set(0.18, -s.body, 0.22 * (s.blows % 2 ? 1 : -1), 'YXZ')
      slash.material.uniforms.swing.value = 1 - s.swing / swingLength
    }
    const burst = s?.burst
    sparks.visible = !!burst
    if (burst) {
      const u = sparks.material.uniforms
      sparks.position.set(burst.x, burst.y, burst.z)
      u.age.value = burst.age
      u.big.value = +burst.big
      u.scale.value = height
    }
  }
}

// Lens, vignette and the white-outs that carry us in and out of the saucer.
function lens(scene) {
  const own = {
    flash: { value: 1 },
    aspect: { value: 1 },
    shock: { value: 0 },
  }
  const pane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: own,
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 vUv;uniform float flash,aspect,shock;
      void main(){
        vec2 p=(vUv-.5)*vec2(min(aspect,1.6),min(1./aspect,1.2)*1.3);
        float edge=smoothstep(.36,1.05,length(p))*.72;
        // Light floods from the centre of the frame outward.
        float white=clamp(flash*(1.7-length(p)*.7),0.,1.);
        float a=1.-(1.-edge)*(1.-white);
        // A bolt reddens the rim and leaves the middle clear to steer by.
        vec3 rim=mix(vec3(.004,.008,.02),vec3(.62,.03,.07),shock);
        a=max(a,shock*.75*smoothstep(.34,.9,length(p)));
        gl_FragColor=vec4(mix(rim,vec3(.87,.985,1.),white/max(a,.001)),a);
      }`,
    }),
  )
  pane.frustumCulled = false
  pane.renderOrder = 100
  pane.name = 'lens'
  scene.add(pane)
  return own
}

// ---- Direction -----------------------------------------------------------
// [start, end, lens, eye from, eye to, look from, look to]
const shots = [
  // Up through the iris.
  [
    0,
    2,
    44,
    [2.9, 0.42, 4.5],
    [1.9, 1.02, 4.1],
    [0, 1.15, -0.3],
    [-0.1, 1.45, -0.6],
  ],
  // The lead scholar leans in.
  [
    2,
    3.45,
    31,
    [1.15, 1.62, -0.75],
    [0.62, 1.76, -0.95],
    [-0.36, 1.86, -2.7],
    [-0.4, 1.9, -2.7],
  ],
  // The instruments go to work.
  [
    3.45,
    5,
    42,
    [-1.5, 1.05, 3.1],
    [1.0, 1.55, 2.75],
    [0, 1.4, -0.2],
    [0.05, 1.42, -0.15],
  ],
  // Something wakes behind the eyes.
  [
    5,
    6.15,
    29,
    [1.85, 1.42, 1.75],
    [1.72, 1.68, 1.25],
    [0.35, 1.58, 0.1],
    [0.42, 1.74, 0.18],
  ],
  // The restraints fail.
  [
    6.15,
    8,
    48,
    [-2.5, 2.3, 3.7],
    [-1.6, 2.75, 3.3],
    [-0.1, 1.25, -0.6],
    [0, 0.75, -0.4],
  ],
]

/** Everything that depends on the clock alone. */
function direct(t, aspect, calm, camera) {
  const shot = shots.find((s) => t < s[1]) ?? shots.at(-1),
    [start, end, view, eyeA, eyeB, lookA, lookB] = shot
  let u = ramp(start - 0.25, end + 0.25, t)
  // Reduced motion keeps the cuts but nearly parks the camera.
  if (calm) u = 0.6 + (u - 0.5) * 0.12
  const breathe = calm ? 0 : 0.012
  camera.position.set(
    mix(eyeA[0], eyeB[0], u) + breathe * sin(t * 1.3),
    mix(eyeA[1], eyeB[1], u) + breathe * sin(t * 1.7 + 1),
    mix(eyeA[2], eyeB[2], u),
  )
  // Narrow screens open the lens instead of backing through the hull.
  const wider = T.MathUtils.clamp(1.45 / aspect, 1, 2.1)
  camera.fov = (atan(tan((view * PI) / 360) * wider) * 360) / PI
  camera.aspect = aspect
  camera.updateProjectionMatrix()
  camera.lookAt(
    mix(lookA[0], lookB[0], u),
    mix(lookA[1], lookB[1], u),
    mix(lookA[2], lookB[2], u),
  )
  camera.updateMatrixWorld()
}

/** Over the shoulder, kept inside the hull and above the lecterns. */
function chase() {
  const eye = new T.Vector3(),
    aim = new T.Vector3()
  let clock = Infinity
  return (s, wolf, pitch, dt, aspect, calm, camera) => {
    const { yaw } = wolf,
      fresh = s.time < clock,
      fx = sin(yaw),
      fz = -cos(yaw),
      tilt = T.MathUtils.clamp(0.36 - pitch, 0.1, 0.95),
      wanted = 3.5 * cos(tilt),
      // Distance back along the heading before the eye would leave the cabin.
      along = -(s.x * fx + s.z * fz),
      room =
        Math.sqrt(max(0, along * along + 5.7 ** 2 - s.x * s.x - s.z * s.z)) -
        along,
      back = max(0.25, min(wanted, room)),
      short = 1 - back / wanted
    clock = s.time
    eye.set(
      s.x - fx * back,
      // With a wall behind, rise and look down instead of closing in.
      min(1.05 + 3.5 * sin(tilt) + 1.1 * short, 3.35),
      s.z - fz * back,
    )
    const ahead = 1.3 + 0.7 * short
    aim.set(s.x + fx * ahead, 0.95, s.z + fz * ahead)
    // Heading stays immediate; only the wall response and drift are eased.
    if (fresh) camera.position.copy(eye)
    else camera.position.lerp(eye, 1 - exp(-dt * 18))
    if (!calm && s.shock)
      camera.position.y += 0.035 * s.shock * sin(s.time * 61)
    camera.fov =
      (atan(tan((56 * PI) / 360) * T.MathUtils.clamp(1.3 / aspect, 1, 1.5)) *
        360) /
      PI
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    camera.lookAt(aim)
    camera.updateMatrixWorld()
  }
}

function build() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(44, 1, 0.05, 60)
  scene.background = new T.Color(0x02040a)
  scene.environment = reflections()
  scene.environmentIntensity = 0.62

  const size = 64,
    dot = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const d = hypot((i % size) - 31.5, Math.floor(i / size) - 31.5) / 32,
      v = max(0, 1 - d) ** 2.6 * 255
    dot.set([v, v, v, 255], i * 4)
  }
  const soft = new T.DataTexture(dot, size, size)
  soft.magFilter = soft.minFilter = T.LinearFilter
  soft.needsUpdate = true
  // Cheap bloom: soft cards at the few lights bright enough to flare.
  const halo = (color, scale) => {
    const o = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color,
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      }),
    )
    o.scale.setScalar(scale)
    o.renderOrder = 7
    scene.add(o)
    return o
  }

  const lamp = new T.SpotLight(0xc9f7ff, 60, 9, 0.52, 0.85, 1.6),
    rim = new T.DirectionalLight(0x8f7bff, 2.1),
    key = new T.DirectionalLight(0xffd2a6, 1.15),
    well = new T.PointLight(0x7ceeff, 6, 6, 1.7),
    desk = new T.PointLight(0x4fd8ff, 3.4, 4.5, 1.7)
  lamp.position.set(0.35, 4.45, 0.3)
  lamp.target.position.set(0, 0, 0)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.camera.near = 1
  lamp.shadow.bias = -0.0008
  lamp.shadow.normalBias = 0.012
  rim.position.set(-2.5, 3, -4)
  key.position.set(3, 2.2, 4)
  well.position.set(0, 0.25, 0)
  desk.position.set(0, 1.25, -1.75)
  scene.add(
    lamp,
    lamp.target,
    rim,
    key,
    well,
    desk,
    new T.HemisphereLight(0x9fd4ff, 0x1a1430, 0.42),
  )

  const scale = { value: 900 }
  cabin(scene)
  const watch = observers(scene),
    pose = subject(scene),
    operate = machinery(scene, halo),
    battle = combat(scene, halo),
    follow = chase()
  rays(scene, scale)
  const crown = halo(0xbdf7ff, 3.4),
    floor = halo(0x8df2ff, 3)
  crown.position.set(0, 4.35, 0)
  floor.position.set(0, 0.05, 0)
  const own = lens(scene),
    calm = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const cool = key.color.clone(),
    alarm = new T.Color(0xff3b30)
  let parked = false

  function fight(game, dt, width, height) {
    const s = game.aboard,
      t = s.time,
      going = s.phase === 'return',
      open = going ? ramp(1.1, 1.7, t) : 0,
      column = going ? ramp(0.1, 0.9, t) : 0
    if (!parked) {
      // Arms stowed, hoops and helix away; nothing there moves again.
      operate(8, pose.float(game, 8, 0), 0)
      uniforms.scan.value = 3
      uniforms.gaze.value = 1
      parked = true
    }
    const clock = scanLength + t
    uniforms.time.value = clock
    uniforms.open.value = open
    uniforms.beam.value = column
    uniforms.charge.value = going ? 0 : 0.35
    uniforms.marks.value = 0.55
    scale.value = height
    // A slow swell of red, well below any flicker threshold.
    const alert = going ? 1 - column : calm ? 0.7 : 0.6 + 0.4 * sin(t * 2.6)
    key.color.lerpColors(cool, alarm, alert)
    key.intensity = 1.6 + 0.8 * alert
    lamp.intensity = 62
    well.intensity = 1.5 + 7 * column
    desk.intensity = 3
    crown.material.opacity = 0.3 + 0.35 * column
    floor.material.opacity = 0.34 * open
    watch.forEach((o, i) => o.fight(clock, s.aliens[i]))
    pose.fight(game, dt)
    battle(s, height)
    own.aspect.value = width / height
    own.shock.value = s.shock
    own.flash.value = going
      ? ramp(1.9, 2.55, t) * 1.8
      : (1 - ramp(0, 0.55, t)) * 1.2
    follow(s, game.wolf, game.wolf.pitch || 0, dt, width / height, calm, camera)
    return [scene, camera]
  }

  return (game, t, dt, width, height) => {
    const { phase } = game.aboard ?? {}
    if (phase === 'fight' || phase === 'return')
      return fight(game, dt, width, height)
    if (parked) {
      parked = false
      key.color.copy(cool)
      key.intensity = 1.15
    }
    battle(null, height)
    own.shock.value = 0
    const aspect = width / height,
      surge = during(t, 4.4, 5.3, 5.7, 6.2),
      column =
        max(1 - 0.72 * ramp(1.5, 2.3, t), 0.7 * surge) *
        (1 - ramp(6.4, 6.9, t)),
      open = 1 - ramp(1.75, 2.35, t),
      scan = mix(-0.95, 0.8, ramp(3.5, 5.05, t))
    uniforms.time.value = t
    uniforms.open.value = open
    uniforms.beam.value = column
    uniforms.charge.value = during(t, 3.5, 5.2, 5.8, 6.7)
    // Parked beyond the tail once the coat has been read.
    uniforms.scan.value = t < 3.5 ? -2 : mix(scan, 3, ramp(5.05, 5.4, t))
    uniforms.marks.value =
      ramp(3.5, 4, t) * (1 + 0.9 * surge - 0.45 * ramp(6.2, 7, t))
    uniforms.gaze.value = ramp(5.15, 5.55, t)
    scale.value = height
    lamp.intensity = 26 + 44 * column + 22 * surge
    well.intensity = 1 + 7 * column
    desk.intensity = 3 + 3 * surge
    crown.material.opacity = 0.2 + 0.45 * column
    floor.material.opacity = 0.34 * column * open
    for (const o of watch) o.study(t)
    operate(t, pose.float(game, t, dt), scan)
    own.aspect.value = aspect
    own.flash.value = max(
      (1 - ramp(0, 0.85, t)) * 1.2,
      ramp(7.2, 7.95, t) * 1.8,
      (calm ? 0 : 0.13) * during(t, 5.05, 5.4, 5.45, 5.95),
    )
    direct(t, aspect, calm, camera)
    return [scene, camera]
  }
}

/**
 * The view from inside the saucer. Built on first use, then drawn in place of
 * the ridge while game.aboard is set: the scan first, then the live fight that
 * src/boarding.js runs. The caller owns the clock; nothing here changes the game or the renderer's settings.
 */
export function aboard(renderer) {
  const size = new T.Vector2()
  let draw
  return (game, dt) => {
    draw ||= build()
    const { time = 0, duration = 8 } = game.aboard ?? {},
      t = T.MathUtils.clamp(time / (duration || 8), 0, 1) * 8
    renderer.getDrawingBufferSize(size)
    renderer.render(...draw(game, t, dt, max(1, size.x), max(1, size.y)))
  }
}
