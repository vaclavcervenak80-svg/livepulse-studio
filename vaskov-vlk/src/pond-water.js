import * as T from 'three'
import { height } from './sim.js'
import { winterLight } from './atmosphere.js'
const { sin, cos, PI } = Math

export const waterLift = 0.07
export const wakeCount = 5
// x, z, strength. Whatever stirs the water nearby shares these ripples.
export const wakes = {
  value: Array.from({ length: wakeCount }, () => new T.Vector4()),
}
export const pondTime = { value: 0 }

const helpers = `
varying vec3 vLocal;
varying vec3 vSpot;
varying float vRim;
varying float vSeed;
uniform float pondTime;
uniform vec4 wakes[${wakeCount}];
float pondHash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float pondNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(pondHash(i),pondHash(i+vec2(1.,0.)),f.x),
    mix(pondHash(i+vec2(0.,1.)),pondHash(i+vec2(1.,1.)),f.x),f.y);
}
// Rounded stones: distance to the nearest cell, and that cell's shade.
vec2 pebbles(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 best=vec2(9.,0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 o=vec2(float(x),float(y));
    float h=pondHash(i+o);
    vec2 d=o+.2+.6*vec2(h,fract(h*57.3))-f;
    float l=dot(d,d);
    if(l<best.x)best=vec2(l,h);
  }
  return best;
}
vec2 swell(vec2 p,vec2 d,float k,float s,float a){
  return d*cos(dot(p,d)*k+pondTime*s)*a;
}
`
const surface = `
{
  float away=length(vViewPosition);
  float ang=atan(vLocal.z,vLocal.x);
  float grain=pondNoise(vLocal.xz*2.7+vSeed);
  float edge=vRim+.028*sin(ang*3.+vSeed)+.017*sin(ang*7.-vSeed*2.)+.03*(grain-.5);
  float lap=.004*sin(pondTime*1.15+ang*5.);
  float water=1.-smoothstep(.94+lap,.952+lap,edge);
  float depth=pow(clamp(1.-edge/.95,0.,1.),.72);
  vec3 toEye=normalize(cameraPosition-vSpot);

  // Wind ripples keep a steady scale; fine ones fade before they alias.
  vec2 w=vSpot.xz;
  vec2 bend=vec2(pondNoise(w*.6+pondTime*.09),pondNoise(w*.6+9.-pondTime*.07))*1.8;
  vec2 q=w+bend;
  float near=1.-smoothstep(9.,34.,away);
  vec2 slope=swell(q,vec2(.86,.51),2.6,1.5,.024)+swell(q,vec2(-.42,.91),3.9,1.9,.019);
  slope+=near*(swell(q,vec2(.24,-.97),8.3,2.9,.022)+swell(q,vec2(-.93,-.37),12.7,3.7,.017)+swell(q,vec2(.62,.78),21.,5.1,.011));
  float stirred=0.;
  for(int i=0;i<${wakeCount};i++){
    vec2 d=w-wakes[i].xy;
    float l=length(d);
    if(wakes[i].z<.01||l>7.)continue;
    float ring=wakes[i].z*exp(-l*.55)*smoothstep(.1,.7,l)*(1.-smoothstep(5.,7.,l));
    slope+=d/max(l,.01)*cos(l*8.5-pondTime*7.)*ring*.34;
    stirred+=ring;
  }
  slope*=smoothstep(0.,.12,depth);

  // A winter rim of thin ice, broken into plates by the lapping water.
  // The red desert never freezes.
  float plate=pondNoise(vLocal.xz*1.15+vSeed*3.);
  float ice=(1.-outback)*water*smoothstep(.0,.012,edge-.83-.24*(1.-plate));
  float crack=smoothstep(.0,.022,abs(pondNoise(vLocal.xz*2.4+31.)-.5));
  slope*=1.-ice*.94;
  vec3 up=normalize(vec3(-slope.x,1.,-slope.y));

  // Look down through the surface at a pebbled bed that falls away.
  vec2 bed=vLocal.xz-toEye.xz/max(toEye.y,.28)*depth*.62-slope*depth*3.;
  vec2 stones=pebbles(bed*5.2);
  vec3 floorColor=mix(vec3(.105,.077,.041),vec3(.29,.245,.175),stones.y);
  floorColor*=(1.-.62*smoothstep(.05,.3,stones.x))*(.72+.56*pondNoise(bed*.9));
  float net=1.-abs(sin(bed.x*3.4+slope.x*30.+pondTime*.6)+sin(bed.y*3.8+slope.y*30.-pondTime*.5))*.5;
  floorColor*=1.+1.1*pow(max(net,0.),6.)*(1.-climate.x)*near;
  vec3 clear=exp(-depth*vec3(5.2,2.7,3.1));
  vec3 color=floorColor*clear+vec3(.006,.031,.029)*(1.-clear);
  color+=vec3(.12,.16,.15)*stirred*.12;

  vec3 frozen=mix(vec3(.31,.43,.48),vec3(.62,.72,.76),plate)*(.72+.28*crack);
  color=mix(color,mix(color,frozen,.74),ice);
  color+=vec3(.24,.29,.3)*water*smoothstep(.915,.942,edge)*(.35+.65*grain)*(1.-ice);

  // Dark wet mud and shingle feather out into whatever ground is outside.
  vec2 grit=pebbles(vLocal.xz*6.5);
  vec3 mud=mix(vec3(.046,.033,.021),vec3(.19,.165,.13),grit.y*grit.y);
  mud*=1.-.55*smoothstep(.06,.32,grit.x);
  mud=mix(mud*.62,mud*1.35,smoothstep(.95,1.09,edge));
  diffuseColor.rgb=mix(mud,color,water);
  float outside=1.-smoothstep(1.015,1.15,edge+.13*(pondNoise(vLocal.xz*4.3)-.5));
  diffuseColor.a=min(outside,1.-smoothstep(1.12,1.2,vRim));

  // Reflect the sky, its warm horizon and a dark ragged treeline.
  float fresnel=.025+.975*pow(1.-clamp(dot(up,toEye),0.,1.),5.);
  vec3 ray=reflect(-toEye,up);
  ray.y=abs(ray.y);
  float sunward=max(dot(ray,sunBearing),0.);
  vec3 sky=mix(vec3(.46,.55,.61),vec3(.075,.17,.25),smoothstep(.03,.75,ray.y));
  sky+=vec3(.75,.36,.12)*pow(sunward,7.);
  float bearing=atan(ray.x,-ray.z);
  float pines=.17+.07*sin(bearing*9.+vSeed)+.055*abs(sin(bearing*31.))+.03*abs(sin(bearing*67.));
  sky=mix(vec3(.022,.034,.034),sky,smoothstep(pines-.03,pines+.03,ray.y));
  sky=mix(sky,vec3(.36,.42,.48),climate.y*.8);
  sky*=mix(vec3(1.),vec3(.035,.06,.12),climate.x);
  float mirror=water*fresnel*mix(1.,.34,ice);
  diffuseColor.rgb*=1.-mirror;
  totalEmissiveRadiance+=sky*mirror;
  normal=normalize(mat3(viewMatrix)*up);
  roughnessFactor=mix(mix(.42,.95,smoothstep(.96,1.1,edge)),mix(.09+.16*(1.-near),.3,ice),water);
}
`

