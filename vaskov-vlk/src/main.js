import { milestones } from './expedition.js'
import { wallet, walletKey } from './trade.js'
import { openStore, display } from './store.js'
import './style.css'
import { modelsReady } from './prep.js'
import { createIntro, introSeen, skips } from './intro.js'
import { $, icon, hud, flurry, timer } from './interface.js'
import { Hunt, clamp } from './sim.js'
import { createWorld } from './world.js'
import { footfall, sound, volume, quiet, pulse } from './sound.js'
import { createBlind } from './blind.js'

const honors = new Set()
const journalKey = 'frostpine.honors'
try {
  for (const id of JSON.parse(localStorage.getItem(journalKey)) ?? [])
    honors.add(id)
} catch {}
function updateHonors(game) {
  for (const id of game.completed) honors.add(id)
  try {
    localStorage.setItem(journalKey, JSON.stringify([...honors]))
  } catch {}
}
function journal() {
  const entries = milestones.map(([id, title, target, score]) => {
    const status = game.completed.includes(id)
      ? 'Splnené'
      : Math.min(score(game), target) + ' / ' + target
    return (
      '<div class="row"><span>' +
      (honors.has(id) ? '★ ' : '') +
      title +
      '</span><kbd>' +
      status +
      '</kbd></div>'
    )
  })
  return (
    '<details id="milestones"><summary>Úspechy · ' +
    game.completed.length +
    ' / ' +
    milestones.length +
    '</summary><p>Postup sa v každom love resetuje. Hviezda znamená splnený úspech.</p>' +
    entries.join('') +
    '</details>'
  )
}

let account = wallet()
try {
  account = wallet(JSON.parse(localStorage.getItem(walletKey)))
} catch {}
function saveGear() {
  try {
    localStorage.setItem(walletKey, JSON.stringify(account))
  } catch {}
}
function leaveShop() {
  game.shopping = false
  play(false)
}
const settings = {
  quality: 'medium',
  volume: 70,
  sensitivity: 50,
  bob: true,
  assist: true,
  muted: false,
  third: false,
  zoom: 1,
  autoQuality: true,
  speech: true,
  largeControls: true,
}
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('frostpine')))
} catch {}
let previousBest = 0,
  best = 0
try {
  best = Number(localStorage.getItem('frostpine.survival')) || 0
} catch {}
function remember() {
  if (!game || game.survived <= best) return
  best = game.survived
  try {
    localStorage.setItem('frostpine.survival', String(best))
  } catch {}
}
function view() {
  settings.third = !settings.third
  game.say(
    settings.third ? 'Pohľad z tretej osoby · Pohybom myši sa otočíš' : 'Pohľad z prvej osoby',
  )
  save()
}
window.addEventListener('pagehide', remember)
const coarse = matchMedia('(pointer:coarse)').matches
let world,
  game,
  intro,
  afterIntro,
  state = 'title',
  previous = performance.now(),
  drag,
  stickX = 0,
  stickZ = 0
