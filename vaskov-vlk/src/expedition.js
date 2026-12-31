// Goals are earned per hunt. Only milestone IDs persist across runs.
export const milestones = [
  ['meal', 'Finish a meal', 1, (g) => g.count],
  ['family', 'Start a pack', 1, (g) => Number(g.packCount > 0)],
  ['cave', 'Enter a torchlit cave', 1, (g) => Number(!!g.explored)],
  ['range', 'Claim a hectare', 1, (g) => Math.floor(g.territory * 100) / 100],
  ['dawn', 'Survive to day two', 2, (g) => g.day],
  ['biomes', 'Explore all four biomes', 4, (g) => g.visited.size],
  ['spring', 'Disarm three traps', 3, (g) => g.disarmed],
  ['guardian', 'Raise a guardian', 1, (g) => g.guardians],
  ['orbit', 'Return from orbit', 1, (g) => Number(g.hybrid > 0)],
  ['survive', 'Survive ten minutes', 600, (g) => Math.floor(g.survived)],
]
export function recordGoals(g) {
  g.visited.add(g.zone ?? 0)
  if (g.inCave) g.explored = true
  if (g.awardUntil <= g.time) g.award = ''
  g.goal = null
  for (const [id, title, target, score] of milestones) {
    if (g.completed.includes(id)) continue
    const progress = score(g)
    if (progress >= target) {
      g.completed.push(id)
      g.award = title
      g.awardUntil = g.time + 3.3
      g.events.push('achievement')
      g.messages.push('Achievement unlocked. ' + title)
    } else if (!g.goal) g.goal = { title, progress, target }
  }
}
