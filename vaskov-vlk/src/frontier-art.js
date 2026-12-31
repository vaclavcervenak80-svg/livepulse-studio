import { caves } from './frontier/cave.js'
import { cores } from './frontier/cores.js'
import { strangers } from './frontier/strangers.js'

// Draws g.caves, g.strangers and g.cores. All three are optional, read-only
// and may be rebuilt by the simulation; strangers keep their animation while
// the same object stays in the list.
export function frontierArt(scene) {
  const draw = [caves(scene), strangers(scene), cores(scene)]
  return (g, dt = 0) => {
    for (const part of draw) part(g, dt)
  }
}