let keys = new Set()
const taps = new Set()
function save() {
  try {
    localStorage.setItem('frostpine', JSON.stringify(settings))
  } catch {}
  $('audio').innerHTML = icon(
    settings.muted || !settings.volume ? 'mute' : 'sound',
  )
  const level = settings.muted ? 0 : settings.volume / 100
  volume(
    state !== 'play' && state !== 'intro'
      ? 0
      : // Leave headroom for the positional sounds.
        level * (blind.on && state === 'play' ? 0.6 : 1),
  )
  blind.level(level)
}
const blind = createBlind({
  settings,
  state: () => state,
  game: () => game,
  best: () => previousBest,
  pause,
  changed() {
    if (blind.on) {
      drag = null
      keys.delete('Mouse')
      if (document.pointerLockElement) document.exitPointerLock()
    }
    save()
  },
})
if (!blind.statusText) blind.statusText = () => {
  if (!game) return 'Hra ešte nezačala.'
  const w = game.wolf
  return `Zdravie ${Math.round(w.hp)} percent. Hlad ${Math.round(w.food)} percent. Sila ${Math.round(w.energy)} percent. Územie ${game.territory.toFixed(2)} hektára. ${game.inside ? 'Si vo svojom území.' : 'Si mimo svojho územia.'}`
}
if (!blind.announceStatus) blind.announceStatus = (text = blind.statusText()) => {
  try { if (settings.speech !== false && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(text); const voices = speechSynthesis.getVoices?.()||[]; const v = voices.find(x=>/sk|slovak/i.test(x.lang+' '+x.name))||voices.find(x=>/^cs/i.test(x.lang))||voices[0]; if(v){u.voice=v; u.lang=v.lang;} else u.lang='sk-SK'; u.rate=1.1; speechSynthesis.cancel(); speechSynthesis.speak(u);} } catch {}
}
$('audio').innerHTML = icon(
  settings.muted || !settings.volume ? 'mute' : 'sound',
)
$('audio').onclick = () => {
  settings.muted = !settings.muted
  save()
}
$('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
$('full').hidden = !document.fullscreenEnabled
function screen(next, fresh) {
  state = next
  if (next !== 'play') quiet()
  const home = next === 'title',
    play = next === 'play'
  taps.clear()
  keys.clear()
  stickX = stickZ = 0
  drag = null
  document
    .querySelectorAll('#touch button')
    .forEach((b) => b.classList.remove('active'))
  $('stick').firstElementChild.style.transform = ''
  $('hud').hidden = !play
  $('backdrop').hidden = !!game || next === 'intro'
  $('intro').hidden = next !== 'intro'
  $('title').hidden = !home
  document.querySelector('footer').hidden = !home
  $('shop').hidden = next !== 'shop'
  $('overlay').hidden = home || play || next === 'shop' || next === 'intro'
  if (!play && document.pointerLockElement) document.exitPointerLock()
  blind.screen(next, fresh)
}
function lock() {
  if (
    !coarse &&
    !blind.on &&
    !document.pointerLockElement &&
    world.canvas.requestPointerLock
  ) {
    world.canvas.requestPointerLock()?.catch(() => {})
  }
}
// Build the ridge once, behind the title. Resolves false if it cannot be drawn.
async function load(button) {
  if (world) return true
  const label = button.innerHTML
  try {
    // Keep the title visible until textures, models and the first frame are ready.
    state = 'entering'
    blind.loading(!introSeen() || button === $('story'))
    button.classList.add('entering')
    button.innerHTML = icon('paw') + 'Entering forest'
    $('title').inert = true
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    )
    const ridge = createWorld($('forest'))
    await Promise.all([ridge.ready, modelsReady])
    world = ridge
    return true
  } catch (e) {
    unavailable(e)
    return false
  } finally {
    $('title').inert = false
    button.innerHTML = label
    button.classList.remove('entering')
  }
}
function unavailable(e) {
  console.error(e)
  game = null
  dialog(
    'error',
    'Forest unavailable',
    '<p>Check that graphics acceleration is enabled and all local assets are available.</p>',
    [['Reload', () => location.reload()]],
  )
}
// The story runs on its own stage. No hunt exists until it ends or is skipped.
async function tell(next, button) {
  if (state !== 'title' || !(await load(button))) return
  try {
    intro ||= createIntro(world, blind.caption, settings)
    afterIntro = next
    game = null
    screen('intro')
    save()
    intro.start()
    previous = performance.now()
  } catch (e) {
    unavailable(e)
  }
}
function endIntro() {
  if (state !== 'intro') return
  intro.stop()
  afterIntro()
}

function applyDefaultQuality() {
  const coarse = matchMedia('(pointer:coarse)').matches
  const small = Math.min(innerWidth, innerHeight) < 900
  const mem = navigator.deviceMemory || 4
  if (settings.quality == null) {
    settings.quality = (coarse || small || mem <= 6) ? 'medium' : 'high'
  }
  if (settings.autoQuality == null) settings.autoQuality = true
  if (settings.speech == null) settings.speech = true
  if (settings.largeControls == null) settings.largeControls = true
}
applyDefaultQuality()

