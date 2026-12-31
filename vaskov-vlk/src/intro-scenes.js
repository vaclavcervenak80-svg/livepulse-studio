import { Hunt, height, clamp, angle, seedRandom } from './sim.js'
const { sin, cos, PI, min, max, hypot, atan2 } = Math
const mix = (a, b, u) => a + (b - a) * u
const smooth = (u) => u * u * (3 - 2 * u)

// Every shot is filmed on the real ridge, around a clearing far from the shop
// and campfire. Positions are metres from that clearing: x right, z toward the
// lens, so yaw 0 walks away from the viewer into the low sun or moon.
const dusk = { cycle: 2, night: 0.3, storm: 0.22 }
const blizzard = { cycle: 91, night: 0.82, storm: 0.62 }
const moonlit = { cycle: 91, night: 0.92, storm: 0.1 }
const dawn = { cycle: 1, night: 0, storm: 0.04 }

export const shots = [
  {
    length: 6.8,
    site: [0, -65],
    sky: dusk,
    wide: 1.4,
    lines: [
      [0.5, 'The first winter', 'He was the smallest pup on Frostpine Ridge.'],
    ],
    wolves: [
      { x: -1.9, z: -1.7, yaw: PI / 2, speed: 1.05 },
      { x: -3.8, z: -0.9, yaw: PI / 2, speed: 1.05 },
      { x: -4.6, z: -2.4, yaw: PI / 2, speed: 1.05 },
      { x: -3, z: -0.1, yaw: PI / 2, speed: 1, pup: true },
      { x: -5.3, z: 0, yaw: PI / 2, speed: 1.02, pup: true },
    ],
    camera: (u) => [mix(-1.2, 1, u), 0.55, 2.1, mix(-1.2, 1.2, u), 0.46, -1],
  },
  {
    length: 7.4,
    site: [32, -81],
    sky: blizzard,
    lines: [
      [0.5, '', 'When food ran out, his pack left him behind in the storm.'],
    ],
    wolves: [
      { x: 0.15, z: -0.1, yaw: 0, speed: 0.8, pup: true },
      { x: -0.75, z: -2.3, yaw: -0.04, speed: 1.25 },
      { x: 0.95, z: -2.9, yaw: 0.05, speed: 1.3 },
      { x: 0.05, z: -4.1, yaw: 0, speed: 1.3 },
    ],
    act({ time, wolves }) {
      // He tries to follow, slows, then can only watch them go.
      wolves[0].speed = 0.8 * (1 - smooth(clamp((time - 1.5) / 1.4, 0, 1)))
    },
    camera: (u) => [
      -0.38,
      0.46,
      mix(1.45, 0.05, u),
      0.1,
      mix(0.36, 0.44, u),
      -3.2,
    ],
  },
  {
    length: 6.8,
    site: [32, -81],
    sky: moonlit,
    lines: [[0.5, '', 'Abandoned. Alone. Too young to face the winter.']],
    wolves: [{ x: 0, z: -1, yaw: 2.5, speed: 0, pup: true }],
    act({ time, wolves }) {
      // Searching one way, then the other, for a pack that is gone.
      wolves[0].yaw = 2.5 + 0.55 * sin(time * 0.85)
    },
    camera: (u) => [
      mix(-0.35, -1.1, u),
      mix(0.3, 2.5, u),
      mix(0.35, 3.3, u),
      0,
      mix(0.38, 0.3, u),
      -1,
    ],
  },
  {
    length: 8.6,
    site: [19.5, -73],
    sky: moonlit,
    lines: [
      [0.4, '', 'But he learned to hunt. He learned to endure.'],
      [4.7, 'Years later', 'And the lost pup grew into a fighter.'],
    ],
    wolves: [{ x: -3, z: -0.5, yaw: PI / 2, speed: 0.8, pup: true }],
    veil: 4.3,
    act(stage) {
      // The years pass inside one white gust of snow.
      const a = stage.wolves[0]
      const grown = stage.time >= 4.3
      if (grown && a.pup) {
        a.pup = false
        a.x = stage.site[0] - 3
        a.speed = 1.45
      }
      stage.setSky(grown ? dawn : moonlit)
    },
    camera(u, stage) {
      const a = stage.wolves[0]
      const x = a.x - stage.site[0]
      return a.pup
        ? [x + 0.35, 0.42, 0.85, x + 0.12, 0.34, -0.5]
        : [x + 0.75, 0.6, 1.55, x + 0.15, 0.58, -0.5]
    },
  },
  {
    length: 7,
    site: [-2.5, -90],
    sky: { cycle: 2, night: 0.42, storm: 0.34 },
    wide: 1.2,
    lines: [[0.5, '', 'Then hunters came for the wolves of the ridge.']],
    wolves: [
      { x: -1.15, z: -1.3, yaw: 0.12, speed: 0 },
      { x: 1.2, z: -1.7, yaw: -0.1, speed: 0 },
      { x: 0.45, z: -0.8, yaw: 0, speed: 0, pup: true },
    ],
    hunters: [
      [-2.5, -11.4],
      [0.1, -10.4],
      [1.9, -11.8],
    ],
    act(stage, dt) {
      const { time, hunters, wolves } = stage
      for (const a of hunters) {
        a.speed = time < 3.7 ? 1.15 : 0
        a.alert = time > 3.5 ? 0.3 : 0
      }
      if (time > 5.2 && !stage.shots.length) {
        const [, a] = hunters
        stage.shots.push({
          x: a.x,
          z: a.z + 0.85,
          tx: stage.site[0] - 1.5,
          tz: stage.site[1] - 2.9,
          hit: false,
          time: stage.game.time,
        })
        stage.cue({ type: 'shot', pan: 0 })
      }
      if (time > 5.35)
        wolves.forEach((a, i) => {
          a.yaw += angle([-2, 2, 2.5][i] - a.yaw) * (1 - Math.exp(-dt * 7))
          a.speed += ((a.pup ? 2.8 : 5.4) - a.speed) * (1 - Math.exp(-dt * 6))
        })
    },
    camera: (u) => [mix(-0.25, 0.1, u), 0.78, mix(1.5, 0.95, u), 0, 0.85, -6],
  },
  {
    length: 11.6,
    site: [79, -53],
    sky: dawn,
    hero: { z: -6.2, walk: 3.7, speed: 1.25, howl: 7.6 },
    lines: [
      [0.5, '', 'He remembers what it means to be left behind.'],
      [5.6, 'Now', 'He fights to save them all.'],
    ],
    wolves: [
      { x: -1.45, z: -8.3, yaw: PI, speed: 1.25 },
      { x: 1.5, z: -8.7, yaw: PI, speed: 1.25 },
      { x: 0.2, z: -10, yaw: PI, speed: 1.25 },
      { x: 0.95, z: -7.1, yaw: PI, speed: 1.25, pup: true },
      { x: -0.8, z: -7.5, yaw: PI, speed: 1.25, pup: true },
    ],
    act(stage) {
      stage.wolves.forEach((a, i) => {
        const stop = 3.7 + i * 0.13
        a.speed = 1.25 * (1 - smooth(clamp((stage.time - stop) / 0.7, 0, 1)))
      })
    },
  },
]
export const storyLength = shots.reduce((sum, s) => sum + s.length, 0)

