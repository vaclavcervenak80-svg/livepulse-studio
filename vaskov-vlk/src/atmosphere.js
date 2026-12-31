import * as T from 'three'
import { seedRandom } from './sim.js'
import { climateAt } from './land.js'

export const sunDir = new T.Vector3(0.346, 0.387, -1).normalize()
const sunlight = { value: sunDir }
const lightState = { value: new T.Vector4() }
const outback = { value: 0 }
// How far into the red desert a position lies. Following the climate rather
// than the region index lets sky, haze and light turn as the ground does.
export function outbackAt(seed, x, z) {
  return (
    1 -
    T.MathUtils.smoothstep(Math.abs((climateAt(seed, x, z) % 4) - 3), 0.2, 0.75)
  )
}
const coldBounce = new T.Color(0xa3aebc),
  redBounce = new T.Color(0xc4683f),
  desertSky = new T.Color(0.88, 0.8, 0.82),
  dust = new T.Color(0.72, 0.38, 0.22)
const coldFilter = `
  if(climate.w>.5){
    float lum=dot(gl_FragColor.rgb,vec3(.24,.65,.11));
    gl_FragColor.rgb=vec3(.018,.024,.08)+vec3(.14,.31,.54)*lum;
  }`
export function daylight(g, sun, ambient, scene) {
  const { night: n, storm: w, cycle: t } = g
  lightState.value.set(n, w, +g.full, +g.vision)
  const az = t < 90 ? t / 90 : (t - 90) / 90
  const arc = Math.sin(Math.PI * az)
  const noon = arc * (1 - n)
  sunDir.set(0.346 - 0.85 * az * arc, 0.387 + 0.76 * arc, -1).normalize()
  sun.intensity = (4.6 + noon * 0.6 - 3.73 * n) * (1 - w * 0.87)
  sun.color.setRGB(
    1 - 0.65 * n,
    0.598 + 0.3 * noon - 0.08 * n,
    0.26 + 0.48 * noon + 0.74 * n,
  )
  ambient.color.setRGB(0.53 - 0.32 * n, 0.73 - 0.38 * n, 1)
  ambient.intensity = 1.23 - 0.77 * n + 0.12 * w
  scene.fog.color.setRGB(0.48 - 0.45 * n, 0.61 - 0.55 * n, 0.7 - 0.54 * n)
  scene.fog.density = 0.023 + w * 0.039
  const red = (outback.value = outbackAt(g.seed, g.wolf.x, g.wolf.z))
  const lit = red * (1 - 0.85 * n)
  ambient.color.lerp(desertSky, lit * 0.8)
  ambient.groundColor.copy(coldBounce).lerp(redBounce, lit)
  scene.fog.color.lerp(dust, lit * (1 - 0.5 * w))
}
const breeze = { value: new T.Vector3() }
export function sky(manager) {
  const view = new T.TextureLoader(manager).load('/ridge.png')
  view.colorSpace = T.SRGBColorSpace
  view.wrapS = T.MirroredRepeatWrapping
  const dome = new T.Mesh(
    new T.SphereGeometry(220, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        climate: lightState,
        outback,
        sun: sunlight,
        rangeMap: { value: view },
      },
      vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;
      uniform vec3 sun; uniform vec4 climate; uniform float outback;
      uniform sampler2D rangeMap;
      void main(){
        vec3 d=normalize(ray);
        float arc=atan(d.x,-d.z)/3.14159265+.52;
        float h=asin(d.y);
        vec3 c=texture2D(rangeMap,vec2(abs(fract(arc*.5+.5)*2.-1.),.13+h*.93)).rgb;
        c=mix(c,vec3(.066,.161,.238),smoothstep(.65,1.3,h));
        c=mix(vec3(.48,.585,.65),c,smoothstep(.015,.24,h));
        if(outback>0.){
          // Flat-topped buttes under a deep dry-season sky. Whole-number
          // frequencies keep the skyline continuous all the way around.
          float turn=atan(d.x,-d.z);
          float ridge=sin(turn*5.+.7)+.6*sin(turn*11.+2.)+.3*sin(turn*23.);
          float butte=.018+.052*smoothstep(.35,.5,ridge)+.03*smoothstep(.95,1.05,ridge)+.002*sin(turn*67.);
          float range=.026+.026*smoothstep(-.1,.25,sin(turn*7.+4.)+.5*sin(turn*17.));
          vec3 air=mix(vec3(.8,.42,.22),vec3(.18,.4,.7),smoothstep(0.,.36,h));
          air=mix(air,vec3(.045,.17,.46),smoothstep(.3,1.2,h));
          float strata=.5+.5*sin(h*310.+sin(turn*31.));
          vec3 mesa=mix(vec3(.42,.12,.055),vec3(.62,.23,.11),strata);
          mesa=mix(vec3(.8,.42,.22),mesa,.35+.5*smoothstep(0.,.09,h));
          vec3 desert=mix(air,vec3(.66,.33,.21),(1.-smoothstep(range-.0015,range+.0015,h))*.7);
          desert=mix(desert,mesa,1.-smoothstep(butte-.0015,butte+.0015,h));
          desert=mix(vec3(.8,.42,.22),desert,smoothstep(-.01,.03,h));
          c=mix(c,desert,outback);
        }
        float sep=distance(d,sun);
        c+=vec3(1.,.48,.12)*(.38*exp(-sep*3.)+.77*exp(-sep*11.)+3.*exp(-sep*53.));
        c=mix(c,vec3(1.8,1.73,1.35),1.-smoothstep(.014,.018,sep));
        vec3 stars=floor(d*409.);
        vec3 hsh=fract(stars*vec3(.1031,.1030,.0973));
        hsh+=dot(hsh,hsh.yzx+33.33);
        float twinkle=fract((hsh.x+hsh.y)*hsh.z);
        vec3 night=vec3(.002,.005,.018)+min(c,vec3(.82))*vec3(.019,.046,.103)*(1.-smoothstep(.07,.68,h))+.91*smoothstep(.9976,1.,twinkle)*smoothstep(.24,.53,h);
        night+=vec3(.26,.53,1.)*(.12*exp(-sep*5.)+.45*exp(-sep*32.));
        float phase=mix(smoothstep(.037,.039,length(d-sun-vec3(.019,.006,0.))),1.,climate.z);
        float disc=1.-smoothstep(.042,.044,sep);
        night=mix(night,vec3(.72,.83,1.)*(.83+.16*twinkle),disc*phase);
        c=mix(c,night,climate.x);
        c=mix(c,mix(vec3(.34,.415,.5),vec3(.021,.038,.07),climate.x),climate.y*.9);
        gl_FragColor=vec4(c,1.);
        ${coldFilter}
        #include <colorspace_fragment>
      }`,
    }),
  )
  dome.renderOrder = 5
  return dome
}

// Sample the same directional shadow map as the ground along the camera ray.
// This puts the light shafts in the openings between branches even as we turn.
export function winterLight(material, foliage = false) {
  const prev = material.onBeforeCompile
  const oldKey = material.customProgramCacheKey()
  material.customProgramCacheKey = () => oldKey + '-winter-' + foliage
  material.onBeforeCompile = function (shader, renderer) {
    prev.call(this, shader, renderer)
    shader.uniforms.sunBearing = sunlight
    shader.uniforms.climate = lightState
    shader.uniforms.outback = outback
    shader.fragmentShader =
      'uniform vec4 climate;uniform vec3 sunBearing;uniform float outback;\n' +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `
      vec3 ray=normalize(-vViewPosition*mat3(viewMatrix));
      float r=length(vViewPosition);
      float facing=max(0.,dot(ray,sunBearing));
      float halo=pow(facing,9.);
      float glow=pow(facing,56.);
      float valley=1.-smoothstep(.02,.47,ray.y);
      float fog=1.-exp(-r*(.007+.008*valley)-r*r*.00019);
      vec3 haze=mix(vec3(.61,.715,.782),vec3(.968,.821,.662),halo);
      vec3 mist=mix(haze,vec3(.73,.792,.814),smoothstep(40.,120.,r)*.43);
      // Fine red dust, clear up close and warm where it gathers far away.
      mist=mix(mist,mix(vec3(.91,.67,.5),vec3(1.,.81,.58),halo),outback*.9);
      fog*=1.-.28*outback*(1.-smoothstep(30.,105.,r));
      mist=mix(mist,mix(vec3(.62,.701,.77),vec3(.69,.52,.43),outback),climate.y);
      mist*=mix(vec3(1.),vec3(.126,.209,.337),climate.x);
      fog=1.-(1.-fog)*exp(-r*climate.y*.054);
      float daylight=(1.-climate.y*.88)*(1.-climate.x*.96);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,mist,fog);
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
        if(facing>.63 && r>1. && daylight>.11){
          // Dense storms scatter most of the direct sunlight. Preserve the
          // same integrated brightness with fewer samples over the ray.
          int steps=climate.y>.75?4:10;
          vec3 endRay=vDirectionalShadowCoord[0].xyz;
          vec3 startRay=(directionalShadowMatrix[0]*vec4(cameraPosition,1.)).xyz;
          float range=min(26.,r);
          vec3 stride=(endRay-startRay)*range/(r*float(steps));
          vec3 samplePos=startRay+stride*interleavedGradientNoise(gl_FragCoord.xy);
          float scatter=0.;
          for(int k=0;k<steps;k++){
            scatter+=texture(directionalShadowMap[0],samplePos);
            samplePos+=stride;
          }
          gl_FragColor.rgb+=daylight*vec3(1.,.68,.32)*scatter*range*.0162/float(steps)*(halo*.58+glow*.77);
        }
      #endif
      gl_FragColor.rgb+=daylight*vec3(1.,.55,.23)*pow(facing,290.)*.22*smoothstep(1.,7.,r);
      ${coldFilter}
    `,
      )
    shader.fragmentShader =
      `#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
       uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
       #endif
       ` + shader.fragmentShader
    if (foliage) {
      shader.uniforms.breeze = breeze
      shader.vertexShader =
        'uniform vec3 breeze;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        // Root positions stay planted. Nearby tips respond to the same gust.
        vec2 anchor=instanceMatrix[3].xz;
        float size=length(instanceMatrix[1].xyz);
        float phase=dot(anchor,vec2(.235,.36));
        float gust=.65+.35*sin(phase+breeze.z*1.34);
        float flex=pow(clamp(position.y+.06,0.,1.),2.);
        vec3 wave=vec3(breeze.x,0.,breeze.y);
        float sway=gust*(.65+.35*sin(phase*2.+breeze.z*2.3));
        float power=mix(.085,.006,smoothstep(.35,3.,size));
        transformed+=vec3(dot(wave,normalize(instanceMatrix[0].xyz)),0.,dot(wave,normalize(instanceMatrix[2].xyz)))*power*flex*sway;
        `,
        )

      // Soft normals keep intersecting crown planes from forming hard seams.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <defaultnormal_vertex>',
        `
        #include <defaultnormal_vertex>
        transformedNormal=mat3(viewMatrix)*vec3(.03,1.,.02);
      `,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        `
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `,
      )
    }
  }
  return material
}

