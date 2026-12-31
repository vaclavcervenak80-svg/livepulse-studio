import { $, timer } from './interface.js'
import { createEars } from './ears.js'
import { createVoice } from './voice.js'
import { bearing, categories, find, position, progress } from './senses.js'
import {
  name,
  report,
  spoken,
  surroundings,
  vitals,
  packReport,
  foodReport,
  hungriest,
} from './senses.js'
import { clamp } from './sim.js'

const learnt = 'frostpine.blind.learnt'
const keysHelp =
  'W A S D moves, left and right arrows turn. Shift sprints, C stalks. Space jumps. Hold Z to bite, throw rocks or fire a collected rifle as a human, and keep holding it over prey to eat. ' +
  'X turns you toward the thing you track. Hold it to stay on a running target. ' +
  'Number keys track the nearest thing and press again for the next one. 1 prey, 2 threats, 3 lone wolves, 4 barbecue, 5 wolf shop, 6 loot and carcasses, 7 tree cover, 8 your territory, 9 caves, ponds, cores and dealers, 0 stops tracking. ' +
  'N says where the tracked thing is. I describes your surroundings. K says health, stamina and food. J reads each packmate’s food, even while paused. L says your heading and location. O says your progress. ' +
  'M held marks territory. H howls. B held digs a den. E eats mushrooms or barbecue food, buys from a dealer, or disarms a trap when held nearby. Walk over bones and whiskey to collect them. In human form, walk over a hunter for five rifle rounds. G mates with a lone wolf. R enters the shop. F held slows time. ' +
  'Comma and period read old messages. Control stops speech. Page up and page down change the speech rate. ' +
  'F3 switches between the built-in voice and your screen reader. F4 teaches the sounds. F2 turns blind mode off. Escape pauses and resumes.'

