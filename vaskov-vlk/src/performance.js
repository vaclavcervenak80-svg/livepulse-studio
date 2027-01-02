import { span } from './basins.js'

const presets = {
  low: {
    pixels: 1800000,
    ratio: 1,
    shadows: 768,
    hz: 20,
    fur: 2,
    lod: 0.52,
    range: 0.72,
    particles: 0.48,
  },
  medium: {
    pixels: 3200000,
    ratio: 1.25,
    shadows: 1024,
    hz: 30,
    fur: 4,
    lod: 0.7,
    range: 0.85,
    particles: 0.72,
  },
  high: {
    pixels: 7000000,
    ratio: 1.65,
    shadows: 2048,
    hz: 60,
    fur: 12,
    lod: 1,
    range: 1,
    particles: 1,
  },
  ultra: {
    pixels: 10000000,
    ratio: 2,
    shadows: 2048,
    hz: Infinity,
    fur: 16,
    lod: 1,
    range: 1,
    particles: 1,
  },
}
const crowded = { ...presets.high, fur: 4, lod: 0.68, hz: 30 }
export function qualityFor(key, nearby) {
  const preset = Object.hasOwn(presets, key) ? presets[key] : presets.high
  return preset === presets.high && nearby >= 10 ? crowded : preset
}
// Only dormant, off-screen actors may defer a decision. Pass the accumulated
// time on the next update and flush it immediately if they become a threat.
export function thinkStep(a, d, dt, slot) {
  if (
    d > 81 &&
    !a.alert &&
    !a.search &&
    !a.panic &&
    !a.angry &&
    !a.pursuit &&
    !a.stun &&
    !a.reload &&
    !a.lift &&
    !a.pull
  ) {
    const wait = (a.thinkWait || 0) + dt
    if (wait + 1e-8 < (a.thinkStarted ? 0.1 : (6 - (slot % 6)) / 60)) {
      a.thinkWait = wait
      return 0
    }
    a.thinkStarted = true
  }
  const elapsed = dt + (a.thinkWait || 0)
  a.thinkWait = 0
  return elapsed
}
export function sceneryQueue(tiles, loaded, g) {
  const x = g.wolf.x + 1.25 * (g.vx || 0),
    z = g.wolf.z + 1.25 * (g.vz || 0)
  const score = (t) => (t.i * span - x) ** 2 + (t.j * span - z) ** 2
  return [...tiles.values()]
    .filter((t) => !loaded.has(t))
    .sort((a, b) => score(a) - score(b))
}

// One-second windows ignore an occasional long frame. Wait for sustained
// headroom before restoring full detail, so combat doesn't churn the buffers.
const reduced = {
  ...crowded,
  pixels: 4200000,
  ratio: 1.25,
  range: 0.9,
  particles: 0.75,
}
export function frameBudget() {
  let seconds = 0,
    frames = 0,
    slow = 0,
    fast = 0,
    level = 0
  return (key, count, dt, auto = true) => {
    if (!auto) {
      seconds = frames = slow = fast = 0
      level = 0
      return qualityFor(key, count)
    }
    if (dt > 0) {
      seconds += Math.min(dt, 0.08)
      frames++
      if (seconds >= 1) {
        const fps = frames / seconds
        slow = fps < 42 ? slow + 1 : 0
        fast = fps > 52 ? fast + 1 : 0
        if (slow >= 2) {
          level = Math.min(2, level + 1)
          slow = 0
        }
        if (fast >= 6) {
          level = Math.max(0, level - 1)
          fast = 0
        }
        seconds = frames = 0
      }
    }
    const base = qualityFor(key, count)
    if (!level) return base
    if (key === 'ultra') return level === 1 ? qualityFor('high', count) : qualityFor('medium', count)
    if (key === 'high') return level === 1 ? reduced : qualityFor('medium', count)
    if (key === 'medium') return level === 1 ? qualityFor('low', count) : qualityFor('low', count)
    return qualityFor('low', count)
  }
}

// At 72 metres in a full storm the winter shader mixes over 99% mist.
// Keep the terrain and sky continuous. Only cull entire hidden object groups.
export function sceneryLimit(storm = 0) {
  return Math.min(100, 72 / Math.max(0.01, storm))
}
