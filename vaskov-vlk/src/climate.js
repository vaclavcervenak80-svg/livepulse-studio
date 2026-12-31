export const regions = [
  'Frostpine Ridge',
  'Fern Valley',
  'Amber Highlands',
  'Redstone Outback',
]
const { sin, cos, hypot, floor } = Math
// Warp broad climate bands with two independent waves. The first thaw
// always happens outside the starting glade, in any direction of travel.
export function climateAt(seed, x, z) {
  if (seed == null) return 0
  const phase = (seed % 8192) * 0.002
  const u = x * cos(phase) - z * sin(phase),
    v = x * sin(phase) + z * cos(phase)
  const r = hypot(x, z)
  // Beyond the first valley two longer waves break up the climate bands
  // into basins and peninsulas, with different routes through each seed.
  const far = Math.min(1, Math.max(0, (r - 100) / 240))
  const warp =
    far *
    (94 * sin(0.011 * u + phase) * cos(0.014 * v - phase) +
      68 * sin(0.008 * v + 0.012 * u))
  return Math.max(
    0,
    (r +
      warp -
      71 +
      14 * sin(0.043 * u + phase) +
      12 * cos(0.058 * v) +
      0.28 * u +
      28 * sin(0.018 * v - phase)) /
      97,
  )
}
export function regionAt(seed, x, z) {
  const k = climateAt(seed, x, z)
  return floor(k + 0.5) % regions.length
}
