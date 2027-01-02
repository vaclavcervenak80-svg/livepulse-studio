import { prebaked } from './rig-file.js'
import { readGeometry, bakedParts } from './geometry-file.js'
import { dreamArt } from './dream-art.js'
import { critterArt } from './critter-art.js'
import { qualityFor, frameBudget } from './performance.js'
import { frontierArt } from './frontier-art.js'
import { pursuitArt } from './pursuit-art.js'
import { pondArt } from './pond-art.js'
import { aboard } from './aboard.js'
import { span, regionAt } from './land.js'
import { landscape, canopy } from './landscape.js'
import { sightings } from './wildlife/bigfoot.js'
import { fittingRoom } from './gear.js'
import { companions } from './wolf.js'
import { player } from './player.js'
import { landmarks, sled, encounters } from './objects.js'
import { fieldDetails, heatVision } from './field.js'
import { territory } from './territory.js'
import { muzzle } from './muzzle.js'
import { footprints } from './tracks.js'
import { effects } from './effects.js'
import * as T from 'three'
import { height, seedRandom, terrain } from './sim.js'
import { animal } from './animals.js'
import {
  daylight,
  sky,
  sunDir,
  winterLight,
  drift,
  snowDetail,
} from './atmosphere.js'
import { undergrowth } from './undergrowth.js'

const { cos, sin, PI } = Math

