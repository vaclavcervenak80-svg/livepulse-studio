import { regions } from './land.js'
import { courtshipLength } from './pack.js'
import { shop } from './trade.js'
import './frontier.css'
import { radar, sights } from './radar.js'
import { camp, wantedThresholds } from './survival.js'
import { clamp, direction } from './sim.js'
export const $ = (id) => document.getElementById(id)
const paths = {
  drop: 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0C19 11 15 7 12 2ZM8.5 15a3.5 3.5 0 0 0 3.5 3.5',
  book: 'M12 6 Q7 3 2 5 V20 Q7 18 12 21 Q17 18 22 20 V5 Q17 3 12 6 V21',
  gear: 'M10 2h4l.6 2.6 2.4 1.3 2.6-.8 2 3.6-2 1.8v3l2 1.8-2 3.6-2.6-.8-2.4 1.3L14 22h-4l-.6-2.6L7 18.1l-2.6.8-2-3.6 2-1.8v-3l-2-1.8 2-3.6 2.6.8 2.4-1.3Z M15.5 12A3.5 3.5 0 1 1 8.5 12A3.5 3.5 0 0 1 15.5 12',
  mountain:
    'M1 19 8 7l2 3 4-7 9 16H1 M5 13l3-1 1 2 2-1 3 6 M10 10l2-1 2 2 1-2 3 1',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6M16 15l6-6',
  pause: 'M8 5h1v14H8zM15 5h1v14h-1z',
  heart: 'M12 21C-8 8 6-1 12 7 18-1 32 8 12 21Z',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  food: 'M8 11Q6 5 14 3C24 1 23 16 13 16L8 11ZM9 13l-4 4Q1 16 2 19q0 2 2 2 2 3 4-1l4-5',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12 M15 12a3 3 0 1 0 -6 0a3 3 0 1 0 6 0',
  wind: 'M2 8h10a3 3 0 1 0-3-3M3 12h16a3 3 0 1 0-3-3M5 16h9a3 3 0 1 1-3 3',
}
export function icon(name) {
  const paw =
    '<g fill="currentColor" stroke="none"><ellipse cx="9" cy="6" rx="2.15" ry="3.55" transform="rotate(-9 9 6)"/><ellipse cx="15" cy="6" rx="2.15" ry="3.55" transform="rotate(9 15 6)"/><ellipse cx="3.9" cy="10.3" rx="2" ry="3.1" transform="rotate(-24 4 10)"/><ellipse cx="20.1" cy="10.3" rx="2" ry="3.1" transform="rotate(24 20 10)"/><path d="M12 10.4c3.1 0 3.4 2.1 6.3 5.2 2.5 3 .5 6.9-3 5.5q-3.3-1.2-6.6 0c-3.5 1.4-5.5-2.5-3-5.5 2.9-3.1 3.2-5.2 6.3-5.2"/></g>'
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24">' +
    (name === 'paw' ? paw : '<path d="' + paths[name] + '"/>') +
    '</svg>'
  )
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
const meters = [
  ['hp', 'heart', '#f59880', 'Health'],
  ['energy', 'bolt', '#f5cd7b', 'Stamina'],
  ['food', 'food', '#e4f2f4', 'Hunger'],
]
for (const [key, name, c, title] of meters)
  $('stats').insertAdjacentHTML(
    'beforeend',
    '<div class="meter" id="' +
      key +
      '" style="--c:' +
      c +
      '" aria-label="' +
      title +
      '"><div>' +
      icon(name) +
      '</div></div>',
  )