// Name, meaning, and how to play it. Every cue that carries information.
const lessons = (ears) => [
  [
    'Tracking ping',
    'The thing you track. Faster means closer. It rises to a double tone when you face it.',
    () => {
      ears.cues.ping({ pan: -0.8, gain: 1, cutoff: 9000, rate: 1 }, -1)
      setTimeout(() => ears.cues.ping(), 450)
    },
  ],
  ['In reach', 'Something is close enough to bite.', ears.cues.reach],
  [
    'Hunter aiming',
    'Beeps speed up until the shot. At three stars expect a three-shot burst. Get behind a tree or a rock, or bite the hunter.',
    () => {
      ears.hit('hunter-aim')
      ;[600, 950, 1200, 1350, 1450].forEach((t, i) =>
        setTimeout(() => ears.cues.aim(undefined, i / 4), t),
      )
    },
  ],
  [
    'Hunter reloading',
    'You have a few seconds to attack or run.',
    () => ears.hit('hunter-reload'),
  ],
  [
    'Hunter on patrol',
    'Boots, coughs and radio noise.',
    () => {
      ears.hit('boot-1')
      setTimeout(() => ears.hit('hunter-call-1'), 500)
    },
  ],
  ['Stag', 'Prey. Takes two bites.', () => ears.hit('stag-call-1')],
  ['Doe', 'Prey. Takes one bite.', () => ears.hit('doe-call-1')],
  [
    'Hare',
    'Small, quick prey. Takes one bite.',
    () => {
      ears.hit('hare-step')
      setTimeout(() => ears.hit('hare-call'), 400)
    },
  ],
  [
    'Bear',
    'Heavy breathing. Leave it alone, or stalk it from behind.',
    () => ears.hit('bear-breath'),
  ],
  [
    'Bear attacking',
    'It has noticed you and is charging.',
    () => ears.hit('bear-roar'),
  ],
  [
    'Lone wolf',
    'Go close and press G to start a family.',
    () => ears.hit('wolf-call-1'),
  ],
  ['Snow shark', 'It follows your blood.', () => ears.hit('shark')],
  [
    'Snow shark about to lunge',
    'Three falling tones. Dodge sideways with A or D.',
    () => ears.cues.dodge(),
  ],
  ['Barbecue', 'Warmth and food. Press E there.', () => ears.hit('fire')],
  ['Wolf shop', 'Chimes. Press R there.', () => ears.hit('shop')],
  [
    'Bone',
    'A fallen hunter. Walk over it to collect the bone.',
    () => ears.hit('bone'),
  ],
  [
    'Whiskey bottle',
    'Walk over it for 15 seconds of invincibility and double damage.',
    () => ears.hit('bottle'),
  ],
  [
    'Carcass',
    'Prey you can eat. Stand still and hold Z.',
    () => ears.cues.meal(),
  ],
  [
    'Tree ahead',
    'A trunk or rock is close in front, on the side you hear it.',
    () => ears.cues.trunk(),
  ],
  ['Bump', 'You ran into a tree.', () => ears.hit('bump')],
  ['Rock', 'You ran into a rock.', () => ears.hit('rock')],
  [
    'Tree cover',
    'Branches block helicopters and all UFOs except the first night’s ship.',
    () => ears.hit('cover'),
  ],
  ['Entering your territory', 'Stamina returns faster here.', ears.cues.home],
  ['Leaving your territory', 'Hunger grows faster out here.', ears.cues.away],
  [
    'Compass click',
    'One click for every eighth of a turn. North is higher.',
    () => {
      ears.cues.tick(false)
      setTimeout(() => ears.cues.tick(true), 350)
    },
  ],
  [
    'Helicopter',
    'It fires from above. Go under a tree.',
    () => ears.hit('helicopter'),
  ],
  ['Snowmobile', 'A hunter driving fast.', () => ears.hit('snowmobile')],
  [
    'UFO',
    'The first night’s ship always takes you. On later nights, hide under trees or in a den.',
    () => ears.hit('ufo'),
  ],
  [
    'Hunter trap',
    'Hold E from two meters away to disarm, or jump.',
    () => ears.cues.trap(),
  ],
  [
    'Cave',
    'Enter for shelter and a robot core. Watch the guard.',
    () => ears.cues.cave(),
  ],
  [
    'Pond',
    'Alligator water. Back up or jump to escape a snap.',
    () => ears.cues.pond(),
  ],
  ...[
    'Hound',
    'Caveman',
    'Rabid human',
    'Alligator',
    'Kangaroo',
    'Bigfoot',
    'Yeti',
  ].map((kind) => [
    kind,
    ['Bigfoot', 'Yeti'].includes(kind)
      ? 'Defense dealer. Press E to trade.'
      : 'A nearby threat. Track with 2.',
    () => ears.cues.stranger(kind),
  ]),
  [
    'UFO beam',
    'It is pulling you up. After the first night, run for a tree.',
    ears.cues.pull,
  ],
]
const urgent =
  /^Hit|aiming|^Automatic rifle|^Burst|shark|Air patrol|UFO|Lights overhead|Bear fighting|Freezing|^Threat/i
// Better heard than told, or only worth reading back later.
const minor = /^(Pup marked|Pack under fire|Shot missed)/
const obvious = /^(Stalking|Scent vision|Bite|Bear  ·|Rest to|In the den$)/

/**
 * A second, spoken interface over the unchanged game. It reads the hunt and
 * the same HUD text sighted players see, and never draws anything itself.
 */
