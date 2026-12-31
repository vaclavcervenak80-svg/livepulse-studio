// Elevation is shared by physics, terrain, audio and rigs, even before a tile
// is loaded. Derive a flat basin directly from the tile coordinates.
export const span = 48
export const cell = (x) => Math.floor(x / span + 0.5)
function site(i, j) {
  if (i === 1 && !j) return 1
  if (i === -1 && j === -1) return 2
  if (Math.abs(i) <= 1 && Math.abs(j) <= 1) return 0
  const r = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0
  return r % 17 === 0 ? 1 : r % 19 === 0 ? 2 : 0
}
function center(i, j) {
  if (i === 1 && !j) return { x: 38, z: -8 }
  if (i === -1 && j === -1) return { x: -38, z: -40 }
  return {
    x: i * span + 7 * Math.sin(i * 132 + j * 873),
    z: j * span + 7 * Math.cos(j * 12 + i * 84),
  }
}
export function basin(i, j) {
  const kind = site(i, j)
  if (!kind) return {}
  const p = center(i, j)
  return kind === 1
    ? { pond: { ...p, radius: 7 } }
    : { cave: { x: p.x, z: p.z + 3 } }
}
const { sin, cos } = Math
const terrainHeight = (x, z) =>
  1.3 * sin(0.078 * x) * cos(0.092 * z) +
  0.68 * cos(z * 0.14 + x * 0.04) +
  0.26 * sin(x * 0.21 + z * 0.23) +
  0.08 * sin(0.64 * x) * cos(0.43 * z)
export function height(x, z) {
  const i = cell(x),
    j = cell(z)
  if (!site(i, j)) return terrainHeight(x, z)
  const p = center(i, j)
  const f = Math.max(0, Math.min(1, (Math.hypot(x - p.x, z - p.z) - 8) / 5))
  return f === 1
    ? terrainHeight(x, z)
    : terrainHeight(p.x, p.z) * (1 - f) + terrainHeight(x, z) * f
}
export function caveWalls(c) {
  const walls = []
  for (let n = 0; n <= 6; n++)
    for (const side of [-1, 1])
      walls.push({ x: c.x + side * 4, z: c.z - n, r: 1, h: 4, rock: true })
  for (let n = -3; n <= 3; n++)
    walls.push({ x: c.x + n, z: c.z - 7, r: 1, h: 4, rock: true })
  return walls
}