async function play(fresh) {
  if (state === 'entering' || !(await load($('start')))) return
  try {
    if (fresh) {
      account.bones = 0
      saveGear()
      game = new Hunt(null, Math.random, account)
      world.render(game, 0, settings)
    }
  } catch (e) {
    unavailable(e)
    return
  }
  if (fresh) previousBest = best
  screen('play', fresh)
  save()
  lock()
  previous = performance.now()
}
function home() {
  remember()
  game = null
  screen('title')
}
function dialog(mode, title, body, buttons) {
  screen(mode)
  $('panel').innerHTML =
    '<small>Vaškov vlk</small><h2 id="headline">' + title + '</h2>' + body
  buttons.forEach(([label, fn, aria]) => {
    const b = document.createElement('button')
    b.textContent = label
    b.setAttribute('aria-label', aria || label)
    b.onclick = fn
    if (label === buttons[0][0]) b.className = 'primary'
    $('panel').append(b)
  })
  $('panel').querySelector('button').focus({ preventScroll: true })
  $('panel').scrollTop = 0
}
const back = () => (game ? pause() : home())
function guide() {
  const controls = [
    ['Pohyb', 'Ľavý joystick'],
    ['Ísť za korisťou / jesť', 'Korisť (podrž)'],
    ['Utekať', 'Utekať'],
    ['Zavyť', 'Zavýjať'],
    ['Čo je okolo mňa', 'Okolie'],
    ['Zdravie a hlad', 'Stav'],
    ['Pauza', 'Pauza'],
    ['Nastavenia', 'Nastavenia'],
    ['Zakradnúť sa / Vlčí zrak', 'Zakradnúť sa / Vlčí zrak'],
    ['Skok / Použiť / Označiť', 'Skok / Použiť / Označiť'],
  ]
  dialog(
    'guide',
    'Ako hrať',
    '<p><strong>Vaškov vlk</strong> je hra o prežití v zasneženom lese. Hýb vlkom joystickom, hľadaj korisť a dávaj pozor na lovcov a nebezpečenstvá.</p>' +
      '<p>Dotykové tlačidlá sú veľké a majú slovenské názvy. Podrž tlačidlo <strong>Korisť</strong> pri koristi alebo tele, aby vlk zaútočil a potom jedol. Tlačidlo <strong>Okolie</strong> zapne čuch a povie, čo je nablízku. Tlačidlo <strong>Stav</strong> prečíta zdravie, hlad a silu.</p>' +
      '<p>V režíme pre nevidiacich zapni TalkBack a použi zvukový režim. Na úvodnej obrazovke stlač B alebo v hre použi Nastavenia prístupnosti. Hra hlási korisť, nebezpečenstvo, smer vetra, územie aj stav vlka.</p>' +
      '<p>Na obrazovke sú aj ďalšie akcie: Skok, Označiť územie, Použiť, Pohľad, Zakradnúť sa a Vlčí zrak. Pri ohnisku, obchode alebo zvláštnych udalostiach sa zobrazia kontextové tlačidlá.</p>' +
      controls
        .map(([a, b]) => '<div class="row"><span>' + a + '</span><kbd>' + b + '</kbd></div>')
        .join('') +
      '<p><strong>Kontakt vývojára:</strong> vaclavcervenak80@gmail.com</p>',
    [['Späť', back, 'Späť']],
  )
}
function options() {
  dialog(
    'settings',
    'Nastavenia',
    '<label>Grafika<select id="quality" aria-label="Grafika"><option value="low">Nízka</option><option value="medium">Stredná</option><option value="high">Vysoká</option><option value="ultra">Veľmi vysoká</option></select></label>' +
      '<label>Hlasitosť zvuku<input id="volume" type="range" min="0" max="100" value="' +
      settings.volume +
      '" aria-label="Hlasitosť zvuku"></label>' +
      '<label>Citlivosť pohľadu<input type="range" min="5" max="100" id="sensitivity" value="' +
      settings.sensitivity +
      '" aria-label="Citlivosť pohľadu"></label>' +
      '<label>Automatická kvalita podľa výkonu<input id="autoQuality" type="checkbox" ' +
      (settings.autoQuality !== false ? 'checked' : '') +
      ' aria-label="Automatická kvalita podľa výkonu"></label>' +
      '<label>Pohyb kamery<input id="bob" type="checkbox" ' +
      (settings.bob ? 'checked' : '') +
      ' aria-label="Pohyb kamery"></label>' +
      '<label>Pomoc pri naháňačke<input id="assist" type="checkbox" ' +
      (settings.assist ? 'checked' : '') +
      ' aria-label="Pomoc pri naháňačke"></label>' +
      '<label>Pohľad z tretej osoby<input id="third" type="checkbox" ' +
      (settings.third ? 'checked' : '') +
      ' aria-label="Pohľad z tretej osoby"></label>' +
      '<label>Zvukový režim pre nevidiacich<input id="blindMode" type="checkbox" ' +
      (blind.on ? 'checked' : '') +
      ' aria-label="Zvukový režim pre nevidiacich"></label>' +
      '<label>Slovenské hlasové oznamy<input id="speech" type="checkbox" ' +
      (settings.speech !== false ? 'checked' : '') +
      ' aria-label="Slovenské hlasové oznamy"></label>' +
      '<p class="contact-note">Kontakt vývojára: <a href="mailto:vaclavcervenak80@gmail.com">vaclavcervenak80@gmail.com</a></p>',
    [['Hotovo', back, 'Hotovo']],
  )
  $('quality').value = settings.quality
  $('quality').onchange = () => {
    settings.quality = $('quality').value
    save()
  }
  for (const k of ['volume', 'sensitivity', 'bob', 'assist', 'third', 'autoQuality', 'speech'])
    $(k).oninput = (e) => {
      settings[k] =
        e.target.type === 'checkbox' ? e.target.checked : +e.target.value
      if (k === 'volume') settings.muted = false
      save()
    }
  $('blindMode').onchange = (e) => {
    if (e.target.checked !== blind.on) blind.toggle()
  }
}
function results() {
  return (
    '<p>' +
    (previousBest && Math.floor(game.survived) > Math.floor(previousBest)
      ? 'Nový osobný rekord<br>'
      : '') +
    'Prežité ' +
    timer(game.survived) +
    ' · Najlepšie ' +
    timer(Math.max(best, game.survived)) +
    '<br>Jedlá ' +
    game.count +
    ' · Lovci porazení ' +
    game.takedowns +
    ' · Označené ' +
    game.marks +
    '<br>Územie ' +
    game.territory.toFixed(2) +
    ' ha · Jedlá svorky ' +
    game.packMeals +
    ' · Straty ' +
    game.lost +
    '</p>'
  )
}
function pause() {
  remember()
  const family = game.wolves.filter((a) => a.member)
  const roster = family.length
    ? '<div id="roster"><small>Jedlo svorky</small>' +
      family
        .map(
          (a) =>
            '<div><span>' +
            a.name +
            '</span><meter min="0" max="100" low="25" high="60" optimum="100" value="' +
            a.food +
            '" aria-label="Jedlo člena svorky"></meter><span>' +
            (a.food <= 0 ? 'Hlad' : Math.ceil(a.food) + '%') +
            '</span></div>',
        )
        .join('') +
      '</div>'
    : ''
  dialog('pause', 'Pauza', results() + journal() + roster, [
    ['Pokračovať', () => play(false), 'Pokračovať'],
    ['Ako hrať', guide, 'Ako hrať'],
    ['Nastavenia', options, 'Nastavenia'],
    ['Hlavné menu', home, 'Hlavné menu'],
  ])
}
function end() {
  remember()
  dialog('end', game.end || 'Koniec hry', results() + journal(), [
    ['Hrať znova', () => play(true), 'Hrať znova'],
    ['Hlavné menu', home, 'Hlavné menu'],
  ])
}
$('guide').onclick = guide
$('settings').onclick = options
$('start').onclick = () =>
  introSeen() ? play(true) : tell(() => play(true), $('start'))