export function drift(scene) {
  const rand = seedRandom(789),
    coords = []
  for (let i = 0; i < 14500; i++)
    coords.push(rand() * 30, rand() * 20, rand() * 30, rand())
  const geo = new T.BufferGeometry()
  const attr = new T.InterleavedBuffer(new Float32Array(coords), 4)
  geo.setAttribute('position', new T.InterleavedBufferAttribute(attr, 3, 0))
  geo.setAttribute('seed', new T.InterleavedBufferAttribute(attr, 1, 3))
  const uniforms = {
    time: { value: 0 },
    rain: { value: 0 },
    strength: { value: 0 },
    outback,
    wind: { value: new T.Vector2() },
    scale: { value: 1 },
  }
  const flakes = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float time,scale,rain,strength;
      uniform vec2 wind;
      attribute float seed;varying float opacity;
      void main(){
        vec3 p=position;
        p.xz+=wind*(.5+seed)+vec2(sin(time+seed*42.),cos(time*.7+seed*10.))*.24;
        p.y-=time*(.43+seed*.65);
        vec3 box=vec3(30.,20.,30.);
        p=mod(p-cameraPosition+.5*box,box)-.5*box;
        vec4 v=viewMatrix*vec4(p+cameraPosition,1.);
        gl_Position=projectionMatrix*v;
        float d=length(v.xyz);
        gl_PointSize=clamp((.012+seed*.018)*scale*(1.+.77*strength+3.*rain)/max(1.,d),1.,12.+rain*22.);
        opacity=(1.-smoothstep(8.,15.,d))*smoothstep(.33,1.5,d)*(.25+.7*seed);
      }`,
      fragmentShader: `
      varying float opacity;uniform float rain,outback;
      void main(){
        vec2 p=gl_PointCoord-.5;
        p.x+=rain*p.y*.17;p.x*=1.+rain*12.;
        float f=length(p);

        vec3 tone=mix(vec3(1.,.991,.93),vec3(.93,.52,.29),outback*(1.-rain));
        tone-=vec3(.45,.29,0.)*rain;
        gl_FragColor=vec4(tone,(1.-smoothstep(.08,.5,f))*opacity*(1.-rain*.36)*(1.-.45*outback*(1.-rain)));
      }`,
    }),
  )
  flakes.frustumCulled = false
  scene.add(flakes)
  return (game, dt, amount = 1) => {
    breeze.value.set(Math.sin(game.wind), -Math.cos(game.wind), game.time)
    uniforms.scale.value = innerHeight
    const rain = game.weather === 'Rain' ? game.storm : 0
    // Outside a storm the desert's motes hang in the air instead of falling.
    const motes = outback.value
    uniforms.time.value += dt * (1 - 0.8 * motes + rain * 16 + game.storm * 2)
    uniforms.rain.value = rain
    uniforms.strength.value = game.storm
    flakes.visible =
      !game.hidden && (!game.zone || game.storm > 0.1 || motes > 0.05)
    // Dust thins out with the red ground; storms fill the air as before.
    const calm = game.zone ? 1300 * motes : 2400
    geo.setDrawRange(
      0,
      Math.floor((calm + (14500 - calm) * game.storm) * amount),
    )
    uniforms.wind.value.x += Math.sin(game.wind) * dt * (0.6 + game.storm * 7.4)
    uniforms.wind.value.y -= Math.cos(game.wind) * dt * (0.6 + game.storm * 7.4)
  }
}

// Use a stable, separable tent filter on the snow. Each bilinear lookup
// samples four neighbours without rotating a sparse pattern per pixel.
export function snowDetail(material) {
  const light = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-powder'
  material.onBeforeCompile = function (shader, renderer) {
    light.call(this, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <shadowmap_pars_fragment>',
        T.ShaderChunk.shadowmap_pars_fragment.replace(
          /float phi = interleavedGradientNoise\( gl_FragCoord.xy \) \* PI2;[\s\S]*?\) \* 0\.2;/,
          `shadow = 0.;
        for(int y=-1;y<=1;++y) for(int x=-1;x<=1;++x) {
          vec2 offset=vec2(float(x),float(y));
          vec2 weight=vec2(2.)-abs(offset);
          shadow+=weight.x*weight.y*texture(shadowMap,vec3(shadowCoord.xy+offset*radius,shadowCoord.z))*.0625;
        }`,
        ),
      )
      .replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      vec2 crystals=mat2(.8,.6,-.6,.8)*vMapUv*7.2;
      float powder=texture2D(map,crystals).r;
      float closeSnow=1.-smoothstep(1.,10.,length(vViewPosition));
      float drift=texture2D(map,vMapUv*vec2(.44,.87)+.43).r;
      diffuseColor.rgb*=clamp(1.+(powder-.81)*.73*closeSnow+(drift-.81)*.5,.68,1.16);
      // Vertex colour says what the ground is made of. Ice glints only on
      // snow; iron sand gains wind ripples and scattered gravel.
      float tone=max(vColor.r,.001);
      float snowy=smoothstep(.5,.9,vColor.b/tone);
      float iron=smoothstep(.6,.8,(vColor.r-vColor.g)/tone);
      float ripple=0.;
      if(iron>0.&&closeSnow>0.){
        vec2 sand=vMapUv*3.8554;
        ripple=sin(sand.y*8.+1.7*sin(sand.x*.7)+drift*7.);
        vec2 plot=floor(sand*5.);
        vec3 grit=fract(vec3(plot.xyx)*vec3(.1031,.1030,.0973));
        grit+=dot(grit,grit.yzx+33.33);
        grit=fract((grit.xxy+grit.yzz)*grit.zyx);
        float gravel=step(.68,grit.z)*(1.-smoothstep(.07,.17,length(fract(sand*5.)-.5-(grit.xy-.5)*.6)));
        diffuseColor.rgb*=mix(1.,(1.+.1*ripple)*(1.-.42*gravel),iron*closeSnow);
      }
      ripple*=iron;
    `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      vec2 grain=vec2(dFdx(powder),dFdy(powder))+.2*vec2(dFdx(ripple),dFdy(ripple));
      normal=normalize(normal+vec3(grain*closeSnow*.55,0.));
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      // Only the sunlit faces of nearby ice crystals catch a glint.
      vec2 flake=floor(crystals*156.);
      vec3 seed=fract(vec3(flake.xyx)*vec3(.1031,.1030,.0973));
      seed+=dot(seed,seed.yzx+33.33);
      float shine=fract((seed.x+seed.y)*seed.z);
      float sparkle=smoothstep(.968,1.,shine)*smoothstep(.88,1.,powder);
      float footprint=length(fwidth(crystals))*156.;
      float resolved=1.-smoothstep(.65,2.,footprint);
      outgoingLight+=reflectedLight.directDiffuse*sparkle*snowy*closeSnow*resolved*1.65;
      #include <opaque_fragment>
    `,
      )
  }
}
