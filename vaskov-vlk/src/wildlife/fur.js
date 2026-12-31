// Shell fur. The same strands shade the skin underneath, so hair keeps its grain
// once the shells fade out with distance.
import * as T from 'three'
import { seedRandom } from '../sim.js'

function strands() {
  const S = 512,
    hair = new Float32Array(S * S),
    tone = new Float32Array(S * S),
    rand = seedRandom(2207)
  const lump = (nx, ny) => {
    const v = Float32Array.from({ length: nx * ny }, rand)
    return (x, y) => {
      const i = Math.floor(x * nx),
        j = Math.floor(y * ny),
        s = (t) => t * t * (3 - 2 * t),
        u = s(x * nx - i),
        w = s(y * ny - j),
        g = (a, b) => v[(a % nx) + nx * (b % ny)]
      return (
        (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) +
        (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w
      )
    }
  }
  const tuft = lump(46, 11),
    lock = lump(17, 5)
  for (let n = 0; n < 10500; n++) {
    let x = rand() * S
    const y = rand() * S,
      long = 18 + rand() * 34,
      wide = 1 + rand() * 1.15,
      high = 0.35 + rand() * 0.65,
      t = rand(),
      bend = (rand() - 0.5) * 0.26
    for (let j = 0; j < long; j++) {
      x += bend
      const env = high * Math.min(1, (1 - j / long) * 2.2),
        row = (((y + j) | 0) % S) * S
      for (let i = Math.floor(x - wide); i <= x + wide; i++) {
        const h = env * (1 - Math.abs(i - x) / (wide + 0.6)),
          o = row + ((i + S) % S)
        if (h > hair[o]) {
          hair[o] = h
          tone[o] = t
        }
      }
    }
  }
  const data = new Uint8Array(S * S * 4)
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x,
        c = 0.62 * tuft(x / S, y / S) + 0.38 * lock(x / S, y / S)
      data[o * 4] = 255 * Math.min(1, hair[o] * (0.5 + 0.85 * c))
      data[o * 4 + 1] = 255 * c
      data[o * 4 + 2] = 255 * tone[o]
      data[o * 4 + 3] = 255
    }
  const map = new T.DataTexture(data, S, S)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

let map
export function hide({ shells = false, scale = 1, wetness } = {}) {
  map ||= strands()
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    alphaToCoverage: shells,
  })
  if (shells)
    // Alpha only drives coverage; the canvas itself must stay opaque.
    Object.assign(m, {
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.ZeroFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
    })
  m.onBeforeCompile = (s) => {
    s.uniforms.strands = { value: map }
    s.uniforms.grain = { value: scale }
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 coat;
varying vec4 vCoat;varying vec3 vRest;varying vec3 vRestN;varying float vShell;
${shells ? 'attribute float shell;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCoat=coat;vRest=position;vRestN=normal;vShell=0.;
${
  shells
    ? `vShell=shell;
// Hair lies tail-ward on the body and down the limbs, and droops as it lengthens.
vec3 lie=normalize(mix(vec3(0.,-.5,1.),vec3(0.,-1.,.12),coat.z));
lie=normalize(lie-normal*dot(lie,normal)*.94+vec3(0.,-.0001,0.));
float away=length((modelViewMatrix*vec4(0.,1.,0.,1.)).xyz);
float grow=coat.x*(1.-smoothstep(9.,15.,away));
transformed+=(normal*shell*(1.-.42*shell)+lie*shell*shell*.95)*grow;
if(grow<.0008)vShell=9.;`
    : ''
}`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D strands;uniform float grain;
varying vec4 vCoat;varying vec3 vRest;varying vec3 vRestN;varying float vShell;
vec3 comb(){
  vec3 p=vRest*2.1/grain;vec3 w=pow(abs(normalize(vRestN)),vec3(4.));w/=w.x+w.y+w.z;
  vec2 side=vec2(p.y*.9+p.z*.43,p.z*.9-p.y*.43);
  vec3 a=texture2D(strands,side,-.25).rgb,b=texture2D(strands,p.zy,-.25).rgb;
  return mix(a,b,vCoat.z)*w.x+texture2D(strands,p.xz,-.25).rgb*w.y+texture2D(strands,p.xy,-.25).rgb*w.z;
}
vec3 ruffle(vec3 n,float h){
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 a=cross(dy,n),b=cross(n,dx);float det=dot(dx,a);
  vec3 g=sign(det)*(dFdx(h)*a+dFdy(h)*b);
  return normalize(max(abs(det),1e-9)*n-g);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 hair=comb();
float furry=smoothstep(.0008,.004,vCoat.x);
float matte=smoothstep(.45,.75,vCoat.y);
${
  shells
    ? `// Multisample coverage turns partial strands into soft, stable edges.
float dense=length(fwidth(vRest))*2.1/grain*512.;
diffuseColor.a=clamp((hair.r*1.22-vShell*.9)*mix(4.5,1.7,smoothstep(.8,5.,dense))+.3,0.,1.);
if(diffuseColor.a<.12)discard;
diffuseColor.rgb*=mix(.46,1.06,vShell)*(.8+.4*hair.b)*(.8+.4*hair.g);`
    : `diffuseColor.rgb*=mix(1.,mix(.6,1.22,smoothstep(.1,.85,hair.r))*(.88+.24*hair.b),mix(matte*.2,.85,furry));`
}
float rime=smoothstep(.5,.92,normalize(vRestN).y*.72+hair.g*.42+(hair.r-.5)*.22)*vCoat.w;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.93),rime);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(vCoat.y,.95,rime);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
${shells ? '' : 'normal=ruffle(normal,hair.r*mix(.0007*matte,.0042,furry)*grain);'}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS>0||NUM_SUN_LIGHTS>0
{ // Low sun scatters through the loose outer hair and rims the silhouette.
  float edge=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),2.4);
  float through=pow(saturate(.5-.5*dot(geometryViewDir,directLight.direction)),2.);
  float wrap=saturate(dot(geometryNormal,directLight.direction)*.5+.5);
  reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*furry*
    (diffuseColor.rgb+.02)*(edge*through*3.8+wrap*wrap*.16);
}
#endif
{ // Sunlit snow throws cool light back up under bellies, chins and brims.
  float up=dot(inverseTransformDirection(geometryNormal,viewMatrix),vec3(0.,1.,0.));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.50,.56,.66)*(.62-.38*up);
}
{ // Wet noses, eyes and glass pick up the sky.
  float gloss=1.-smoothstep(.08,.5,vCoat.y);
  vec3 r=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
  float f=.035+.4*pow(1.-saturate(dot(normal,geometryViewDir)),5.);
  reflectedLight.directSpecular+=gloss*f*mix(vec3(.10,.11,.12),vec3(.75,.9,1.05),smoothstep(-.1,.45,r.y));
}`,
      )
    if (wetness) {
      s.uniforms.wetness = wetness
      s.fragmentShader =
        'uniform float wetness;\n' +
        s.fragmentShader.replace(
          'float roughnessFactor=mix(vCoat.y,.95,rime);',
          `float roughnessFactor=mix(vCoat.y,.95,rime);
        vec3 spot=(vRest-vec3(.055,1.24,-.17))*vec3(1.,.77,1.4);
        float edge=length(spot)+.027*(hair.g+hair.b-1.);
        float wet=wetness*(1.-smoothstep(.12*wetness,.175*wetness+.001,edge));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.41,.33,.23),wet);
        roughnessFactor=mix(roughnessFactor,.30,wet);`,
        )
    }
  }
  m.customProgramCacheKey = () => 'hide' + shells + !!wetness
  return m
}
