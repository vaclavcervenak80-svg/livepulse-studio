import './intro.css'
import { $ } from './interface.js'
import { createStage, shots } from './intro-scenes.js'
import { clip, narrate, sound, pulse } from './sound.js'

const key = 'frostpine.intro'
let seen = false
try {
  seen = localStorage.getItem(key) === 'seen'
} catch {}
export const introSeen = () => seen
function remember() {
  seen = true
  try {
    localStorage.setItem(key, 'seen')
  } catch {}
}
export const skips = (code) =>
  ['Escape', 'Space', 'Enter', 'NumpadEnter'].includes(code)

const story = shots.flatMap((shot) => shot.lines)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const bars = shots.map((shot) => {
  const bar = document.createElement('i')
  bar.style.flexGrow = shot.length
  bar.append(document.createElement('b'))
  $('intro-progress').append(bar)
  return bar.firstChild
})

/** Plays the backstory on the ridge. The caller owns state and what follows. */
export function createIntro(world, spoken = () => {}, settings = {}) {
  let stage, line, label
  function caption(next) {
    if (next === line) return
    line = next
    const box = $('intro-caption')
    box.classList.toggle('shown', !!next)
    // Leave the words in place while they fade out.
    if (!next) return
    narrate(story.indexOf(next) + 1)
    spoken(next[2])
    $('intro-chapter').textContent = next[1]
    $('intro-line').textContent = next[2]
  }
  function button(text) {
    if (label === text) return
    label = text
    $('intro-skip').firstElementChild.textContent = text
  }
  return {
    start() {
      stage = createStage(world.objects, sound)
      stage.view.quality = settings.quality
      line = null
      story.forEach((_, i) => clip('story/' + (i + 1)))
      $('intro-caption').classList.remove('shown')
      $('intro-line').textContent = $('intro-chapter').textContent = ''
      $('intro-fade').style.opacity = 1
      $('intro-veil').style.opacity = 0
      button('Skip story')
      $('intro-skip').focus({ preventScroll: true })
    },
    /** Returns true once the story has finished. `hold` waits on the end. */
    tick(dt, hold) {
      if (stage.done) {
        if (hold) button('Begin hunt')
        return !hold
      }
      stage.update(dt, innerWidth / innerHeight, calm.matches)
      if (!stage.done) {
        world.render(stage.game, dt, stage.view)
        pulse(stage.game, dt)
      }
      $('intro-fade').style.opacity = stage.fade
      $('intro-veil').style.opacity = stage.veil
      caption(stage.done ? null : stage.line)
      bars.forEach((bar, i) => {
        const u =
          stage.done || i < stage.index
            ? 1
            : i > stage.index
              ? 0
              : Math.min(1, stage.time / shots[i].length)
        bar.style.transform = 'scaleX(' + u + ')'
      })
      return false
    },
    stop() {
      stage = null
      narrate()
      remember()
    },
  }
}