$('stats').insertAdjacentHTML(
  'beforeend',
  '<div id="combat" hidden>' +
    [
      ['attack', 'Attack'],
      ['defense', 'Defense'],
      ['pressure', 'Pressure'],
    ]
      .map(
        ([id, name]) => `<div><small>${name}</small><b id="${id}"></b></div>`,
      )
      .join('') +
    '</div>',
)
$('hud').insertAdjacentHTML(
  'beforeend',
  `<div id="finds"></div>
  <div id="goal" hidden>
    <div id="challenge"><span id="goal-title"></span><b id="goal-count"></b></div>
    <div id="award" role="status"></div>
  </div>
  <div id="cinema" hidden><span id="cinema-skip"></span><i></i></div>`,
)
for (let i = -8; i < 40; i++) {
  const span = document.createElement('span')
  span.style.left = i * 42 + 'px'
  span.textContent =
    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][((i + 32) % 32) / 4] || ''
  if (!span.textContent) span.className = i % 2 ? 'minor' : 'major'
  $('bearings').append(span)
}
const grain = document.createElement('canvas')
grain.width = 1100
grain.height = 540
const ctx = grain.getContext('2d')
ctx.fillRect(0, 0, 1100, 540)
ctx.globalCompositeOperation = 'destination-out'
for (let i = 0; i < 36000; i++) {
  ctx.globalAlpha = Math.random() * 0.96
  const size = Math.random() ** 6 * 4 + 0.65
  ctx.fillRect(
    Math.random() * 1100,
    Math.random() * 540,
    size,
    size * Math.random() * 1.4,
  )
}
document.querySelector('h1').style.maskImage = 'url(' + grain.toDataURL() + ')'
ctx.globalCompositeOperation = 'source-out'
ctx.globalAlpha = 1
ctx.fillRect(0, 0, 1100, 540)
document.documentElement.style.setProperty(
  '--grain',
  'url(' + grain.toDataURL() + ')',
)
const flakes = Array.from({ length: 155 }, () => [
  Math.random(),
  Math.random(),
  Math.random() ** 2,
])
const snow = $('snow'),
  c = snow.getContext('2d')