/**
 * A Hunt that is posed by the story and never ticked. The world renderer can
 * draw it like any other hunt, while the player's own hunt does not exist yet.
 */
export function createStage(objects, cue = () => {}) {
  const game = new Hunt(objects, seedRandom(88))
  // The renderer keeps one rig per actor, so this list must never shrink.
  const hunters = [0, 1, 2].map(() => game.spawn('Hunter', 0, -65, PI))
  game.actors = hunters
  for (const a of hunters) Object.assign(a, { eaten: true, flask: false })
  Object.assign(game, { wolves: [], claims: [], weather: 'Blizzard' })
  const view = { third: false, bob: false, zoom: 1 }
  // Shots see a clock that starts at zero; rigs need one that never rewinds.
  const stage = {
    game,
    view,
    hunters,
    cue,
    index: -1,
    time: 0,
    elapsed: 0,
    line: null,
    fade: 1,
    veil: 0,
    done: false,
    get wolves() {
      return game.wolves
    },
    setSky(sky) {
      Object.assign(game, sky)
    },
  }
  let shot, before
  function cut() {
    before = stage.elapsed
    shot = shots[++stage.index]
    const [x, z] = (stage.site = shot.site)
    stage.time = 0
    stage.shots = game.shots = []
    game.wolfTracks = []
    game.howl = game.speed = game.vx = game.vz = game.lift = 0
    stage.setSky(shot.sky)
    game.wolves = shot.wolves.map((w) => ({
      ...w,
      x: x + w.x,
      z: z + w.z,
      steps: 0,
      turn: 0,
      trail: 0,
      born: game.time,
    }))
    hunters.forEach((a, i) => {
      const at = shot.hunters?.[i]
      a.eaten = !at
      if (at)
        Object.assign(a, { x: x + at[0], z: z + at[1], yaw: PI, alert: 0 })
    })
    const hero = shot.hero
    view.third = !!hero
    // A human first-person body leaves the lens clear of fur and paws.
    game.human = !hero
    if (hero) Object.assign(game.wolf, { x, z: z + hero.z })
  }
  function advance(a, dt) {
    const dx = sin(a.yaw) * a.speed * dt,
      dz = -cos(a.yaw) * a.speed * dt
    a.x += dx
    a.z += dz
    return hypot(dx, dz)
  }
  function film(u, aspect, calm) {
    const hero = shot.hero
    const k = calm ? 0.5 : smooth(u)
    if (hero) {
      Object.assign(game.wolf, { yaw: mix(-0.42, -0.22, k), pitch: 0.3 })
      view.zoom = mix(0.98, 0.72, k)
      return
    }
    let [x, h, z, tx, th, tz] = shot.camera(k, stage)
    // Step back on tall screens so a group still fits side to side.
    const back = shot.wide ? clamp(1.15 / aspect, 1, shot.wide) : 1
    x = tx + (x - tx) * back
    z = tz + (z - tz) * back
    const [sx, sz] = shot.site
    x += sx
    z += sz
    tx += sx
    tz += sz
    const ground = height(x, z)
    // Aim with the slope under the subject, never dipping into a drift.
    const base = height(tx, tz)
    const y = max(ground + 0.27, mix(ground, base, 0.35) + h)
    Object.assign(game.wolf, {
      x,
      z,
      yaw: atan2(tx - x, z - tz),
      pitch: atan2(base + th - y, hypot(tx - x, tz - z)),
    })
    game.lift = y - ground - 0.88
  }
  stage.update = (dt, aspect = 1.6, calm = false) => {
    if (stage.done) return stage
    if (!shot || stage.time >= shot.length) {
      if (stage.index === shots.length - 1) {
        stage.done = true
        stage.fade = 1
        return stage
      }
      cut()
    }
    stage.time += dt
    stage.elapsed = before + min(stage.time, shot.length)
    game.time += dt
    shot.act?.(stage, dt)
    for (const a of game.wolves) {
      if (a.pup) a.born = game.time
      const moved = advance(a, dt)
      a.steps += moved * 1.36
      // Grown wolves press a line of prints that the pup is left beside.
      a.trail += moved
      if (!a.pup && a.trail > 0.62) {
        a.trail = 0
        game.wolfTracks.push({ x: a.x, z: a.z, yaw: a.yaw, wolf: true })
      }
    }
    for (const a of hunters) if (!a.eaten) a.walk += advance(a, dt) * 1.65
    const hero = shot.hero
    if (hero) {
      const ease = 1 - smooth(clamp((stage.time - hero.walk) / 0.7, 0, 1))
      game.speed = game.vz = hero.speed * ease
      game.wolf.z += game.speed * dt
      game.steps += game.speed * dt * 1.36
      const call = (stage.time - hero.howl) / 2.7
      if (call >= 0 && !stage.called) {
        stage.called = true
        stage.cue('howl')
      }
      game.howl = call > 0 && call < 1 ? 1.6 * (1 - call) : 0
    }
    film(clamp(stage.time / shot.length, 0, 1), aspect, calm)
    stage.line = null
    shot.lines.forEach((line, i) => {
      const end = shot.lines[i + 1]?.[0] ?? shot.length
      if (stage.time >= line[0] && stage.time < end - 0.45) stage.line = line
    })
    stage.fade = max(
      1 - stage.time / 0.7,
      1 - (shot.length - stage.time) / 0.55,
      0,
    )
    stage.veil = shot.veil
      ? smooth(clamp(1.35 - Math.abs(stage.time - shot.veil) / 0.65, 0, 1))
      : 0
    return stage
  }
  return stage
}