export function createBlind({ settings, state, game, best, pause, changed }) {
  const ears = createEars()
  const voice = createVoice((on) => ears.talking(on))
  const table = lessons(ears)
  let on = false,
    kind = 0,
    target = null,
    turning = false,
    lesson = -1,
    step = -1,
    stepAt = 0,
    seen
  const say = (text, now = false) => { if (settings.speech === false) return; voice.say(text, { urgent: now }) }
  const answer = (text) => { if (settings.speech === false && !on) return; voice.say(text, { urgent: true, log: false }) }
  const statusText = () => {
    const g = game()
    if (!g) return 'Hra ešte nezačala.'
    const w = g.wolf
    return `Zdravie ${Math.round(w.hp)} percent. Hlad ${Math.round(w.food)} percent. Sila ${Math.round(w.energy)} percent. Územie ${g.territory.toFixed(2)} hektára. ${g.inside ? 'Si vo svojom území.' : 'Si mimo svojho územia.'}`
  }
  const announceStatus = (text = statusText()) => answer(text)

  // ---- Menus: the page's own buttons, walked with the arrow keys.
  const container = () =>
    ({ title: document.querySelector('main'), shop: $('counter') })[state()] ||
    $('panel')
  const items = () =>
    [...container().querySelectorAll('button,input,select,summary')].filter(
      (el) => !el.disabled && el.getClientRects().length,
    )
  function words(node) {
    return [...node.childNodes]
      .map((n) => (n.nodeType === 3 ? n.data.trim() : words(n)))
      .filter(Boolean)
      .join(', ')
  }
  function label(el) {
    if (!el || el === document.body) return ''
    if (el.tagName === 'SELECT')
      return (
        'Graphics, ' +
        el.selectedOptions[0]?.textContent +
        '. Left or right to change.'
      )
    if (el.tagName === 'INPUT')
      return (
        words(el.closest('label')) +
        (el.type === 'checkbox'
          ? el.checked
            ? ', on'
            : ', off'
          : ', slider, ' + el.value)
      )
    const text = spoken(el.getAttribute('aria-label') || words(el))
    if (el.id === 'audio')
      return 'Sound ' + (settings.muted || !settings.volume ? 'off' : 'on')
    return (
      text +
      (el.getAttribute('aria-description')
        ? ', ' + el.getAttribute('aria-description')
        : '') +
      (el.getAttribute('aria-pressed') === 'true' ? ', selected' : '') +
      (el.disabled ? ', unavailable' : '')
    )
  }
  function announce() {
    if (!on) return
    const s = state()
    lesson = -1
    if (s === 'title') $('start').focus({ preventScroll: true })
    if (s === 'shop') items()[0]?.focus({ preventScroll: true })
    // A screen reader reads the focused control by itself.
    const focus = voice.prefs.reader ? '' : label(document.activeElement)
    let text = {
      title: 'Main menu. Up and down arrows move, Enter selects',
      shop: 'Wolf shop. ' + $('balance').textContent,
    }[s]
    if (!text) {
      const lines = [
        ...$('panel').querySelectorAll(
          'h2,p:not(details p),.row:not(details .row)',
        ),
      ].map((el) => spoken(words(el).replaceAll('Best', '. Best')))
      text = lines.join('. ')
      if (s === 'pause' && game()?.packCount) text += '. Press J for pack food.'
      if (s === 'guide')
        text =
          keysHelp + ' General rules: ' + text.replace(/^How to play\. /, '')
    }
    answer(text + (focus ? '. ' + focus : ''))
  }
  function walk(delta) {
    const list = items()
    if (!list.length) return
    const i = list.indexOf(document.activeElement)
    const next = list[(i + delta + list.length) % list.length]
    next.focus()
    if (i >= 0 && Math.abs(list.indexOf(next) - i) > 1) ears.cues.tick(true)
  }
  document.addEventListener('focusin', (e) => {
    if (!on || voice.prefs.reader || ['play', 'intro'].includes(state())) return
    ears.cues.tick(false)
    answer(label(e.target))
  })
  document.addEventListener('input', (e) => {
    if (on && !voice.prefs.reader) answer(label(e.target))
  })
  document.addEventListener('click', (e) => {
    const button = e.target.closest?.('button')
    if (on && e.target.closest?.('#milestones summary')) {
      const details = $('milestones')
      return answer(
        details.open ? 'Closing achievements' : spoken(words(details)),
      )
    }
    if (!on || !button) return
    const s = state()
    if (button.id === 'audio') return answer(label(button))
    if (s !== 'shop' || button.id === 'leave') return
    const pick = $('goods').querySelector('[aria-pressed=true]')
    answer(
      [label(pick), label($('buy')), 'You have ' + $('balance').textContent]
        .filter(Boolean)
        .join('. '),
    )
  })

  // ---- The sound school. Shown to sighted players as the normal menu.
  function teach(delta) {
    lesson = (lesson + delta + table.length) % table.length
    const [title, meaning] = table[lesson]
    answer(title + '. ' + meaning)
  }
  function school(e) {
    if (e.code === 'ArrowDown') teach(1)
    else if (e.code === 'ArrowUp') teach(-1)
    else if (['Enter', 'Space', 'NumpadEnter'].includes(e.code)) {
      voice.hush()
      table[lesson][2]()
    } else if (['Escape', 'F4'].includes(e.code)) announce()
    else return false
    return true
  }

  // ---- Tracking
  function track(category) {
    if (!category) {
      kind = 0
      turning = false
      target = null
      return answer('Tracking off')
    }
    const list = find(game(), category)
    if (!list.length) {
      kind = category
      target = null
      turning = false
      return answer(categories[category][1])
    }
    const i = kind === category ? list.indexOf(target) : -1
    kind = category
    target = list[(i + 1) % list.length]
    answer(report(game(), target))
  }
  function follow() {
    const g = game()
    if (!target) return
    // A tree can leave the streamed world. The two glade landmarks are fixed.
    if (kind === 4 || kind === 5) return
    if (
      kind === 7
        ? g.objects.includes(target)
        : find(g, kind, Infinity).includes(target)
    )
      return
    // A kill is announced by the game. Anything else needs a word.
    if (!target.dead && !target.member && !target.looted)
      voice.say('Lost track of ' + name(g, target).toLowerCase())
    target = null
  }

  // ---- First hunt
  const tutorial = [
    [
      'A stag stands straight ahead. Hold W, Shift and Z together to charge and bite it. If it runs, also hold X to stay on it.',
      (g) => g.actors.some((a) => a.dead && !a.hunter && !a.eaten) || g.count,
    ],
    [
      'Prey down. Let go of W, and hold Z for three seconds to eat.',
      (g) => g.count,
    ],
    [
      'Well fed. Press 1 to track more prey, 2 for threats, 7 for tree cover. X turns you toward the target.',
      (g, t) => t > 14,
    ],
    [
      'Beeps that speed up mean a hunter is aiming at you. Get behind a tree, or bite the hunter. F1 pauses and reads all keys. F4 teaches the sounds.',
      (g, t) => t > 10,
    ],
  ]
  function coach(g) {
    if (step < 0) return
    const [, done] = tutorial[step]
    if (!done(g, g.survived - stepAt)) return
    step++
    stepAt = g.survived
    if (step < tutorial.length) return say(tutorial[step][0])
    step = -1
    try {
      localStorage.setItem(learnt, '1')
    } catch {}
  }

  function notice(g, id, text) {
    const plain = text.replace(/\d+/g, '#')
    if (!text || obvious.test(text) || text === g.note) return
    const t = g.survived
    // Contextual text flickers as things move. Say each line once in a while.
    if (t - (seen.lines.get(plain) ?? -99) < 15) return
    seen.lines.set(plain, t)
    say(spoken(text), urgent.test(text))
  }
  function toggle() {
    on = !on
    // Keep the page from being read twice, and let every key reach the game.
    const main = document.querySelector('main')
    if (on) main.setAttribute('role', 'application')
    else main.removeAttribute('role')
    if (on) $('hud').setAttribute('aria-hidden', 'true')
    else $('hud').removeAttribute('aria-hidden')
    $('intro-caption').setAttribute('aria-live', on ? 'off' : 'polite')
    if (on) ears.start()
    changed()
    ears.cues[on ? 'on' : 'off']()
    if (!on) {
      target = null
      turning = false
      lesson = step = -1
      ears.still()
      voice.hush()
      return voice.say('Blind mode off', { urgent: true })
    }
    if (state() === 'play') {
      reset(game())
      answer('Zvukový režim zapnutý. F1 prečíta klávesy.')
    } else if (state() !== 'intro') {
      announce()
      voice.hush()
      answer(
        'Zvukový režim zapnutý. F3 prepne čítanie cez čítač obrazovky. F4 naučí zvuky. ' +
          (state() === 'title'
            ? 'Hlavné menu. Šípky hore a dole pohybujú, Enter vyberá. HRAŤ'
            : ''),
      )
    }
  }
  function reset(g) {
    seen = {
      g,
      lines: new Map(),
      hp: g.wolf.hp,
      stars: g.stars,
      hunger: 0,
      period: $('period').textContent,
    }
  }

  return {
    get on() {
      return on
    },
    statusText,
    announceStatus,
    level: (value) => ears.level(value),
    /** Called whenever another screen opens. */
    screen(next, fresh) {
      turning = false
      ears.still()
      if (!on || next === 'intro') return on && voice.hush()
      if (next !== 'play') return queueMicrotask(announce)
      if (!fresh) return answer('Pokračujeme')
      const g = game()
      reset(g)
      // The opening stag, straight ahead of the wolf.
      kind = 1
      target = g.actors[0]
      let known = false
      try {
        known = !!localStorage.getItem(learnt)
      } catch {}
      step = known ? -1 : 0
      stepAt = 0
      say(
        known ? 'The hunt begins. ' + report(g, target) : tutorial[0][0],
        true,
      )
    },
    loading(story) {
      if (on)
        answer(
          'Načítavam les.' + (story ? ' Escape preskočí príbeh.' : ''),
        )
    },
    /** Story lines are recorded. Speak them only while the sound is off. */
    caption(text) {
      if (on && (settings.muted || !settings.volume)) say(text, true)
    },
    /** Returns true when a key press belongs to blind mode. */
    key(e) {
      const s = state()
      if (
        e.code === 'F2' ||
        (e.code === 'KeyB' && s === 'title' && !e.ctrlKey && !e.altKey)
      ) {
        if (!e.repeat) toggle()
        return true
      }
      if (!on) return false
      if (e.key === 'Control') {
        voice.hush()
        return false
      }
      if (e.ctrlKey || e.altKey || s === 'entering') return false
      if (e.code === 'PageUp' || e.code === 'PageDown') {
        voice.rate(e.code === 'PageUp' ? 0.1 : -0.1)
        return true
      }
      if (e.code === 'F3') {
        if (!e.repeat) voice.swap()
        return true
      }
      if (s === 'intro') return false
      if (lesson >= 0) return school(e)
      if (e.code === 'F1' || e.code === 'F4') {
        if (e.repeat) return true
        if (s === 'play') pause()
        // Let the pause menu announce itself first, then talk over it.
        queueMicrotask(() =>
          e.code === 'F1'
            ? answer(keysHelp)
            : (teach(1),
              say('Up and down choose, Enter plays, Escape goes back')),
        )
        return true
      }
      if (e.code === 'KeyJ' && (s === 'play' || s === 'pause')) {
        if (!e.repeat) answer(packReport(game()))
        return true
      }
      if (s !== 'play') {
        const el = document.activeElement
        if (
          el?.tagName === 'SELECT' &&
          ['ArrowLeft', 'ArrowRight'].includes(e.code)
        ) {
          el.selectedIndex = clamp(
            el.selectedIndex + (e.code === 'ArrowLeft' ? -1 : 1),
            0,
            el.options.length - 1,
          )
          el.dispatchEvent(new Event('change'))
          answer(label(el))
          return true
        }
        if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
          walk(e.code === 'ArrowDown' ? 1 : -1)
          return true
        }
        if (e.code === 'Enter' && document.activeElement?.type === 'checkbox') {
          document.activeElement.click()
          return true
        }
        return false
      }
      if (e.code === 'Tab') return true
      const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)
      const g = game()
      if (digit) {
        if (!e.repeat) track(+digit[1])
        return true
      }
      const read = {
        KeyN: () => (target ? report(g, target) : 'Nothing tracked'),
        KeyI: () => surroundings(g),
        KeyK: () => vitals(g),
        KeyL: () => position(g),
        KeyO: () =>
          progress(
            g,
            (t) =>
              timer(t).split(':').map(Number).join(' minutes ') + ' seconds',
            $('period').textContent,
            best(),
          ),
      }[e.code]
      if (read) {
        if (!e.repeat) answer(read())
        return true
      }
      if (e.code === 'Comma' || e.code === 'Period') {
        voice.review(e.code === 'Comma' ? -1 : 1)
        return true
      }
      if (e.code === 'KeyX') {
        if (e.repeat) return true
        if (!target && !g.aboard) track(kind || 1)
        turning = !!target
        this.held = true
        return true
      }
      return false
    },
    release(e) {
      if (e.code === 'KeyX') this.held = false
      // A held space bar would press the focused button on release.
      if (lesson >= 0) e.preventDefault()
    },
    /** Turns the wolf toward the tracked target, at the pace of a mouse. */
    steer(dt, manual) {
      const g = game()
      if (on && g?.aboard?.phase === 'fight' && this.held && !manual) {
        const s = g.aboard
        let best,
          dist = Infinity
        for (const a of s.aliens) {
          if (a.dead) continue
          const d = Math.hypot(a.x - s.x, a.z - s.z)
          if (d < dist) {
            best = a
            dist = d
          }
        }
        if (best)
          g.wolf.yaw += clamp(
            bearing({ x: s.x, z: s.z, yaw: g.wolf.yaw }, best),
            -6 * dt,
            6 * dt,
          )
        return
      }
      if (!on || !turning) return
      if (manual || !target || g.courtship || g.aboard)
        return void (turning = false)
      const rel = bearing(g.wolf, target)
      g.wolf.yaw += clamp(rel, -4.5 * dt, 4.5 * dt)
      if (Math.abs(rel) > 0.03 || this.held) return
      turning = false
      ears.cues.faced()
    },
    /** After the HUD is drawn: speak what changed, then place the sounds. */
    frame(dt, messages) {
      if (!on) return
      const g = game()
      if (seen?.g !== g) reset(g)
      for (const text of messages)
        if (minor.test(text)) voice.log(spoken(text))
        else say(spoken(text), urgent.test(text))
      if (g.aboard) {
        if (seen.phase !== g.aboard.phase) {
          seen.phase = g.aboard.phase
          if (seen.phase === 'scan') say('Press Enter to break loose.')
          if (seen.phase === 'fight')
            say(
              'Hold X to face the nearest alien, W to approach, and Z to attack.',
            )
        }
        ears.still()
        return
      }
      seen.phase = null
      if (seen.hp - g.wolf.hp > 9) say('Health ' + Math.ceil(g.wolf.hp))
      if (g.wolf.hp > seen.hp || seen.hp - g.wolf.hp > 1) seen.hp = g.wolf.hp
      if (g.stars !== seen.stars)
        say(g.stars ? 'Wanted level ' + g.stars : 'No longer wanted')
      seen.stars = g.stars
      const low = hungriest(g)
      const hunger = !low || low.food > 25 ? 0 : low.food <= 0 ? 2 : 1
      if (hunger > seen.hunger)
        say('Pack needs food. ' + foodReport(low), hunger === 2)
      seen.hunger = hunger
      const period = $('period').textContent
      if (period !== seen.period) say(spoken(period))
      seen.period = period
      for (const id of ['threat', 'event', 'message'])
        // The tutorial already covers the opening hint.
        if (id !== 'event' || step !== 0 || g.time > 7)
          notice(g, id, $(id).textContent)
      coach(g)
      follow()
      ears.world(g, dt, target)
    },
    still: () => ears.still(),
  }
}