export function waterMaterial() {
  const m = new T.MeshStandardMaterial({
    transparent: true,
    roughness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  m.name = 'pond-water'
  m.customProgramCacheKey = () => 'pond-water'
  m.onBeforeCompile = (s) => {
    s.uniforms.pondTime = pondTime
    s.uniforms.wakes = wakes
    s.vertexShader =
      'attribute float rim;varying vec3 vLocal;varying vec3 vSpot;varying float vRim;varying float vSeed;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocal=position;
        vRim=rim;
        vSpot=(modelMatrix*vec4(position,1.)).xyz;
        vSeed=mod(modelMatrix[3].x*.73+modelMatrix[3].z*1.37,40.);`,
      )
    s.fragmentShader =
      helpers +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n' + surface,
      )
  }
  return winterLight(m)
}

const rings = [
  0.12, 0.25, 0.38, 0.5, 0.62, 0.73, 0.82, 0.89, 0.95, 1, 1.05, 1.1, 1.15, 1.2,
]
const around = 56
// One surface covers water, wet shore and the feathered bank in a single draw.
export function waterGeometry({ x, z, radius }) {
  const position = [0, height(x, z) + waterLift, 0],
    rim = [0],
    index = []
  rings.forEach((r, i) => {
    const lift = r <= 1 ? waterLift : waterLift - ((r - 1) / 0.2) * 0.035
    for (let j = 0; j < around; j++) {
      const a = (j / around) * PI * 2,
        px = cos(a) * r * radius * 0.99999,
        pz = sin(a) * r * radius * 0.99999
      position.push(px, height(x + px, z + pz) + lift, pz)
      rim.push(r)
      const k = 1 + i * around,
        n = (j + 1) % around
      if (!i) index.push(0, k + n, k + j)
      else
        index.push(
          k - around + j,
          k - around + n,
          k + j,
          k + j,
          k - around + n,
          k + n,
        )
    }
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('rim', new T.Float32BufferAttribute(rim, 1))
  geo.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      rim.flatMap(() => [0, 1, 0]),
      3,
    ),
  )
  geo.setIndex(index)
  geo.computeBoundingSphere()
  return geo
}