export function flurry(dt, playing) {
  if (snow.width !== innerWidth || snow.height !== innerHeight) {
    snow.width = innerWidth
    snow.height = innerHeight
  }
  c.clearRect(0, 0, innerWidth, innerHeight)
  if (playing) return
  c.fillStyle = '#f6fbff'
  for (const f of flakes) {
    const size = f[2]
    f[0] = (f[0] + dt * (size + 0.3) * 0.025) % 1
    f[1] = (f[1] + dt * (size + 0.5) * 0.063) % 1
    c.globalAlpha = (0.16 + size * 0.47) * (playing ? 0.85 : 1)
    c.beginPath()
    c.ellipse(
      f[0] * innerWidth,
      f[1] * innerHeight,
      0.45 + size * 1.2,
      0.6 + size * 2.45,
      -0.7,
      0,
      7,
    )
    c.fill()
  }
}
const text = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
export function timer(t) {
  const seconds = Math.floor(t)
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
const whole = (n) => Math.floor(n).toLocaleString('en-US')
/** Combat numbers, the current challenge and the abduction letterbox. */
function frontier(game, touch) {
  const { goal, award, aboard } = game
  $('combat').hidden = game.attackPower == null
  if (!$('combat').hidden) {
    const pressure = clamp(Math.round(game.pressure || 0), 0, 10)
    text('attack', String(Math.round(game.weaponDamage ?? game.attackPower)))
    text('defense', Math.round(game.defense || 0) + '%')
    text('pressure', pressure + '/10')
    $('pressure').style.setProperty('--load', pressure * 10 + '%')
    $('pressure').classList.toggle('high', pressure >= 7)
  }
  $('goal').hidden = !goal && !award
  $('challenge').hidden = !goal || !!award
  $('goal').classList.toggle('won', !!award)
  text('award', award ? 'Unlocked  ·  ' + award : '')
  if (goal) {
    const done = clamp(goal.progress, 0, goal.target)
    text('goal-title', goal.title)
    text('goal-count', whole(done) + '/' + whole(goal.target))
    $('goal').style.setProperty(
      '--done',
      (goal.target ? (done / goal.target) * 100 : 0) + '%',
    )
  }
  $('hud').classList.toggle('aboard', !!aboard)
  $('hud').classList.toggle('boarding', aboard?.phase === 'fight')
  $('cinema').hidden = !aboard
  if (aboard) {
    text('cinema-skip', game.hint(touch))
    $('cinema').style.setProperty(
      '--ride',
      (aboard.phase === 'fight'
        ? 1 - aboard.remaining / aboard.total
        : clamp(aboard.time / aboard.duration, 0, 1)) *
        100 +
        '%',
    )
  }
}
const landmarks = [
  [camp, 'Barbecue'],
  [shop, 'Wolf shop'],
].map(([point, name]) => {
  const tag = document.createElement('span')
  tag.className = 'tag place'
  $('beacons').append(tag)
  return { point, name, tag }
})
export function hud(game, world, touch, best) {
  const w = game.wolf
  frontier(game, touch)
  if (game.aboard) return
  for (const [key] of meters)
    $(key).style.setProperty('--amount', Math.round(w[key]) + '%')
  const hunter = game.danger
  $('alarm').hidden = !hunter
  if (hunter) {
    $('alarm').style.transform =
      'rotate(' + (direction(w, hunter) - w.yaw) + 'rad)'
    $('threat').style.setProperty('--aim', hunter.alert * 100 + '%')
  }
  $('threat').classList.toggle('aiming', !!hunter && !hunter.reload)
  $('wind').firstElementChild.style.transform =
    'rotate(' + (game.wind - w.yaw) + 'rad)'
  text('score', timer(game.survived))
  text(
    'record',
    best
      ? Math.floor(game.survived) > Math.floor(best)
        ? 'New best'
        : 'Best ' + timer(best)
      : 'First run',
  )
  text(
    'period',
    'Day ' +
      game.day +
      '  ·  ' +
      (game.weather !== 'Clear'
        ? game.weather
        : game.full
          ? 'Full moon'
          : game.night > 0.45
            ? 'Night'
            : game.cycle > 170
              ? 'Dawn'
              : game.cycle > 70
                ? 'Dusk'
                : game.cycle < 14
                  ? 'Dawn'
                  : 'Clear'),
  )
  text('region', regions[game.zone || 0])
  text(
    'domain',
    game.territory.toFixed(2) +
      ' ha territory  ·  ' +
      game.count +
      (game.count === 1 ? ' meal' : ' meals'),
  )
  $('domain').classList.toggle('away', !game.inside)
  text(
    'wanted',
    game.stars ? '★'.repeat(game.stars) + '☆'.repeat(5 - game.stars) : '',
  )
  const tier = game.stars
  const progressToStar =
    tier && tier < 5
      ? (game.wantedPoints - wantedThresholds[tier]) /
        (wantedThresholds[tier + 1] - wantedThresholds[tier])
      : 0
  $('wanted').style.setProperty('--heat', 100 * progressToStar + '%')
  $('wanted').classList.toggle('tracking', tier > 0 && tier < 5)
  $('hud').classList.toggle('bonding', !!game.courtship)
  const scene = game.courtship
  if (scene) $('hud').style.setProperty('--fade', scene.fade)
  const privacy = $('privacy')
  privacy.hidden = !scene?.privacy
  if (!privacy.hidden) {
    privacy.style.opacity = scene.privacy * (1 - scene.fade)
    privacy.querySelector('b').style.transform =
      `rotate(${-8 + scene.beat * 2}deg) scale(${0.82 + 0.18 * scene.privacy + 0.04 * scene.beat})`
    for (const [i, heart] of Array.from(
      privacy.querySelectorAll('i'),
    ).entries()) {
      const t = (scene.time * 0.56 + i * 0.39) % 1
      const side = i % 2 ? 1 : -1
      heart.style.opacity = Math.sin(t * Math.PI)
      heart.style.transform = `translate(${side * (10 + i * 3) + 3 * Math.sin(t * 6 + i)}vmin,${8 - t * 48}vmin) rotate(${side * 16}deg) scale(${0.55 + t * 0.6})`
    }
  }
  const tags = []
  const family = game.wolves.filter((a) => a.member)
  const low = Math.min(...family.map((a) => Math.ceil(a.food)))
  $('pack').classList.toggle('hungry', low <= 25)
  const eating = family.filter((a) => a.feeding).length
  $('hud').classList.toggle('dining', !!eating && !scene)
  text(
    'pack',
    game.packCount
      ? 'Pack ' +
          (game.packCount + 1) +
          '  ·  ' +
          (eating
            ? eating + ' eating'
            : low <= 0
              ? 'Starving!'
              : 'Lowest food ' + low + '%')
      : '',
  )
  text(
    'wallet',
    game.account.bones + (game.account.bones === 1 ? ' bone' : ' bones'),
  )
  $('enterShop').hidden = !game.atShop
  $('mate').hidden = !game.mate
  if (game.fury) tags.push('Invincible ×2  ' + Math.ceil(game.fury) + 's')
  if (game.goggles) tags.push('Beer goggles  ' + Math.ceil(game.goggles) + 's')
  if (game.sharks.length && game.bait)
    tags.push(
      'Sharks distracted  ·  ' + Math.ceil(game.bait.until - game.time) + 's',
    )
  else if (game.bleed) tags.push('Blood scent ' + Math.round(game.bleed) + '%')
  $('hud').classList.toggle('fury', !!game.fury)
  if (game.human) tags.push(game.ammo ? 'Human · Rifle ×' + game.ammo : 'Human')
  if (game.outlaw?.stars) tags.push('Kangaroo ' + '★'.repeat(game.outlaw.stars))
  for (const [key, name] of [
    ['trip', 'Dream'],
    ['robot', 'Robot'],
    ['rage', 'Rage'],
    ['curse', 'Cursed'],
    ['hybrid', 'Hybrid'],
  ])
    if (game[key] > 0) tags.push(name + ' ' + Math.ceil(game[key]) + 's')
  if (game.vision) tags.push('Thermal  ×0.35')
  if (game.boost) tags.push('Swift ' + Math.ceil(game.boost) + 's')
  else if (game.howlWait) tags.push('Howl in ' + Math.ceil(game.howlWait) + 's')
  if (game.limp)
    tags.push(Math.ceil(w.hp) + ' HP  ·  Limp ' + Math.ceil(game.limp) + 's')
  if (game.cold > 6) tags.push('Cold ' + Math.round(game.cold) + '%')
  if (game.cover && (game.heli || game.ufo || game.storm))
    tags.push(game.inCave ? 'Cave shelter' : 'Tree cover')
  text('conditions', tags.join('  ·  '))
  text(
    'event',
    game.ufo?.firstNight
      ? w.pull > 0
        ? 'UFO beam  ·  Boarding the ship'
        : 'UFO locked on  ·  Prepare for abduction'
      : game.pinned > 0
        ? 'Pinned  ·  ' + Math.ceil(game.pinned) + 's'
        : game.atShop
          ? touch
            ? 'Tap Shop'
            : 'R  ·  Enter wolf shop'
          : game.hidden
            ? 'In the den'
            : w.pull > 0
              ? 'UFO pulling  ·  Run under trees'
              : game.sharks.length
                ? game.bait
                  ? 'Sharks on hunter  ·  Eat to heal'
                  : game.sharks.some((s) => s.phase === 'circle')
                    ? 'Snow shark  ·  Dodge sideways'
                    : 'Snow sharks  ·  Eat to heal'
                : game.bleed > 28
                  ? 'Blood in the snow  ·  Find food'
                  : game.heli && !game.human && !game.cover
                    ? 'Air patrol  ·  Find trees'
                    : game.ufo && !game.cover
                      ? 'UFO  ·  Find trees'
                      : game.cold > 70
                        ? 'Freezing  ·  Dig or find fire'
                        : !game.inCave && game.storm > 0.4
                          ? 'Dig to shelter'
                          : game.time < 7
                            ? touch
                              ? game.human
                                ? game.ammo
                                  ? 'Tap paw to shoot'
                                  : 'Tap paw to throw rocks'
                                : 'Tap bolt to sprint · Hold paw to bite'
                              : game.human
                                ? game.ammo
                                  ? 'Space to jump · Z or click to shoot'
                                  : 'Space to jump · Z or click to throw rocks'
                                : 'Space to jump · Hold Z or click to bite'
                            : '',
  )
  $('map').style.setProperty('--growth', Math.min(1, game.territory / 1.5))
  radar($('map'), game)
  $('hud').classList.toggle('burrow', game.hidden)
  $('hud').classList.toggle('vision', game.vision)
  $('grill').hidden = !game.atCamp
  for (const { point, name, tag } of landmarks) {
    const d = Math.hypot(point.x - w.x, point.z - w.z)
    const v = world.project(point, 2.67)
    tag.hidden =
      d < 4.7 ||
      d > (game.scent ? 120 : 26) ||
      v.z > 1 ||
      v.z < 0 ||
      Math.abs(v.x) > 0.88 ||
      Math.abs(v.y) > 0.69 ||
      ((1 - v.y) * innerHeight) / 2 < 180
    if (!tag.hidden) {
      tag.style.left = 50 + v.x * 50 + '%'
      tag.style.top = 50 - v.y * 50 + '%'
      tag.textContent = name + ' · ' + Math.round(d) + ' m'
    }
  }
  text('message', game.hint(touch))
  $('mark').hidden = game.hidden
  $('mark').classList.toggle('active', game.markProgress > 0)
  text(
    'threat',
    game.danger
      ? game.danger.rounds
        ? 'Burst  ·  Take cover'
        : game.danger.reload
          ? 'Hunter reloading'
          : game.danger.aimAt?.member
            ? 'Hunter aiming at ' + game.danger.aimAt.name
            : game.danger.automatic
              ? 'Automatic rifle  ·  Take cover'
              : 'Hunter aiming  ·  Take cover'
      : w.food < 15
        ? 'Hungry  ·  Find prey'
        : '',
  )
  $('hud').classList.toggle('scent', !!game.scent)
  $('reticle').classList.toggle('contact', game.hit > 0)
  $('reticle').classList.toggle('ready', !!game.target(false))
  $('hud').classList.toggle('hurt', game.hurt > 0)
  $('bearings').style.transform =
    'translateX(' + -((((w.yaw / (2 * Math.PI)) % 1) + 1) % 1) * 1344 + 'px)'
  const progress = game.courtship
    ? game.courtship.time / courtshipLength
    : game.markProgress || game.dig || game.feed / 3
  $('message').classList.toggle('progress', progress > 0)
  $('message').style.setProperty('--progress', Math.round(progress * 100) + '%')
  $('hud').classList.toggle('running', !!game.sprint)
  const breath = (game.time % 3.6) / 1.8
  $('breath').style.opacity =
    game.zone || breath > 1 ? 0 : 0.28 * Math.sin(breath * Math.PI)
  $('breath').style.transform =
    'translate(' +
    Math.sin(game.wind - w.yaw) * breath * 85 +
    'px,' +
    -breath * 74 +
    'px) scale(' +
    (breath * 1.4 + 0.45) +
    ')'
  let n = 0
  const tagged = []
  const range = (a) => Math.hypot(a.x - w.x, a.z - w.z)
  const sorted = game.actors
    .filter((a) => !a.eaten)
    .sort((a, b) => range(a) - range(b))
  const nearest = sorted.find((a) => !a.hunter && !a.playerFed)
  $('trail').hidden = !game.scent || !nearest
  if (game.scent && nearest)
    $('trail').style.transform =
      'rotate(' + (direction(w, nearest) - w.yaw) + 'rad)'
  for (const a of sorted) {
    const d = Math.hypot(a.x - w.x, a.z - w.z)
    const rifle = game.human && a.hunter && a.dead && !a.rifleTaken
    if (
      (a.hunter && a.dead && !rifle && !(a.marked && game.scent)) ||
      a.playerFed ||
      d > (a.hunter ? 38 : 32) ||
      (!a.angry && !game.scent && !(a.dead && d < 12) && a !== game.danger)
    )
      continue
    if (a.dead && d < 3 && !a.marked) continue
    // Project nearby marks just below eye height, above the fallen body.
    const v = world.project(a, a.marked && d < 3 ? 1.12 : undefined)
    if (v.z > 1 || v.z < 0 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 1)
      continue
    if (n >= 2 && a !== game.danger && !a.dead) continue
    if (
      tagged.some(
        (t) =>
          Math.abs(t.x - v.x) * innerWidth < 220 &&
          Math.abs(t.y - v.y) * innerHeight < 76,
      )
    )
      continue
    tagged.push({ x: v.x, y: v.y })
    let el = $('markers').children[n++]
    if (!el) {
      el = document.createElement('span')
      $('markers').append(el)
    }
    el.hidden = false
    el.style.opacity = Math.max(0.65, 1.2 - d / 60)
    el.className =
      'tag' + (a.marked ? ' territory' : a.hunter || a.bear ? ' danger' : '')
    el.style.left = 50 + v.x * 50 + '%'
    el.style.top = 50 - v.y * 50 + '%'
    el.textContent =
      (rifle ? 'Rifle' : a.marked ? 'Your mark' : a.dead ? 'Feed' : a.kind) +
      ' · ' +
      Math.round(d) +
      ' m'
  }
  for (; n < $('markers').children.length; n++)
    $('markers').children[n].hidden = true
  let k = 0
  for (const { p, d, label, tone, lift } of sights(game)) {
    if (d < 3) continue
    const v = world.project(p, lift)
    if (v.z > 1 || v.z < 0 || Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.75)
      continue
    if (
      tagged.some(
        (t) =>
          Math.abs(t.x - v.x) * innerWidth < 260 &&
          Math.abs(t.y - v.y) * innerHeight < 76,
      )
    )
      continue
    tagged.push({ x: v.x, y: v.y })
    let el = $('finds').children[k++]
    if (!el) {
      el = document.createElement('span')
      $('finds').append(el)
    }
    el.hidden = false
    el.className = 'tag find ' + tone
    el.style.left = 50 + v.x * 50 + '%'
    el.style.top = 50 - v.y * 50 + '%'
    el.textContent = label + ' · ' + Math.round(d) + ' m'
  }
  for (; k < $('finds').children.length; k++)
    $('finds').children[k].hidden = true
}