function surfaces(manager) {
  const bark = new T.Texture(),
    snow = new T.Texture()
  for (const t of [bark, snow]) {
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
  }
  bark.repeat.set(1, 8)
  snow.repeat.set(83, 83)
  new T.ImageLoader(manager).load('/surfaces.png', (img) => {
    for (const [i, tex] of [bark, snow].entries()) {
      const tile = document.createElement('canvas')
      const n = (tile.width = tile.height = Math.floor(img.width / 2) - 6)
      tile
        .getContext('2d')
        .drawImage(img, (i * img.width) / 2 + 3, 3, n, n, 0, 0, n, n)
      tex.image = tile
      tex.needsUpdate = true
    }
  })
  return { bark, snow }
}
function pine() {
  // Irregular, flared roots at eye level, tapering into the crown.
  const trunk = new T.CylinderGeometry(1, 1, 1, 12, 7, true)
  const pos = trunk.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const f = (pos.getY(i) + 0.5) ** 2
    const x = pos.getX(i),
      z = pos.getZ(i)
    const r =
      (1 - f * 0.87) *
      (1 +
        0.065 * cos(14 * x + 4 * z) +
        (0.68 + 0.27 * sin(x * 7 + z * 12)) * Math.exp(-f * 41))
    pos.setXYZ(i, x * r + f * f * 0.63, f, z * r - 0.29 * f)
    trunk.attributes.uv.setY(i, f)
  }
  trunk.computeVertexNormals()
  return trunk
}
function forest(scene, maps, manager) {
  const atlas = (maps.atlas = new T.TextureLoader(manager).load('/spruce.png'))
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  const leaf = new T.MeshLambertMaterial({
    map: atlas,
    side: T.DoubleSide,
    alphaTest: 0.39,
    alphaToCoverage: true,
  })
  winterLight(leaf, true)
  const bark = winterLight(
    new T.MeshLambertMaterial({
      map: maps.bark,
      bumpMap: maps.bark,
      bumpScale: 0.025,
    }),
  )
  const stone = winterLight(
    new T.MeshLambertMaterial({
      vertexColors: true,
      map: maps.snow,
      bumpMap: maps.bark,
      bumpScale: 0.035,
    }),
  )
  const trunk = pine()
  const rock = new T.IcosahedronGeometry(1, 3),
    colors = [],
    pos = rock.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const v =
      1 + 0.09 * sin(9 * x + z) * cos(y * 7) + 0.05 * sin(24 * z + 19 * x)
    pos.setXYZ(i, x * v, y * v ** 0.38, z * v)
    rock.attributes.uv.setXY(i, (x + 0.26 * y) * 0.007, (z + 0.24 * y) * 0.007)
    colors.push(
      ...new T.Color(
        y > 0.54 + sin(x * 9) * 0.13
          ? 0xffffff
          : y > 0.22
            ? 0x555657
            : 0x43464a,
      ).toArray(),
    )
  }
  rock.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  rock.computeVertexNormals()
  function cut(x, y, w, h, side = false) {
    const g = new T.PlaneGeometry(1, 1).translate(
      side ? 0.5 : 0,
      side ? -0.22 : 0.5,
      0,
    )
    const uv = g.attributes.uv
    for (let i = 0; i < 4; i++)
      uv.setXY(
        i,
        (x + uv.getX(i) * w) / 1254,
        1 - (y + (1 - uv.getY(i)) * h) / 1254,
      )
    return g
  }
  // The atlas trunk runs through pixel 294. Centre the crown planes on
  // that line and cut away the exposed stem where the solid bole takes over.
  const crown = cut(0, 0, 532, 1140)
  crown.scale(1, 1140 / 1254, 1)
  crown.translate(0.5 - 294 / 532, 114 / 1254, 0)
  const types = [
    [trunk, bark],
    [rock, stone],
    [crown, leaf],
    [cut(540, 170, 714, 375, true), leaf],
    [cut(536, 694, 718, 505), leaf],
    [new T.PlaneGeometry(1, 1).translate(0, 0.5, 0), canopy()],
    [
      rock,
      winterLight(
        new T.MeshLambertMaterial({
          map: maps.snow,
          bumpMap: maps.bark,
          bumpScale: 0.09,
        }),
      ),
    ],
  ]
  return (tile) => {
    const rand = seedRandom(tile.id),
      objects = tile.objects
    const batches = new Map(),
      dummy = new T.Object3D()
    function instance(type, x, y, z, w, h, l, rot, tint, tilt = 0) {
      const key = type
      if (!batches.has(key)) batches.set(key, { type, items: [] })
      dummy.position.set(x, y, z)
      dummy.scale.set(w, h, l)
      dummy.rotation.set(0, rot, tilt, 'YXZ')
      dummy.updateMatrix()
      batches.get(key).items.push([dummy.matrix.clone(), tint])
    }
    for (const { x, z, r, h, rock, zone = 0 } of objects) {
      const y = height(x, z),
        rot = rand() * PI
      if (rock) {
        if (zone) {
          const tint = new T.Color(
            zone === 3 ? 0xb55e3c : 0x786751,
          ).multiplyScalar(0.7 + rand() * 0.6)
          instance(6, x, y - 0.16, z, r, h, r, rot, tint)
          if (zone === 3)
            for (let b = 0; b < 3; b++)
              instance(
                6,
                x,
                y + h * (0.15 + 0.23 * b),
                z,
                r * (1.06 - 0.09 * b),
                h * 0.29,
                r * (1.04 - 0.08 * b),
                rot + 0.3 * b,
                tint.clone().multiplyScalar(1.12 + 0.23 * b),
              )
        } else instance(1, x, y - 0.19, z, r, h, r, rot, 0.7 + rand() * 0.35)
        continue
      }
      if (zone === 2 || (zone === 1 && rand() < 0.57)) {
        const size = h * 0.78
        instance(
          0,
          x,
          y - 0.3,
          z,
          r,
          size * 0.78,
          r,
          rot,
          zone === 2 ? 1.34 : 0.85,
        )
        const shade = new T.Color(
          zone === 2
            ? [0xf88525, 0xcc461c, 0xffbd32][Math.floor(rand() * 3)]
            : 0x78a244,
        )
        for (let b = 0; b < 4; b++)
          instance(
            5,
            x,
            y + size * 0.19,
            z,
            size * 1.09,
            size * 0.9,
            1,
            rot + (PI * b) / 4,
            shade.clone().multiplyScalar(0.9 + rand() * 0.7),
          )
        continue
      }
      instance(0, x, y - 0.35, z, r, h, r, rot, 0.52 + rand() * 0.48)
      const tint = zone ? new T.Color(0x81b36e) : 0.7 + rand() * 0.55
      const spread = h * (0.27 + rand() * 0.23)
      const low = rand() < 0.39
      const lift = low ? 0.005 : 0.09 + rand() * 0.13
      for (let i = 0; i < 3; i++)
        instance(
          2,
          x,
          y + h * lift,
          z,
          spread,
          h * (1.05 - lift),
          1,
          rot + (i * PI) / 3,
          tint,
        )
      for (let i = 0; i < 10; i++) {
        const w = (0.27 + rand() * 0.18) * spread
        instance(
          3,
          x,
          y + h * (lift + 0.115 + 0.043 * i),
          z,
          w,
          w * 0.54,
          1,
          rot + i * 2.4,
          tint,
          -rand() * 0.33,
        )
      }
    }
    for (let i = 0; i < 78; i++) {
      const x = (tile.i + rand() - 0.5) * span,
        z = (tile.j + rand() - 0.5) * span
      if (
        regionAt(tile.seed, x, z) === 3 ||
        (tile.pond &&
          Math.hypot(x - tile.pond.x, z - tile.pond.z) <
            tile.pond.radius + 1) ||
        (tile.cave && Math.hypot(x - tile.cave.x, z - tile.cave.z + 3) < 9)
      )
        continue
      if (Math.abs(x) < 1.8 && z > -15 && z < 2) continue
      const w = 0.22 + rand() ** 2 * 1.49,
        rot = rand() * PI,
        tint =
          regionAt(tile.seed, x, z) === 1
            ? new T.Color(0x68a546)
            : 0.45 + rand() * 0.5
      for (let j = 0; j < 2; j++)
        instance(
          4,
          x,
          height(x, z) - 0.07,
          z,
          w,
          w * 0.51,
          1,
          rot + 1.57 * j,
          tint,
        )
    }
    const chunks = []
    for (const { type, items } of batches.values()) {
      const mesh = new T.InstancedMesh(...types[type], items.length)
      items.forEach(([m, t], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, t.isColor ? t : new T.Color(t, t, t))
      })
      mesh.receiveShadow = true
      mesh.castShadow = type < 3 || type >= 5
      mesh.computeBoundingSphere()
      mesh.userData.range =
        [97, 85, 100, 47, 56, 100, 90][type] + mesh.boundingSphere.radius
      scene.add(mesh)
      chunks.push(mesh)
    }
    return chunks
  }
}
export function createWorld(container) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  container.append(renderer.domElement)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(72, 1, 0.045, 280)
  scene.fog = new T.FogExp2(0xb8ccd6, 0.023)
  const manager = new T.LoadingManager()
  const ready = new Promise((resolve, reject) => {
    manager.onLoad = resolve
    manager.onError = (url) => reject(new Error('Could not load ' + url))
  })
  scene.add(camera)
  const drawMuzzle = muzzle(camera, manager)
  const skybox = sky(manager)
  scene.add(skybox)
  const maps = surfaces(manager),
    { snow } = maps
  const groundMaterial = winterLight(
    new T.MeshStandardMaterial({
      map: snow,
      bumpMap: snow,
      bumpScale: 0.034,
      roughness: 0.8,
    }),
  )
  groundMaterial.vertexColors = true
  snowDetail(groundMaterial)
  const sun = new T.DirectionalLight(0xffcb8c, 4.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -29,
    right: 29,
    bottom: -29,
    top: 29,
    near: 1,
    far: 135,
  })
  sun.shadow.normalBias = 0.034
  sun.shadow.bias = -0.00025
  sun.shadow.radius = 1.25
  const ambient = new T.HemisphereLight(0xc0ddff, 0xa3aebc, 1.23)
  scene.add(ambient, sun, sun.target)
  const places = landmarks(scene),
    detail = fieldDetails(scene, groundMaterial),
    thermal = heatVision()
  let follow
  const objects = terrain()
  const drawLandscape = landscape(
    scene,
    objects,
    groundMaterial,
    forest(scene, maps, manager),
    undergrowth(scene, maps, maps.atlas),
  )
  const snowfall = drift(scene)
  const drawEffects = effects(scene)
  const drawMark = territory(scene)
  const marker = new T.Vector3()
  const drawPrints = footprints(scene)
  const budget = frameBudget()
  let quality = qualityFor('medium', 0),
    shadowAge = 1
  sun.shadow.autoUpdate = false
  function resize() {
    // Bound fill rate on phones while keeping UI readable.
    const target = quality || qualityFor('medium', 0)
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        target.ratio,
        Math.sqrt(target.pixels / Math.max(1, innerWidth * innerHeight)),
      ),
    )
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = Math.max(0.5, innerWidth / Math.max(1, innerHeight))
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  const drawEncounter = encounters(scene),
    drawSighting = sightings(scene),
    drawPack = companions(scene, winterLight)
  const drawFrontier = frontierArt(scene)
  const drawPursuit = pursuitArt(scene)
  const drawPonds = pondArt(scene)
  let drawCritters
  let dream
  const drawAboard = aboard(renderer)
  const lit = new WeakSet()
  let actors = [],
    old,
    bob = 0,
    lean = 0
  function render(game, dt, settings) {
    if (!dream) {
      dream = dreamArt(scene, camera, renderer)
      drawCritters = critterArt(scene)
      void prebaked(['Special'], bakedParts, readGeometry)
    }
    if (game.aboard) {
      dream.clear(actors)
      return drawAboard(game, dt)
    }
    let crowd = 0
    for (const list of [game.actors, game.wolves, game.strangers])
      for (const a of list)
        if (
          !a.eaten &&
          (a.x - game.wolf.x) ** 2 + (a.z - game.wolf.z) ** 2 < 22 ** 2
        )
          crowd++
    const next = budget(settings.quality, crowd, dt, settings.autoQuality !== false)
    if (next !== quality) {
      const res = next.pixels !== quality.pixels
      quality = next
      if (res) resize()
      sun.shadow.mapSize.set(quality.shadows, quality.shadows)
      shadowAge = 1
    }
    shadowAge += dt
    sun.shadow.needsUpdate =
      old !== game || shadowAge + 0.0001 >= 1 / quality.hz
    if (sun.shadow.needsUpdate) shadowAge = 0
    if (old !== game) {
      actors.forEach((o) => {
        o.dispose()
        scene.remove(o)
      })
      actors = []
      old = game
      bob = lean = 0
    }
    for (let index = 0; index < game.actors.length; index++) {
      const a = game.actors[index],
        previous = actors[index]
      if (previous?.actor === a) continue
      if (previous) {
        previous.dispose()
        scene.remove(previous)
      }
      const o = animal(a)
      if (a.sled) {
        o.vehicle = sled()
        o.add(o.vehicle)
        const dispose = o.dispose
        o.dispose = () => {
          dispose()
          o.vehicle.traverse((c) => c.geometry?.dispose())
        }
      }
      o.traverse((child) => {
        const m = child.material
        if (
          (m?.isMeshStandardMaterial || m?.isMeshLambertMaterial) &&
          !lit.has(m)
        ) {
          winterLight(m)
          lit.add(m)
        }
      })
      scene.add(o)
      o.actor = a
      actors[index] = o
    }
    follow ||= player(scene, camera)
    daylight(game, sun, ambient, scene)
    places(game)
    drawEncounter(game)
    drawSighting(game)
    detail(game)
    dt *= game.vision ? 0.35 : 1
    drawFrontier(game, dt)
    drawPursuit(game, dt)
    drawPonds(game, dt)
    drawCritters(game, dt)
    drawPack(game, dt)
    const { wolf: w, time: t, steps } = game
    const stride = Math.min(1, game.speed / 8),
      bite = Math.sin((game.bite / 0.35) * PI)
    bob +=
      ((game.stalk && !game.markProgress ? -0.34 : 0) - bob) *
      Math.min(1, dt * 12)
    const motion = settings.bob ? 1 : 0
    // Accept held input throughout the fall but wait for ground contact
    // before the muzzle and neck settle into the feeding pose.
    const eating =
      !!game.feed &&
      t - game.meal.downAt >=
        (game.meal.bear ? 0.66 : game.meal.hare ? 0.33 : 0.55)
    lean +=
      ((eating ? 0.41 + 0.035 * sin(t * 7) : 0) - lean) *
      (1 - Math.exp(-dt * 10))
    camera.position.set(
      w.x,
      height(w.x, w.z) +
        0.88 +
        bob +
        motion * (0.055 * stride * sin(steps * 2) + 0.01 * sin(t * 2)) -
        0.09 * bite -
        0.44 * lean,
      w.z,
    )
    camera.rotation.set(
      w.pitch - 0.072 * bite - lean,
      -w.yaw,
      motion * 0.017 * sin(steps) * stride,
      'YXZ',
    )
    camera.fov +=
      ((game.sprint ? 80 : game.stalk ? 64 : 72) + bite * 5 - camera.fov) *
      Math.min(1, dt * 6)
    camera.updateProjectionMatrix()
    const bodyYaw = follow(
      game,
      dt,
      settings.third,
      motion,
      settings.zoom,
      eating,
    )
    drawMuzzle(
      t,
      steps,
      motion * stride,
      bite,
      !settings.third && !game.hidden && !game.human && !game.courtship,
    )
    skybox.position.copy(camera.position)
    sun.target.position.set(w.x, 0, w.z)
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 65)
    drawLandscape(game, camera, quality.range)
    actors.forEach((o, i) => {
      const a = game.actors[i]
      const distance = Math.hypot(a.x - w.x, a.z - w.z)
      o.visible = !a.eaten && distance < 76
      if (!o.visible) return
      o.detail(quality, distance)
      if (o.vehicle) o.vehicle.visible = !!a.sled
      if (o.goggles) o.goggles.visible = !!game.goggles && !a.dead
      thermal(o, game.vision && !a.dead)
      if (distance > 32 && !a.dead && !a.lift && !a.alert && o.poseAt > t) {
        o.position.set(a.x, height(a.x, a.z), a.z)
        return
      }
      o.poseAt = t + (distance > 52 ? 0.1 : 0.05)
      o.updatePose(
        height(a.x, a.z) + (a.lift || 0),
        t,
        a === game.markSpot ? game.markProgress : 0,
      )
    })
    drawMark(game, actors, camera, dt, bodyYaw)
    drawPrints(game)
    snowfall(game, dt, quality.particles)
    drawEffects(game, camera, bodyYaw, actors)
    dream(game, dt, actors, settings)
    renderer.render(scene, camera)
  }
  function project(a, offset) {
    return marker
      .set(
        a.x,
        height(a.x, a.z) +
          (a.lift || 0) +
          (offset ??
            (a.dead ? 0.55 : a.hare ? 0.86 : a.kind === 'Stag' ? 2.62 : 2.11)),
        a.z,
      )
      .project(camera)
  }
  let room
  function fitting(display, dt) {
    dream.clear(actors)
    room ||= fittingRoom(renderer)
    room(display, dt)
  }
  return {
    ready,
    objects,
    render,
    fitting,
    project,
    info: renderer.info,
    canvas: renderer.domElement,
  }
}