$('story').onclick = () => tell(home, $('story'))
$('intro-skip').onclick = endIntro
$('pause').onclick = pause
const btnPauseTouch = document.getElementById('btn-pause-touch')
if (btnPauseTouch) btnPauseTouch.onclick = pause
const btnPlay = document.getElementById('btn-play')
if (btnPlay) btnPlay.onclick = () => { if (state === 'title') $('start').click(); else if (state === 'pause') play(false); else if (state === 'shop') leaveShop(); else if (state === 'intro') endIntro(); }
const btnSettings = document.getElementById('btn-settings')
if (btnSettings) btnSettings.onclick = () => { if (state === 'title') options(); else if (state === 'play') { pause(); options(); } else options(); }
const btnStatus = document.getElementById('btn-status')
if (btnStatus) btnStatus.onclick = () => { if (!game) return; const text = blind.statusText(); blind.announceStatus(text); game.say(text); }
document.addEventListener('pointerlockchange', () => {
  if (blind.on) {
    if (document.pointerLockElement) document.exitPointerLock()
    return
  }
  if (!document.pointerLockElement && state === 'play') pause()
})
window.addEventListener('blur', () => {
  if (state === 'play') pause()
})
window.addEventListener('keydown', (e) => {
  if (!e.metaKey && blind.key(e)) return e.preventDefault()
  if (e.metaKey || e.key === 'Meta') {
    taps.clear()
    keys.clear()
    return
  }
  if (state === 'intro') {
    // Swallow held keys too, so the press that opened the story cannot skip it.
    if (e.ctrlKey || !skips(e.code)) return
    e.preventDefault()
    if (!e.repeat) endIntro()
    return
  }
  if (e.repeat || e.ctrlKey) return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play') pause()
    else if (state === 'pause') play(false)
    else if (state === 'shop') leaveShop()
    else if (state === 'settings' || state === 'guide') back()
    return
  }
  if (
    state !== 'play' ||
    ![
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyW',
      'KeyC',
      'KeyQ',
      'KeyM',
      'KeyF',
      'KeyV',
      'KeyB',
      'KeyH',
      'KeyE',
      'KeyG',
      'KeyR',
      'ArrowLeft',
      'ArrowRight',
      'ArrowDown',
      'ArrowUp',
      'Space',
      'KeyZ',
      'Enter',
      'ShiftLeft',
      'ShiftRight',
    ].includes(e.code)
  )
    return
  e.preventDefault()
  keys.add(e.code)
  taps.add(e.code)
  if (e.code === 'KeyV') view()
  if (e.code === 'KeyZ') game.attack()
  if (e.code === 'KeyQ') sound('scent')
})
window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  blind.release(e)
})
function look(dx, dy) {
  if (game.courtship || (game.aboard && game.aboard.phase !== 'fight')) return
  const f = settings.sensitivity * 0.000042
  game.wolf.yaw += dx * f
  game.wolf.pitch = clamp(game.wolf.pitch - dy * f, -1.23, 1.28)
}
$('forest').addEventListener(
  'wheel',
  (e) => {
    if (state !== 'play' || !settings.third || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    settings.zoom = clamp(
      settings.zoom + e.deltaY * (e.deltaMode ? 0.038 : 0.001),
      0.64,
      1.55,
    )
  },
  { passive: false },
)
window.addEventListener(
  'pointerdown',
  (e) => {
    if (state === 'play' && game.aboard?.phase === 'scan') {
      e.stopPropagation()
      taps.add('Enter')
    }
  },
  true,
)
$('forest').onpointerdown = (e) => {
  if (state !== 'play' || blind.on) return
  if (e.pointerType === 'mouse') {
    if (!document.pointerLockElement && world.canvas.requestPointerLock) lock()
    else if (e.button === 0) {
      keys.add('Mouse')
      if (game.aboard) taps.add('Mouse')
      game.attack()
    }
  }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
}
window.addEventListener('mousemove', (e) => {
  // A brushed trackpad must not turn a player who steers by ear.
  if (state === 'play' && document.pointerLockElement && !blind.on)
    look(e.movementX, e.movementY)
})
window.addEventListener('pointermove', (e) => {
  if (
    !blind.on &&
    drag?.id === e.pointerId &&
    state === 'play' &&
    !document.pointerLockElement
  ) {
    look((e.clientX - drag.x) * 2, (e.clientY - drag.y) * 2)
    drag.x = e.clientX
    drag.y = e.clientY
  }
})
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'mouse') keys.delete('Mouse')
  if (drag?.id === e.pointerId) drag = null
})
const stick = $('stick')
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  stick.onpointermove(e)
}
stick.onpointermove = (e) => {
  if (!stick.hasPointerCapture(e.pointerId)) return
  const b = stick.getBoundingClientRect(),
    x = e.clientX - b.x - 54,
    y = e.clientY - b.y - 54,
    r = Math.max(36, Math.hypot(x, y))
  stickX = x / r
  stickZ = -y / r
  stick.firstElementChild.style.transform =
    'translate(' + 36 * stickX + 'px,' + -36 * stickZ + 'px)'
}
stick.onlostpointercapture = () => {
  stickX = stickZ = 0
  stick.firstElementChild.style.transform = ''
}
document.querySelectorAll('#touch button').forEach(
  (b) =>
    (b.onpointerdown = (e) => {
      const code = b.dataset.code
      if (!code) return
      if (code === 'KeyV') return view()
      if (
        [
          'Space',
          'KeyZ',
          'KeyM',
          'KeyB',
          'KeyH',
          'KeyE',
          'KeyG',
          'KeyR',
        ].includes(code)
      ) {
        b.setPointerCapture(e.pointerId)
        keys.add(code)
        taps.add(code)
        b.onlostpointercapture = () => keys.delete(code)
        if (code === 'KeyZ') game.attack()
        return
      }
      if (keys.has(code)) keys.delete(code)
      else keys.add(code)
      b.classList.toggle('active', keys.has(code))
      if (code === 'KeyQ') sound('scent')
    }),
)
const key = (k) => +(keys.has(k) || taps.has(k))
function frame(now) {
  const dt = clamp((now - previous) / 1000, 0, 0.08)
  previous = now
  flurry(dt, state === 'play' || state === 'intro')
  // Never start the hunt in a window the player has clicked away from.
  if (
    state === 'intro' &&
    intro.tick(dt, afterIntro !== home && !document.hasFocus())
  )
    endIntro()
  if (state === 'shop') world.fitting(display, dt)
  if (state === 'play') {
    $('unlock').hidden = true
    const qa = id => document.getElementById(id)
    const setHidden = (id, v) => { const el = qa(id); if (el) el.hidden = !!v }
    setHidden('btn-play', false)
    setHidden('btn-pause-touch', false)
    setHidden('mate', !(game.mate && !game.courtship))
    setHidden('enterShop', !game.atShop)
    setHidden('grill', !game.atCamp)
    const input = {
      assist: settings.assist,
      mark: key('KeyM'),
      dig: key('KeyB'),
      howl: key('KeyH'),
      vision: key('KeyF'),
      use: key('KeyE'),
      bond: key('KeyG'),
      shop: key('KeyR'),
      jump: key('Space'),
      skip: taps.has('Enter'),
      feed: key('KeyZ') || key('Mouse'),
      x: stickX + key('KeyD') - key('KeyA'),
      z: stickZ + key('KeyW') - key('KeyS'),
      run: key('ShiftLeft') || key('ShiftRight'),
      stalk: key('KeyC'),
      scent: key('KeyQ'),
    }
    look(
      (key('ArrowRight') - key('ArrowLeft')) * dt * 980,
      (key('ArrowDown') - key('ArrowUp')) * dt * 620,
    )
    blind.steer(dt, key('ArrowRight') || key('ArrowLeft'))
    for (let elapsed = 0; elapsed < dt; elapsed += 1 / 60)
      game.tick(Math.min(1 / 60, dt - elapsed), input)
    if (dt > 0) taps.clear()
    footfall(game)
    pulse(game, dt * (game.vision ? 0.35 : 1))
    if (game.events.includes('bone') || game.events.includes('trade'))
      saveGear()
    if (game.events.includes('achievement')) updateHonors(game)
    $('interact').hidden = !(game.dealer || game.nearTrap || game.nearMushroom)
    const digBtn = document.getElementById('dig')
    if (digBtn) digBtn.hidden = !(game.hidden || game.dig > 0 || game.nearDen)
    game.events.splice(0).forEach(sound)
    world.render(game, dt, settings)
    hud(game, world, coarse, previousBest)
    blind.frame(dt, game.messages.splice(0))
    if (game.end) end()
    else if (game.shopping) {
      screen('shop')
      openStore(account, saveGear, leaveShop)
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

window.addEventListener('resize', () => {
  if (world?.resize) world.resize()
})
