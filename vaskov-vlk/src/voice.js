// Speech for blind mode. Either the browser's own voice or a live region that
// the player's screen reader picks up, never both at once.
const key = 'frostpine.voice'
export function createVoice(onTalk = () => {}) {
  const prefs = { reader: false, rate: 1.25 }
  try {
    Object.assign(prefs, JSON.parse(localStorage.getItem(key)))
  } catch {}
  const history = []
  let cursor = 0,
    queue = [],
    current = null,
    regions,
    turn = 0
  const synth = globalThis.speechSynthesis
  if (!synth) prefs.reader = true
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(prefs))
    } catch {}
  }
  function region(text, urgent) {
    // Clipped, so the screen looks the same with the mode on or off.
    regions ||= ['polite', 'assertive'].map((live) =>
      [0, 1].map(() => {
        const el = document.createElement('div')
        el.className = 'unseen'
        el.setAttribute('aria-live', live)
        document.body.append(el)
        return el
      }),
    )
    // Alternate two nodes: readers skip a region whose text did not change.
    const pair = regions[+urgent]
    turn = 1 - turn
    pair[1 - turn].textContent = ''
    pair[turn].textContent = text
  }
  function pickVoice() {
    const voices = synth?.getVoices?.() || []
    return (
      voices.find((v) => /sk|slovak/i.test(v.lang + ' ' + v.name)) ||
      voices.find((v) => /^cs/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      voices[0] ||
      null
    )
  }
  function next() {
    current = null
    const text = queue.shift()
    if (!text) return onTalk(false)
    const u = (current = new SpeechSynthesisUtterance(text))
    const v = pickVoice()
    if (v) { u.voice = v; u.lang = v.lang || 'sk-SK' }
    else u.lang = 'sk-SK'
    u.rate = prefs.rate
    u.onend = u.onerror = () => {
      if (current === u) next()
    }
    onTalk(true)
    synth.speak(u)
  }
  function hush() {
    queue = []
    current = null
    synth?.cancel()
    onTalk(false)
  }
  return {
    prefs,
    hush,
    /** Speaks now with `urgent`, otherwise after the current line. */
    say(text, { urgent = false, log = true } = {}) {
      if (!text) return
      if (log) this.log(text)
      if (prefs.reader) return region(text, urgent)
      if (urgent) hush()
      queue.push(text)
      // Old news is worse than silence. Keep only the latest lines waiting.
      if (queue.length > 3) queue.shift()
      if (!current || !synth.speaking) {
        // Chrome sometimes drops an end event; an idle engine means go on.
        if (!current || performance.now() - (this.at || 0) > 1500) next()
      }
      this.at = performance.now()
    },
    log(text) {
      history.push(text)
      if (history.length > 200) history.shift()
      cursor = history.length
    },
    review(step) {
      if (!history.length) return this.say('No messages', { log: false })
      cursor = Math.min(history.length - 1, Math.max(0, cursor + step))
      this.say(history[cursor], { urgent: true, log: false })
    },
    rate(step) {
      prefs.rate = Math.min(3, Math.max(0.5, +(prefs.rate + step).toFixed(2)))
      save()
      this.say('Speed ' + Math.round(prefs.rate * 100), {
        urgent: true,
        log: false,
      })
    },
    swap() {
      if (!synth) return
      hush()
      prefs.reader = !prefs.reader
      save()
      this.say(
        prefs.reader
          ? 'Speaking through your screen reader'
          : 'Speaking with the built-in voice',
        { urgent: true, log: false },
      )
    },
  }
}
